'use strict';

const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');

const PORT = Number(process.env.PORT) || 3456;
const HOST = process.env.HOST || '127.0.0.1';
const ROOT_DIR = __dirname;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

const STATIC_FILES = new Set([
  '/index.html',
  '/styles.css',
  '/app.js',
  '/calculations.js',
  '/manifest.json',
  '/sw.js',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
]);

const quoteCache = new Map();
const QUOTE_TTL_MS = 60_000;
let fxCache = { data: null, expiresAt: 0 };
const FX_TTL_MS = 15 * 60_000;

const SUPPORTED_FX_CODES = ['EUR', 'GBP', 'INR', 'JPY', 'CAD', 'AUD', 'CHF'];

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
          Accept: 'application/json',
        },
        timeout: 8000,
      },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            reject(new Error(`Upstream HTTP ${res.statusCode}`));
            return;
          }
          try {
            resolve(JSON.parse(body));
          } catch (err) {
            reject(new Error('Invalid JSON from upstream'));
          }
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('Upstream request timed out'));
    });
    req.on('error', reject);
  });
}

const RANGE_CONFIG = {
  '1d': { range: '1d', interval: '15m', tdInterval: '15min', tdOutput: 26 },
  '5d': { range: '5d', interval: '1h', tdInterval: '1h', tdOutput: 35 },
  '1mo': { range: '1mo', interval: '1d', tdInterval: '1day', tdOutput: 24 },
};

function downsampleSparkline(values) {
  const clean = Array.isArray(values)
    ? values.filter((n) => typeof n === 'number' && Number.isFinite(n))
    : [];
  if (clean.length <= 24) return clean;
  return Array.from({ length: 24 }, (_, idx) => {
    const pos = Math.round((idx * (clean.length - 1)) / 23);
    return clean[pos];
  });
}

async function fetchTwelveDataQuote(symbol, cfg, apiKey) {
  const quoteUrl = `https://api.twelvedata.com/quote?symbol=${encodeURIComponent(
    symbol
  )}&apikey=${encodeURIComponent(apiKey)}`;
  const tsUrl = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(
    symbol
  )}&interval=${cfg.tdInterval}&outputsize=${cfg.tdOutput}&apikey=${encodeURIComponent(apiKey)}`;

  const [qPayload, tsPayload] = await Promise.all([
    fetchJson(quoteUrl),
    fetchJson(tsUrl).catch(() => null),
  ]);

  if (!qPayload || qPayload.status === 'error' || !qPayload.close) {
    throw new Error(qPayload?.message || `Twelve Data quote unavailable for "${symbol}"`);
  }

  const price = Number(qPayload.close);
  if (!Number.isFinite(price) || price <= 0) {
    throw new Error(`Invalid Twelve Data price for "${symbol}"`);
  }

  const rawValues = Array.isArray(tsPayload?.values)
    ? [...tsPayload.values].reverse().map((row) => Number(row.close))
    : [];
  const sparkline = downsampleSparkline(rawValues);
  const prevCloseNum = Number(qPayload.previous_close);
  const previousClose =
    cfg.range === '1d'
      ? Number.isFinite(prevCloseNum) && prevCloseNum > 0
        ? prevCloseNum
        : null
      : sparkline.length > 0
        ? sparkline[0]
        : Number.isFinite(prevCloseNum) && prevCloseNum > 0
          ? prevCloseNum
          : null;

  return {
    symbol: (qPayload.symbol || symbol).toUpperCase(),
    name: qPayload.name || symbol,
    price,
    previousClose,
    sparkline,
    range: cfg.range,
    currency: String(qPayload.currency || 'USD').toUpperCase(),
    exchange: qPayload.exchange || '',
    marketTime: qPayload.datetime ? new Date(qPayload.datetime).toISOString() : null,
    fetchedAt: new Date().toISOString(),
    provider: 'twelvedata',
  };
}

async function fetchFinnhubQuote(symbol, cfg, apiKey) {
  const qUrl = `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(
    symbol
  )}&token=${encodeURIComponent(apiKey)}`;
  const payload = await fetchJson(qUrl);
  const price = Number(payload?.c);
  if (!Number.isFinite(price) || price <= 0) {
    throw new Error(`Finnhub quote unavailable for "${symbol}"`);
  }
  const prevClose = Number(payload?.pc);
  return {
    symbol,
    name: symbol,
    price,
    previousClose: Number.isFinite(prevClose) && prevClose > 0 ? prevClose : null,
    sparkline: Number.isFinite(prevClose) && prevClose > 0 ? [prevClose, price] : [price],
    range: cfg.range,
    currency: 'USD',
    exchange: '',
    marketTime: payload?.t ? new Date(payload.t * 1000).toISOString() : null,
    fetchedAt: new Date().toISOString(),
    provider: 'finnhub',
  };
}

async function fetchYahooQuote(symbol, cfg) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?interval=${cfg.interval}&range=${cfg.range}`;
  const payload = await fetchJson(url);
  const result = payload?.chart?.result?.[0];
  const meta = result?.meta;

  if (!meta || typeof meta.regularMarketPrice !== 'number') {
    const apiError = payload?.chart?.error?.description || `Ticker "${symbol}" not found`;
    throw new Error(apiError);
  }

  const rawCloses = result?.indicators?.quote?.[0]?.close;
  const sparkline = downsampleSparkline(rawCloses);

  const previousClose =
    cfg.range === '1d'
      ? meta.chartPreviousClose ?? meta.previousClose ?? null
      : sparkline.length > 0
        ? sparkline[0]
        : meta.chartPreviousClose ?? null;

  return {
    symbol: meta.symbol || symbol,
    name: meta.shortName || meta.longName || meta.symbol || symbol,
    price: meta.regularMarketPrice,
    previousClose,
    sparkline,
    range: cfg.range,
    currency: (meta.currency || 'USD').toUpperCase(),
    exchange: meta.exchangeName || '',
    marketTime: meta.regularMarketTime ? new Date(meta.regularMarketTime * 1000).toISOString() : null,
    fetchedAt: new Date().toISOString(),
    provider: 'yahoo',
  };
}

async function getLiveQuote(rawSymbol, rawRange = '1d') {
  const symbol = String(rawSymbol || '').trim().toUpperCase();
  if (!symbol) {
    throw new Error('Missing ticker symbol');
  }
  const cfg = RANGE_CONFIG[rawRange] || RANGE_CONFIG['1d'];
  const cacheKey = `${symbol}:${cfg.range}`;

  const cached = quoteCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const twelveDataKey = process.env.TWELVE_DATA_API_KEY;
  const finnhubKey = process.env.FINNHUB_API_KEY;

  try {
    let data = null;
    if (twelveDataKey) {
      data = await fetchTwelveDataQuote(symbol, cfg, twelveDataKey).catch(() => null);
    }
    if (!data && finnhubKey && !symbol.includes('=') && !symbol.includes('.')) {
      data = await fetchFinnhubQuote(symbol, cfg, finnhubKey).catch(() => null);
    }
    if (!data) {
      data = await fetchYahooQuote(symbol, cfg);
    }

    quoteCache.set(cacheKey, { data, expiresAt: Date.now() + QUOTE_TTL_MS });
    return data;
  } catch (err) {
    if (cached && cached.data) {
      return { ...cached.data, stale: true };
    }
    throw err;
  }
}

async function searchTickers(query) {
  const q = String(query || '').trim();
  if (!q) return [];

  const twelveDataKey = process.env.TWELVE_DATA_API_KEY;
  if (twelveDataKey) {
    try {
      const tdUrl = `https://api.twelvedata.com/symbol_search?symbol=${encodeURIComponent(
        q
      )}&outputsize=8&apikey=${encodeURIComponent(twelveDataKey)}`;
      const payload = await fetchJson(tdUrl);
      const rows = Array.isArray(payload?.data) ? payload.data : [];
      const filtered = rows
        .filter((item) => item.symbol && /stock|etf/i.test(item.instrument_type || ''))
        .slice(0, 6)
        .map((item) => ({
          symbol: item.symbol,
          name: item.instrument_name || item.symbol,
          exchange: item.exchange || item.country || '',
          type: item.instrument_type || 'EQUITY',
        }));
      if (filtered.length > 0) return filtered;
    } catch (_) {
      // Fall back to next provider.
    }
  }

  const finnhubKey = process.env.FINNHUB_API_KEY;
  if (finnhubKey) {
    try {
      const fhUrl = `https://finnhub.io/api/v1/search?q=${encodeURIComponent(
        q
      )}&token=${encodeURIComponent(finnhubKey)}`;
      const payload = await fetchJson(fhUrl);
      const rows = Array.isArray(payload?.result) ? payload.result : [];
      const filtered = rows
        .filter((item) => item.symbol && /stock|etp|adr/i.test(item.type || ''))
        .slice(0, 6)
        .map((item) => ({
          symbol: item.symbol,
          name: item.description || item.symbol,
          exchange: 'US',
          type: item.type || 'EQUITY',
        }));
      if (filtered.length > 0) return filtered;
    } catch (_) {
      // Fall back to Yahoo.
    }
  }

  const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
    q
  )}&quotesCount=6&newsCount=0`;
  const payload = await fetchJson(url);
  const quotes = Array.isArray(payload?.quotes) ? payload.quotes : [];
  return quotes
    .filter((item) => item.symbol && (item.quoteType === 'EQUITY' || item.quoteType === 'ETF'))
    .slice(0, 6)
    .map((item) => ({
      symbol: item.symbol,
      name: item.shortname || item.longname || item.symbol,
      exchange: item.exchDisp || item.exchange || '',
      type: item.quoteType,
    }));
}

async function getLiveFxRates() {
  if (fxCache.data && fxCache.expiresAt > Date.now()) {
    return fxCache.data;
  }

  const rates = { USD: 1 };
  let source = 'frankfurter';

  try {
    const url = `https://api.frankfurter.dev/v1/latest?base=USD&symbols=${SUPPORTED_FX_CODES.join(
      ','
    )}`;
    const payload = await fetchJson(url);
    if (payload && payload.rates) {
      for (const code of SUPPORTED_FX_CODES) {
        const val = Number(payload.rates[code]);
        if (Number.isFinite(val) && val > 0) {
          rates[code] = val;
        }
      }
    }
  } catch (_) {
    source = 'yahoo';
  }

  const missingCodes = SUPPORTED_FX_CODES.filter((code) => !rates[code]);
  if (missingCodes.length > 0) {
    source = missingCodes.length === SUPPORTED_FX_CODES.length ? 'yahoo' : 'frankfurter+yahoo';
    await Promise.all(
      missingCodes.map(async (code) => {
        try {
          const quote = await fetchYahooQuote(`${code}=X`, RANGE_CONFIG['1d']);
          if (typeof quote.price === 'number' && quote.price > 0) {
            rates[code] = quote.price;
          }
        } catch (_) {
          // Keep partial rates if one pair fails.
        }
      })
    );
  }

  const payload = { rates, source, fetchedAt: new Date().toISOString() };
  fxCache = { data: payload, expiresAt: Date.now() + FX_TTL_MS };
  return payload;
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function sendJson(res, statusCode, data, cacheControl = 'no-store') {
  res.writeHead(statusCode, {
    ...CORS_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': cacheControl,
  });
  res.end(JSON.stringify(data));
}

function serveStatic(res, pathname) {
  const target = pathname === '/' ? '/index.html' : pathname;
  if (!STATIC_FILES.has(target)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }

  const filePath = path.join(ROOT_DIR, target.slice(1));
  const ext = path.extname(filePath);
  const cacheControl =
    target === '/sw.js' || target === '/index.html'
      ? 'no-cache'
      : 'public, max-age=3600';

  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Failed to read file');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': cacheControl,
    });
    res.end(content);
  });
}

async function handleRequest(req, res) {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS_HEADERS);
    res.end();
    return;
  }

  const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const { pathname, searchParams } = reqUrl;

  try {
    if (pathname === '/api/health') {
      const providers = [];
      if (process.env.TWELVE_DATA_API_KEY) providers.push('twelvedata');
      if (process.env.FINNHUB_API_KEY) providers.push('finnhub');
      providers.push('yahoo');
      sendJson(res, 200, {
        ok: true,
        providers,
        fx: 'frankfurter+yahoo',
        time: new Date().toISOString(),
      });
      return;
    }

    if (pathname === '/api/quote') {
      const symbol = searchParams.get('symbol');
      const range = searchParams.get('range') || '1d';
      const quote = await getLiveQuote(symbol, range);
      sendJson(res, 200, quote, 'public, s-maxage=30, stale-while-revalidate=120');
      return;
    }

    if (pathname === '/api/quotes') {
      const symbols = String(searchParams.get('symbols') || '')
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      const range = searchParams.get('range') || '1d';
      const unique = [...new Set(symbols)].slice(0, 40);
      const quotes = {};
      const errors = {};
      await Promise.all(
        unique.map(async (sym) => {
          try {
            quotes[sym] = await getLiveQuote(sym, range);
          } catch (err) {
            errors[sym] = err.message;
          }
        })
      );
      sendJson(
        res,
        200,
        { quotes, errors, fetchedAt: new Date().toISOString() },
        'public, s-maxage=30, stale-while-revalidate=120'
      );
      return;
    }

    if (pathname === '/api/search') {
      const results = await searchTickers(searchParams.get('q'));
      sendJson(res, 200, { results }, 'public, s-maxage=300, stale-while-revalidate=600');
      return;
    }

    if (pathname === '/api/fx') {
      const fx = await getLiveFxRates();
      sendJson(res, 200, fx, 'public, s-maxage=900, stale-while-revalidate=1800');
      return;
    }

    serveStatic(res, pathname);
  } catch (err) {
    sendJson(res, 502, { error: err.message || 'Upstream request failed' });
  }
}

function createServer() {
  return http.createServer(handleRequest);
}

if (require.main === module) {
  const server = createServer();
  server.listen(PORT, HOST, () => {
    console.log(`Stock Wishlist running at http://${HOST}:${PORT}`);
  });
}

module.exports = {
  createServer,
  handleRequest,
  getLiveQuote,
  searchTickers,
  getLiveFxRates,
};
