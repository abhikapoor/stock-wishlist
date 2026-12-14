'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Calc = require('./calculations.js');

test('addStock and computeSummary calculate total money required in chosen currency', () => {
  let state = Calc.createInitialState('USD');
  state = Calc.addStock(state, { symbol: 'aapl', quantity: 4, price: 200 });
  state = Calc.addStock(state, { symbol: 'nvda', quantity: 10, price: 120 });

  const summary = Calc.computeSummary(state);
  assert.equal(summary.displayCurrency, 'USD');
  assert.equal(summary.wishlistCount, 2);
  assert.equal(summary.completedCount, 0);
  assert.equal(summary.wishlistTotal, 2000);
  assert.equal(summary.completedTotal, 0);
});

test('markAsBought moves stock to completed and updates remaining money needed', () => {
  let state = Calc.createInitialState('USD');
  state = Calc.addStock(state, { id: 's1', symbol: 'AAPL', quantity: 5, price: 200 });
  state = Calc.addStock(state, { id: 's2', symbol: 'MSFT', quantity: 2, price: 400 });

  state = Calc.markAsBought(state, 's1');

  const summary = Calc.computeSummary(state);
  assert.equal(summary.wishlistCount, 1);
  assert.equal(summary.completedCount, 1);
  assert.equal(summary.wishlistTotal, 800);
  assert.equal(summary.completedTotal, 1000);
  assert.equal(Math.round(summary.completionPercentByValue), 56);
});

test('partial buy splits shares between wishlist and completed', () => {
  let state = Calc.createInitialState('USD');
  state = Calc.addStock(state, { id: 's1', symbol: 'NVDA', quantity: 10, price: 130 });

  state = Calc.markAsBought(state, 's1', { quantity: 4, boughtPrice: 125 });

  const wishlistItem = state.items.find((i) => i.status === 'wishlist');
  const completedItem = state.items.find((i) => i.status === 'completed');

  assert.ok(wishlistItem);
  assert.ok(completedItem);
  assert.equal(wishlistItem.quantity, 6);
  assert.equal(wishlistItem.price, 130);
  assert.equal(completedItem.quantity, 4);
  assert.equal(completedItem.price, 125);

  const summary = Calc.computeSummary(state);
  assert.equal(summary.wishlistTotal, 780);
  assert.equal(summary.completedTotal, 500);
});

test('moveBackToWishlist restores completed item to active wishlist', () => {
  let state = Calc.createInitialState('EUR');
  state = Calc.addStock(state, { id: 's1', symbol: 'SAP', quantity: 3, price: 200, currency: 'EUR' });
  state = Calc.markAsBought(state, 's1');
  assert.equal(Calc.computeSummary(state).completedCount, 1);

  state = Calc.moveBackToWishlist(state, 's1');
  const summary = Calc.computeSummary(state);
  assert.equal(summary.wishlistCount, 1);
  assert.equal(summary.completedCount, 0);
  assert.equal(summary.wishlistTotal, 600);
});

test('currency conversion converts native stock prices into selected display currency', () => {
  let state = Calc.createInitialState('USD');
  state.fxRatesFromUsd = { ...Calc.DEFAULT_FX_RATES_FROM_USD, EUR: 0.9, INR: 80 };
  state = Calc.addStock(state, { symbol: 'AAPL', quantity: 1, price: 100, currency: 'USD' });

  state = Calc.setDisplayCurrency(state, 'INR');
  assert.equal(Calc.computeSummary(state).wishlistTotal, 8000);

  state = Calc.setDisplayCurrency(state, 'EUR');
  assert.equal(Calc.computeSummary(state).wishlistTotal, 90);
});

test('target price status, day change, sorting, budget matches, and JSON import work accurately', () => {
  let state = Calc.createInitialState('USD');
  state = Calc.addStock(state, {
    id: 'a',
    symbol: 'AAPL',
    quantity: 2,
    price: 200,
    previousClose: 190,
    targetPrice: 210,
    targetCurrency: 'USD',
  });
  state = Calc.addStock(state, {
    id: 'b',
    symbol: 'NVDA',
    quantity: 10,
    price: 150,
    previousClose: 160,
    targetPrice: 120,
    targetCurrency: 'USD',
  });

  const aapl = state.items.find((i) => i.id === 'a');
  const nvda = state.items.find((i) => i.id === 'b');

  assert.equal(Math.round(Calc.computeDayChangePercent(aapl) * 100) / 100, 5.26);
  assert.equal(Calc.computeTargetStatus(aapl, 'USD').isHit, true);
  assert.equal(Calc.computeTargetStatus(nvda, 'USD').isHit, false);

  const byHighest = Calc.sortItems(state.items, 'cost-desc', 'USD');
  assert.equal(byHighest[0].symbol, 'NVDA');

  const byClosestTarget = Calc.sortItems(state.items, 'target-closest', 'USD');
  assert.equal(byClosestTarget[0].symbol, 'AAPL');

  const budget = Calc.computeBudgetMatches(state.items, 500, 'USD');
  assert.equal(budget.singleAffordableCount, 1);
  assert.equal(budget.affordableIds.has('a'), true);
  assert.equal(budget.maxComboCount, 1);
  assert.equal(budget.remainingAfterCombo, 100);

  const restored = Calc.parseImportedState(JSON.stringify(state));
  assert.equal(restored.items.length, 2);
  assert.equal(restored.items[0].symbol, state.items[0].symbol);
});

test('multi-wishlist state supports creating, renaming, updating, migrating, and aggregating totals', () => {
  let multi = Calc.createMultiWishlistState('USD');
  multi = Calc.createWishlist(multi, { id: 'w1', name: 'Tech Growth', description: 'AI & Semis' });
  multi = Calc.createWishlist(multi, { id: 'w2', name: 'Dividends' });

  multi = Calc.updateWishlist(multi, 'w1', (scoped) =>
    Calc.addStock(scoped, { id: 's1', symbol: 'NVDA', quantity: 5, price: 140 })
  );
  multi = Calc.updateWishlist(multi, 'w2', (scoped) =>
    Calc.addStock(scoped, { id: 's2', symbol: 'KO', quantity: 10, price: 60 })
  );
  multi = Calc.updateWishlist(multi, 'w2', (scoped) => Calc.markAsBought(scoped, 's2'));

  multi = Calc.renameWishlist(multi, 'w1', { name: 'AI Leaders' });
  assert.equal(multi.wishlists.find((w) => w.id === 'w1').name, 'AI Leaders');

  const allSummary = Calc.computeAllWishlistsSummary(multi);
  assert.equal(allSummary.wishlistsCount, 2);
  assert.equal(allSummary.wishlistTotal, 700);
  assert.equal(allSummary.completedTotal, 600);

  const importedV2 = Calc.parseImportedState(JSON.stringify(multi));
  assert.equal(importedV2.wishlists.length, 2);

  // Legacy v1 migration preserves existing items under "My Wishlist"
  let v1 = Calc.createInitialState('EUR');
  v1 = Calc.addStock(v1, { symbol: 'SAP', quantity: 2, price: 200, currency: 'EUR' });
  const migrated = Calc.migrateToMultiWishlistState(v1);
  assert.equal(migrated.displayCurrency, 'EUR');
  assert.equal(migrated.wishlists.length, 1);
  assert.equal(migrated.wishlists[0].items[0].symbol, 'SAP');

  multi = Calc.deleteWishlist(multi, 'w2');
  assert.equal(multi.wishlists.length, 1);
});

test('addStock merges duplicate active tickers and moveBackToWishlist merges after partial buy', () => {
  let state = Calc.createInitialState('USD');
  state = Calc.addStock(state, { id: 's1', symbol: 'AAPL', quantity: 2, price: 200 });
  state = Calc.addStock(state, { symbol: 'aapl', quantity: 3, price: 210 });

  assert.equal(state.items.length, 1);
  assert.equal(state.items[0].quantity, 5);
  assert.equal(state.items[0].price, 210);

  state = Calc.markAsBought(state, 's1', { quantity: 2, boughtPrice: 205 });
  assert.equal(state.items.length, 2);

  const completed = state.items.find((i) => i.status === 'completed');
  state = Calc.moveBackToWishlist(state, completed.id);
  assert.equal(state.items.length, 1);
  assert.equal(state.items[0].status, 'wishlist');
  assert.equal(state.items[0].quantity, 5);
});

test('duplicateWishlist clones items with distinct IDs and exportAllWishlistsCsv builds CSV', () => {
  let multi = Calc.createMultiWishlistState('EUR');
  multi = Calc.createWishlist(multi, {
    id: 'w1',
    name: 'Core, Tech',
    items: [{ id: 's1', symbol: 'MSFT', name: 'Microsoft', quantity: 2, price: 400, currency: 'EUR' }],
  });

  multi = Calc.duplicateWishlist(multi, 'w1');
  assert.equal(multi.wishlists.length, 2);
  assert.equal(multi.wishlists[1].name, 'Core, Tech Copy');
  assert.notEqual(multi.wishlists[1].id, 'w1');
  assert.notEqual(multi.wishlists[1].items[0].id, 's1');

  const csv = Calc.exportAllWishlistsCsv(multi);
  assert.match(csv, /^Wishlist,Status,Symbol,/);
  assert.match(csv, /"Core, Tech",wishlist,MSFT,Microsoft,2,400\.00,800\.00,/);
});

test('wishlist targetDate and computeWishlistCountdown compute days left, overdue, and completed status', () => {
  const refNow = new Date(2026, 11, 14); // Dec 14, 2026
  let multi = Calc.createMultiWishlistState('USD');
  multi = Calc.createWishlist(multi, {
    id: 'w1',
    name: 'Year-End Goal',
    targetDate: '2026-12-20',
    items: [{ id: 's1', symbol: 'AAPL', quantity: 1, price: 200 }],
  });

  let wl = multi.wishlists[0];
  let cd = Calc.computeWishlistCountdown(wl, refNow);
  assert.equal(cd.daysLeft, 6);
  assert.equal(cd.tone, 'soon');
  assert.equal(cd.label, '6 days left');

  multi = Calc.renameWishlist(multi, 'w1', { targetDate: '2026-12-10' });
  cd = Calc.computeWishlistCountdown(multi.wishlists[0], refNow);
  assert.equal(cd.daysLeft, -4);
  assert.equal(cd.tone, 'overdue');
  assert.equal(cd.label, '4 days overdue');

  multi = Calc.updateWishlist(multi, 'w1', (scoped) => Calc.markAsBought(scoped, 's1'));
  cd = Calc.computeWishlistCountdown(multi.wishlists[0], refNow);
  assert.equal(cd.tone, 'done');

  // Clearing targetDate removes countdown
  multi = Calc.renameWishlist(multi, 'w1', { targetDate: '' });
  assert.equal(Calc.computeWishlistCountdown(multi.wishlists[0], refNow), null);
});

test('computeWishlistMilestone and buildShareProgressSummary support milestones and privacy mode', () => {
  assert.equal(Calc.computeWishlistMilestone(10).milestone, 0);
  assert.equal(Calc.computeWishlistMilestone(25).milestone, 25);
  assert.equal(Calc.computeWishlistMilestone(60).label, 'Halfway There');
  assert.equal(Calc.computeWishlistMilestone(80).milestone, 75);
  assert.equal(Calc.computeWishlistMilestone(100).label, '100% Complete');

  let multi = Calc.createMultiWishlistState('EUR');
  multi = Calc.createWishlist(multi, {
    id: 'w1',
    name: 'AI Core',
    items: [
      { id: 's1', symbol: 'NVDA', quantity: 2, price: 100, currency: 'EUR', status: 'completed' },
      { id: 's2', symbol: 'MSFT', quantity: 1, price: 200, currency: 'EUR', status: 'wishlist' },
    ],
  });

  const publicShare = Calc.buildShareProgressSummary(multi.wishlists[0], 'EUR', multi.fxRatesFromUsd, {
    hideAmounts: false,
  });
  assert.equal(publicShare.pct, 50);
  assert.equal(publicShare.milestone.milestone, 50);
  assert.match(publicShare.text, /50% bought/);
  assert.match(publicShare.text, /Bought .*200/);

  const privateShare = Calc.buildShareProgressSummary(multi.wishlists[0], 'EUR', multi.fxRatesFromUsd, {
    hideAmounts: true,
  });
  assert.equal(privateShare.hideAmounts, true);
  assert.doesNotMatch(privateShare.text, /Bought .*200/);
  assert.match(privateShare.text, /Tickers: NVDA, MSFT/);
});
