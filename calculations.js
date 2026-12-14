(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.StockWishlistCalc = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const CURRENCIES = {
    USD: { code: 'USD', symbol: '$', name: 'US Dollar', decimals: 2 },
    EUR: { code: 'EUR', symbol: '€', name: 'Euro', decimals: 2 },
    GBP: { code: 'GBP', symbol: '£', name: 'British Pound', decimals: 2 },
    INR: { code: 'INR', symbol: '₹', name: 'Indian Rupee', decimals: 2 },
    JPY: { code: 'JPY', symbol: '¥', name: 'Japanese Yen', decimals: 0 },
    CAD: { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar', decimals: 2 },
    AUD: { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', decimals: 2 },
    CHF: { code: 'CHF', symbol: 'CHF', name: 'Swiss Franc', decimals: 2 },
  };

  // Approximate reference rates relative to 1 USD (used only when stock currency != display currency).
  const DEFAULT_FX_RATES_FROM_USD = {
    USD: 1,
    EUR: 0.92,
    GBP: 0.79,
    INR: 85.0,
    JPY: 152.0,
    CAD: 1.4,
    AUD: 1.54,
    CHF: 0.88,
  };

  function generateId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return 'stk_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function createInitialState(displayCurrency = 'USD') {
    const currency = CURRENCIES[displayCurrency] ? displayCurrency : 'USD';
    return {
      displayCurrency: currency,
      fxRatesFromUsd: { ...DEFAULT_FX_RATES_FROM_USD },
      items: [],
    };
  }

  function toPositiveNumber(value, fallback = 0) {
    const num = Number(value);
    if (!Number.isFinite(num) || num < 0) return fallback;
    return num;
  }

  function convertAmount(amount, fromCurrency, toCurrency, fxRatesFromUsd = DEFAULT_FX_RATES_FROM_USD) {
    const safeAmount = Number(amount);
    if (!Number.isFinite(safeAmount)) return 0;
    if (!fromCurrency || !toCurrency || fromCurrency === toCurrency) {
      return safeAmount;
    }
    const fromRate = fxRatesFromUsd[fromCurrency];
    const toRate = fxRatesFromUsd[toCurrency];
    if (!fromRate || !toRate) return safeAmount;
    return (safeAmount / fromRate) * toRate;
  }

  function formatMoney(amount, currencyCode = 'USD') {
    const meta = CURRENCIES[currencyCode] || CURRENCIES.USD;
    const safeAmount = Number.isFinite(Number(amount)) ? Number(amount) : 0;
    try {
      return new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency: meta.code,
        minimumFractionDigits: meta.decimals,
        maximumFractionDigits: meta.decimals,
      }).format(safeAmount);
    } catch (_) {
      return `${meta.symbol}${safeAmount.toFixed(meta.decimals)}`;
    }
  }

  function formatQuantity(qty) {
    const safeQty = toPositiveNumber(qty, 0);
    return Number.isInteger(safeQty)
      ? String(safeQty)
      : Number(safeQty.toFixed(6)).toString();
  }

  function addStock(state, input) {
    const symbol = String(input.symbol || '').trim().toUpperCase();
    if (!symbol) {
      throw new Error('Stock ticker or symbol is required.');
    }
    const name = String(input.name || '').trim();
    const quantity = toPositiveNumber(input.quantity, 0);
    if (quantity <= 0) {
      throw new Error('Quantity must be greater than 0.');
    }
    const price = toPositiveNumber(input.price, 0);
    const currency = CURRENCIES[input.currency] ? input.currency : state.displayCurrency;
    const rawTarget = Number(input.targetPrice);
    const targetPrice = Number.isFinite(rawTarget) && rawTarget > 0 ? rawTarget : null;
    const targetCurrency = targetPrice
      ? CURRENCIES[input.targetCurrency]
        ? input.targetCurrency
        : state.displayCurrency
      : null;
    const rawPrevClose = Number(input.previousClose);
    const previousClose = Number.isFinite(rawPrevClose) && rawPrevClose > 0 ? rawPrevClose : null;
    const sparkline = Array.isArray(input.sparkline)
      ? input.sparkline.filter((n) => typeof n === 'number' && Number.isFinite(n))
      : [];
    const note = String(input.note || '').trim();

    const existingActive = state.items.find(
      (i) => i.status === 'wishlist' && i.symbol === symbol
    );
    if (existingActive) {
      const mergedQty = Number((existingActive.quantity + quantity).toFixed(6));
      return {
        ...state,
        items: state.items.map((i) =>
          i.id === existingActive.id
            ? {
                ...i,
                name: name || i.name,
                quantity: mergedQty,
                price: price > 0 ? price : i.price,
                currency: price > 0 ? currency : i.currency,
                previousClose: previousClose ?? i.previousClose,
                sparkline: sparkline.length > 0 ? sparkline : i.sparkline,
                note: note || i.note,
              }
            : i
        ),
      };
    }

    const item = {
      id: input.id || generateId(),
      symbol,
      name,
      quantity,
      price,
      currency,
      targetPrice,
      targetCurrency,
      previousClose,
      sparkline,
      note,
      status: 'wishlist',
      createdAt: input.createdAt || new Date().toISOString(),
      boughtAt: null,
    };

    return {
      ...state,
      items: [item, ...state.items],
    };
  }

  function updateStock(state, id, patch) {
    return {
      ...state,
      items: state.items.map((item) => {
        if (item.id !== id) return item;
        const nextQuantity =
          patch.quantity !== undefined ? toPositiveNumber(patch.quantity, item.quantity) : item.quantity;
        const nextPrice =
          patch.price !== undefined ? toPositiveNumber(patch.price, item.price) : item.price;
        const nextCurrency =
          patch.currency && CURRENCIES[patch.currency] ? patch.currency : item.currency;
        let nextTargetPrice = item.targetPrice ?? null;
        let nextTargetCurrency = item.targetCurrency ?? null;
        if (patch.targetPrice !== undefined) {
          if (patch.targetPrice === null || patch.targetPrice === '') {
            nextTargetPrice = null;
            nextTargetCurrency = null;
          } else {
            const parsedTarget = Number(patch.targetPrice);
            if (Number.isFinite(parsedTarget) && parsedTarget > 0) {
              nextTargetPrice = parsedTarget;
              nextTargetCurrency =
                patch.targetCurrency && CURRENCIES[patch.targetCurrency]
                  ? patch.targetCurrency
                  : item.targetCurrency || item.currency;
            }
          }
        }
        const nextPreviousClose =
          patch.previousClose !== undefined
            ? Number.isFinite(Number(patch.previousClose)) && Number(patch.previousClose) > 0
              ? Number(patch.previousClose)
              : null
            : item.previousClose ?? null;
        return {
          ...item,
          symbol: patch.symbol !== undefined ? String(patch.symbol).trim().toUpperCase() || item.symbol : item.symbol,
          name: patch.name !== undefined ? String(patch.name).trim() : item.name,
          quantity: nextQuantity > 0 ? nextQuantity : item.quantity,
          price: nextPrice,
          currency: nextCurrency,
          targetPrice: nextTargetPrice,
          targetCurrency: nextTargetCurrency,
          previousClose: nextPreviousClose,
          note: patch.note !== undefined ? String(patch.note).trim() : item.note,
        };
      }),
    };
  }

  function markAsBought(state, id, options = {}) {
    const target = state.items.find((item) => item.id === id);
    if (!target || target.status === 'completed') {
      return state;
    }

    const boughtAt = options.boughtAt || new Date().toISOString();
    const boughtPrice =
      options.boughtPrice !== undefined ? toPositiveNumber(options.boughtPrice, target.price) : target.price;
    const boughtCurrency =
      options.boughtCurrency && CURRENCIES[options.boughtCurrency]
        ? options.boughtCurrency
        : target.currency;

    const requestedQty =
      options.quantity !== undefined ? toPositiveNumber(options.quantity, target.quantity) : target.quantity;

    if (requestedQty <= 0) {
      return state;
    }

    // Full purchase: move the item directly into completed.
    if (requestedQty >= target.quantity) {
      return {
        ...state,
        items: state.items.map((item) =>
          item.id === id
            ? {
                ...item,
                price: boughtPrice,
                currency: boughtCurrency,
                status: 'completed',
                boughtAt,
              }
            : item
        ),
      };
    }

    // Partial purchase: reduce remaining wishlist quantity and log a completed entry.
    const remainingQty = Number((target.quantity - requestedQty).toFixed(6));
    const completedItem = {
      ...target,
      id: generateId(),
      quantity: requestedQty,
      price: boughtPrice,
      currency: boughtCurrency,
      status: 'completed',
      boughtAt,
    };

    return {
      ...state,
      items: [
        completedItem,
        ...state.items.map((item) =>
          item.id === id ? { ...item, quantity: remainingQty } : item
        ),
      ],
    };
  }

  function moveBackToWishlist(state, id) {
    const target = state.items.find((item) => item.id === id);
    if (!target || target.status !== 'completed') {
      return state;
    }

    const existingActive = state.items.find(
      (item) => item.status === 'wishlist' && item.symbol === target.symbol && item.id !== id
    );
    if (existingActive) {
      const mergedQty = Number((existingActive.quantity + toPositiveNumber(target.quantity, 0)).toFixed(6));
      return {
        ...state,
        items: state.items
          .filter((item) => item.id !== id)
          .map((item) =>
            item.id === existingActive.id
              ? {
                  ...item,
                  quantity: mergedQty,
                }
              : item
          ),
      };
    }

    return {
      ...state,
      items: state.items.map((item) =>
        item.id === id
          ? {
              ...item,
              status: 'wishlist',
              boughtAt: null,
            }
          : item
      ),
    };
  }

  function removeStock(state, id) {
    return {
      ...state,
      items: state.items.filter((item) => item.id !== id),
    };
  }

  function setDisplayCurrency(state, currencyCode) {
    if (!CURRENCIES[currencyCode]) return state;
    return {
      ...state,
      displayCurrency: currencyCode,
    };
  }

  function computeItemDisplayTotal(item, displayCurrency, fxRatesFromUsd) {
    const nativeTotal = toPositiveNumber(item.quantity, 0) * toPositiveNumber(item.price, 0);
    return convertAmount(nativeTotal, item.currency, displayCurrency, fxRatesFromUsd);
  }

  function computeSummary(state) {
    const fxRates = state.fxRatesFromUsd || DEFAULT_FX_RATES_FROM_USD;
    const wishlistItems = state.items.filter((item) => item.status === 'wishlist');
    const completedItems = state.items.filter((item) => item.status === 'completed');

    let wishlistTotal = 0;
    let totalWishlistShares = 0;
    for (const item of wishlistItems) {
      wishlistTotal += computeItemDisplayTotal(item, state.displayCurrency, fxRates);
      totalWishlistShares += toPositiveNumber(item.quantity, 0);
    }

    let completedTotal = 0;
    let totalCompletedShares = 0;
    for (const item of completedItems) {
      completedTotal += computeItemDisplayTotal(item, state.displayCurrency, fxRates);
      totalCompletedShares += toPositiveNumber(item.quantity, 0);
    }

    const grandTotal = wishlistTotal + completedTotal;
    const completionPercentByValue = grandTotal > 0 ? (completedTotal / grandTotal) * 100 : 0;
    const totalItems = wishlistItems.length + completedItems.length;
    const completionPercentByCount = totalItems > 0 ? (completedItems.length / totalItems) * 100 : 0;

    return {
      displayCurrency: state.displayCurrency,
      wishlistCount: wishlistItems.length,
      completedCount: completedItems.length,
      totalWishlistShares,
      totalCompletedShares,
      wishlistTotal,
      completedTotal,
      grandTotal,
      completionPercentByValue,
      completionPercentByCount,
    };
  }

  function computeDayChangePercent(item) {
    const price = Number(item.price);
    const prev = Number(item.previousClose);
    if (!Number.isFinite(price) || !Number.isFinite(prev) || prev <= 0) {
      return null;
    }
    return ((price - prev) / prev) * 100;
  }

  function computeTargetStatus(item, displayCurrency, fxRatesFromUsd = DEFAULT_FX_RATES_FROM_USD) {
    const rawTarget = Number(item.targetPrice);
    if (!Number.isFinite(rawTarget) || rawTarget <= 0) {
      return null;
    }
    const targetInDisplay = convertAmount(
      rawTarget,
      item.targetCurrency || item.currency,
      displayCurrency,
      fxRatesFromUsd
    );
    const currentInDisplay = convertAmount(
      toPositiveNumber(item.price, 0),
      item.currency,
      displayCurrency,
      fxRatesFromUsd
    );
    if (targetInDisplay <= 0) return null;
    const diffPct = ((currentInDisplay - targetInDisplay) / targetInDisplay) * 100;
    return {
      targetInDisplay,
      currentInDisplay,
      isHit: currentInDisplay <= targetInDisplay,
      diffPct,
    };
  }

  function sortItems(items, sortBy, displayCurrency, fxRatesFromUsd = DEFAULT_FX_RATES_FROM_USD) {
    const list = [...items];
    switch (sortBy) {
      case 'cost-desc':
        return list.sort(
          (a, b) =>
            computeItemDisplayTotal(b, displayCurrency, fxRatesFromUsd) -
            computeItemDisplayTotal(a, displayCurrency, fxRatesFromUsd)
        );
      case 'cost-asc':
        return list.sort(
          (a, b) =>
            computeItemDisplayTotal(a, displayCurrency, fxRatesFromUsd) -
            computeItemDisplayTotal(b, displayCurrency, fxRatesFromUsd)
        );
      case 'symbol-asc':
        return list.sort((a, b) => a.symbol.localeCompare(b.symbol));
      case 'target-closest':
        return list.sort((a, b) => {
          const ta = computeTargetStatus(a, displayCurrency, fxRatesFromUsd);
          const tb = computeTargetStatus(b, displayCurrency, fxRatesFromUsd);
          if (!ta && !tb) return 0;
          if (!ta) return 1;
          if (!tb) return -1;
          return ta.diffPct - tb.diffPct;
        });
      case 'newest':
      default:
        return list;
    }
  }

  function computeBudgetMatches(wishlistItems, availableCash, displayCurrency, fxRatesFromUsd = DEFAULT_FX_RATES_FROM_USD) {
    const budget = Number(availableCash);
    if (!Number.isFinite(budget) || budget <= 0) {
      return null;
    }
    const priced = wishlistItems.map((item) => ({
      item,
      cost: computeItemDisplayTotal(item, displayCurrency, fxRatesFromUsd),
    }));

    const affordableIds = new Set(
      priced.filter((entry) => entry.cost <= budget).map((entry) => entry.item.id)
    );

    // Greedy pack (cheapest first) to estimate max full wishlist stocks purchasable together.
    const sortedByCost = [...priced].sort((a, b) => a.cost - b.cost);
    let remaining = budget;
    let maxComboCount = 0;
    for (const entry of sortedByCost) {
      if (entry.cost <= remaining) {
        remaining -= entry.cost;
        maxComboCount += 1;
      }
    }

    return {
      budget,
      affordableIds,
      singleAffordableCount: affordableIds.size,
      maxComboCount,
      remainingAfterCombo: remaining,
    };
  }

  function normalizeItem(item, fallbackCurrency = 'USD') {
    const currency = CURRENCIES[item.currency] ? item.currency : fallbackCurrency;
    const rawTarget = Number(item.targetPrice);
    const targetPrice = Number.isFinite(rawTarget) && rawTarget > 0 ? rawTarget : null;
    const rawPrevClose = Number(item.previousClose);
    const previousClose = Number.isFinite(rawPrevClose) && rawPrevClose > 0 ? rawPrevClose : null;
    const sparkline = Array.isArray(item.sparkline)
      ? item.sparkline.filter((n) => typeof n === 'number' && Number.isFinite(n))
      : [];
    return {
      id: item.id || generateId(),
      symbol: String(item.symbol || '').trim().toUpperCase(),
      name: String(item.name || '').trim(),
      quantity: toPositiveNumber(item.quantity, 1),
      price: toPositiveNumber(item.price, 0),
      currency,
      targetPrice,
      targetCurrency: targetPrice
        ? item.targetCurrency && CURRENCIES[item.targetCurrency]
          ? item.targetCurrency
          : currency
        : null,
      previousClose,
      sparkline,
      note: String(item.note || '').trim(),
      status: item.status === 'completed' ? 'completed' : 'wishlist',
      createdAt: item.createdAt || new Date().toISOString(),
      boughtAt: item.status === 'completed' ? item.boughtAt || new Date().toISOString() : null,
    };
  }

  function normalizeTargetDate(raw) {
    const str = String(raw || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return null;
    const [y, m, d] = str.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
      return null;
    }
    return str;
  }

  function createMultiWishlistState(displayCurrency = 'USD') {
    const currency = CURRENCIES[displayCurrency] ? displayCurrency : 'USD';
    return {
      version: 2,
      displayCurrency: currency,
      fxRatesFromUsd: { ...DEFAULT_FX_RATES_FROM_USD },
      wishlists: [],
    };
  }

  function migrateToMultiWishlistState(raw) {
    if (!raw || typeof raw !== 'object') {
      return createMultiWishlistState('USD');
    }
    const base = createMultiWishlistState(raw.displayCurrency || 'USD');
    const fxRatesFromUsd = {
      ...DEFAULT_FX_RATES_FROM_USD,
      ...(raw.fxRatesFromUsd || {}),
    };

    if (Array.isArray(raw.wishlists)) {
      const wishlists = raw.wishlists
        .filter((wl) => wl && typeof wl.name === 'string')
        .map((wl) => ({
          id: wl.id || generateId(),
          name: String(wl.name).trim() || 'Untitled Wishlist',
          description: String(wl.description || '').trim(),
          targetDate: normalizeTargetDate(wl.targetDate),
          createdAt: wl.createdAt || new Date().toISOString(),
          items: Array.isArray(wl.items)
            ? wl.items
                .filter((i) => i && typeof i.symbol === 'string' && Number(i.quantity) > 0)
                .map((i) => normalizeItem(i, base.displayCurrency))
            : [],
        }));
      return { ...base, fxRatesFromUsd, wishlists };
    }

    if (Array.isArray(raw.items)) {
      const items = raw.items
        .filter((i) => i && typeof i.symbol === 'string' && Number(i.quantity) > 0)
        .map((i) => normalizeItem(i, base.displayCurrency));
      return {
        ...base,
        fxRatesFromUsd,
        wishlists: items.length
          ? [
              {
                id: generateId(),
                name: 'My Wishlist',
                description: 'Migrated wishlist',
                createdAt: new Date().toISOString(),
                items,
              },
            ]
          : [],
      };
    }

    return { ...base, fxRatesFromUsd };
  }

  function createWishlist(multiState, input) {
    const name = String(input?.name || '').trim();
    if (!name) {
      throw new Error('Wishlist name is required.');
    }
    const wishlist = {
      id: input.id || generateId(),
      name,
      description: String(input.description || '').trim(),
      targetDate: normalizeTargetDate(input.targetDate),
      createdAt: input.createdAt || new Date().toISOString(),
      items: Array.isArray(input.items)
        ? input.items.map((i) => normalizeItem(i, multiState.displayCurrency))
        : [],
    };
    return {
      ...multiState,
      wishlists: [wishlist, ...multiState.wishlists],
    };
  }

  function renameWishlist(multiState, wishlistId, patch) {
    return {
      ...multiState,
      wishlists: multiState.wishlists.map((wl) => {
        if (wl.id !== wishlistId) return wl;
        const nextName = patch.name !== undefined ? String(patch.name).trim() || wl.name : wl.name;
        const nextDesc =
          patch.description !== undefined ? String(patch.description).trim() : wl.description;
        const nextTargetDate =
          patch.targetDate !== undefined
            ? normalizeTargetDate(patch.targetDate)
            : wl.targetDate ?? null;
        return { ...wl, name: nextName, description: nextDesc, targetDate: nextTargetDate };
      }),
    };
  }

  function computeWishlistCountdown(wishlist, nowDate = new Date()) {
    const targetDate = normalizeTargetDate(wishlist?.targetDate);
    if (!targetDate) return null;

    const [y, m, d] = targetDate.split('-').map(Number);
    const targetLocal = new Date(y, m - 1, d);
    const todayLocal = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
    const daysLeft = Math.round((targetLocal.getTime() - todayLocal.getTime()) / 86_400_000);
    const formattedDate = new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(targetLocal);

    const items = wishlist?.items || [];
    const hasActive = items.some((i) => i.status === 'wishlist');
    const hasCompleted = items.some((i) => i.status === 'completed');
    const isCompleted = !hasActive && hasCompleted;

    if (isCompleted) {
      return {
        targetDate,
        formattedDate,
        daysLeft,
        tone: 'done',
        label: daysLeft >= 0 ? 'Target met ✓' : `Target ${formattedDate}`,
      };
    }

    let tone = 'normal';
    let label = `${daysLeft} days left`;
    if (daysLeft === 0) {
      tone = 'soon';
      label = 'Due today';
    } else if (daysLeft === 1) {
      tone = 'soon';
      label = '1 day left';
    } else if (daysLeft > 1 && daysLeft <= 7) {
      tone = 'soon';
    } else if (daysLeft === -1) {
      tone = 'overdue';
      label = '1 day overdue';
    } else if (daysLeft < -1) {
      tone = 'overdue';
      label = `${Math.abs(daysLeft)} days overdue`;
    }

    return {
      targetDate,
      formattedDate,
      daysLeft,
      tone,
      label,
    };
  }

  function deleteWishlist(multiState, wishlistId) {
    return {
      ...multiState,
      wishlists: multiState.wishlists.filter((wl) => wl.id !== wishlistId),
    };
  }

  function duplicateWishlist(multiState, wishlistId) {
    const source = multiState.wishlists.find((wl) => wl.id === wishlistId);
    if (!source) return multiState;
    const copy = {
      ...source,
      id: generateId(),
      name: `${source.name} Copy`,
      createdAt: new Date().toISOString(),
      items: (source.items || []).map((item) => ({
        ...item,
        id: generateId(),
      })),
    };
    const idx = multiState.wishlists.findIndex((wl) => wl.id === wishlistId);
    const next = [...multiState.wishlists];
    next.splice(idx + 1, 0, copy);
    return {
      ...multiState,
      wishlists: next,
    };
  }

  function escapeCsvCell(value) {
    const str = String(value ?? '');
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function exportAllWishlistsCsv(multiState) {
    const c = multiState.displayCurrency || 'USD';
    const fx = multiState.fxRatesFromUsd || DEFAULT_FX_RATES_FROM_USD;
    const header = [
      'Wishlist',
      'Status',
      'Symbol',
      'Name',
      'Quantity',
      `Unit Price (${c})`,
      `Total (${c})`,
      'Bought At',
    ];
    const rows = [header.map(escapeCsvCell).join(',')];
    for (const wl of multiState.wishlists || []) {
      for (const item of wl.items || []) {
        const unitDisplay = convertAmount(item.price, item.currency, c, fx);
        const totalDisplay = computeItemDisplayTotal(item, c, fx);
        rows.push(
          [
            wl.name,
            item.status,
            item.symbol,
            item.name || '',
            formatQuantity(item.quantity),
            unitDisplay.toFixed(CURRENCIES[c]?.decimals ?? 2),
            totalDisplay.toFixed(CURRENCIES[c]?.decimals ?? 2),
            item.boughtAt || '',
          ]
            .map(escapeCsvCell)
            .join(',')
        );
      }
    }
    return rows.join('\n');
  }

  function updateWishlist(multiState, wishlistId, updaterFn) {
    return {
      ...multiState,
      wishlists: multiState.wishlists.map((wl) => {
        if (wl.id !== wishlistId) return wl;
        const scopedState = {
          displayCurrency: multiState.displayCurrency,
          fxRatesFromUsd: multiState.fxRatesFromUsd,
          items: wl.items,
        };
        const updatedScoped = updaterFn(scopedState);
        return {
          ...wl,
          items: updatedScoped.items,
        };
      }),
    };
  }

  function computeWishlistSummary(wishlist, displayCurrency, fxRatesFromUsd) {
    return computeSummary({
      displayCurrency,
      fxRatesFromUsd,
      items: wishlist?.items || [],
    });
  }

  function computeAllWishlistsSummary(multiState) {
    const allItems = multiState.wishlists.flatMap((wl) => wl.items || []);
    const base = computeSummary({
      displayCurrency: multiState.displayCurrency,
      fxRatesFromUsd: multiState.fxRatesFromUsd,
      items: allItems,
    });
    return {
      ...base,
      wishlistsCount: multiState.wishlists.length,
    };
  }

  function computeWishlistMilestone(percent) {
    const pct = Math.min(100, Math.max(0, Math.round(Number(percent) || 0)));
    if (pct >= 100) return { milestone: 100, label: '100% Complete' };
    if (pct >= 75) return { milestone: 75, label: '75% Milestone' };
    if (pct >= 50) return { milestone: 50, label: 'Halfway There' };
    if (pct >= 25) return { milestone: 25, label: '25% Milestone' };
    return { milestone: 0, label: '' };
  }

  function buildShareProgressSummary(wishlist, displayCurrency, fxRatesFromUsd, options = {}) {
    const hideAmounts = Boolean(options.hideAmounts);
    const summary = computeWishlistSummary(wishlist, displayCurrency, fxRatesFromUsd);
    const c = summary.displayCurrency;
    const pct = Math.min(100, Math.max(0, Math.round(summary.completionPercentByValue)));
    const milestone = computeWishlistMilestone(pct);
    const countdown = computeWishlistCountdown(wishlist);
    const totalCount = summary.wishlistCount + summary.completedCount;
    const tickers = [...new Set((wishlist?.items || []).map((i) => i.symbol).filter(Boolean))];
    const completedFormatted = formatMoney(summary.completedTotal, c);
    const neededFormatted = formatMoney(summary.wishlistTotal, c);
    const grandFormatted = formatMoney(summary.grandTotal, c);

    const parts = [
      `${wishlist?.name || 'Stock Wishlist'} — ${pct}% bought (${summary.completedCount}/${totalCount} stocks)`,
    ];
    if (milestone.label) parts.push(`Milestone: ${milestone.label}`);
    if (countdown) parts.push(`${countdown.label} (${countdown.formattedDate})`);
    if (!hideAmounts) {
      parts.push(`Bought ${completedFormatted} of ${grandFormatted} · Remaining ${neededFormatted}`);
    }
    if (tickers.length > 0) {
      const shown = tickers.slice(0, 8).join(', ');
      parts.push(`Tickers: ${shown}${tickers.length > 8 ? ` +${tickers.length - 8} more` : ''}`);
    }

    return {
      title: wishlist?.name || 'Stock Wishlist',
      pct,
      milestone,
      countdown,
      tickers,
      boughtCount: summary.completedCount,
      totalCount,
      completedFormatted,
      neededFormatted,
      grandFormatted,
      hideAmounts,
      text: parts.join('\n'),
    };
  }

  function parseImportedState(rawJson) {
    const parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
    if (!parsed || (!Array.isArray(parsed.wishlists) && !Array.isArray(parsed.items))) {
      throw new Error('Invalid backup file: missing wishlists or items array.');
    }
    if (Array.isArray(parsed.wishlists)) {
      return migrateToMultiWishlistState(parsed);
    }

    const base = createInitialState(parsed.displayCurrency || 'USD');
    const normalizedItems = parsed.items
      .filter((item) => item && typeof item.symbol === 'string' && Number(item.quantity) > 0)
      .map((item) => normalizeItem(item, base.displayCurrency));

    return {
      ...base,
      fxRatesFromUsd: {
        ...DEFAULT_FX_RATES_FROM_USD,
        ...(parsed.fxRatesFromUsd || {}),
      },
      items: normalizedItems,
    };
  }

  return {
    CURRENCIES,
    DEFAULT_FX_RATES_FROM_USD,
    createInitialState,
    createMultiWishlistState,
    migrateToMultiWishlistState,
    createWishlist,
    renameWishlist,
    deleteWishlist,
    duplicateWishlist,
    computeWishlistCountdown,
    computeWishlistMilestone,
    buildShareProgressSummary,
    exportAllWishlistsCsv,
    updateWishlist,
    computeWishlistSummary,
    computeAllWishlistsSummary,
    convertAmount,
    formatMoney,
    formatQuantity,
    addStock,
    updateStock,
    markAsBought,
    moveBackToWishlist,
    removeStock,
    setDisplayCurrency,
    computeItemDisplayTotal,
    computeDayChangePercent,
    computeTargetStatus,
    sortItems,
    computeBudgetMatches,
    parseImportedState,
    computeSummary,
  };
});
