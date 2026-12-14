# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
node server.js                                        # serves http://127.0.0.1:3456 (override with PORT / HOST)
node --test app.test.js server.test.js                # all tests
node --test --test-name-pattern="partial buy" app.test.js   # one test
```

Node 18+; zero dependencies, no build step, no `package.json`, no lint config.

## Architecture

Three runtime pieces with a strict split:

- `calculations.js` — UMD module: `require()`d by the tests, exposed as `window.StockWishlistCalc` in the browser. Pure immutable state transforms plus all money/FX/sort math. No DOM. This is what the tests exercise.
- `app.js` — browser IIFE holding all DOM work. Loaded after `calculations.js` and after the markup in `index.html`.
- `server.js` — static file server plus a proxy to unofficial Yahoo Finance endpoints.

### State has two shapes

- **Scoped (v1)**: `{ displayCurrency, fxRatesFromUsd, items: [...] }`. Every item-level function (`addStock`, `updateStock`, `markAsBought`, `moveBackToWishlist`, `removeStock`, `computeSummary`, `sortItems`, `computeBudgetMatches`, …) takes and returns this shape.
- **Multi (v2, what `app.js` persists)**: `{ version: 2, displayCurrency, fxRatesFromUsd, wishlists: [{ id, name, description, items }] }`.

The bridge is `Calc.updateWishlist(multiState, wishlistId, fn)`: it builds a scoped state from one wishlist, runs `fn`, and writes the resulting `items` back. New item operations belong at the scoped level and are called through `updateWishlist`; never mutate `state` in place.

Persistence is `localStorage` key `stock-wishlist.v2`, with a `stock-wishlist.v1` (scoped shape) migrated on load by `migrateToMultiWishlistState`. Export/import JSON goes through `parseImportedState`, which accepts either shape.

### Money and FX

- Each item keeps its native `price` and `currency`; `fxRatesFromUsd` maps currency code → units per 1 USD, and `convertAmount` is `amount / fromRate * toRate`. Totals are always computed on the fly in the display currency, never stored converted.
- Live FX from `/api/fx` is merged into `state.fxRatesFromUsd`; `DEFAULT_FX_RATES_FROM_USD` is the offline fallback. Adding a currency means touching `CURRENCIES` and `DEFAULT_FX_RATES_FROM_USD` in `calculations.js` and the `targetCurrencies` list in `getLiveFxRates` (`server.js`).
- A partial buy (`markAsBought` with `quantity` less than the target) leaves the wishlist item with the remaining quantity and prepends a separate completed item with a fresh id and the bought price. A full buy flips `status` on the same item.

### Rendering in app.js

- `els` is a flat map of every `getElementById` lookup, resolved once at load. New UI needs an entry there and a matching element in `index.html`.
- `render()` chooses home (`renderHome`, all wishlists) or detail (`renderDetail` → `renderDetailSummary` + `renderDetailLists`) based on `selectedWishlistId`. The detail screen toggles between wishlist and completed with `activeView` (`setActiveView` → `syncViewTabs` + `renderViewVisibility`).
- `setState(next)` = assign, `saveState()`, `render()`.
- All editing happens in native `<dialog class="sheet">` elements (add stock, stock detail, partial buy, create / rename wishlist), styled as bottom sheets on phones. Stock rows are buttons that open the stock sheet; there are no inline row inputs. The stock sheet writes edits back with `commitStockEdits()`, which runs on Save and again on the dialog's `close` event, so Escape or a backdrop tap never loses changes.
- `styles.css` is token-driven (`--accent`, `--surface`, … on `:root`, overridden in `[data-theme='light']`); the phone layout (tab bar with a centre add button, bottom sheets) is under `@media (max-width: 640px)`.
- User-provided strings go in through `textContent` or `escapeHtml`.

### Server

- Serves only the allowlist in `STATIC_FILES`; any other path is 404. API routes: `/api/health`, `/api/quote`, `/api/quotes` (comma-separated symbols, capped at 40), `/api/search`, `/api/fx`. Upstream failures surface as a 502 JSON `{ error }`.
- In-memory caches: quotes 30 s, FX 15 min.
- `handleRequest` is exported so tests drive routes with fake `req`/`res` objects rather than opening a socket.
- The frontend calls the API only when served over http(s) (`isServerMode()`); opened from `file://` it falls back to manual prices and default FX rates, and the 60 s auto-refresh is disabled.
