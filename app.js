(function () {
  'use strict';

  const Calc = window.StockWishlistCalc;
  const API_BASE = String(window.STOCK_WISHLIST_API_BASE || '').replace(/\/$/, '');
  const STORAGE_KEY_V2 = 'stock-wishlist.v2';
  const STORAGE_KEY_V1 = 'stock-wishlist.v1';
  const THEME_KEY = 'stock-wishlist.theme';
  const AUTO_REFRESH_MS = 60_000;
  const RING_CIRCUMFERENCE = 219.91;
  const CARD_THEMES = [
    { c1: '#2563eb', c2: '#06b6d4', glow: 'rgba(37, 99, 235, 0.14)' },
    { c1: '#7c3aed', c2: '#ec4899', glow: 'rgba(124, 58, 237, 0.14)' },
    { c1: '#d97706', c2: '#f59e0b', glow: 'rgba(217, 119, 6, 0.14)' },
    { c1: '#0891b2', c2: '#10b981', glow: 'rgba(8, 145, 178, 0.14)' },
    { c1: '#e11d48', c2: '#f97316', glow: 'rgba(225, 29, 72, 0.14)' },
  ];
  const SVG_SUN =
    '<svg viewBox="0 0 20 20" fill="none"><circle cx="10" cy="10" r="3.6" stroke="currentColor" stroke-width="1.8"/><path d="M10 2.2V4M10 16V17.8M2.2 10H4M16 10H17.8M4.5 4.5L5.8 5.8M14.2 14.2L15.5 15.5M15.5 4.5L14.2 5.8M5.8 14.2L4.5 15.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
  const SVG_MOON =
    '<svg viewBox="0 0 20 20" fill="none"><path d="M16.2 12.6A6.8 6.8 0 0 1 7.4 3.8a7 7 0 1 0 8.8 8.8Z" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const SVG_EDIT =
    '<svg viewBox="0 0 16 16" fill="none"><path d="M11.3 2.5L13.5 4.7L5.2 13H3V10.8L11.3 2.5Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  const SVG_TRASH =
    '<svg viewBox="0 0 16 16" fill="none"><path d="M3.5 4.5H12.5M6 4.5V3H10V4.5M5 4.5L5.5 13H10.5L11 4.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const SVG_CHECK_CIRCLE =
    '<svg viewBox="0 0 16 16" fill="none"><circle cx="8" cy="8" r="6.2" stroke="currentColor" stroke-width="1.5"/><path d="M5.4 8.2L7.2 10L10.8 6.3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const SVG_COPY =
    '<svg viewBox="0 0 16 16" fill="none"><rect x="5.5" y="5.5" width="7.5" height="7.5" rx="1.5" stroke="currentColor" stroke-width="1.4"/><path d="M3 10.5V4C3 3.45 3.45 3 4 3H10.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';

  let state = loadState();
  let selectedWishlistId = null;
  let homeFilter = 'all';
  let searchQuery = '';
  let activeView = 'add';
  let activeRange = '1d';
  let sortBy = 'newest';
  let availableBudget = null;
  let tickDirectionBySymbol = new Map();
  let pendingQuoteCurrency = null;
  let pendingQuoteNativePrice = null;
  let pendingQuotePrevClose = null;
  let pendingQuoteSparkline = [];
  let pendingQuoteName = '';
  let partialTargetId = null;
  let renameTargetId = null;
  let searchTimer = null;
  let autoRefreshTimer = null;
  let deferredInstallPrompt = null;

  const els = {
    brandHomeBtn: document.getElementById('brand-home-btn'),
    displayCurrency: document.getElementById('display-currency'),
    refreshAllBtn: document.getElementById('refresh-all-btn'),
    moreMenuBtn: document.getElementById('more-menu-btn'),
    moreMenu: document.getElementById('more-menu'),
    installAppBtn: document.getElementById('install-app-btn'),
    loadSampleBtn: document.getElementById('load-sample-btn'),
    importBtn: document.getElementById('import-btn'),
    importFileInput: document.getElementById('import-file-input'),
    exportBtn: document.getElementById('export-btn'),
    exportCsvBtn: document.getElementById('export-csv-btn'),
    themeToggleBtn: document.getElementById('theme-toggle-btn'),
    themeIcon: document.getElementById('theme-icon'),
    liveStatus: document.getElementById('live-status'),
    liveStatusText: document.getElementById('live-status-text'),

    // Home
    wishlistsHome: document.getElementById('wishlists-home'),
    homeShowcase: document.getElementById('home-showcase'),
    homeToolbar: document.getElementById('home-toolbar'),
    homeSummaryNeeded: document.getElementById('home-summary-needed'),
    homeSummaryNeededMeta: document.getElementById('home-summary-needed-meta'),
    homeSummaryCompleted: document.getElementById('home-summary-completed'),
    homeSummaryCompletedMeta: document.getElementById('home-summary-completed-meta'),
    homeSummaryGrandVal: document.getElementById('home-summary-grand-val'),
    homeSummaryGrandMeta: document.getElementById('home-summary-grand-meta'),
    homeProgressPct: document.getElementById('home-progress-pct'),
    homeProgressFraction: document.getElementById('home-progress-fraction'),
    homeProgressFill: document.getElementById('home-progress-fill'),
    homeFilterTabs: document.getElementById('home-filter-tabs'),
    homeActiveCount: document.getElementById('home-active-count'),
    homeCompletedCount: document.getElementById('home-completed-count'),
    openCreateWishlistBtn: document.getElementById('open-create-wishlist-btn'),
    emptyCreateWishlistBtn: document.getElementById('empty-create-wishlist-btn'),
    homeWishlistsBadge: document.getElementById('home-wishlists-badge'),
    homeEmpty: document.getElementById('home-empty'),
    homeFilterEmpty: document.getElementById('home-filter-empty'),
    homeFilterEmptyMsg: document.getElementById('home-filter-empty-msg'),
    homeResetFilterBtn: document.getElementById('home-reset-filter-btn'),
    homeSampleBtn: document.getElementById('home-sample-btn'),
    wishlistsGrid: document.getElementById('wishlists-grid'),

    // Detail
    wishlistDetail: document.getElementById('wishlist-detail'),
    backToWishlistsBtn: document.getElementById('back-to-wishlists-btn'),
    activeWishlistName: document.getElementById('active-wishlist-name'),
    activeWishlistCountdown: document.getElementById('active-wishlist-countdown'),
    activeWishlistDesc: document.getElementById('active-wishlist-desc'),
    shareWishlistBtn: document.getElementById('share-wishlist-btn'),
    renameWishlistBtn: document.getElementById('rename-wishlist-btn'),
    detailCompletedBanner: document.getElementById('detail-completed-banner'),
    detailShowcase: document.getElementById('detail-showcase'),
    timeframePills: document.getElementById('timeframe-pills'),
    celebrationAddBtn: document.getElementById('celebration-add-btn'),
    summaryNeeded: document.getElementById('summary-needed'),
    summaryNeededMeta: document.getElementById('summary-needed-meta'),
    summaryCompleted: document.getElementById('summary-completed'),
    summaryCompletedMeta: document.getElementById('summary-completed-meta'),
    summaryGrandVal: document.getElementById('summary-grand-val'),
    summaryGrandMeta: document.getElementById('summary-grand-meta'),
    summaryProgressPct: document.getElementById('summary-progress-pct'),
    detailMilestonePill: document.getElementById('detail-milestone-pill'),
    detailProgressFraction: document.getElementById('detail-progress-fraction'),
    progressBarTrack: document.getElementById('progress-bar-track'),
    progressFill: document.getElementById('progress-fill'),
    addForm: document.getElementById('add-stock-form'),
    inputSymbol: document.getElementById('input-symbol'),
    inputQuantity: document.getElementById('input-quantity'),
    inputPrice: document.getElementById('input-price'),
    inputPricePrefix: document.getElementById('input-price-prefix'),
    tickerSuggestions: document.getElementById('ticker-suggestions'),
    quoteStatus: document.getElementById('quote-status'),
    formError: document.getElementById('form-error'),
    autoRefreshCheckbox: document.getElementById('auto-refresh-checkbox'),
    listToolbar: document.getElementById('list-toolbar'),
    budgetControl: document.getElementById('budget-control'),
    budgetInput: document.getElementById('budget-input'),
    budgetPrefix: document.getElementById('budget-prefix'),
    budgetBanner: document.getElementById('budget-banner'),
    sortSelect: document.getElementById('sort-select'),
    searchInput: document.getElementById('search-input'),
    viewTabs: document.getElementById('view-tabs'),
    tabWishlistCount: document.getElementById('tab-wishlist-count'),
    tabCompletedCount: document.getElementById('tab-completed-count'),
    addSection: document.getElementById('add-section'),
    wishlistSection: document.getElementById('wishlist-section'),
    completedSection: document.getElementById('completed-section'),
    wishlistCountBadge: document.getElementById('wishlist-count-badge'),
    wishlistSubtotal: document.getElementById('wishlist-section-subtotal'),
    wishlistEmpty: document.getElementById('wishlist-empty'),
    wishlistSearchEmpty: document.getElementById('wishlist-search-empty'),
    wishlistSearchEmptyMsg: document.getElementById('wishlist-search-empty-msg'),
    wishlistClearSearchBtn: document.getElementById('wishlist-clear-search-btn'),
    wishlistList: document.getElementById('wishlist-list'),
    emptyAddBtn: document.getElementById('empty-add-btn'),
    emptySampleBtn: document.getElementById('empty-sample-btn'),
    completedCountBadge: document.getElementById('completed-count-badge'),
    completedSubtotal: document.getElementById('completed-section-subtotal'),
    completedEmpty: document.getElementById('completed-empty'),
    completedSearchEmpty: document.getElementById('completed-search-empty'),
    completedSearchEmptyMsg: document.getElementById('completed-search-empty-msg'),
    completedClearSearchBtn: document.getElementById('completed-clear-search-btn'),
    completedList: document.getElementById('completed-list'),
    clearCompletedBtn: document.getElementById('clear-completed-btn'),
    mobileBottomNav: document.getElementById('mobile-bottom-nav'),
    mobileWishlistCount: document.getElementById('mobile-wishlist-count'),
    mobileCompletedCount: document.getElementById('mobile-completed-count'),
    toastContainer: document.getElementById('toast-container'),

    // Modals
    createDialog: document.getElementById('create-wishlist-dialog'),
    createWishlistForm: document.getElementById('create-wishlist-form'),
    newWishlistName: document.getElementById('new-wishlist-name'),
    newWishlistDesc: document.getElementById('new-wishlist-desc'),
    newWishlistTargetDate: document.getElementById('new-wishlist-target-date'),
    wishlistFormError: document.getElementById('wishlist-form-error'),
    createCancelBtn: document.getElementById('create-cancel-btn'),
    partialDialog: document.getElementById('partial-buy-dialog'),
    partialForm: document.getElementById('partial-buy-form'),
    partialTitle: document.getElementById('partial-buy-title'),
    partialSubtitle: document.getElementById('partial-buy-subtitle'),
    partialQty: document.getElementById('partial-qty'),
    partialPrice: document.getElementById('partial-price'),
    partialPricePrefix: document.getElementById('partial-price-prefix'),
    partialError: document.getElementById('partial-error'),
    partialCancelBtn: document.getElementById('partial-cancel-btn'),
    renameDialog: document.getElementById('rename-wishlist-dialog'),
    renameForm: document.getElementById('rename-wishlist-form'),
    renameNameInput: document.getElementById('rename-wishlist-name'),
    renameDescInput: document.getElementById('rename-wishlist-desc'),
    renameTargetDateInput: document.getElementById('rename-wishlist-target-date'),
    renameCancelBtn: document.getElementById('rename-cancel-btn'),
    shareDialog: document.getElementById('share-card-dialog'),
    sharePreviewMilestone: document.getElementById('share-preview-milestone'),
    sharePreviewCountdown: document.getElementById('share-preview-countdown'),
    sharePreviewTitle: document.getElementById('share-preview-title'),
    sharePreviewSubtitle: document.getElementById('share-preview-subtitle'),
    sharePreviewPct: document.getElementById('share-preview-pct'),
    sharePreviewFill: document.getElementById('share-preview-fill'),
    sharePreviewAmounts: document.getElementById('share-preview-amounts'),
    sharePreviewBought: document.getElementById('share-preview-bought'),
    sharePreviewNeeded: document.getElementById('share-preview-needed'),
    sharePreviewPlan: document.getElementById('share-preview-plan'),
    sharePreviewTickers: document.getElementById('share-preview-tickers'),
    shareCloseBtn: document.getElementById('share-close-btn'),
    shareCopyBtn: document.getElementById('share-copy-btn'),
    shareDownloadBtn: document.getElementById('share-download-btn'),
  };

  function isServerMode() {
    return window.location.protocol === 'http:' || window.location.protocol === 'https:';
  }

  function apiUrl(pathname) {
    return `${API_BASE}${pathname}`;
  }

  function loadState() {
    try {
      const rawV2 = localStorage.getItem(STORAGE_KEY_V2);
      if (rawV2) {
        return Calc.migrateToMultiWishlistState(JSON.parse(rawV2));
      }
      const rawV1 = localStorage.getItem(STORAGE_KEY_V1);
      if (rawV1) {
        return Calc.migrateToMultiWishlistState(JSON.parse(rawV1));
      }
      return Calc.createMultiWishlistState('USD');
    } catch (_) {
      return Calc.createMultiWishlistState('USD');
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(state));
    } catch (_) {
      // Ignore storage quota errors.
    }
  }

  function setState(nextState) {
    state = nextState;
    saveState();
    render();
  }

  function getActiveWishlist() {
    if (!selectedWishlistId) return null;
    return state.wishlists.find((wl) => wl.id === selectedWishlistId) || null;
  }

  const AVATAR_PALETTE = [
    ['#2563eb', '#06b6d4'],
    ['#7c3aed', '#ec4899'],
    ['#059669', '#14b8a6'],
    ['#d97706', '#ef4444'],
    ['#4f46e5', '#2563eb'],
    ['#db2777', '#e11d48'],
  ];

  function applyTheme(theme) {
    const safeTheme = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', safeTheme);
    els.themeIcon.innerHTML = safeTheme === 'dark' ? SVG_SUN : SVG_MOON;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', safeTheme === 'dark' ? '#0d1015' : '#f6f7f9');
    }
    try {
      localStorage.setItem(THEME_KEY, safeTheme);
    } catch (_) {
      // Ignore storage errors.
    }
  }

  function initTheme() {
    let saved = 'dark';
    try {
      const stored = localStorage.getItem(THEME_KEY);
      if (stored === 'dark' || stored === 'light') {
        saved = stored;
      }
    } catch (_) {
      saved = 'dark';
    }
    applyTheme(saved);
  }

  function getTickerColors(symbol) {
    const str = String(symbol || 'ST');
    let hash = 0;
    for (let i = 0; i < str.length; i += 1) {
      hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
    }
    return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
  }

  function populateCurrencySelect(selectEl, selectedCode) {
    selectEl.innerHTML = '';
    for (const meta of Object.values(Calc.CURRENCIES)) {
      const option = document.createElement('option');
      option.value = meta.code;
      option.textContent = `${meta.code} ${meta.symbol}`;
      if (meta.code === selectedCode) option.selected = true;
      selectEl.appendChild(option);
    }
  }

  function setLiveStatus(text, offline = false) {
    els.liveStatusText.textContent = text;
    els.liveStatus.classList.toggle('is-offline', offline);
  }

  function showToast(message, { type = 'info', onUndo = null } = {}) {
    const toast = document.createElement('div');
    toast.className = `toast ${type === 'success' ? 'is-success' : ''}`;

    const textSpan = document.createElement('span');
    textSpan.textContent = message;
    toast.appendChild(textSpan);

    if (typeof onUndo === 'function') {
      const undoBtn = document.createElement('button');
      undoBtn.type = 'button';
      undoBtn.className = 'toast-undo-btn';
      undoBtn.textContent = 'Undo';
      undoBtn.addEventListener('click', () => {
        onUndo();
        toast.remove();
      });
      toast.appendChild(undoBtn);
    }

    els.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 4500);
  }

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = String(text || '');
    return div.innerHTML;
  }

  function openCreateDialog() {
    els.wishlistFormError.hidden = true;
    els.createWishlistForm.reset();
    els.createDialog.showModal();
    els.newWishlistName.focus();
  }

  function init() {
    initTheme();
    populateCurrencySelect(els.displayCurrency, state.displayCurrency);

    els.displayCurrency.addEventListener('change', (e) => {
      setState(Calc.setDisplayCurrency(state, e.target.value));
    });

    els.themeToggleBtn.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme');
      applyTheme(current === 'dark' ? 'light' : 'dark');
    });

    els.brandHomeBtn.addEventListener('click', goHome);
    els.backToWishlistsBtn.addEventListener('click', goHome);

    els.moreMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = els.moreMenu.hidden;
      els.moreMenu.hidden = !willOpen;
      els.moreMenuBtn.setAttribute('aria-expanded', String(willOpen));
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.more-menu-wrap')) {
        els.moreMenu.hidden = true;
        els.moreMenuBtn.setAttribute('aria-expanded', 'false');
      }
      if (!e.target.closest('.ticker-field')) {
        els.tickerSuggestions.hidden = true;
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        els.moreMenu.hidden = true;
        els.moreMenuBtn.setAttribute('aria-expanded', 'false');
        els.tickerSuggestions.hidden = true;
      }
    });

    els.homeFilterTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('.pill-tab');
      if (!btn) return;
      homeFilter = btn.dataset.filter || 'all';
      for (const tab of els.homeFilterTabs.querySelectorAll('.pill-tab')) {
        const active = tab === btn;
        tab.classList.toggle('is-active', active);
        tab.setAttribute('aria-selected', String(active));
      }
      renderHome();
    });

    els.openCreateWishlistBtn.addEventListener('click', openCreateDialog);
    els.emptyCreateWishlistBtn.addEventListener('click', openCreateDialog);
    els.createCancelBtn.addEventListener('click', () => els.createDialog.close());
    els.createWishlistForm.addEventListener('submit', handleCreateWishlist);
    els.homeSampleBtn.addEventListener('click', handleLoadSample);

    els.celebrationAddBtn.addEventListener('click', () => setActiveView('add'));

    els.timeframePills.addEventListener('click', (e) => {
      const btn = e.target.closest('.tf-btn');
      if (!btn) return;
      activeRange = btn.dataset.range || '1d';
      for (const pill of els.timeframePills.querySelectorAll('.tf-btn')) {
        pill.classList.toggle('is-active', pill === btn);
      }
      refreshLiveMarketData({ silent: false });
    });

    els.mobileBottomNav.addEventListener('click', (e) => {
      const btn = e.target.closest('.mobile-nav-btn');
      if (!btn) return;
      if (btn.dataset.action === 'home') {
        goHome();
      } else if (btn.dataset.view) {
        setActiveView(btn.dataset.view);
      }
    });

    els.renameWishlistBtn.addEventListener('click', () => {
      const wl = getActiveWishlist();
      if (wl) openRenameDialog(wl);
    });
    els.shareWishlistBtn.addEventListener('click', () => {
      const wl = getActiveWishlist();
      if (wl) openShareDialog(wl);
    });
    els.shareCloseBtn.addEventListener('click', () => els.shareDialog.close());
    els.shareCopyBtn.addEventListener('click', handleCopyShareSummary);
    els.shareDownloadBtn.addEventListener('click', handleDownloadSharePng);

    els.inputPrice.addEventListener('input', () => {
      pendingQuoteCurrency = null;
      pendingQuoteNativePrice = null;
      pendingQuotePrevClose = null;
      updatePricePrefix();
    });

    els.addForm.addEventListener('submit', handleAddSubmit);
    els.refreshAllBtn.addEventListener('click', () => refreshLiveMarketData({ showFeedback: true }));

    els.inputSymbol.addEventListener('input', handleSymbolInput);
    els.inputSymbol.addEventListener('blur', () => {
      setTimeout(() => {
        if (
          els.inputSymbol.value.trim() &&
          !els.inputPrice.value &&
          els.tickerSuggestions.hidden &&
          isServerMode()
        ) {
          lookupAndFillQuote(els.inputSymbol.value);
        }
      }, 150);
    });

    els.searchInput.addEventListener('input', (e) => {
      searchQuery = e.target.value.trim().toLowerCase();
      renderDetailLists();
    });

    els.sortSelect.addEventListener('change', (e) => {
      sortBy = e.target.value || 'newest';
      renderDetailLists();
    });

    els.budgetInput.addEventListener('input', (e) => {
      const val = Number(e.target.value);
      availableBudget = Number.isFinite(val) && val > 0 ? val : null;
      renderDetailLists();
    });

    els.viewTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('.pill-tab');
      if (!btn) return;
      setActiveView(btn.dataset.view || 'add');
    });

    els.loadSampleBtn.addEventListener('click', () => {
      els.moreMenu.hidden = true;
      handleLoadSample();
    });
    els.emptyAddBtn.addEventListener('click', () => setActiveView('add'));
    els.emptySampleBtn.addEventListener('click', handleLoadSample);
    els.importBtn.addEventListener('click', () => {
      els.moreMenu.hidden = true;
      els.importFileInput.click();
    });
    els.importFileInput.addEventListener('change', handleImportFile);
    els.exportBtn.addEventListener('click', () => {
      els.moreMenu.hidden = true;
      handleExport();
    });
    els.exportCsvBtn.addEventListener('click', () => {
      els.moreMenu.hidden = true;
      handleExportCsv();
    });
    els.homeResetFilterBtn.addEventListener('click', () => {
      homeFilter = 'all';
      for (const tab of els.homeFilterTabs.querySelectorAll('.pill-tab')) {
        const active = tab.dataset.filter === 'all';
        tab.classList.toggle('is-active', active);
        tab.setAttribute('aria-selected', String(active));
      }
      renderHome();
    });
    els.wishlistClearSearchBtn.addEventListener('click', () => {
      searchQuery = '';
      els.searchInput.value = '';
      renderDetailLists();
    });
    els.completedClearSearchBtn.addEventListener('click', () => {
      searchQuery = '';
      els.searchInput.value = '';
      renderDetailLists();
    });
    els.clearCompletedBtn.addEventListener('click', handleClearCompleted);

    els.autoRefreshCheckbox.addEventListener('change', configureAutoRefresh);

    els.partialCancelBtn.addEventListener('click', () => {
      partialTargetId = null;
      els.partialDialog.close();
    });
    els.partialForm.addEventListener('submit', handlePartialSubmit);

    els.renameCancelBtn.addEventListener('click', () => {
      renameTargetId = null;
      els.renameDialog.close();
    });
    els.renameForm.addEventListener('submit', handleRenameSubmit);

    render();

    if (isServerMode()) {
      refreshLiveMarketData({ silent: true });
      configureAutoRefresh();
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('./sw.js').catch(() => {
          // Ignore service worker registration errors in unsupported environments.
        });
      }
    } else {
      setLiveStatus('Offline', true);
    }

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (els.installAppBtn) {
        els.installAppBtn.hidden = false;
      }
    });

    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      if (els.installAppBtn) {
        els.installAppBtn.hidden = true;
      }
      showToast('Stock Wishlist installed!', { type: 'success' });
    });

    if (els.installAppBtn) {
      els.installAppBtn.addEventListener('click', async () => {
        els.moreMenu.hidden = true;
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice.catch(() => null);
        deferredInstallPrompt = null;
        els.installAppBtn.hidden = true;
      });
    }
  }

  function goHome() {
    selectedWishlistId = null;
    searchQuery = '';
    els.searchInput.value = '';
    render();
  }

  function openWishlist(wishlistId, { view = 'add' } = {}) {
    selectedWishlistId = wishlistId;
    searchQuery = '';
    els.searchInput.value = '';
    activeView = view;
    render();
    if (activeView === 'add') {
      els.inputSymbol.focus();
    }
  }

  function setActiveView(view) {
    activeView = view === 'completed' || view === 'wishlist' ? view : 'add';
    for (const tab of els.viewTabs.querySelectorAll('.pill-tab')) {
      const active = tab.dataset.view === activeView;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    }
    for (const mBtn of els.mobileBottomNav.querySelectorAll('.mobile-nav-btn[data-view]')) {
      mBtn.classList.toggle('is-active', mBtn.dataset.view === activeView);
    }
    renderViewVisibility();
    if (activeView === 'wishlist') {
      renderDetailLists();
    } else if (activeView === 'add') {
      els.inputSymbol.focus();
    }
  }

  function renderViewVisibility() {
    els.wishlistSection.hidden = activeView !== 'wishlist';
    els.completedSection.hidden = activeView !== 'completed';
    els.addSection.hidden = activeView !== 'add';
    els.listToolbar.hidden = activeView === 'add';
    els.budgetControl.hidden = activeView !== 'wishlist';
    els.sortSelect.hidden = activeView !== 'wishlist';
    if (activeView !== 'wishlist') {
      els.budgetBanner.hidden = true;
    }
  }

  function updatePricePrefix() {
    const displayMeta = Calc.CURRENCIES[state.displayCurrency] || Calc.CURRENCIES.USD;
    els.inputPricePrefix.textContent = displayMeta.symbol;
    els.budgetPrefix.textContent = displayMeta.symbol;
    if (els.partialPricePrefix) {
      els.partialPricePrefix.textContent = displayMeta.symbol;
    }
  }

  function configureAutoRefresh() {
    if (autoRefreshTimer) {
      clearInterval(autoRefreshTimer);
      autoRefreshTimer = null;
    }
    if (els.autoRefreshCheckbox.checked && isServerMode()) {
      autoRefreshTimer = setInterval(() => {
        refreshLiveMarketData({ silent: true });
      }, AUTO_REFRESH_MS);
    }
  }

  function handleCreateWishlist(e) {
    e.preventDefault();
    els.wishlistFormError.hidden = true;

    try {
      const created = Calc.createWishlist(state, {
        name: els.newWishlistName.value,
        description: els.newWishlistDesc.value,
        targetDate: els.newWishlistTargetDate.value,
      });
      const newWl = created.wishlists[0];
      els.createWishlistForm.reset();
      els.createDialog.close();
      state = created;
      saveState();
      openWishlist(newWl.id, { view: 'add' });
      showToast(`Created "${newWl.name}"`, { type: 'success' });
    } catch (err) {
      els.wishlistFormError.textContent = err.message || 'Could not create wishlist.';
      els.wishlistFormError.hidden = false;
    }
  }

  function openRenameDialog(wl) {
    renameTargetId = wl.id;
    els.renameNameInput.value = wl.name;
    els.renameDescInput.value = wl.description || '';
    els.renameTargetDateInput.value = wl.targetDate || '';
    els.renameDialog.showModal();
  }

  function handleRenameSubmit(e) {
    e.preventDefault();
    if (!renameTargetId) return;
    const nextName = els.renameNameInput.value.trim();
    if (!nextName) return;
    const next = Calc.renameWishlist(state, renameTargetId, {
      name: nextName,
      description: els.renameDescInput.value,
      targetDate: els.renameTargetDateInput.value,
    });
    renameTargetId = null;
    els.renameDialog.close();
    setState(next);
    showToast('Updated wishlist');
  }

  function handleSymbolInput() {
    pendingQuoteCurrency = null;
    pendingQuoteNativePrice = null;
    pendingQuotePrevClose = null;
    pendingQuoteName = '';
    updatePricePrefix();
    const query = els.inputSymbol.value.trim();
    if (!isServerMode() || query.length < 2) {
      els.tickerSuggestions.hidden = true;
      return;
    }
    clearTimeout(searchTimer);
    searchTimer = setTimeout(async () => {
      try {
        const res = await fetch(apiUrl(`/api/search?q=${encodeURIComponent(query)}`));
        if (!res.ok) return;
        const data = await res.json();
        renderSuggestions(data.results || []);
      } catch (_) {
        els.tickerSuggestions.hidden = true;
      }
    }, 250);
  }

  function renderSuggestions(results) {
    els.tickerSuggestions.innerHTML = '';
    if (!results.length) {
      els.tickerSuggestions.hidden = true;
      return;
    }
    for (const item of results) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'suggestion-item';
      btn.innerHTML = `
        <span><strong>${escapeHtml(item.symbol)}</strong> · ${escapeHtml(item.name)}</span>
        <span class="suggestion-meta">${escapeHtml(item.exchange || item.type || '')}</span>
      `;
      btn.addEventListener('click', () => {
        els.inputSymbol.value = item.symbol;
        pendingQuoteName = item.name || '';
        els.tickerSuggestions.hidden = true;
        lookupAndFillQuote(item.symbol);
      });
      els.tickerSuggestions.appendChild(btn);
    }
    els.tickerSuggestions.hidden = false;
  }

  async function lookupAndFillQuote(rawSymbol) {
    const symbol = String(rawSymbol || '').trim().toUpperCase();
    if (!symbol) return false;

    if (!isServerMode()) {
      els.quoteStatus.textContent = 'Run `node server.js` for live quotes, or enter price manually.';
      return false;
    }

    els.quoteStatus.textContent = `Fetching live price for ${symbol}...`;

    try {
      const res = await fetch(
        apiUrl(`/api/quote?symbol=${encodeURIComponent(symbol)}&range=${encodeURIComponent(activeRange)}`)
      );
      const data = await res.json();
      if (!res.ok || typeof data.price !== 'number') {
        throw new Error(data.error || 'Quote unavailable');
      }
      pendingQuoteCurrency = data.currency && Calc.CURRENCIES[data.currency] ? data.currency : null;
      pendingQuoteNativePrice = data.price;
      pendingQuotePrevClose = typeof data.previousClose === 'number' ? data.previousClose : null;
      pendingQuoteSparkline = Array.isArray(data.sparkline) ? data.sparkline : [];
      if (data.name) {
        pendingQuoteName = data.name;
      }

      const displayUnitPrice = Calc.convertAmount(
        data.price,
        pendingQuoteCurrency || state.displayCurrency,
        state.displayCurrency,
        state.fxRatesFromUsd
      );
      const displayMeta = Calc.CURRENCIES[state.displayCurrency] || Calc.CURRENCIES.USD;
      els.inputSymbol.value = data.symbol || symbol;
      els.inputPrice.value = Number(displayUnitPrice.toFixed(displayMeta.decimals));
      updatePricePrefix();

      els.quoteStatus.textContent = `Live: ${data.symbol} = ${Calc.formatMoney(displayUnitPrice, state.displayCurrency)}`;
      return true;
    } catch (err) {
      els.quoteStatus.textContent = `Live lookup unavailable (${err.message}). Enter price manually.`;
      return false;
    }
  }

  async function refreshLiveMarketData({ silent = false, showFeedback = false } = {}) {
    if (!isServerMode()) {
      setLiveStatus('Offline', true);
      return;
    }

    const wishlistSymbols = [
      ...new Set(
        state.wishlists.flatMap((wl) => wl.items.map((item) => item.symbol))
      ),
    ];

    els.refreshAllBtn.disabled = true;
    if (!silent) {
      setLiveStatus('Syncing...');
    }

    try {
      const requests = [fetch(apiUrl('/api/fx')).then((r) => (r.ok ? r.json() : null)).catch(() => null)];
      if (wishlistSymbols.length > 0) {
        requests.push(
          fetch(
            apiUrl(`/api/quotes?symbols=${encodeURIComponent(wishlistSymbols.join(','))}&range=${encodeURIComponent(activeRange)}`)
          )
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        );
      } else {
        requests.push(Promise.resolve(null));
      }

      const [fxPayload, quotesPayload] = await Promise.all(requests);
      let nextState = state;
      const updatedSymbols = new Set();
      tickDirectionBySymbol = new Map();

      if (fxPayload && fxPayload.rates) {
        nextState = {
          ...nextState,
          fxRatesFromUsd: {
            ...nextState.fxRatesFromUsd,
            ...fxPayload.rates,
          },
        };
      }

      if (quotesPayload && quotesPayload.quotes) {
        const quotes = quotesPayload.quotes;
        nextState = {
          ...nextState,
          wishlists: nextState.wishlists.map((wl) => ({
            ...wl,
            items: wl.items.map((item) => {
              const quote = quotes[item.symbol];
              if (!quote || typeof quote.price !== 'number') return item;
              const nextCurrency =
                quote.currency && Calc.CURRENCIES[quote.currency] ? quote.currency : item.currency;
              if (item.status === 'completed') {
                return {
                  ...item,
                  livePrice: quote.price,
                  liveCurrency: nextCurrency,
                  previousClose:
                    typeof quote.previousClose === 'number'
                      ? quote.previousClose
                      : item.previousClose ?? null,
                  sparkline:
                    Array.isArray(quote.sparkline) && quote.sparkline.length > 0
                      ? quote.sparkline
                      : item.sparkline || [],
                  name: item.name || quote.name || '',
                };
              }
              updatedSymbols.add(item.symbol);
              if (quote.price > item.price) tickDirectionBySymbol.set(item.symbol, 'up');
              else if (quote.price < item.price) tickDirectionBySymbol.set(item.symbol, 'down');
              return {
                ...item,
                price: quote.price,
                previousClose:
                  typeof quote.previousClose === 'number'
                    ? quote.previousClose
                    : item.previousClose ?? null,
                sparkline:
                  Array.isArray(quote.sparkline) && quote.sparkline.length > 0
                    ? quote.sparkline
                    : item.sparkline || [],
                currency: nextCurrency,
                name: item.name || quote.name || '',
              };
            }),
          })),
        };
      }

      setState(nextState);
      tickDirectionBySymbol = new Map();
      const timeLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setLiveStatus(`Live · ${timeLabel}`);
      if (showFeedback) {
        showToast(
          wishlistSymbols.length > 0
            ? `Refreshed ${updatedSymbols.size} live ${updatedSymbols.size === 1 ? 'price' : 'prices'}`
            : 'Refreshed live exchange rates'
        );
      }
    } catch (_) {
      setLiveStatus('Offline', true);
    } finally {
      els.refreshAllBtn.disabled = false;
    }
  }

  async function handleAddSubmit(e) {
    e.preventDefault();
    els.formError.hidden = true;

    const activeWl = getActiveWishlist();
    if (!activeWl) return;

    try {
      let symbol = els.inputSymbol.value.trim().toUpperCase();
      if (symbol && !els.inputPrice.value && isServerMode()) {
        await lookupAndFillQuote(symbol);
        symbol = els.inputSymbol.value.trim().toUpperCase();
      }
      const useFetchedQuote =
        pendingQuoteNativePrice !== null && pendingQuoteCurrency !== null;
      const next = Calc.updateWishlist(state, activeWl.id, (scoped) =>
        Calc.addStock(scoped, {
          symbol,
          name: pendingQuoteName,
          quantity: els.inputQuantity.value,
          price: useFetchedQuote ? pendingQuoteNativePrice : els.inputPrice.value,
          currency: useFetchedQuote ? pendingQuoteCurrency : state.displayCurrency,
          previousClose: pendingQuotePrevClose,
          sparkline: useFetchedQuote ? pendingQuoteSparkline : [],
        })
      );
      els.addForm.reset();
      els.inputQuantity.value = '1';
      pendingQuoteCurrency = null;
      pendingQuoteNativePrice = null;
      pendingQuotePrevClose = null;
      pendingQuoteSparkline = [];
      pendingQuoteName = '';
      updatePricePrefix();
      els.quoteStatus.textContent = '';
      els.tickerSuggestions.hidden = true;
      state = next;
      saveState();
      setActiveView('wishlist');
      render();
      showToast(`Added ${symbol} to "${activeWl.name}"`);
    } catch (err) {
      els.formError.textContent = err.message || 'Could not add stock.';
      els.formError.hidden = false;
    }
  }

  function handleLoadSample() {
    const activeWl = getActiveWishlist();
    if (activeWl) {
      const samples = [
        { symbol: 'AAPL', name: 'Apple Inc.', quantity: 5, price: 228.5, currency: 'USD' },
        { symbol: 'NVDA', name: 'NVIDIA Corp.', quantity: 8, price: 138.0, currency: 'USD' },
        { symbol: 'MSFT', name: 'Microsoft Corp.', quantity: 3, price: 425.0, currency: 'USD' },
      ];
      const next = Calc.updateWishlist(state, activeWl.id, (scoped) => {
        let cur = scoped;
        for (const s of samples) cur = Calc.addStock(cur, s);
        return cur;
      });
      state = next;
      saveState();
      setActiveView('wishlist');
      render();
      showToast(`Loaded sample stocks into "${activeWl.name}"`);
    } else {
      let next = Calc.createWishlist(state, {
        name: 'Dividend & Core',
        description: 'Already completed portfolio',
        items: [
          { symbol: 'KO', name: 'Coca-Cola Co.', quantity: 15, price: 63.0, currency: 'USD', status: 'completed', boughtAt: new Date().toISOString() },
          { symbol: 'JNJ', name: 'Johnson & Johnson', quantity: 4, price: 152.0, currency: 'USD', status: 'completed', boughtAt: new Date().toISOString() },
        ],
      });
      next = Calc.createWishlist(next, {
        name: 'Tech Growth',
        description: 'High-conviction AI & semis',
        items: [
          { symbol: 'AAPL', name: 'Apple Inc.', quantity: 5, price: 228.5, currency: 'USD' },
          { symbol: 'NVDA', name: 'NVIDIA Corp.', quantity: 8, price: 138.0, currency: 'USD' },
          { symbol: 'MSFT', name: 'Microsoft Corp.', quantity: 2, price: 425.0, currency: 'USD', status: 'completed', boughtAt: new Date().toISOString() },
        ],
      });
      setState(next);
      showToast('Loaded sample wishlists');
    }

    if (isServerMode()) {
      refreshLiveMarketData();
    }
  }

  async function handleImportFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const previousState = state;
      const text = await file.text();
      const imported = Calc.parseImportedState(text);
      const nextState = Array.isArray(imported.wishlists)
        ? imported
        : Calc.migrateToMultiWishlistState(imported);
      selectedWishlistId = null;
      setState(nextState);
      showToast(`Imported ${nextState.wishlists.length} wishlist(s)`, {
        type: 'success',
        onUndo: () => setState(previousState),
      });
      if (isServerMode()) {
        refreshLiveMarketData({ silent: true });
      }
    } catch (err) {
      showToast(err.message || 'Could not import JSON file');
    } finally {
      els.importFileInput.value = '';
    }
  }

  function handleExport() {
    const summary = Calc.computeAllWishlistsSummary(state);
    const payload = JSON.stringify({ exportedAt: new Date().toISOString(), summary, ...state }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `stock-wishlists-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('Exported backup JSON');
  }

  function handleExportCsv() {
    const csv = Calc.exportAllWishlistsCsv(state);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `stock-wishlists-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('Exported CSV');
  }

  function handleClearCompleted() {
    const activeWl = getActiveWishlist();
    if (!activeWl) return;
    const completedCount = activeWl.items.filter((item) => item.status === 'completed').length;
    if (completedCount === 0) return;
    const previousState = state;
    setState(
      Calc.updateWishlist(state, activeWl.id, (scoped) => ({
        ...scoped,
        items: scoped.items.filter((item) => item.status !== 'completed'),
      }))
    );
    showToast(`Cleared ${completedCount} completed ${completedCount === 1 ? 'stock' : 'stocks'}`, {
      onUndo: () => setState(previousState),
    });
  }

  function openPartialDialog(item) {
    const activeWl = getActiveWishlist();
    if (!activeWl) return;
    partialTargetId = item.id;
    els.partialError.hidden = true;
    const displayUnitPrice = Calc.convertAmount(
      item.price,
      item.currency,
      state.displayCurrency,
      state.fxRatesFromUsd
    );
    const displayMeta = Calc.CURRENCIES[state.displayCurrency] || Calc.CURRENCIES.USD;
    els.partialTitle.textContent = `Partial Buy — ${item.symbol}`;
    els.partialSubtitle.textContent = `Wishlist target: ${Calc.formatQuantity(item.quantity)} shares at ${Calc.formatMoney(displayUnitPrice, state.displayCurrency)} each.`;
    els.partialQty.value = Calc.formatQuantity(Math.max(item.quantity / 2, 1));
    els.partialQty.max = String(item.quantity);
    els.partialPricePrefix.textContent = displayMeta.symbol;
    els.partialPrice.value = String(Number(displayUnitPrice.toFixed(displayMeta.decimals)));
    els.partialDialog.showModal();
  }

  function handlePartialSubmit(e) {
    e.preventDefault();
    els.partialError.hidden = true;
    const activeWl = getActiveWishlist();
    if (!partialTargetId || !activeWl) return;
    const targetItem = activeWl.items.find((i) => i.id === partialTargetId);
    const qty = Number(els.partialQty.value);
    const price = Number(els.partialPrice.value);
    if (!Number.isFinite(qty) || qty <= 0) {
      els.partialError.textContent = 'Enter a share quantity greater than 0.';
      els.partialError.hidden = false;
      return;
    }
    if (targetItem && qty > targetItem.quantity + 1e-9) {
      els.partialError.textContent = `Only ${Calc.formatQuantity(targetItem.quantity)} shares left to buy. Use Buy for a full purchase.`;
      els.partialError.hidden = false;
      return;
    }

    const previousSummary = Calc.computeWishlistSummary(
      activeWl,
      state.displayCurrency,
      state.fxRatesFromUsd
    );
    const next = Calc.updateWishlist(state, activeWl.id, (scoped) =>
      Calc.markAsBought(scoped, partialTargetId, {
        quantity: qty,
        boughtPrice: Number.isFinite(price) && price >= 0 ? price : undefined,
        boughtCurrency: state.displayCurrency,
      })
    );
    partialTargetId = null;
    els.partialDialog.close();
    setState(next);
    if (targetItem) {
      showToast(`Moved ${Calc.formatQuantity(qty)} ${targetItem.symbol} to Completed`, { type: 'success' });
    }
    checkAndCelebrateMilestone(activeWl.id, previousSummary, next);
  }

  function launchCelebrationBurst() {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.className = 'celebration-canvas';
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    document.body.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      canvas.remove();
      return;
    }
    const colors = ['#00c805', '#34d399', '#a7f3d0', '#fbbf24', '#ffffff'];
    const particles = Array.from({ length: 32 }, (_, idx) => {
      const angle = (Math.PI * 2 * idx) / 32 + (Math.random() - 0.5) * 0.25;
      const speed = 3.5 + Math.random() * 5.5;
      return {
        x: canvas.width / 2,
        y: Math.min(canvas.height * 0.35, 280),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2.5,
        size: 4 + Math.random() * 4,
        color: colors[idx % colors.length],
        alpha: 1,
      };
    });

    let frame = 0;
    function tick() {
      frame += 1;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let alive = false;
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.22;
        p.alpha -= 0.018;
        if (p.alpha > 0) {
          alive = true;
          ctx.globalAlpha = Math.max(0, p.alpha);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size / 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      if (alive && frame < 85) {
        requestAnimationFrame(tick);
      } else {
        canvas.remove();
      }
    }
    requestAnimationFrame(tick);
  }

  function checkAndCelebrateMilestone(wishlistId, prevSummary, nextState) {
    const nextWl = nextState.wishlists.find((w) => w.id === wishlistId);
    if (!nextWl) return;
    const nextSummary = Calc.computeWishlistSummary(
      nextWl,
      nextState.displayCurrency,
      nextState.fxRatesFromUsd
    );
    const prevMilestone = Calc.computeWishlistMilestone(prevSummary.completionPercentByValue);
    const nextMilestone = Calc.computeWishlistMilestone(nextSummary.completionPercentByValue);
    if (nextMilestone.milestone > prevMilestone.milestone) {
      els.detailShowcase.classList.remove('is-milestone-pulse');
      void els.detailShowcase.offsetWidth;
      els.detailShowcase.classList.add('is-milestone-pulse');
      launchCelebrationBurst();
      showToast(`Milestone reached: ${nextMilestone.label}!`, { type: 'success' });
    }
  }

  function updateSharePreview(wl) {
    const share = Calc.buildShareProgressSummary(
      wl,
      state.displayCurrency,
      state.fxRatesFromUsd
    );
    els.sharePreviewTitle.textContent = share.title;
    els.sharePreviewSubtitle.textContent = `${share.boughtCount} of ${share.totalCount} ${share.totalCount === 1 ? 'stock' : 'stocks'} bought`;
    els.sharePreviewPct.textContent = `${share.pct}%`;
    els.sharePreviewFill.style.width = `${share.pct}%`;
    els.sharePreviewFill.classList.toggle('has-progress', share.pct > 0 && share.pct < 100);

    if (share.milestone.label) {
      els.sharePreviewMilestone.textContent = share.milestone.label;
      els.sharePreviewMilestone.hidden = false;
    } else {
      els.sharePreviewMilestone.hidden = true;
    }

    if (share.countdown) {
      els.sharePreviewCountdown.textContent = share.countdown.label;
      els.sharePreviewCountdown.className = `countdown-pill is-${share.countdown.tone}`;
      els.sharePreviewCountdown.hidden = false;
    } else {
      els.sharePreviewCountdown.hidden = true;
    }

    els.sharePreviewAmounts.hidden = share.hideAmounts;
    els.sharePreviewBought.textContent = share.completedFormatted;
    els.sharePreviewNeeded.textContent = share.neededFormatted;
    els.sharePreviewPlan.textContent = share.grandFormatted;

    els.sharePreviewTickers.innerHTML = '';
    const visibleTickers = share.tickers.slice(0, 6);
    for (const sym of visibleTickers) {
      const chip = document.createElement('span');
      chip.className = 'share-ticker-chip';
      chip.textContent = sym;
      els.sharePreviewTickers.appendChild(chip);
    }
    if (share.tickers.length > 6) {
      const extra = document.createElement('span');
      extra.className = 'share-ticker-chip';
      extra.textContent = `+${share.tickers.length - 6} more`;
      els.sharePreviewTickers.appendChild(extra);
    }
  }

  function openShareDialog(wl) {
    updateSharePreview(wl);
    els.shareDialog.showModal();
  }

  async function handleCopyShareSummary() {
    const wl = getActiveWishlist();
    if (!wl) return;
    const share = Calc.buildShareProgressSummary(
      wl,
      state.displayCurrency,
      state.fxRatesFromUsd
    );
    try {
      await navigator.clipboard.writeText(share.text);
      showToast('Copied progress summary', { type: 'success' });
    } catch (_) {
      showToast('Could not copy automatically — download the PNG card instead');
    }
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function handleDownloadSharePng() {
    const wl = getActiveWishlist();
    if (!wl) return;
    const share = Calc.buildShareProgressSummary(
      wl,
      state.displayCurrency,
      state.fxRatesFromUsd
    );

    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 680;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#0d1015';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const glow = ctx.createRadialGradient(900, 120, 20, 900, 120, 420);
    glow.addColorStop(0, 'rgba(0, 200, 5, 0.24)');
    glow.addColorStop(1, 'rgba(0, 200, 5, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    drawRoundedRect(ctx, 48, 48, 984, 584, 34);
    ctx.fillStyle = '#141c19';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.35)';
    ctx.stroke();

    // Brand label
    ctx.fillStyle = '#00c805';
    ctx.beginPath();
    ctx.arc(102, 110, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c9d1d9';
    ctx.font = '700 24px Inter, -apple-system, sans-serif';
    ctx.fillText('Stock Wishlist', 124, 118);

    if (share.milestone.label) {
      ctx.font = '700 22px Inter, -apple-system, sans-serif';
      const badgeW = ctx.measureText(share.milestone.label).width + 38;
      drawRoundedRect(ctx, 976 - badgeW, 86, badgeW, 44, 22);
      ctx.fillStyle = 'rgba(52, 211, 153, 0.16)';
      ctx.fill();
      ctx.fillStyle = '#34d399';
      ctx.fillText(share.milestone.label, 976 - badgeW + 19, 115);
    }

    // Wishlist title & subtitle
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 48px Inter, -apple-system, sans-serif';
    ctx.fillText(share.title.slice(0, 32), 92, 205);

    ctx.fillStyle = '#9ca3af';
    ctx.font = '600 24px Inter, -apple-system, sans-serif';
    const subParts = [`${share.boughtCount} of ${share.totalCount} stocks bought`];
    if (share.countdown) subParts.push(share.countdown.label);
    ctx.fillText(subParts.join(' · '), 92, 246);

    // Big percentage
    ctx.fillStyle = '#34d399';
    ctx.font = '800 84px Inter, -apple-system, sans-serif';
    ctx.fillText(`${share.pct}%`, 92, 355);
    const pctW = ctx.measureText(`${share.pct}%`).width;
    ctx.fillStyle = '#9ca3af';
    ctx.font = '600 28px Inter, -apple-system, sans-serif';
    ctx.fillText('Complete', 92 + pctW + 18, 355);

    // Progress track
    drawRoundedRect(ctx, 92, 392, 896, 22, 11);
    ctx.fillStyle = '#1e2430';
    ctx.fill();
    if (share.pct > 0) {
      const fillW = Math.max(22, (896 * share.pct) / 100);
      drawRoundedRect(ctx, 92, 392, fillW, 22, 11);
      const grad = ctx.createLinearGradient(92, 0, 92 + fillW, 0);
      grad.addColorStop(0, '#00c805');
      grad.addColorStop(1, '#34d399');
      ctx.fillStyle = grad;
      ctx.fill();
    }

    if (!share.hideAmounts) {
      drawRoundedRect(ctx, 92, 444, 896, 94, 18);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
      ctx.fill();
      const cols = [
        ['BOUGHT', share.completedFormatted],
        ['REMAINING', share.neededFormatted],
        ['TOTAL PLAN', share.grandFormatted],
      ];
      cols.forEach(([lbl, val], idx) => {
        const cx = 124 + idx * 296;
        ctx.fillStyle = '#8b949e';
        ctx.font = '700 17px Inter, -apple-system, sans-serif';
        ctx.fillText(lbl, cx, 478);
        ctx.fillStyle = '#f3f6fa';
        ctx.font = '800 28px Inter, -apple-system, sans-serif';
        ctx.fillText(val, cx, 515);
      });
    }

    // Ticker chips
    let chipX = 92;
    const chipY = share.hideAmounts ? 468 : 566;
    ctx.font = '700 20px Inter, -apple-system, sans-serif';
    const shownTickers = share.tickers.slice(0, 6);
    if (share.tickers.length > 6) shownTickers.push(`+${share.tickers.length - 6} more`);
    for (const sym of shownTickers) {
      const tw = ctx.measureText(sym).width + 32;
      if (chipX + tw > 988) break;
      drawRoundedRect(ctx, chipX, chipY, tw, 38, 19);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fill();
      ctx.fillStyle = '#e5e7eb';
      ctx.fillText(sym, chipX + 16, chipY + 26);
      chipX += tw + 12;
    }

    const link = document.createElement('a');
    const slug = share.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'wishlist';
    link.download = `stock-wishlist-${slug}-progress.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    showToast('Downloaded progress card PNG', { type: 'success' });
  }

  function getWishlistStateKind(wl, wlSummary) {
    if (!wl.items || wl.items.length === 0) return 'empty';
    if (wlSummary.wishlistCount === 0 && wlSummary.completedCount > 0) return 'completed';
    return 'active';
  }

  function renderHome() {
    const allSummary = Calc.computeAllWishlistsSummary(state);
    const c = allSummary.displayCurrency;

    els.homeSummaryNeeded.textContent = Calc.formatMoney(allSummary.wishlistTotal, c);
    els.homeSummaryNeededMeta.textContent = `${allSummary.wishlistsCount} ${allSummary.wishlistsCount === 1 ? 'wishlist' : 'wishlists'} · ${allSummary.wishlistCount} ${allSummary.wishlistCount === 1 ? 'stock' : 'stocks'} to buy`;

    els.homeSummaryCompleted.textContent = Calc.formatMoney(allSummary.completedTotal, c);
    els.homeSummaryCompletedMeta.textContent = `${allSummary.completedCount} bought`;

    els.homeSummaryGrandVal.textContent = Calc.formatMoney(allSummary.grandTotal, c);
    els.homeSummaryGrandMeta.textContent = `${allSummary.wishlistsCount} ${allSummary.wishlistsCount === 1 ? 'wishlist' : 'wishlists'}`;

    const pct = Math.min(100, Math.max(0, Math.round(allSummary.completionPercentByValue)));
    els.homeProgressPct.textContent = `${pct}%`;
    els.homeProgressFraction.textContent = `${Calc.formatMoney(allSummary.completedTotal, c)} / ${Calc.formatMoney(allSummary.grandTotal, c)}`;
    els.homeProgressFill.style.width = `${pct}%`;
    els.homeProgressFill.classList.toggle('has-progress', pct > 0 && pct < 100);

    const enriched = state.wishlists.map((wl) => {
      const summary = Calc.computeWishlistSummary(wl, c, state.fxRatesFromUsd);
      return { wl, summary, kind: getWishlistStateKind(wl, summary) };
    });

    const activeBoardsCount = enriched.filter((x) => x.kind === 'active').length;
    const completedBoardsCount = enriched.filter((x) => x.kind === 'completed').length;

    els.homeWishlistsBadge.textContent = String(state.wishlists.length);
    els.homeActiveCount.textContent = String(activeBoardsCount);
    els.homeCompletedCount.textContent = String(completedBoardsCount);

    const visibleBoards = enriched.filter((entry) => {
      if (homeFilter === 'active') return entry.kind === 'active' || entry.kind === 'empty';
      if (homeFilter === 'completed') return entry.kind === 'completed';
      return true;
    });

    const hasWishlists = state.wishlists.length > 0;
    const isFilteredEmpty = hasWishlists && visibleBoards.length === 0;
    els.homeShowcase.hidden = !hasWishlists;
    els.homeToolbar.hidden = !hasWishlists;
    els.homeEmpty.hidden = hasWishlists;
    els.homeFilterEmpty.hidden = !isFilteredEmpty;
    if (isFilteredEmpty) {
      els.homeFilterEmptyMsg.textContent =
        homeFilter === 'completed'
          ? 'No completed wishlists yet.'
          : 'No active wishlists match this filter.';
    }
    els.wishlistsGrid.hidden = isFilteredEmpty;
    els.wishlistsGrid.innerHTML = '';

    for (const { wl, summary, kind } of visibleBoards) {
      const wlPct = Math.min(100, Math.max(0, Math.round(summary.completionPercentByValue)));

      const card = document.createElement('article');
      card.className = `wl-card is-${kind}`;
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.setAttribute('aria-label', `Open wishlist ${wl.name}`);

      let statusLabel = 'Empty';
      if (kind === 'completed') statusLabel = `${SVG_CHECK_CIRCLE}<span>Completed</span>`;
      else if (kind === 'active') statusLabel = `<span>In Progress</span>`;

      let metricsHtml = '';
      if (kind === 'completed') {
        metricsHtml = `
          <div class="wl-card-metrics">
            <div>
              <span class="wl-metric-label">Total Invested</span>
              <strong class="wl-metric-val is-emerald">${escapeHtml(Calc.formatMoney(summary.completedTotal, c))}</strong>
            </div>
            <div style="text-align:right">
              <span class="wl-metric-label">Holdings</span>
              <strong class="wl-metric-val wl-metric-sub">${summary.completedCount} ${summary.completedCount === 1 ? 'stock' : 'stocks'} · ${Calc.formatQuantity(summary.totalCompletedShares)} sh</strong>
            </div>
          </div>
          <div class="wl-completed-bar" aria-hidden="true"></div>
        `;
      } else if (kind === 'empty') {
        metricsHtml = `
          <div class="wl-card-metrics">
            <div>
              <span class="wl-metric-label">Money Needed</span>
              <strong class="wl-metric-val">${escapeHtml(Calc.formatMoney(0, c))}</strong>
            </div>
          </div>
        `;
      } else {
        metricsHtml = `
          <div class="wl-card-metrics">
            <div>
              <span class="wl-metric-label">Money Needed</span>
              <strong class="wl-metric-val">${escapeHtml(Calc.formatMoney(summary.wishlistTotal, c))}</strong>
            </div>
            <div style="text-align:right">
              <span class="wl-metric-label">Completed</span>
              <strong class="wl-metric-val is-emerald">${escapeHtml(Calc.formatMoney(summary.completedTotal, c))}</strong>
            </div>
          </div>
        `;
      }

      const footerLeft =
        kind === 'empty'
          ? 'No stocks added yet'
          : kind === 'completed'
            ? `All ${summary.completedCount} stocks bought`
            : `${summary.wishlistCount} to buy · ${summary.completedCount} bought`;

      const footerCta =
        kind === 'empty' ? '+ Add stocks →' : kind === 'completed' ? 'Review →' : 'Open →';

      const displayPct = kind === 'completed' ? 100 : wlPct;
      const miniRingCirc = 113.1;
      const miniRingOffset = miniRingCirc - (displayPct / 100) * miniRingCirc;

      const countdown = Calc.computeWishlistCountdown(wl);
      const countdownHtml = countdown
        ? `<span class="countdown-pill is-${countdown.tone}" title="Target date: ${escapeHtml(countdown.formattedDate)}">${escapeHtml(countdown.label)}</span>`
        : '';

      card.innerHTML = `
        <div class="wl-card-head">
          <div>
            <div class="wl-card-tags">
              <span class="status-tag is-${kind}">${statusLabel}</span>
              ${countdownHtml}
            </div>
            <h3 class="wl-card-title"></h3>
            <p class="wl-card-desc"></p>
          </div>
          <div class="wl-card-actions">
            <div class="wl-mini-ring-wrap" aria-hidden="true">
              <svg class="wl-mini-ring" viewBox="0 0 44 44">
                <circle class="wl-mini-ring-bg" cx="22" cy="22" r="18" />
                <circle class="wl-mini-ring-fg" cx="22" cy="22" r="18" style="stroke-dashoffset: ${miniRingOffset.toFixed(1)}" />
              </svg>
              <span class="wl-mini-ring-pct">${displayPct}%</span>
            </div>
            <button type="button" class="wl-icon-action wl-dup-btn" title="Duplicate wishlist" aria-label="Duplicate ${escapeHtml(wl.name)}">${SVG_COPY}</button>
            <button type="button" class="wl-icon-action wl-rename-btn" title="Rename wishlist" aria-label="Rename ${escapeHtml(wl.name)}">${SVG_EDIT}</button>
            <button type="button" class="wl-icon-action wl-delete-btn" title="Delete wishlist" aria-label="Delete ${escapeHtml(wl.name)}">${SVG_TRASH}</button>
          </div>
        </div>
        ${metricsHtml}
        <div class="wl-card-footer">
          <span>${footerLeft}</span>
          <span class="wl-card-cta">${footerCta}</span>
        </div>
      `;

      card.querySelector('.wl-card-title').textContent = wl.name;
      const descEl = card.querySelector('.wl-card-desc');
      descEl.textContent = wl.description || '';
      descEl.hidden = !wl.description;

      card.addEventListener('click', () => openWishlist(wl.id, { view: 'add' }));
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openWishlist(wl.id, { view: 'add' });
        }
      });

      card.querySelector('.wl-dup-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        setState(Calc.duplicateWishlist(state, wl.id));
        showToast(`Duplicated "${wl.name}"`);
      });

      card.querySelector('.wl-rename-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        openRenameDialog(wl);
      });

      card.querySelector('.wl-delete-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        const prevState = state;
        setState(Calc.deleteWishlist(state, wl.id));
        showToast(`Deleted "${wl.name}"`, {
          onUndo: () => setState(prevState),
        });
      });

      els.wishlistsGrid.appendChild(card);
    }
  }

  function renderDetailSummary(wishlist) {
    const summary = Calc.computeWishlistSummary(wishlist, state.displayCurrency, state.fxRatesFromUsd);
    const c = summary.displayCurrency;

    els.summaryNeeded.textContent = Calc.formatMoney(summary.wishlistTotal, c);
    els.summaryNeededMeta.textContent = `${summary.wishlistCount} ${summary.wishlistCount === 1 ? 'stock' : 'stocks'} · ${Calc.formatQuantity(summary.totalWishlistShares)} shares remaining`;

    els.summaryCompleted.textContent = Calc.formatMoney(summary.completedTotal, c);
    els.summaryCompletedMeta.textContent = `${summary.completedCount} bought`;

    els.summaryGrandVal.textContent = Calc.formatMoney(summary.grandTotal, c);
    const totalStocks = summary.wishlistCount + summary.completedCount;
    els.summaryGrandMeta.textContent = `${totalStocks} ${totalStocks === 1 ? 'stock' : 'stocks'}`;

    els.wishlistSubtotal.textContent = `${Calc.formatMoney(summary.wishlistTotal, c)} needed`;
    els.completedSubtotal.textContent = `${Calc.formatMoney(summary.completedTotal, c)} bought`;

    const pct = Math.min(100, Math.max(0, Math.round(summary.completionPercentByValue)));
    els.summaryProgressPct.textContent = `${pct}%`;
    const milestone = Calc.computeWishlistMilestone(pct);
    if (els.detailMilestonePill) {
      if (milestone.label) {
        els.detailMilestonePill.textContent = milestone.label;
        els.detailMilestonePill.hidden = false;
      } else {
        els.detailMilestonePill.hidden = true;
      }
    }
    els.detailProgressFraction.textContent = `${Calc.formatMoney(summary.completedTotal, c)} / ${Calc.formatMoney(summary.grandTotal, c)}`;
    els.progressFill.style.width = `${pct}%`;
    els.progressFill.classList.toggle('has-progress', pct > 0 && pct < 100);
    els.progressBarTrack.setAttribute('aria-valuenow', String(pct));
    return summary;
  }

  function matchesSearch(item) {
    if (!searchQuery) return true;
    return (
      item.symbol.toLowerCase().includes(searchQuery) ||
      (item.name && item.name.toLowerCase().includes(searchQuery))
    );
  }

  function buildSparklineSvg(item, isUp) {
    const raw =
      Array.isArray(item.sparkline) && item.sparkline.length >= 2
        ? item.sparkline
        : item.previousClose && item.price
          ? [item.previousClose, (item.previousClose + item.price) / 2, item.price]
          : [item.price || 1, item.price || 1];

    const min = Math.min(...raw);
    const max = Math.max(...raw);
    const range = max - min;
    const width = 120;
    const height = 32;
    const padY = 4;

    const coords = raw.map((val, idx) => {
      const x = raw.length === 1 ? width : (idx / (raw.length - 1)) * width;
      const y =
        range === 0
          ? height / 2
          : padY + ((max - val) / range) * (height - padY * 2);
      return [Number(x.toFixed(1)), Number(y.toFixed(1))];
    });

    // Smooth cubic Bezier path for fluid Robinhood/Apple Stocks curve
    let linePath = `M ${coords[0][0]},${coords[0][1]}`;
    for (let i = 0; i < coords.length - 1; i += 1) {
      const [x0, y0] = coords[i];
      const [x1, y1] = coords[i + 1];
      const cx = ((x0 + x1) / 2).toFixed(1);
      linePath += ` C ${cx},${y0} ${cx},${y1} ${x1},${y1}`;
    }

    const areaPath = `${linePath} L ${width},${height} L 0,${height} Z`;
    const stroke = isUp ? '#34d399' : '#f87171';
    const gradId = `spk_${String(item.id || item.symbol).replace(/[^a-zA-Z0-9_-]/g, '')}`;

    return `
      <svg class="stock-sparkline-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${stroke}" stop-opacity="0.24"/>
            <stop offset="100%" stop-color="${stroke}" stop-opacity="0.0"/>
          </linearGradient>
        </defs>
        <path d="${areaPath}" fill="url(#${gradId})" />
        <path d="${linePath}" fill="none" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round" />
      </svg>
    `;
  }

  function updateRowTotalText(totalEl, item) {
    const displayTotal = Calc.computeItemDisplayTotal(
      item,
      state.displayCurrency,
      state.fxRatesFromUsd
    );
    const neededVal = totalEl.querySelector('.stock-needed-value');
    if (neededVal) {
      neededVal.textContent = Calc.formatMoney(displayTotal, state.displayCurrency);
    }
  }

  function createWishlistRow(wishlistId, item, wishlistTotal, budgetResult) {
    const row = document.createElement('article');
    const isAffordable = Boolean(budgetResult && budgetResult.affordableIds.has(item.id));
    row.className = `stock-card${isAffordable ? ' is-affordable' : ''}`;
    row.dataset.itemId = item.id;

    const [c1, c2] = getTickerColors(item.symbol);
    const displayTotal = Calc.computeItemDisplayTotal(item, state.displayCurrency, state.fxRatesFromUsd);
    const sharePct = wishlistTotal > 0 ? Math.round((displayTotal / wishlistTotal) * 100) : 0;
    const dayChange = Calc.computeDayChangePercent(item);
    const isUp = dayChange === null ? true : dayChange >= 0;
    const tickDir = tickDirectionBySymbol.get(item.symbol);
    const tickClass = tickDir === 'up' ? ' is-tick-up' : tickDir === 'down' ? ' is-tick-down' : '';

    const displayUnitPrice = Calc.convertAmount(
      item.price,
      item.currency,
      state.displayCurrency,
      state.fxRatesFromUsd
    );

    const dayBadgeHtml =
      dayChange !== null
        ? `<span class="day-badge ${dayChange >= 0 ? 'is-up' : 'is-down'}">${dayChange >= 0 ? '+' : ''}${dayChange.toFixed(2)}%</span>`
        : '';

    const affordableHtml = isAffordable ? `<span class="tag-pill is-affordable">Affordable</span>` : '';

    row.innerHTML = `
      <div class="stock-card-top">
        <div class="stock-id-group">
          <div class="ticker-avatar" style="background: linear-gradient(135deg, ${c1}, ${c2});">${escapeHtml(item.symbol.slice(0, 3))}</div>
          <div class="stock-meta-col">
            <div class="stock-title-row">
              <span class="stock-ticker"></span>
              ${affordableHtml}
            </div>
            <div class="stock-company"></div>
          </div>
        </div>
        <div class="stock-sparkline-box">
          ${buildSparklineSvg(item, isUp)}
        </div>
        <div class="stock-total-col">
          <strong class="stock-total-val${tickClass}">${escapeHtml(Calc.formatMoney(displayUnitPrice, state.displayCurrency))}</strong>
          ${dayBadgeHtml}
        </div>
      </div>
      <div class="stock-card-bottom">
        <div class="stock-controls-left">
          <div class="qty-stepper">
            <button type="button" class="qty-dec" aria-label="Decrease quantity">−</button>
            <input type="number" class="qty-input" min="0.0001" step="any" aria-label="Quantity for ${escapeHtml(item.symbol)}" />
            <button type="button" class="qty-inc" aria-label="Increase quantity">+</button>
          </div>
          <div class="stock-needed-stat">
            <span class="stock-needed-label">Need</span>
            <strong class="stock-needed-value"></strong>
            <span class="tag-pill stock-weight-pill">${sharePct}%</span>
          </div>
        </div>
        <div class="stock-actions-right">
          <button type="button" class="btn btn-emerald btn-sm buy-btn">Buy</button>
          <button type="button" class="btn btn-soft btn-sm partial-btn">Partial</button>
          <button type="button" class="btn btn-ghost-danger remove-btn" title="Remove" aria-label="Remove ${escapeHtml(item.symbol)}">${SVG_TRASH}</button>
        </div>
      </div>
    `;

    row.querySelector('.stock-ticker').textContent = item.symbol;
    row.querySelector('.stock-company').textContent = item.name || 'Equity';

    const neededStatEl = row.querySelector('.stock-needed-stat');
    updateRowTotalText(neededStatEl, item);

    const qtyInput = row.querySelector('.qty-input');
    qtyInput.value = Calc.formatQuantity(item.quantity);

    qtyInput.addEventListener('input', () => {
      const val = Number(qtyInput.value);
      if (Number.isFinite(val) && val > 0) {
        state = Calc.updateWishlist(state, wishlistId, (scoped) =>
          Calc.updateStock(scoped, item.id, { quantity: val })
        );
        saveState();
        const wl = getActiveWishlist();
        if (wl) {
          const summary = renderDetailSummary(wl);
          for (const card of els.wishlistList.querySelectorAll('.stock-card[data-item-id]')) {
            const cardItem = wl.items.find((x) => x.id === card.dataset.itemId);
            if (!cardItem) continue;
            const statEl = card.querySelector('.stock-needed-stat');
            if (statEl) updateRowTotalText(statEl, cardItem);
            const weightEl = card.querySelector('.stock-weight-pill');
            if (weightEl) {
              const cardTotal = Calc.computeItemDisplayTotal(
                cardItem,
                state.displayCurrency,
                state.fxRatesFromUsd
              );
              const pct =
                summary.wishlistTotal > 0
                  ? Math.round((cardTotal / summary.wishlistTotal) * 100)
                  : 0;
              weightEl.textContent = `${pct}%`;
            }
          }
        }
      }
    });
    qtyInput.addEventListener('change', () => {
      const val = Number(qtyInput.value);
      if (!Number.isFinite(val) || val <= 0) {
        qtyInput.value = Calc.formatQuantity(item.quantity);
      }
    });

    row.querySelector('.qty-dec').addEventListener('click', () => {
      const wl = getActiveWishlist();
      const current = wl?.items.find((x) => x.id === item.id);
      if (!current) return;
      const step = current.quantity > 1 ? 1 : 0.1;
      const nextQty = Number((current.quantity - step).toFixed(6));
      if (nextQty <= 0) return;
      setState(
        Calc.updateWishlist(state, wishlistId, (scoped) =>
          Calc.updateStock(scoped, item.id, { quantity: nextQty })
        )
      );
    });

    row.querySelector('.qty-inc').addEventListener('click', () => {
      const wl = getActiveWishlist();
      const current = wl?.items.find((x) => x.id === item.id);
      if (!current) return;
      setState(
        Calc.updateWishlist(state, wishlistId, (scoped) =>
          Calc.updateStock(scoped, item.id, { quantity: current.quantity + 1 })
        )
      );
    });

    row.querySelector('.buy-btn').addEventListener('click', () => {
      const previousState = state;
      const currentWl = getActiveWishlist();
      const prevSummary = currentWl
        ? Calc.computeWishlistSummary(currentWl, state.displayCurrency, state.fxRatesFromUsd)
        : null;
      const nextState = Calc.updateWishlist(state, wishlistId, (scoped) =>
        Calc.markAsBought(scoped, item.id)
      );
      setState(nextState);
      showToast(`${item.symbol} moved to Completed`, {
        type: 'success',
        onUndo: () => setState(previousState),
      });
      if (prevSummary) {
        checkAndCelebrateMilestone(wishlistId, prevSummary, nextState);
      }
    });

    row.querySelector('.partial-btn').addEventListener('click', () => {
      const wl = getActiveWishlist();
      const current = wl?.items.find((x) => x.id === item.id) || item;
      openPartialDialog(current);
    });

    row.querySelector('.remove-btn').addEventListener('click', () => {
      const previousState = state;
      setState(
        Calc.updateWishlist(state, wishlistId, (scoped) => Calc.removeStock(scoped, item.id))
      );
      showToast(`Removed ${item.symbol}`, {
        onUndo: () => setState(previousState),
      });
    });

    return row;
  }

  function createCompletedRow(wishlistId, item) {
    const row = document.createElement('article');
    row.className = 'stock-card is-completed';

    const [c1, c2] = getTickerColors(item.symbol);
    const boughtDate = item.boughtAt
      ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(
          new Date(item.boughtAt)
        )
      : '';

    const displayUnitPrice = Calc.convertAmount(
      item.price,
      item.currency,
      state.displayCurrency,
      state.fxRatesFromUsd
    );
    const displayTotal = Calc.computeItemDisplayTotal(
      item,
      state.displayCurrency,
      state.fxRatesFromUsd
    );

    const hasLive = typeof item.livePrice === 'number' && item.livePrice > 0 && displayUnitPrice > 0;
    let headlineVal = displayTotal;
    let headlineSub = 'Cost basis';
    let thirdLabel = 'Cost Basis';
    let thirdValue = Calc.formatMoney(displayTotal, state.displayCurrency);
    let thirdTone = '';
    let isUp = true;
    let pnlBadgeHtml = '';

    if (hasLive) {
      const liveUnitDisplay = Calc.convertAmount(
        item.livePrice,
        item.liveCurrency || item.currency,
        state.displayCurrency,
        state.fxRatesFromUsd
      );
      const liveTotalDisplay = liveUnitDisplay * item.quantity;
      const pnlAmount = liveTotalDisplay - displayTotal;
      const pnlPct = ((liveUnitDisplay - displayUnitPrice) / displayUnitPrice) * 100;
      isUp = pnlAmount >= 0;
      const sign = pnlAmount >= 0 ? '+' : '';

      headlineVal = liveTotalDisplay;
      headlineSub = `Now · vs ${Calc.formatMoney(displayTotal, state.displayCurrency)} paid`;
      thirdLabel = 'Total P&L';
      thirdValue = `${sign}${Calc.formatMoney(pnlAmount, state.displayCurrency)}`;
      thirdTone = isUp ? 'is-up' : 'is-down';
      pnlBadgeHtml = `<span class="day-badge ${thirdTone}">${sign}${pnlPct.toFixed(2)}%</span>`;
    }

    row.innerHTML = `
      <div class="stock-card-top">
        <div class="stock-id-group">
          <div class="ticker-avatar" style="background: linear-gradient(135deg, ${c1}, ${c2});">${escapeHtml(item.symbol.slice(0, 3))}</div>
          <div class="stock-meta-col">
            <div class="stock-title-row">
              <span class="stock-ticker"></span>
              <span class="tag-pill is-bought">${SVG_CHECK_CIRCLE}<span>Bought</span></span>
            </div>
            <div class="stock-company"></div>
          </div>
        </div>
        <div class="stock-sparkline-box">
          ${buildSparklineSvg(item, isUp)}
        </div>
        <div class="stock-total-col">
          <strong class="stock-total-val"></strong>
          <div class="completed-val-meta">
            ${pnlBadgeHtml}
            <small class="stock-total-sub"></small>
          </div>
        </div>
      </div>

      <div class="completed-stats-grid">
        <div class="completed-stat-cell">
          <span>Shares</span>
          <strong>${escapeHtml(Calc.formatQuantity(item.quantity))}</strong>
        </div>
        <div class="completed-stat-cell">
          <span>Buy Price</span>
          <strong>${escapeHtml(Calc.formatMoney(displayUnitPrice, state.displayCurrency))}</strong>
        </div>
        <div class="completed-stat-cell">
          <span>${thirdLabel}</span>
          <strong class="${thirdTone}">${escapeHtml(thirdValue)}</strong>
        </div>
      </div>

      <div class="stock-card-bottom">
        <span class="completed-date-row">
          ${SVG_CHECK_CIRCLE}
          <span>${boughtDate ? `Purchased ${escapeHtml(boughtDate)}` : 'Purchased'}</span>
        </span>
        <div class="stock-actions-right">
          <button type="button" class="btn btn-soft btn-sm undo-btn">Move Back</button>
          <button type="button" class="btn btn-ghost-danger remove-btn" title="Delete" aria-label="Delete ${escapeHtml(item.symbol)}">${SVG_TRASH}</button>
        </div>
      </div>
    `;

    row.querySelector('.stock-ticker').textContent = item.symbol;
    row.querySelector('.stock-company').textContent = item.name || 'Purchased stock';

    row.querySelector('.stock-total-val').textContent = Calc.formatMoney(headlineVal, state.displayCurrency);
    row.querySelector('.stock-total-sub').textContent = hasLive ? '' : headlineSub;
    if (hasLive) {
      row.querySelector('.stock-total-sub').textContent = `Paid ${Calc.formatMoney(displayTotal, state.displayCurrency)}`;
    }

    row.querySelector('.undo-btn').addEventListener('click', () => {
      setState(
        Calc.updateWishlist(state, wishlistId, (scoped) => Calc.moveBackToWishlist(scoped, item.id))
      );
    });

    row.querySelector('.remove-btn').addEventListener('click', () => {
      const previousState = state;
      setState(
        Calc.updateWishlist(state, wishlistId, (scoped) => Calc.removeStock(scoped, item.id))
      );
      showToast(`Removed ${item.symbol}`, {
        onUndo: () => setState(previousState),
      });
    });

    return row;
  }

  function renderDetailLists(summaryOverride = null) {
    const wl = getActiveWishlist();
    if (!wl) return;
    const summary =
      summaryOverride || Calc.computeWishlistSummary(wl, state.displayCurrency, state.fxRatesFromUsd);

    const rawWishlist = wl.items.filter((i) => i.status === 'wishlist' && matchesSearch(i));
    const wishlistItems = Calc.sortItems(
      rawWishlist,
      sortBy,
      state.displayCurrency,
      state.fxRatesFromUsd
    );
    const completedItems = wl.items.filter((i) => i.status === 'completed' && matchesSearch(i));

    const allWishlistItems = wl.items.filter((i) => i.status === 'wishlist');
    const budgetResult = Calc.computeBudgetMatches(
      allWishlistItems,
      availableBudget,
      state.displayCurrency,
      state.fxRatesFromUsd
    );

    if (budgetResult && allWishlistItems.length > 0 && activeView === 'wishlist') {
      els.budgetBanner.hidden = false;
      els.budgetBanner.textContent = `With ${Calc.formatMoney(budgetResult.budget, state.displayCurrency)} cash, ${budgetResult.singleAffordableCount} of ${allWishlistItems.length} stocks fit individually (up to ${budgetResult.maxComboCount} together).`;
    } else {
      els.budgetBanner.hidden = true;
    }

    const totalWishlist = allWishlistItems.length;
    const totalCompleted = wl.items.filter((i) => i.status === 'completed').length;

    els.wishlistCountBadge.textContent = String(totalWishlist);
    els.completedCountBadge.textContent = String(totalCompleted);
    els.tabWishlistCount.textContent = String(totalWishlist);
    els.tabCompletedCount.textContent = String(totalCompleted);
    els.mobileWishlistCount.textContent = String(totalWishlist);
    els.mobileCompletedCount.textContent = String(totalCompleted);
    els.clearCompletedBtn.hidden = totalCompleted === 0;

    els.wishlistList.innerHTML = '';
    const isWishlistSearchEmpty = totalWishlist > 0 && wishlistItems.length === 0;
    els.wishlistEmpty.hidden = totalWishlist > 0;
    els.wishlistSearchEmpty.hidden = !isWishlistSearchEmpty;
    if (isWishlistSearchEmpty) {
      els.wishlistSearchEmptyMsg.textContent = `No active stocks matching "${els.searchInput.value.trim()}".`;
    }
    for (const item of wishlistItems) {
      els.wishlistList.appendChild(createWishlistRow(wl.id, item, summary.wishlistTotal, budgetResult));
    }

    els.completedList.innerHTML = '';
    const isCompletedSearchEmpty = totalCompleted > 0 && completedItems.length === 0;
    els.completedEmpty.hidden = totalCompleted > 0;
    els.completedSearchEmpty.hidden = !isCompletedSearchEmpty;
    if (isCompletedSearchEmpty) {
      els.completedSearchEmptyMsg.textContent = `No completed stocks matching "${els.searchInput.value.trim()}".`;
    }
    for (const item of completedItems) {
      els.completedList.appendChild(createCompletedRow(wl.id, item));
    }
  }

  function renderDetail(wl) {
    els.activeWishlistName.textContent = wl.name;
    els.activeWishlistDesc.textContent = wl.description || '';
    els.activeWishlistDesc.hidden = !wl.description;

    const countdown = Calc.computeWishlistCountdown(wl);
    if (countdown) {
      els.activeWishlistCountdown.textContent = `${countdown.label} · ${countdown.formattedDate}`;
      els.activeWishlistCountdown.className = `countdown-pill is-${countdown.tone}`;
      els.activeWishlistCountdown.hidden = false;
    } else {
      els.activeWishlistCountdown.hidden = true;
    }

    const summary = renderDetailSummary(wl);
    const kind = getWishlistStateKind(wl, summary);
    els.detailShowcase.hidden = wl.items.length === 0;
    els.shareWishlistBtn.hidden = wl.items.length === 0;
    els.detailCompletedBanner.hidden = kind !== 'completed';

    renderDetailLists(summary);

    for (const tab of els.viewTabs.querySelectorAll('.pill-tab')) {
      const active = tab.dataset.view === activeView;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    }
    for (const mBtn of els.mobileBottomNav.querySelectorAll('.mobile-nav-btn[data-view]')) {
      mBtn.classList.toggle('is-active', mBtn.dataset.view === activeView);
    }
    renderViewVisibility();
  }

  function render() {
    els.displayCurrency.value = state.displayCurrency;
    updatePricePrefix();

    const activeWl = getActiveWishlist();
    if (!activeWl) {
      selectedWishlistId = null;
      els.wishlistsHome.hidden = false;
      els.wishlistDetail.hidden = true;
      els.mobileBottomNav.hidden = true;
      renderHome();
    } else {
      els.wishlistsHome.hidden = true;
      els.wishlistDetail.hidden = false;
      els.mobileBottomNav.hidden = false;
      renderDetail(activeWl);
    }
  }

  init();
})();
