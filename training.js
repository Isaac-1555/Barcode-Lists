/* Barcode Lists — Training walkthrough (v7.24)
 * Self-contained canvas animation with burned-in subtitles.
 * No chrome.* APIs: works as a plain file, inside the extension, or hosted anywhere.
 * Exposes window.__training for automation: seek(t), play(), pause(), exportVideo(from, to). */
(() => {
  'use strict';

  // ───────────────────────── constants ─────────────────────────

  const W = 1280, H = 720;
  const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
  const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace';
  const C = {
    text: '#e4e4e7', dim: '#a1a1aa', mute: '#71717a', white: '#ffffff',
    body: '#18181b', sidebar: '#111113', border: '#2a2a2e', surface: '#27272a', hi: '#3f3f46',
    green: '#22c55e', greenLt: '#4ade80', greenDk: '#06210f',
    red: '#f87171', redBg: '#3b1f1f', redOn: '#dc2626', redDeep: '#7f1d1d',
    purple: '#a855f7', purpleBg: '#581c87', purpleLt: '#e9d5ff',
    blueBg: '#1e1b4b', yellowBg: '#a16207', orange: '#c2410c', orangeLt: '#ffedd5',
    scrape: '#15803d', scrapeLt: '#dcfce7', yellow: '#eab308',
    siteBlue: '#2563eb', siteInk: '#111827', siteDim: '#6b7280', siteLine: '#e5e7eb', siteBg: '#f8f9fa'
  };

  // Browser window (world units)
  const BX = 60, BY = 36, BW = 1160, BH = 576;
  const CY = BY + 76, CH = BH - 76;                 // content area top / height (bottom = 612)
  const S = { x: BX, y: CY, w: 800, h: CH };        // Lexmark site area
  const P = { x: BX + 800, y: CY + 26, w: 360, h: CH - 26 }; // side-panel app area
  const SBW = 130, Mx = P.x + SBW, Mw = P.w - SBW;  // sidebar / main widths
  const STAGE_CY = 312;                             // screen-space centre of the stage above the subtitles
  const BAND_Y = 632;                               // subtitle band top

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const typed = (p, text, from = 0.15, span = 0.55) => text.slice(0, Math.round(clamp((p - from) / span, 0, 1) * text.length));

  // ───────────────────────── icons (lucide paths, same as popup.html) ─────────────────────────

  const ICONS = {
    settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/>',
    plus: '<line x1="12" x2="12" y1="5" y2="19"/><line x1="5" x2="19" y1="12" y2="12"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>',
    note: '<path d="M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11l5-5V5a2 2 0 0 0-2-2Z"/><path d="M15 3v4a2 2 0 0 0 2 2h4"/>',
    sparkles: '<path d="M10 3H8"/><path d="m15.007 5.008 3.987 3.986"/><path d="M20 15v4"/><path d="M21.174 6.813a2.82 2.82 0 0 0-3.986-3.987L3.842 16.175a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="M22 17h-4"/><path d="M4 5v4"/><path d="M6 7H2"/><path d="M9 2v2"/>',
    broom: '<path d="M11 2v2"/><path d="M12 3h-2"/><path d="M13.5 10.5 22 2"/><path d="M14.734 13.841a2 2 0 0 0-.314-2.42L12.58 9.58a2 2 0 0 0-2.421-.314l-7.657 4.461A1 1 0 0 0 2.3 15.3l6.403 6.403a1 1 0 0 0 1.571-.204z"/><path d="M20 15v4"/><path d="M22 17h-4"/><path d="M4 4v4"/><path d="m5 18 2-2"/><path d="M6 6H2"/><path d="m7.699 10.7 5.602 5.601"/>',
    eraser: '<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>',
    alert: '<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>',
    comment: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    form: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 8h6"/><path d="M9 12h6"/><path d="M9 16h4"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    puzzle: '<path d="M19.439 7.85c-.049.322.059.648.289.878l1.568 1.568c.47.47.706 1.087.706 1.704s-.235 1.233-.706 1.704l-1.611 1.611a.98.98 0 0 1-.837.276c-.47-.07-.802-.48-.968-.925a2.501 2.501 0 1 0-3.214 3.214c.446.166.855.497.925.968a.979.979 0 0 1-.276.837l-1.61 1.61a2.404 2.404 0 0 1-1.705.707 2.402 2.402 0 0 1-1.704-.706l-1.568-1.568a1.026 1.026 0 0 0-.877-.29c-.493.074-.84.504-1.02.968a2.5 2.5 0 1 1-3.237-3.237c.464-.18.894-.527.967-1.02a1.026 1.026 0 0 0-.289-.877l-1.568-1.568A2.402 2.402 0 0 1 1.998 12c0-.617.236-1.234.706-1.704L4.23 8.77c.24-.24.581-.353.917-.303.515.077.877.528 1.073 1.01a2.5 2.5 0 1 0 3.259-3.259c-.482-.196-.933-.558-1.01-1.073a1.026 1.026 0 0 1 .303-.917l1.525-1.525A2.402 2.402 0 0 1 12 1.998c.617 0 1.234.236 1.704.706l1.568 1.568c.23.23.556.338.877.29.493-.074.84-.504 1.02-.968a2.5 2.5 0 1 1 3.237 3.237c-.464.18-.894.527-.967 1.02Z"/>',
    pin: '<line x1="12" x2="12" y1="17" y2="22"/><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z"/>'
  };

  const iconCache = new Map();
  function iconSrc(name, color, filled) {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="${filled ? color : 'none'}" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`);
  }
  function preloadIcons() {
    const colors = ['#e4e4e7', '#a1a1aa', '#f87171', '#ffffff', '#ffedd5', '#dcfce7', '#e9d5ff', '#4ade80', '#9aa0a6', '#c9ced6'];
    for (const n of Object.keys(ICONS)) for (const c of colors) { const i = new Image(); i.src = iconSrc(n, c); iconCache.set(n + '|' + c, i); }
    for (const n of ['comment', 'form']) { const i = new Image(); i.src = iconSrc(n, '#a1a1aa', true); iconCache.set(n + '|' + '#a1a1aa' + '|f', i); }
  }
  let ctx = null;
  function icon(name, color, x, y, size, filled) {
    const key = name + '|' + color + (filled ? '|f' : '');
    let img = iconCache.get(key);
    if (!img) { img = new Image(); img.src = iconSrc(name, color, filled); iconCache.set(key, img); }
    if (img.complete && img.naturalWidth) ctx.drawImage(img, x, y, size, size);
  }
  // Logo embedded as an SVG data URL so the canvas stays origin-clean
  // (file:// PNGs would taint it and break video export).
  const LOGO_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c1c20"/><stop offset="1" stop-color="#09090b"/></linearGradient></defs><rect x="3" y="3" width="122" height="122" rx="27" fill="url(#g)" stroke="#22c55e" stroke-width="5"/><g fill="#22c55e"><rect x="19" y="31" width="4" height="66" rx="1.2"/><rect x="27" y="31" width="2.5" height="66" rx="1"/><rect x="33.5" y="31" width="6" height="66" rx="1.4"/><rect x="44" y="31" width="2.5" height="66" rx="1"/><rect x="50.5" y="31" width="4" height="66" rx="1.2"/><rect x="59" y="31" width="2.5" height="66" rx="1"/></g><rect x="73" y="34" width="37" height="60" rx="7" fill="none" stroke="#4ade80" stroke-width="4.5"/><g fill="#4ade80"><rect x="80" y="46" width="4" height="4" rx="1"/><rect x="80" y="62" width="4" height="4" rx="1"/><rect x="80" y="78" width="4" height="4" rx="1"/></g><g stroke="#4ade80" stroke-width="4" stroke-linecap="round"><path d="M89 48h13"/><path d="M89 64h13"/><path d="M89 80h13"/></g></svg>';
  const logoImg = new Image(); logoImg.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(LOGO_SVG);

  // ───────────────────────── layout helpers (world rects) ─────────────────────────

  const L = {
    settings: () => [P.x + 24, P.y + 26, 22, 22],
    trash: () => [P.x + 48, P.y + 26, 22, 22],
    logout: () => [P.x + 72, P.y + 26, 22, 22],
    plus: () => [P.x + 96, P.y + 26, 22, 22],
    sync: () => [P.x + 6, P.y + 31, 14, 14],
    store: () => [P.x + 6, P.y + 4, 100, 18],
    listRow: (s, name) => { const i = s.panel.lists.findIndex(l => l.name === name); return i < 0 ? null : [P.x + 6, P.y + 54 + i * 32 + (name === 'Bakery' && s.panel.drag != null ? s.panel.drag : 0), SBW - 12, 28]; },
    listCheck: (s, name) => { const r = L.listRow(s, name); return r && [r[0] + 6, r[1] + 9, 11, 11]; },
    listTrash: (s, name) => { const r = L.listRow(s, name); return r && [r[0] + r[2] - 22, r[1] + 7, 14, 14]; },
    sidebar: () => [P.x, P.y, SBW, P.h],
    name: () => [Mx + 8, P.y + 4, Mw - 16, 24],
    status: () => [Mx + 8, P.y + 27, Mw - 16, 16],
    input: s => [Mx + 8, P.y + 30 + (s.panel.status ? 14 : 0), Mw - 16, 26],
    btn: (s, i) => [Mx + 8 + i * 30, P.y + 62 + (s.panel.status ? 14 : 0), 26, 26],
    row: (s, v) => { let y = P.y + 96 + (s.panel.status ? 14 : 0); for (const b of s.panel.barcodes) { const h = b.comment ? 40 : 24; if (b.v === v) return [Mx + 6, y, Mw - 12, h]; y += h + 4; } return null; },
    rowIcon: (s, v, k) => { const r = L.row(s, v); return r && [r[0] + r[2] - 72 + k * 18, r[1] + 6, 12, 12]; },
    rows: s => { const n = s.panel.barcodes.length; return [Mx + 6, P.y + 96 + (s.panel.status ? 14 : 0), Mw - 12, Math.max(28, n * 28)]; },
    loginStore: () => [P.x + 70, P.y + 150, 220, 30],
    loginPass: () => [P.x + 70, P.y + 190, 220, 30],
    loginBtn: () => [P.x + 70, P.y + 232, 220, 30],
    // Lexmark site
    heading: () => [S.x + 16, S.y + 52, 320, 36],
    createBtn: () => [S.x + S.w - 140, S.y + 54, 116, 34],
    createInput: () => [S.x + 244, S.y + 218, 312, 34],
    createConfirm: () => [S.x + 466, S.y + 268, 90, 32],
    addSigns: () => [S.x + 24, S.y + 108, 124, 32],
    dropdownItem: i => [S.x + 24, S.y + 144 + i * 28, 190, 28],
    signsTable: () => [S.x + 24, S.y + 160, S.w - 48, 220],
    signRow: i => [S.x + 24, S.y + 190 + i * 40, S.w - 48, 40],
    signCheck: i => [S.x + 38, S.y + 202 + i * 40, 16, 16],
    selectAll: () => [S.x + 30, S.y + 162, 110, 22],
    searchBox: () => [S.x + 24, S.y + 108, 280, 34],
    searchBtn: () => [S.x + 316, S.y + 108, 90, 34],
    resultRow: i => [S.x + 24, S.y + 188 + i * 40, S.w - 48, 40],
    resultCheck: i => [S.x + 36, S.y + 200 + i * 40, 16, 16],
    resultAdd: i => [S.x + S.w - 100, S.y + 195 + i * 40, 76, 26],
    templateDialog: () => [S.x + 120, S.y + 70, 560, 400],
    templateCard: i => [S.x + 150 + (i % 4) * 128, S.y + 130 + Math.floor(i / 4) * 104, 116, 84],
    applyBtn: () => [S.x + 590, S.y + 426, 66, 32],
    saveBtn: () => [S.x + 24, S.y + 300, 100, 36],
    price1: () => [S.x + 24, S.y + 130, 220, 34],
    price2: () => [S.x + 24, S.y + 186, 220, 34],
    webstoreAdd: () => [S.x + 600, S.y + 120, 120, 38],
    webstoreCard: () => [S.x + 60, S.y + 80, 680, 150],
    updateBtn: () => [S.x + 24, S.y + 66, 96, 34],
    extCard: () => [S.x + 24, S.y + 120, S.w - 48, 96],
    errorBanner: () => [S.x + 24, S.y + 108, 320, 36],
    changeTemplate: () => [S.x + 160, S.y + 108, 150, 32],
    sheetGrid: () => ({ gx: S.x + 44, gy: S.y + 112, cw: [128, 118, 74, 88, 26, 26, 26, 186], rh: 28, rows: 7 }),
    sheetColH: () => { const g = L.sheetGrid(); const hx = g.gx + g.cw.slice(0, 7).reduce((a, b) => a + b, 0); return [hx, g.gy - 20, g.cw[7], g.rh * g.rows + 20]; },
    // browser chrome
    puzzle: () => [BX + BW - 112, BY + 46, 24, 24],
    ext: () => [BX + BW - 74, BY + 47, 22, 22],
    url: () => [BX + 116, BY + 46, BW - 236, 24]
  };

  // ───────────────────────── state ─────────────────────────

  function initialState() {
    return {
      browser: { url: 'lexmark.signage/AllBatches', tab: 'Lexmark — All Batches', badge: false },
      site: {
        page: 'batches', modal: null, batchName: '', dropdown: false, error: false,
        batches: [{ name: 'Weekly 07-28', count: 42, date: 'Jul 28' }, { name: 'Produce promo', count: 18, date: 'Aug 2' }],
        activeBatch: null, signs: [], results: [], search: '', typed: '',
        templatePick: null, templateAll: false, edit: null, scrapeProgress: 0
      },
      panel: {
        screen: 'app', store: 'FMC07', sync: 'green',
        lists: [{ name: 'Dairy', active: true }, { name: 'Produce' }, { name: 'Frozen' }, { name: "Managers' Specials", important: true }],
        barcodes: [{ v: '012345678905' }, { v: '627987172973' }],
        input: '', inputFocus: false, toast: null, status: null, tco: false, running: false,
        modal: null, commentOpen: null, loginStore: '', loginPass: '', nameEditing: false, alertOn: false,
        multiSelect: false, selected: [], runToast: false, purpleCount: 0, sheet: null
      },
      keys: null, endcard: 0, sheetNote: 0
    };
  }

  // ───────────────────────── script ─────────────────────────
  // Step: { d: seconds, cap: subtitle, apply(s), anim(s, p), after: fraction when apply fires,
  //         hl: rect | (s)=>rect, view: 'full'|'panel'|'site'|'toolbar', note: label, click: bool }

  const CHAPTERS = [
    { title: 'Welcome — what Barcode Lists does', steps: [
      { d: 6, cap: 'Barcode Lists saves a barcode once — then types it into Lexmark for you, every week.', view: 'full' },
      { d: 6, cap: 'It lives in Chrome\u2019s side panel: your lists on the left, the barcodes of the open list on the right.', view: 'panel', hl: () => [P.x, P.y, P.w, P.h], note: 'Side panel' },
      { d: 6, cap: 'Bring barcodes in by typing, pasting, an Excel import — or by copying them straight off a Lexmark page.', view: 'full', hl: () => [S.x, S.y, S.w, S.h], note: 'Lexmark — the ordering site' },
      { d: 6, cap: 'Then one click creates the batch on Lexmark, adds every sign, and sets TCO prices and templates.', view: 'panel', hl: s => L.btn(s, 2), note: 'Blue button — Create batch and auto-add' }
    ] },

    { title: 'Install, pin, open, update check', steps: [
      { d: 6, cap: 'Install from the Chrome Web Store: open the listing, click Add to Chrome, then Add extension.', view: 'site', hl: () => L.webstoreAdd(), note: 'Add to Chrome',
        apply: s => { s.site.page = 'webstore'; s.browser.url = 'chromewebstore.google.com/detail/barcode-lists'; s.browser.tab = 'Chrome Web Store'; } },
      { d: 6, cap: 'Pin it: click the puzzle-piece icon in the toolbar, then the pin next to Barcode Lists.', view: 'toolbar', hl: () => L.puzzle(), note: 'Extensions',
        apply: s => { s.site.page = 'none'; s.browser.url = 'lexmark.signage/AllBatches'; s.browser.tab = 'Lexmark — All Batches'; s.panel.screen = 'none'; } },
      { d: 6, cap: 'Click the Barcode Lists icon — the side panel opens beside whatever page you are on.', view: 'toolbar', hl: () => L.ext(), note: 'Barcode Lists icon', click: true,
        apply: s => { s.panel.screen = 'login'; } },
      { d: 7, cap: 'Standing rule: before every shift, open chrome://extensions, turn on Developer mode and click Update.', view: 'site', hl: () => L.updateBtn(), note: 'Update',
        apply: s => { s.site.page = 'extensions'; s.browser.url = 'chrome://extensions'; s.browser.tab = 'Extensions'; },
        anim: (s, p) => { s.browser.url = 'chrome://extensions'.slice(0, Math.max(0, Math.round(ease(p / 0.4) * 21))); } },
      { d: 6, cap: 'Confirm the card shows version 7.24 or newer. Older versions miss automation fixes.', view: 'site', hl: () => L.extCard(), note: 'Version 7.24' },
      { d: 5, cap: 'Use Chrome, Edge, Brave or Opera. Firefox and Safari are not supported — they have no side panel.', view: 'site' }
    ] },

    { title: 'Login and store account', steps: [
      { d: 6, cap: 'First time here? Type your store number — for example FMC07 — and a password.', view: 'panel', hl: () => L.loginStore(), inputFocus: true,
        apply: s => { s.site.page = 'batches'; s.browser.url = 'lexmark.signage/AllBatches'; s.browser.tab = 'Lexmark — All Batches'; },
        anim: (s, p) => { s.panel.loginStore = typed(p, 'FMC07', 0.1, 0.35); s.panel.loginPass = '•'.repeat(typed(p, 'fmc07pw', 0.5, 0.35).length); } },
      { d: 5, cap: 'Click Login. A new store account is created automatically on first login.', view: 'panel', hl: () => L.loginBtn(), note: 'Login', after: 0.45,
        apply: s => { s.panel.screen = 'app'; s.panel.toast = 'Welcome, FMC07'; } },
      { d: 6, cap: 'Whoever logs in first with a store number sets its password — so use your own, not the placeholder.', view: 'panel' },
      { d: 6, cap: 'After login the panel shows your lists. The dot next to the store number turns green when the cloud is connected.', view: 'panel', hl: () => L.sync(), note: 'Green = connected' },
      { d: 6, cap: 'Logging out: click the logout icon in the sidebar header. Lists stay on this computer, hidden until the next login.', view: 'panel', hl: () => L.logout(), note: 'Logout' }
    ] },

    { title: 'Lists: create, rename, reorder, important, trash', steps: [
      { d: 5, cap: 'Create a list: click the plus button in the sidebar header.', view: 'panel', hl: () => L.plus(), note: 'New list', after: 0.45,
        apply: s => { s.panel.lists.forEach(l => l.active = false); s.panel.lists.push({ name: 'New List', active: true }); s.panel.barcodes = []; } },
      { d: 6, cap: 'A list called New List appears and becomes active. Type the real name — Bakery — and press Enter.', view: 'panel', hl: () => L.name(), note: 'List name', after: 0.35,
        apply: s => { const l = s.panel.lists.find(l => l.name === 'New List'); if (l) l.name = 'Bakery'; s.panel.nameEditing = false; },
        anim: (s, p) => { if (p >= 0.35) { s.panel.nameEditing = true; const l = s.panel.lists.find(l => l.name === 'New List' || l.name === 'Bakery'); if (l) l.name = typed(p, 'Bakery', 0.35, 0.4) || 'New List'; } if (p > 0.8) s.panel.nameEditing = false; } },
      { d: 5, cap: 'Rename any list later by clicking its name at the top of the panel and editing it.', view: 'panel', hl: () => L.name(), note: 'Click the name to rename' },
      { d: 6, cap: 'Reorder lists: press and drag a list up or down in the sidebar. The new order saves and syncs.', view: 'panel', hl: s => L.listRow(s, 'Bakery'), after: 0.75,
        apply: s => { const i = s.panel.lists.findIndex(l => l.name === 'Bakery'); const [m] = s.panel.lists.splice(i, 1); s.panel.lists.splice(1, 0, m); },
        anim: (s, p) => { s.panel.drag = p < 0.75 ? lerp(0, -2 * 32, ease((p - 0.25) / 0.5)) : null; } },
      { d: 6, cap: 'Mark a list important with the red exclamation button. Important lists pulse red until you turn it off.', view: 'panel', hl: s => L.btn(s, 4), note: 'Important', after: 0.45,
        apply: s => { s.panel.alertOn = true; s.panel.lists.find(l => l.name === 'Bakery').important = true; } },
      { d: 5, cap: 'Lists sent as important from the phone app glow red too. Treat them as priority — for example promotions.', view: 'panel', hl: s => L.listRow(s, "Managers' Specials"), note: 'Important list — red glow' },
      { d: 5, cap: 'A green pulse means the list arrived from another device and has not been opened yet. Click it once to clear it.', view: 'panel', hl: s => L.listRow(s, 'Frozen'), note: 'New from another device', after: 0.5,
        apply: s => { s.panel.lists.find(l => l.name === 'Frozen').unopened = false; },
        anim: (s, p) => { s.panel.lists.find(l => l.name === 'Frozen').unopened = p < 0.5; } },
      { d: 7, cap: 'Delete a list with the trash icon on its sidebar row, then confirm. It goes to the Trash — nothing is lost.', view: 'panel', hl: s => L.listTrash(s, 'Bakery'), note: 'Delete list', after: 0.45,
        apply: s => { const i = s.panel.lists.findIndex(l => l.name === 'Bakery'); const [m] = s.panel.lists.splice(i, 1); s.panel.trash = [{ name: m.name, count: 3 }]; s.panel.lists[0].active = true; s.panel.modal = null; s.panel.toast = 'Moved to trash'; },
        anim: (s, p) => { if (p >= 0.45 && p < 0.75) s.panel.modal = { type: 'confirm', name: 'Bakery' }; } },
      { d: 7, cap: 'To get it back: open Trash in the sidebar header and click Restore. Empty Trash deletes forever.', view: 'panel', hl: () => L.trash(), note: 'Trash', after: 0.4,
        apply: s => { s.panel.lists.push({ name: 'Bakery (restored)' }); s.panel.trash = []; s.panel.modal = null; s.panel.toast = 'Restored "Bakery"'; },
        anim: (s, p) => { if (p >= 0.4 && p < 0.78) { s.panel.modal = { type: 'trash' }; s.panel.toast = null; } } }
    ] },

    { title: 'Barcodes: add, comments, undo, search on site', steps: [
      { d: 6, cap: 'Open the list, click the barcode box, type or scan a barcode and press Enter. Numbers only.', view: 'panel', hl: s => L.input(s), note: 'Enter barcode(s)', after: 0.7,
        apply: s => { s.panel.lists.forEach(l => l.active = false); s.panel.lists[0].active = true; s.panel.barcodes = [{ v: '012345678905' }, { v: '627987172973' }, { v: '055000042611' }]; s.panel.input = ''; s.panel.toast = 'Added 1 barcode(s)'; },
        anim: (s, p) => { s.panel.inputFocus = true; if (p < 0.7) { s.panel.lists.forEach(l => l.active = false); s.panel.lists[0].active = true; s.panel.barcodes = [{ v: '012345678905' }, { v: '627987172973' }]; s.panel.input = typed(p, '055000042611', 0.15, 0.5); } } },
      { d: 6, cap: 'Pasting a whole column works too — one barcode per line. Duplicates are skipped and a toast reports the result.', view: 'panel', hl: s => L.input(s), after: 0.5,
        apply: s => { s.panel.barcodes.push({ v: '070000000001' }, { v: '070000000002' }); s.panel.input = ''; s.panel.toast = 'Added 2 barcode(s) · 1 duplicate'; },
        anim: (s, p) => { if (p < 0.5) s.panel.input = '070000000001\n070000000002\n012345678905'; } },
      { d: 6, cap: 'Deleted one by mistake? Press Ctrl+Z (Command+Z on Mac). The barcode returns to its exact spot, comment and all.', view: 'panel', hl: s => L.rowIcon(s, '070000000002', 3), note: 'Delete', after: 0.35,
        anim: (s, p) => { if (p >= 0.35 && p < 0.6) s.panel.barcodes = s.panel.barcodes.filter(b => b.v !== '070000000002'); if (p >= 0.5 && p < 0.92) s.keys = 'Ctrl + Z'; if (p >= 0.6) s.panel.toast = 'Restored to its original spot'; } },
      { d: 7, cap: 'Add a note with the comment icon — up to 250 characters, for example On sale this week.', view: 'panel', hl: s => L.rowIcon(s, '012345678905', 0), note: 'Comment', after: 0.4,
        apply: s => { s.panel.barcodes.find(b => b.v === '012345678905').comment = 'On sale this week'; s.panel.commentOpen = null; },
        anim: (s, p) => { if (p >= 0.4) { s.panel.commentOpen = '012345678905'; const b = s.panel.barcodes.find(b => b.v === '012345678905'); b.comment = typed(p, 'On sale this week', 0.45, 0.4); if (p > 0.88) s.panel.commentOpen = null; } } },
      { d: 7, cap: 'Two special lines matter: TCO Price: 4.99 and Ticket Size: r9. Either one switches the blue button to the yellow broom.', view: 'panel', hl: s => L.btn(s, 2), note: 'Yellow broom', after: 0.55,
        apply: s => { s.panel.barcodes.find(b => b.v === '627987172973').comment = 'TCO Price: 4.99\nTicket Size: r9'; s.panel.tco = true; s.panel.commentOpen = null; },
        anim: (s, p) => { if (p >= 0.15) { s.panel.commentOpen = '627987172973'; const b = s.panel.barcodes.find(b => b.v === '627987172973'); const t = typed(p, 'TCO Price: 4.99\nTicket Size: r9', 0.15, 0.45); b.comment = t; if (p >= 0.55) s.panel.tco = true; if (p > 0.85) s.panel.commentOpen = null; } } },
      { d: 6, cap: 'To search on Lexmark: open Lexmark in a tab of the same window, then click the magnifier on the barcode row.', view: 'full', hl: s => L.rowIcon(s, '012345678905', 2), note: 'Search on site', after: 0.45,
        apply: s => { s.site.page = 'library'; s.site.typed = '012345678905'; s.site.results = [{ v: '012345678905', desc: 'Milk 2L', checked: false, added: false }]; s.panel.barcodes.find(b => b.v === '012345678905').purple = true; s.panel.toast = 'Searched: 012345678905'; } },
      { d: 6, cap: 'The extension types the number into Lexmark\u2019s search box and clicks search. Searched barcodes turn purple.', view: 'site', hl: () => L.searchBox(), note: 'Typed for you' },
      { d: 5, cap: 'Purple markers are per list. Clear them for the open list with the purple eraser button.', view: 'panel', hl: s => L.btn(s, 3), note: 'Clear purple markers', after: 0.45,
        apply: s => { s.panel.barcodes.forEach(b => b.purple = false); s.panel.toast = 'Cleared 1 marker'; } },
      { d: 6, cap: 'Every row also has a form icon: save a sign template and price text for that UPC. More on forms in the automation chapter.', view: 'panel', hl: s => L.rowIcon(s, '627987172973', 1), note: 'Sign form' }
    ] },

    { title: 'Import from Excel', steps: [
      { d: 5, cap: 'Click the upload button and choose an .xlsx or .xls file.', view: 'panel', hl: s => L.btn(s, 0), note: 'Upload Excel', after: 0.45,
        apply: s => { s.panel.modal = { type: 'review' }; },
        anim: (s, p) => { if (p >= 0.45 && p < 0.75) s.panel.toast = 'Processing Excel...'; } },
      { d: 6, cap: 'The importer finds the column headed UPC within the first 10 rows of each sheet. Spaces and dashes are stripped.', view: 'panel', hl: () => [P.x + 12, P.y + 64, P.w - 24, 120], note: 'UPC column' },
      { d: 7, cap: 'A TCO Price column becomes a TCO Price comment. A TICKET SIZE column becomes a Ticket Size line.', view: 'panel', hl: () => [P.x + 150, P.y + 70, P.w - 170, 110], note: 'Saved as comments' },
      { d: 6, cap: 'In TCO sheets, a note in column H containing no or change skips that row — so keep notes in column H.', view: 'site', hl: () => L.sheetColH(), note: 'Column H — position, not the header name',
        apply: s => { s.site.page = 'sheet'; } },
      { d: 6, cap: 'The Review window lists every barcode with a checkbox. Badges show the TCO price, ticket size, Already in list and Exists.', view: 'panel', hl: () => [P.x + 12, P.y + 64, P.w - 24, 150] },
      { d: 7, cap: 'Remove last digit (check digit) is off by default. 12-digit UPCs already lose their check digit automatically.', view: 'panel', hl: () => [P.x + 14, P.y + 40, 220, 18], note: 'Off by default' },
      { d: 5, cap: 'Uncheck anything you do not want, then click Add Selected.', view: 'panel', hl: () => [P.x + P.w - 100, P.y + P.h - 42, 84, 26], note: 'Add Selected', after: 0.5,
        apply: s => { s.panel.modal = null; s.panel.lists.forEach(l => l.active = false); s.panel.lists.push({ name: 'TCO Aug 7', active: true }); s.panel.barcodes = [{ v: '627987172973', comment: 'TCO Price: 4.99\nTicket Size: r9' }, { v: '062000001234', comment: 'TCO Price: 3.49\nTicket Size: 9' }, { v: '012345678905', comment: 'TCO Price: 5.49' }]; s.panel.toast = 'Added 3 barcode(s)'; } },
      { d: 5, cap: 'A new list is created, named after the file — not the sheet.', view: 'panel', hl: s => L.listRow(s, 'TCO Aug 7'), note: 'Named after the file' }
    ] },

    { title: 'Copy UPCs from a Lexmark page', steps: [
      { d: 6, cap: 'Need the UPCs that are already on a Lexmark page? Open that tab and click the green note button.', view: 'full', hl: s => L.btn(s, 1), note: 'Copy UPCs from this page', after: 0.45,
        apply: s => { s.panel.lists.forEach(l => l.active = false); s.panel.lists[0].active = true; s.panel.barcodes = [{ v: '012345678905' }, { v: '627987172973' }]; s.site.page = 'signs'; s.site.activeBatch = 'Weekly 07-28'; s.site.signs = [{ v: '062000001234' }, { v: '070000000001' }, { v: '070000000002' }, { v: '055000042611' }]; s.panel.toast = 'Processing page 1...'; } },
      { d: 7, cap: 'It reads every UPC row on the page — and keeps following pages until the last row. There is no row cap.', view: 'site', hl: () => L.signsTable(), note: 'Reading rows…',
        apply: s => { s.site.scrapeProgress = 1; },
        anim: (s, p) => { s.site.scrapeProgress = ease((p - 0.1) / 0.7); s.panel.toast = `Page 1 · ${Math.round(4 * s.site.scrapeProgress)} UPC(s)`; } },
      { d: 6, cap: 'Numbers only. Duplicates and codes already in the list are skipped; the rest merge into the open list.', view: 'full', hl: () => [P.x, P.y, P.w, P.h],
        apply: s => { s.panel.barcodes = [{ v: '012345678905' }, { v: '627987172973' }, { v: '062000001234' }, { v: '070000000001' }, { v: '070000000002' }, { v: '055000042611' }]; s.panel.toast = 'Added 4 UPC(s), 0 duplicates'; } },
      { d: 5, cap: 'The tab is left on the last page. Copied UPCs behave like any other barcode — comment them or run them in a batch.', view: 'panel' }
    ] },

    { title: 'Automation: blue button, yellow broom, sign forms', steps: [
      { d: 7, cap: 'Golden rule: open Lexmark in the same window as the panel, go to the ALL BATCHES page, then press the button.', view: 'site', hl: () => L.heading(), note: 'Start here — ALL BATCHES',
        apply: s => { s.site.page = 'batches'; s.site.activeBatch = null; s.site.signs = []; s.panel.toast = null; s.panel.barcodes = [{ v: '012345678905' }, { v: '627987172973' }, { v: '055000042611' }]; } },
      { d: 6, cap: 'Never start from a batch page or a sign editor — that causes Content not found and stuck runs.', view: 'site', hl: () => L.errorBanner(), note: 'Content not found',
        apply: s => { s.site.page = 'batch'; s.site.activeBatch = 'Weekly 07-28'; s.site.error = true; } },
      { d: 7, cap: 'Back on ALL BATCHES: open the list and click the blue sparkles button. Lexmark asks for a batch name — the extension types the list name and clicks Create.', view: 'full', hl: s => L.btn(s, 2), note: 'Create batch and auto-add', after: 0.35,
        apply: s => { s.site.page = 'batches'; s.site.error = false; s.site.modal = 'create'; },
        anim: (s, p) => { s.site.batchName = typed(p, 'Dairy', 0.5, 0.3); if (p >= 0.88) { s.site.modal = null; s.site.page = 'batch'; s.site.activeBatch = 'Dairy'; s.site.signs = []; } } },
      { d: 6, cap: 'The new batch opens. Then Add signs → Item Library, and for every barcode: type it, search, tick the result, add.', view: 'site', hl: () => L.addSigns(), note: 'Add signs', after: 0.5,
        apply: s => { s.site.page = 'library'; s.site.results = []; s.site.typed = ''; s.site.search = ''; },
        anim: (s, p) => { s.site.dropdown = p >= 0.3 && p < 0.5; if (p >= 0.3 && p < 0.5) s.site.page = 'batch'; } },
      { d: 9, cap: 'Watch the progress line — List Dairy: 1 of 3 — and the Don\u2019t click away pop-up. Do not switch tabs or click the site while it runs.', view: 'full', hl: () => L.status(), note: 'Live progress',
        apply: s => { s.panel.running = true; s.panel.runToast = true; s.panel.status = 'List Dairy: 3/3 055000042611'; s.site.results = [{ v: '012345678905', desc: 'Milk 2L', checked: true, added: true }, { v: '627987172973', desc: 'Cheddar 400g', checked: true, added: true }, { v: '055000042611', desc: 'Yogurt 750g', checked: true, added: true }]; s.site.typed = '055000042611'; s.site.search = '055000042611'; },
        anim: (s, p) => {
          const seq = [[0, '012345678905', 'Milk 2L'], [0.33, '627987172973', 'Cheddar 400g'], [0.66, '055000042611', 'Yogurt 750g']];
          let k = 0; for (let i = 0; i < seq.length; i++) if (p >= seq[i][0]) k = i;
          const [start, v, desc] = seq[k]; const q = clamp((p - start) / 0.33, 0, 1);
          const prev = seq.slice(0, k).map(([, v, d]) => ({ v, desc: d, checked: true, added: true }));
          s.site.results = [...prev, { v, desc, checked: q > 0.6, added: q > 0.8 }];
          s.site.typed = q < 0.4 ? typed(q, v, 0, 0.4) : v; s.site.search = v;
          s.panel.status = `List Dairy: ${k + 1}/3 ${v}`; s.panel.barcodes.forEach(b => b.purple = false);
        } },
      { d: 5, cap: 'Click the same button to stop early — it turns into a red stop square while a run is in progress.', view: 'panel', hl: s => L.btn(s, 2), note: 'Stop', after: 0.55,
        apply: s => { s.panel.running = false; s.panel.runToast = false; s.panel.status = null; s.panel.toast = 'Auto-add stopped'; },
        anim: (s, p) => { if (p < 0.55) { s.panel.running = true; s.panel.runToast = true; s.panel.status = 'List Dairy: 3/3 055000042611'; } } },
      { d: 6, cap: 'UPCs with 5 digits or fewer are never searched. They come back in the Skipped UPCs dialog, each with a search button.', view: 'panel', after: 0.3,
        apply: s => { s.panel.modal = { type: 'skipped', items: ['12345', '9021'] }; } },
      { d: 7, cap: 'Sign forms: click the form icon on a row to save a Normal (12, 1, 4, 9, i9) or Random Weight (r1, r4, r9) template with a price and text.', view: 'panel', hl: s => L.rowIcon(s, '012345678905', 1), note: 'Sign form', after: 0.45,
        apply: s => { s.panel.modal = { type: 'form', v: '012345678905' }; },
        anim: (s, p) => { if (p >= 0.45) { s.panel.modal = { type: 'form', v: '012345678905', price: typed(p, '4.99', 0.6, 0.25), desc: typed(p, 'Club pack price', 0.8, 0.15) }; } } },
      { d: 7, cap: 'Blue applies each form\u2019s template card, then fills only the fields you entered. Random Weight converts kg to lb (2.20462) when one price is left empty.', view: 'site', hl: () => L.templateCard(0), note: 'Template card per ticket size',
        apply: s => { s.panel.modal = null; s.panel.barcodes.find(b => b.v === '012345678905').form = true; s.panel.toast = 'Form saved'; s.site.page = 'template'; s.site.templatePick = '12'; } },
      { d: 6, cap: 'TCO lists: when any comment has a TCO Price or Ticket Size line, the blue button becomes the yellow broom.', view: 'panel', hl: s => L.btn(s, 2), note: 'Yellow broom',
        apply: s => { s.site.page = 'batch'; s.site.templatePick = null; s.panel.lists.forEach(l => l.active = false); const t = s.panel.lists.find(l => l.name === 'TCO Aug 7'); if (t) t.active = true; s.panel.barcodes = [{ v: '627987172973', comment: 'TCO Price: 4.99\nTicket Size: r9' }, { v: '062000001234', comment: 'TCO Price: 3.49\nTicket Size: 9' }]; s.panel.tco = true; } },
      { d: 7, cap: 'With ticket sizes, yellow picks the matching template card for each UPC, then sets that sign\u2019s sale price field.', view: 'site', hl: () => L.templateCard(7), note: 'r9 card',
        apply: s => { s.site.page = 'template'; s.site.templatePick = 'r9'; } },
      { d: 6, cap: 'Random-weight sizes also fill the per-pound price — the kg price divided by 2.20462.', view: 'site', hl: () => L.price2(), note: '4.99 ÷ 2.20462 = 2.26',
        apply: s => { s.site.page = 'edit'; s.site.edit = { size: 'r9', price1: '4.99', price2: '2.26' }; } },
      { d: 6, cap: 'Legacy sheets without ticket sizes use one template for the whole batch, then the price pass.', view: 'site', hl: () => L.templateCard(0), note: '12up Managers\u2019 Special',
        apply: s => { s.site.edit = null; s.site.page = 'template'; s.site.templatePick = '12'; s.site.templateAll = true; } },
      { d: 6, cap: 'Several lists at once: tick the checkboxes beside the lists, then click the button. Each list becomes its own batch.', view: 'panel', hl: () => L.sidebar(), note: 'Multi-list run', after: 0.5,
        apply: s => { s.panel.multiSelect = true; s.panel.selected = ['Dairy', 'Produce']; } }
    ] },

    { title: 'Cloud sync and offline', steps: [
      { d: 6, cap: 'Sync is automatic. Every add, edit and delete is pushed to your store\u2019s private cloud whenever you are online.', view: 'panel', hl: () => L.sync(), note: 'Sync is automatic',
        apply: s => { s.panel.multiSelect = false; s.panel.selected = []; } },
      { d: 6, cap: 'Green dot: connected. Yellow, pulsing: syncing. Red: offline — keep working, it syncs when you are back.', view: 'panel', hl: () => L.sync(), note: 'Store sync status',
        apply: s => { s.panel.sync = 'red'; },
        anim: (s, p) => { s.panel.sync = p < 0.33 ? 'green' : p < 0.66 ? 'yellow' : 'red'; } },
      { d: 6, cap: 'Lists shared from the phone app appear automatically. If the panel is closed, the toolbar icon shows a red NEW badge.', view: 'toolbar', hl: () => L.ext(), note: 'NEW list from the phone app',
        apply: s => { s.browser.badge = true; s.panel.sync = 'green'; } },
      { d: 5, cap: 'The same store login works on several computers — one login per device at a time.', view: 'full',
        apply: s => { s.browser.badge = false; } }
    ] },

    { title: 'Troubleshooting, support, and what to download', steps: [
      { d: 7, cap: 'Content not found? You are not on ALL BATCHES. Go there, refresh the page, and start again — that is the whole fix.', view: 'site', hl: () => L.errorBanner(), note: 'Content not found', after: 0.6,
        apply: s => { s.site.modal = null; s.site.page = 'batch'; s.site.activeBatch = 'Weekly 07-28'; s.site.error = false; },
        anim: (s, p) => { s.site.error = p < 0.6; if (p >= 0.6) s.site.page = 'batches'; } },
      { d: 6, cap: 'Yellow broom missing? The list has no TCO Price or Ticket Size comment — check the spelling.', view: 'panel', hl: s => L.btn(s, 2), note: 'Still blue = no TCO line',
        apply: s => { s.panel.tco = false; s.panel.barcodes = [{ v: '012345678905' }]; } },
      { d: 6, cap: 'TCO prices wrong or missing? Check the Excel file\u2019s headers and values — not the extension.', view: 'site', hl: () => L.sheetColH(), note: 'Fix the file, re-import, run again',
        apply: s => { s.site.page = 'sheet'; } },
      { d: 6, cap: 'Missing XPath means automation is not configured. Email Isaac — do not guess values in Settings.', view: 'panel', hl: () => [P.x + 12, P.y + 30, P.w - 24, 200], note: 'Settings — owner only',
        apply: s => { s.site.modal = null; s.site.page = 'batches'; s.site.error = false; s.panel.modal = { type: 'settings' }; } },
      { d: 7, cap: 'Bug reports: store number, extension version, what you clicked, the exact error text, and a screenshot.', view: 'full',
        apply: s => { s.panel.modal = null; s.site.modal = null; s.site.page = 'batches'; s.site.error = false; s.site.activeBatch = null; } },
      { d: 9, cap: 'Need every step in writing? Download the full SOP — the green button at the top right of this page.', view: 'full', endcard: true }
    ] }
  ];

  // ───────────────────────── timeline ─────────────────────────

  const STEPS = [];
  CHAPTERS.forEach((ch, ci) => {
    ch.index = ci;
    ch.steps.forEach((st, si) => {
      st.ch = ci; st.idx = si; st.start = STEPS.reduce((a, x) => a + x.d, 0);
      STEPS.push(st);
      if (si === 0) ch.start = st.start;
      ch.end = st.start + st.d;
    });
  });
  const TOTAL = STEPS.reduce((a, x) => a + x.d, 0);

  function stepIndexAt(t) {
    let i = STEPS.length - 1;
    for (let k = 0; k < STEPS.length; k++) if (t < STEPS[k].start + STEPS[k].d) { i = k; break; }
    return i;
  }

  function stateAt(t) {
    const i = stepIndexAt(t), st = STEPS[i], p = clamp((t - st.start) / st.d, 0, 1);
    const s = initialState();
    for (let k = 0; k < i; k++) { const a = STEPS[k].apply; if (a) a(s); }
    const gate = st.after === undefined ? 0 : st.after;
    if (p >= gate && st.apply) st.apply(s);
    if (st.anim) st.anim(s, p, t);
    s.p = p; s.t = t; s.step = st; s.index = i;
    s.hl = st.hl ? (typeof st.hl === 'function' ? st.hl(s) : st.hl) : null;
    s.endcard = st.endcard ? clamp((p - 0.1) / 0.35, 0, 1) : 0;
    return s;
  }

  // ───────────────────────── camera ─────────────────────────

  const VIEWS = { full: { k: 1 }, panel: { k: 1.6 }, site: { k: 1.25 }, toolbar: { k: 2.2 } };

  function camTarget(st, s) {
    const v = VIEWS[st.view || 'full'] || VIEWS.full;
    const k = v.k;
    let cx = 640, cy = STAGE_CY;
    if (k !== 1) {
      if (st.view === 'toolbar') { cx = BX + BW - 140; cy = BY + 90; }
      else if (s.hl) { cx = s.hl[0] + s.hl[2] / 2; cy = s.hl[1] + s.hl[3] / 2; }
      else if (st.view === 'panel') { cx = P.x + P.w / 2; cy = P.y + 150; }
      else { cx = S.x + S.w / 2; cy = S.y + S.h / 2; }
      const hw = 640 / k, hh = STAGE_CY / k;
      cx = BX + hw >= BX + BW - hw ? BX + BW / 2 : clamp(cx, BX + hw, BX + BW - hw);
      cy = clamp(cy, BY + hh, BY + BH - hh);
    }
    return { cx, cy, k };
  }

  function cameraAt(s) {
    const st = s.step, i = s.index;
    const cur = camTarget(st, s);
    if (i === 0 || st.view === 'full' && (STEPS[i - 1].view || 'full') === 'full') return cur;
    const prevSt = STEPS[i - 1];
    const prevS = Object.assign({}, s, { hl: prevSt.hl ? (typeof prevSt.hl === 'function' ? prevSt.hl(s) : prevSt.hl) : null });
    const prev = camTarget(prevSt, prevS);
    const e = ease(s.p / 0.5);
    return { cx: lerp(prev.cx, cur.cx, e), cy: lerp(prev.cy, cur.cy, e), k: lerp(prev.k, cur.k, e) };
  }

  // ───────────────────────── drawing primitives ─────────────────────────

  function rr(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function fillRR(x, y, w, h, r, color) { rr(x, y, w, h, r); ctx.fillStyle = color; ctx.fill(); }
  function strokeRR(x, y, w, h, r, color, lw) { rr(x, y, w, h, r); ctx.strokeStyle = color; ctx.lineWidth = lw || 1; ctx.stroke(); }
  function txt(str, x, y, o) {
    o = o || {};
    ctx.font = `${o.weight || 400} ${o.size || 12}px ${o.mono ? MONO : FONT}`;
    ctx.fillStyle = o.color || C.text; ctx.textAlign = o.align || 'left'; ctx.textBaseline = o.base || 'alphabetic';
    ctx.fillText(str, x, y);
  }
  function measure(str, o) { o = o || {}; ctx.font = `${o.weight || 400} ${o.size || 12}px ${o.mono ? MONO : FONT}`; return ctx.measureText(str).width; }
  function wrap(str, maxW, o) {
    const words = str.split(' '); const lines = []; let line = '';
    for (const w of words) { const t = line ? line + ' ' + w : w; if (measure(t, o) > maxW && line) { lines.push(line); line = w; } else line = t; }
    if (line) lines.push(line); return lines;
  }
  function checkbox(x, y, size, on, color) {
    fillRR(x, y, size, size, 3, on ? (color || C.siteBlue) : '#ffffff');
    strokeRR(x, y, size, size, 3, on ? (color || C.siteBlue) : '#9ca3af', 1.5);
    if (on) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + size * 0.25, y + size * 0.52); ctx.lineTo(x + size * 0.45, y + size * 0.72); ctx.lineTo(x + size * 0.75, y + size * 0.3); ctx.stroke(); }
  }
  function pill(str, x, y, o) {
    o = o || {}; const size = o.size || 11; const w = measure(str, { size, weight: 600 }) + 14, h = o.h || 18;
    fillRR(x, y, w, h, 4, o.bg || '#e5e7eb'); txt(str, x + 7, y + h / 2 + size * 0.36, { size, weight: 600, color: o.color || C.siteInk });
    return w;
  }

  // ───────────────────────── browser chrome ─────────────────────────

  function drawBrowser(s, time) {
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.65)'; ctx.shadowBlur = 34; ctx.shadowOffsetY = 14; fillRR(BX - 6, BY - 6, BW + 12, BH + 12, 18, '#1c1c1e'); ctx.restore();
    fillRR(BX, BY, BW, BH, 12, '#1c1c1e');
    // tab strip
    fillRR(BX + 10, BY + 8, 250, 34, 8, '#35363a');
    ctx.fillStyle = '#2563eb'; ctx.beginPath(); ctx.arc(BX + 28, BY + 25, 5, 0, Math.PI * 2); ctx.fill();
    txt(s.browser.tab, BX + 42, BY + 29, { size: 12, color: '#e4e4e7' });
    txt('×', BX + 238, BY + 31, { size: 15, color: '#9aa0a6', align: 'center' });
    txt('+', BX + 274, BY + 31, { size: 17, color: '#9aa0a6', align: 'center' });
    // toolbar
    ctx.fillStyle = '#2a2a2c'; ctx.fillRect(BX, BY + 42, BW, 34);
    txt('‹', BX + 34, BY + 66, { size: 20, color: '#c9ced6', align: 'center' });
    txt('›', BX + 60, BY + 66, { size: 20, color: '#6b7280', align: 'center' });
    txt('↻', BX + 86, BY + 65, { size: 15, color: '#c9ced6', align: 'center' });
    fillRR(BX + 116, BY + 47, BW - 236, 24, 12, '#202124');
    // lock
    ctx.strokeStyle = '#9aa0a6'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(BX + 131, BY + 57.5, 3, Math.PI, 0); ctx.stroke(); ctx.fillStyle = '#9aa0a6'; ctx.fillRect(BX + 127.5, BY + 57.5, 7, 6);
    const url = s.browser.url; txt(url, BX + 142, BY + 63, { size: 12, color: '#e4e4e7' });
    if (url.length < 21 && url.startsWith('chrome') && Math.floor(time * 3) % 2 === 0) txt('|', BX + 142 + measure(url, { size: 12 }), BY + 63, { size: 12, color: '#e4e4e7' });
    icon('puzzle', '#c9ced6', BX + BW - 112, BY + 47, 22);
    if (logoImg.complete && logoImg.naturalWidth) ctx.drawImage(logoImg, BX + BW - 74, BY + 47, 22, 22);
    if (s.browser.badge) { fillRR(BX + BW - 76, BY + 68, 26, 11, 3, '#ef4444'); txt('NEW', BX + BW - 63, BY + 76.5, { size: 8, weight: 800, color: '#ffffff', align: 'center' }); }
    // content
    ctx.fillStyle = '#ffffff'; ctx.fillRect(BX, CY, S.w, CH);
    ctx.fillStyle = '#2a2a2c'; ctx.fillRect(P.x - 1, CY, P.w + 1, 26);
    txt('Barcode Lists', P.x + 14, CY + 17, { size: 12, weight: 600, color: '#e4e4e7' });
    txt('⋮', P.x + P.w - 36, CY + 18, { size: 14, color: '#9aa0a6', align: 'center' });
    txt('×', P.x + P.w - 14, CY + 18, { size: 14, color: '#9aa0a6', align: 'center' });
    ctx.fillStyle = C.body; ctx.fillRect(P.x, P.y, P.w, P.h);
  }

  // ───────────────────────── Lexmark site ─────────────────────────

  function siteChrome(s, crumb, title) {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(S.x, S.y, S.w, 44);
    ctx.fillStyle = C.siteLine; ctx.fillRect(S.x, S.y + 44, S.w, 1);
    txt('Lexmark', S.x + 20, S.y + 28, { size: 15, weight: 800, color: C.siteInk });
    ctx.fillStyle = '#e5e7eb'; ctx.beginPath(); ctx.arc(S.x + S.w - 28, S.y + 22, 11, 0, Math.PI * 2); ctx.fill();
    txt('FM', S.x + S.w - 28, S.y + 26, { size: 9, weight: 700, color: '#4b5563', align: 'center' });
    if (crumb) txt(crumb, S.x + 24, S.y + 68, { size: 12, color: C.siteDim });
    if (title) txt(title, S.x + 24, S.y + 96, { size: 20, weight: 700, color: C.siteInk });
  }
  function tableHeader(cols, y) {
    ctx.fillStyle = '#f3f4f6'; ctx.fillRect(S.x + 24, y, S.w - 48, 28);
    cols.forEach(c => txt(c.t, c.x, y + 19, { size: 11, weight: 600, color: C.siteDim }));
  }
  function drawSite(s, time) {
    const st = s.site;
    ctx.save(); ctx.beginPath(); ctx.rect(S.x, S.y, S.w, S.h); ctx.clip();
    ctx.fillStyle = '#ffffff'; ctx.fillRect(S.x, S.y, S.w, S.h);
    switch (st.page) {
      case 'batches': {
        siteChrome(s, '', 'All Batches');
        fillRR(L.createBtn()[0], L.createBtn()[1], 116, 34, 8, C.siteBlue); txt('Create batch', L.createBtn()[0] + 58, L.createBtn()[1] + 22, { size: 13, weight: 600, color: '#ffffff', align: 'center' });
        tableHeader([{ t: 'Name', x: S.x + 40 }, { t: 'Signs', x: S.x + 420 }, { t: 'Created', x: S.x + 560 }, { t: 'Status', x: S.x + 680 }], S.y + 112);
        st.batches.forEach((b, i) => {
          const y = S.y + 140 + i * 40;
          if (i % 2 === 0) { ctx.fillStyle = '#fafafa'; ctx.fillRect(S.x + 24, y, S.w - 48, 40); }
          txt(b.name, S.x + 40, y + 25, { size: 13, color: C.siteInk, weight: b.name === st.activeBatch ? 600 : 400 });
          txt(String(b.count), S.x + 420, y + 25, { size: 13, color: '#374151' });
          txt(b.date, S.x + 560, y + 25, { size: 13, color: '#374151' });
          txt('Open', S.x + 680, y + 25, { size: 13, color: C.siteBlue });
        });
        if (st.modal === 'create') {
          ctx.fillStyle = 'rgba(15,23,42,0.45)'; ctx.fillRect(S.x, S.y, S.w, S.h);
          fillRR(S.x + 220, S.y + 140, 360, 180, 12, '#ffffff'); txt('Create batch', S.x + 244, S.y + 172, { size: 15, weight: 700, color: C.siteInk });
          txt('Batch name', S.x + 244, S.y + 208, { size: 12, color: C.siteDim });
          strokeRR(S.x + 244, S.y + 218, 312, 34, 8, '#93c5fd', 2); txt(st.batchName, S.x + 256, S.y + 240, { size: 13, color: C.siteInk });
          if (Math.floor(time * 3) % 2 === 0) txt('|', S.x + 256 + measure(st.batchName, { size: 13 }), S.y + 240, { size: 13, color: C.siteInk });
          strokeRR(S.x + 244, S.y + 268, 90, 32, 8, '#d1d5db', 1.5); txt('Cancel', S.x + 289, S.y + 289, { size: 13, color: '#374151', align: 'center' });
          fillRR(S.x + 466, S.y + 268, 90, 32, 8, C.siteBlue); txt('Create', S.x + 511, S.y + 289, { size: 13, weight: 600, color: '#ffffff', align: 'center' });
        }
        break;
      }
      case 'batch': {
        siteChrome(s, `All Batches  ›  ${st.activeBatch || 'Dairy'}`, st.activeBatch || 'Dairy');
        if (st.error) { fillRR(S.x + 24, S.y + 108, 320, 36, 8, '#fef2f2'); strokeRR(S.x + 24, S.y + 108, 320, 36, 8, '#fca5a5', 1.5); txt('Content not found', S.x + 40, S.y + 131, { size: 13, weight: 600, color: '#b91c1c' }); }
        else {
          fillRR(S.x + 24, S.y + 108, 124, 32, 8, C.siteBlue); txt('Add signs  ▾', S.x + 86, S.y + 129, { size: 13, weight: 600, color: '#ffffff', align: 'center' });
          strokeRR(S.x + 160, S.y + 108, 150, 32, 8, '#d1d5db', 1.5); txt('Change template', S.x + 235, S.y + 129, { size: 13, color: '#374151', align: 'center' });
          if (st.dropdown) {
            ['Item Library', 'Upload signs'].forEach((t, i) => { const r = L.dropdownItem(i); fillRR(r[0], r[1], r[2], r[3], 6, i === 0 ? '#eff6ff' : '#ffffff'); strokeRR(r[0], r[1], r[2], r[3], 6, '#e5e7eb', 1); txt(t, r[0] + 14, r[1] + 19, { size: 13, color: i === 0 ? C.siteBlue : '#374151' }); });
          }
          tableHeader([{ t: '', x: S.x + 30 }, { t: 'UPC', x: S.x + 70 }, { t: 'Template', x: S.x + 300 }, { t: 'Price', x: S.x + 520 }], S.y + 160);
          checkbox(S.x + 38, S.y + 166, 14, false, '#6b7280');
          st.signs.forEach((r, i) => {
            const y = S.y + 190 + i * 40;
            if (i % 2 === 0) { ctx.fillStyle = '#fafafa'; ctx.fillRect(S.x + 24, y, S.w - 48, 40); }
            checkbox(S.x + 38, y + 12, 14, !!r.checked);
            txt(r.v, S.x + 70, y + 25, { size: 13, mono: true, color: C.siteInk });
            txt(r.template || '—', S.x + 300, y + 25, { size: 13, color: '#374151' });
            txt(r.price || '—', S.x + 520, y + 25, { size: 13, color: '#374151' });
          });
          if (st.scrapeProgress > 0 && st.signs.length) {
            st.signs.forEach((r, i) => { if (i / st.signs.length < st.scrapeProgress && (i + 1) / st.signs.length >= st.scrapeProgress) { const y = S.y + 190 + i * 40; fillRR(S.x + 24, y, S.w - 48, 40, 4, 'rgba(34,197,94,0.25)'); } });
          }
        }
        break;
      }
      case 'library': {
        siteChrome(s, `All Batches  ›  ${st.activeBatch || 'Dairy'}  ›  Add signs`, 'Item Library');
        strokeRR(S.x + 24, S.y + 108, 280, 34, 8, '#d1d5db', 1.5); txt(st.typed || 'Search by UPC', S.x + 36, S.y + 130, { size: 13, color: st.typed ? C.siteInk : '#9ca3af' });
        if (st.typed && Math.floor(time * 3) % 2 === 0) txt('|', S.x + 36 + measure(st.typed, { size: 13 }), S.y + 130, { size: 13, color: C.siteInk });
        fillRR(S.x + 316, S.y + 108, 90, 34, 8, C.siteBlue); txt('Search', S.x + 361, S.y + 130, { size: 13, weight: 600, color: '#ffffff', align: 'center' });
        tableHeader([{ t: '', x: S.x + 30 }, { t: 'UPC', x: S.x + 70 }, { t: 'Description', x: S.x + 240 }, { t: '', x: S.x + S.w - 100 }], S.y + 160);
        st.results.forEach((r, i) => {
          const y = S.y + 188 + i * 40;
          if (i % 2 === 0) { ctx.fillStyle = '#fafafa'; ctx.fillRect(S.x + 24, y, S.w - 48, 40); }
          checkbox(S.x + 36, y + 12, 16, !!r.checked);
          txt(r.v, S.x + 80, y + 25, { size: 13, mono: true, color: C.siteInk });
          txt(r.desc, S.x + 240, y + 25, { size: 13, color: '#374151' });
          if (r.added) txt('Added ✓', S.x + S.w - 62, y + 25, { size: 13, weight: 600, color: '#15803d', align: 'center' });
          else { fillRR(S.x + S.w - 100, y + 7, 76, 26, 6, '#f3f4f6'); strokeRR(S.x + S.w - 100, y + 7, 76, 26, 6, '#d1d5db', 1); txt('Add', S.x + S.w - 62, y + 25, { size: 12, weight: 600, color: '#374151', align: 'center' }); }
        });
        break;
      }
      case 'template':
      case 'edit': {
        siteChrome(s, `All Batches  ›  ${st.activeBatch || 'Dairy'}  ›  ${st.edit ? 'Edit sign' : 'Change template'}`, st.edit ? 'Edit sign' : '');
        if (st.edit) {
          fillRR(S.x + 24, S.y + 110, 70, 22, 6, '#e0e7ff'); txt(st.edit.size, S.x + 59, S.y + 126, { size: 12, weight: 700, color: '#3730a3', align: 'center' });
          txt('Sale price ($ / kg)', S.x + 24, S.y + 154, { size: 12, color: C.siteDim }); strokeRR(S.x + 24, S.y + 162, 220, 34, 8, '#93c5fd', 2); txt(st.edit.price1, S.x + 36, S.y + 184, { size: 13, color: C.siteInk });
          txt('Sale price ($ / lb)', S.x + 24, S.y + 220, { size: 12, color: C.siteDim }); strokeRR(S.x + 24, S.y + 228, 220, 34, 8, '#93c5fd', 2); txt(st.edit.price2, S.x + 36, S.y + 250, { size: 13, color: C.siteInk });
          txt('Description 1', S.x + 24, S.y + 286, { size: 12, color: C.siteDim }); strokeRR(S.x + 24, S.y + 294, 320, 34, 8, '#d1d5db', 1.5);
          fillRR(S.x + 24, S.y + 348, 100, 36, 8, C.siteBlue); txt('Save', S.x + 74, S.y + 371, { size: 13, weight: 600, color: '#ffffff', align: 'center' });
          txt('← Back to batch', S.x + 140, S.y + 371, { size: 13, color: C.siteBlue });
        } else {
          fillRR(S.x + 24, S.y + 108, 124, 32, 8, C.siteBlue); txt('Add signs  ▾', S.x + 86, S.y + 129, { size: 13, weight: 600, color: '#ffffff', align: 'center' });
          ctx.fillStyle = 'rgba(15,23,42,0.45)'; ctx.fillRect(S.x, S.y, S.w, S.h);
          const d = L.templateDialog(); fillRR(d[0], d[1], d[2], d[3], 12, '#ffffff'); txt('Change template', d[0] + 24, d[1] + 34, { size: 15, weight: 700, color: C.siteInk }); txt('×', d[0] + d[2] - 24, d[1] + 34, { size: 16, color: '#6b7280', align: 'center' });
          ['12', '1', '4', '9', 'i9', 'r1', 'r4', 'r9'].forEach((label, i) => {
            const c = L.templateCard(i); const on = st.templateAll || st.templatePick === label;
            fillRR(c[0], c[1], c[2], c[3], 8, '#ffffff'); strokeRR(c[0], c[1], c[2], c[3], 8, on ? C.siteBlue : '#d1d5db', on ? 3 : 1.5);
            ctx.fillStyle = '#f3f4f6'; ctx.fillRect(c[0] + 10, c[1] + 10, c[2] - 20, c[3] - 36);
            ctx.fillStyle = '#cbd5e1'; for (let k = 0; k < 3; k++) ctx.fillRect(c[0] + 14, c[1] + 16 + k * 8, (c[2] - 28) * (label.startsWith('r') ? 0.5 : 0.8), 3);
            txt(label, c[0] + c[2] / 2, c[1] + c[3] - 11, { size: 12, weight: 700, color: on ? C.siteBlue : C.siteInk, align: 'center' });
          });
          fillRR(d[0] + d[2] - 106, d[1] + d[3] - 48, 82, 32, 8, C.siteBlue); txt('Apply', d[0] + d[2] - 65, d[1] + d[3] - 27, { size: 13, weight: 600, color: '#ffffff', align: 'center' });
        }
        break;
      }
      case 'signs': {
        st.page = 'batch'; drawSite(s, time); return;
      }
      case 'sheet': {
        // Excel-style ribbon
        ctx.fillStyle = '#107c41'; ctx.fillRect(S.x, S.y, S.w, 32);
        txt('TCO Aug 7.xlsx', S.x + 16, S.y + 21, { size: 12, weight: 700, color: '#ffffff' });
        txt('AutoSave  ●', S.x + 150, S.y + 21, { size: 10, color: '#d1fae5' });
        ctx.fillStyle = '#f3f4f6'; ctx.fillRect(S.x, S.y + 32, S.w, 24);
        txt('UPC', S.x + 16, S.y + 48, { size: 10, color: C.siteDim });
        fillRR(S.x + 44, S.y + 36, 200, 16, 3, '#ffffff'); strokeRR(S.x + 44, S.y + 36, 200, 16, 3, '#d1d5db', 1);
        // grid
        const g = L.sheetGrid(); const cols = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
        let cx = g.gx;
        cols.forEach((c, i) => { txt(c, cx + g.cw[i] / 2, g.gy - 7, { size: 10, weight: 600, color: C.siteDim, align: 'center' }); cx += g.cw[i]; });
        const data = [
          ['UPC', 'Item', 'TCO Price', 'TICKET SIZE', '', '', '', 'Notes'],
          ['627987172973', 'Cheddar 400g', '4.99', 'r9', '', '', '', ''],
          ['062000001234', 'Milk 2L', '3.49', '9', '', '', '', 'No change — hold TCO'],
          ['012345678905', 'Yogurt 750g', '5.49', '', '', '', '', ''],
          ['070000000001', 'Butter 250g', '2.99', '12', '', '', '', 'change date code'],
          ['055000042611', 'Cream 1L', '6.49', '4', '', '', '', ''],
          ['062000009999', 'Eggs 12pk', '1.99', '1', '', '', '', '']
        ];
        const hx = g.gx + g.cw.slice(0, 7).reduce((a, b) => a + b, 0);
        // column H band
        ctx.fillStyle = 'rgba(245,158,11,0.10)'; ctx.fillRect(hx, g.gy, g.cw[7], g.rh * g.rows);
        data.forEach((row, ri) => {
          const y = g.gy + ri * g.rh;
          ctx.fillStyle = ri === 0 ? '#e8f5ee' : (ri % 2 ? '#fafafa' : '#ffffff'); ctx.fillRect(g.gx, y, g.cw.reduce((a, b) => a + b, 0), g.rh);
          txt(String(ri + 1), g.gx - 16, y + 18, { size: 10, color: C.siteDim, align: 'center' });
          let x = g.gx;
          row.forEach((cell, ci) => {
            if (ci === 7 && cell) { ctx.fillStyle = '#fee2e2'; ctx.fillRect(x + 1, y + 2, g.cw[7] - 2, g.rh - 4); }
            txt(cell, x + 6, y + 18, { size: 10.5, mono: ci === 0, weight: ri === 0 ? 700 : 400, color: ci === 7 && cell ? '#b91c1c' : (ri === 0 ? '#065f46' : C.siteInk) });
            x += g.cw[ci];
          });
        });
        // grid lines
        ctx.strokeStyle = '#d1d5db'; ctx.lineWidth = 1;
        let lx = g.gx; ctx.beginPath(); ctx.moveTo(lx, g.gy); ctx.lineTo(lx, g.gy + g.rh * g.rows); g.cw.forEach(w => { lx += w; ctx.moveTo(lx, g.gy); ctx.lineTo(lx, g.gy + g.rh * g.rows); }); ctx.stroke();
        ctx.beginPath(); for (let r = 0; r <= g.rows; r++) { const y = g.gy + r * g.rh; ctx.moveTo(g.gx, y); ctx.lineTo(g.gx + g.cw.reduce((a, b) => a + b, 0), y); } ctx.stroke();
        // H column outline
        strokeRR(hx + 1, g.gy + 1, g.cw[7] - 2, g.rh * g.rows - 2, 2, '#f59e0b', 2.5);
        txt('Column H — position matters, not the header name', g.gx, g.gy + g.rh * g.rows + 26, { size: 12, weight: 600, color: '#92400e' });
        break;
      }
      case 'webstore': {
        ctx.fillStyle = C.siteBg; ctx.fillRect(S.x, S.y, S.w, S.h);
        ctx.fillStyle = '#ffffff'; ctx.fillRect(S.x, S.y, S.w, 48); ctx.fillStyle = C.siteLine; ctx.fillRect(S.x, S.y + 48, S.w, 1);
        txt('Chrome Web Store', S.x + 24, S.y + 30, { size: 15, weight: 700, color: '#5f6368' });
        fillRR(S.x + 240, S.y + 12, 400, 26, 13, '#f1f3f4'); txt('Search extensions and themes', S.x + 256, S.y + 30, { size: 12, color: '#9aa0a6' });
        const c = L.webstoreCard(); fillRR(c[0], c[1], c[2], c[3], 12, '#ffffff'); strokeRR(c[0], c[1], c[2], c[3], 12, '#e5e7eb', 1);
        if (logoImg.complete && logoImg.naturalWidth) ctx.drawImage(logoImg, c[0] + 30, c[1] + 30, 72, 72);
        txt('Barcode Lists', c[0] + 122, c[1] + 56, { size: 20, weight: 700, color: '#202124' });
        txt('Save barcodes once. Import from Excel, organize by list, and let Barcode Lists type them', c[0] + 122, c[1] + 82, { size: 12, color: '#5f6368' });
        txt('into your ordering site for you.', c[0] + 122, c[1] + 99, { size: 12, color: '#5f6368' });
        txt('★ 4.9', c[0] + 122, c[1] + 126, { size: 12, weight: 600, color: '#f59e0b' }); txt('·  Users: 10+', c[0] + 158, c[1] + 126, { size: 12, color: '#5f6368' });
        fillRR(S.x + 600, S.y + 120, 120, 38, 19, C.siteBlue); txt('Add to Chrome', S.x + 660, S.y + 144, { size: 13, weight: 600, color: '#ffffff', align: 'center' });
        break;
      }
      case 'extensions': {
        ctx.fillStyle = C.siteBg; ctx.fillRect(S.x, S.y, S.w, S.h);
        ctx.fillStyle = '#ffffff'; ctx.fillRect(S.x, S.y, S.w, 52); ctx.fillStyle = C.siteLine; ctx.fillRect(S.x, S.y + 52, S.w, 1);
        txt('Extensions', S.x + 24, S.y + 33, { size: 17, weight: 700, color: '#202124' });
        txt('Developer mode', S.x + S.w - 170, S.y + 32, { size: 12, color: '#3c4043' }); fillRR(S.x + S.w - 76, S.y + 19, 36, 20, 10, '#1a73e8'); ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(S.x + S.w - 42, S.y + 29, 8, 0, Math.PI * 2); ctx.fill();
        [['Update', L.updateBtn()[0], 96], ['Load unpacked', L.updateBtn()[0] + 104, 130], ['Pack extension', L.updateBtn()[0] + 242, 130]].forEach(([t, x, w]) => { strokeRR(x, S.y + 66, w, 34, 8, '#dadce0', 1.5); txt(t, x + w / 2, S.y + 88, { size: 13, weight: 600, color: '#1a73e8', align: 'center' }); });
        const c = L.extCard(); fillRR(c[0], c[1], c[2], c[3], 12, '#ffffff'); strokeRR(c[0], c[1], c[2], c[3], 12, '#e5e7eb', 1);
        if (logoImg.complete && logoImg.naturalWidth) ctx.drawImage(logoImg, c[0] + 22, c[1] + 24, 48, 48);
        txt('Barcode Lists', c[0] + 86, c[1] + 34, { size: 15, weight: 700, color: '#202124' });
        txt('Version 7.24', c[0] + 86, c[1] + 54, { size: 12, color: '#5f6368' });
        txt('Your lists, one click away', c[0] + 86, c[1] + 72, { size: 12, color: '#5f6368' });
        txt('Details', c[0] + 86, c[1] + 88, { size: 12, weight: 600, color: '#1a73e8' }); txt('Remove', c[0] + 146, c[1] + 88, { size: 12, weight: 600, color: '#1a73e8' });
        txt('↻ Reload', c[0] + c[2] - 90, c[1] + 34, { size: 12, weight: 600, color: '#1a73e8' });
        break;
      }
      default: break;
    }
    ctx.restore();
  }

  // ───────────────────────── side panel ─────────────────────────

  function drawLogin(s, time) {
    txt('Barcode Lists', P.x + P.w / 2, P.y + 118, { size: 20, weight: 700, color: '#ffffff', align: 'center' });
    const a = L.loginStore(), b = L.loginPass(), c = L.loginBtn();
    fillRR(a[0], a[1], a[2], a[3], 6, C.surface); strokeRR(a[0], a[1], a[2], a[3], 6, '#3f3f46', 1); txt(s.panel.loginStore || 'Store number (e.g., FMC07)', a[0] + 10, a[1] + 20, { size: 12, color: s.panel.loginStore ? '#ffffff' : C.mute });
    fillRR(b[0], b[1], b[2], b[3], 6, C.surface); strokeRR(b[0], b[1], b[2], b[3], 6, '#3f3f46', 1); txt(s.panel.loginPass || 'Password (e.g., fmc07)', b[0] + 10, b[1] + 20, { size: 12, color: s.panel.loginPass ? '#ffffff' : C.mute });
    fillRR(c[0], c[1], c[2], c[3], 6, C.hi); txt('Login', c[0] + c[2] / 2, c[1] + 20, { size: 13, weight: 600, color: '#ffffff', align: 'center' });
    txt('New stores will be created automatically', P.x + P.w / 2, P.y + 280, { size: 11, color: C.mute, align: 'center' });
    if (s.step.inputFocus) { const n = s.panel.loginStore; if (Math.floor(time * 3) % 2 === 0) txt('|', a[0] + 10 + measure(n, { size: 12 }), a[1] + 20, { size: 12, color: '#ffffff' }); }
  }

  function drawModal(s, m, time) {
    const x = P.x + 12, y = P.y + 28, w = P.w - 24, h = P.h - 50;
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(P.x, P.y, P.w, P.h);
    if (m.type === 'confirm') {
      const cx = P.x + 40, cy = P.y + 170, cw = 280, ch = 120; fillRR(cx, cy, cw, ch, 10, C.body); strokeRR(cx, cy, cw, ch, 10, C.border, 1);
      txt('Delete this category?', cx + cw / 2, cy + 30, { size: 13, weight: 700, color: '#ffffff', align: 'center' });
      txt('It will go to the trash bin.', cx + cw / 2, cy + 52, { size: 11, color: C.dim, align: 'center' });
      fillRR(cx + 24, cy + 74, 90, 26, 6, C.surface); txt('Cancel', cx + 69, cy + 91, { size: 12, color: '#ffffff', align: 'center' });
      fillRR(cx + 166, cy + 74, 90, 26, 6, C.redOn); txt('Delete', cx + 211, cy + 91, { size: 12, weight: 600, color: '#ffffff', align: 'center' });
      return;
    }
    fillRR(x, y, w, h, 10, C.body); strokeRR(x, y, w, h, 10, C.border, 1);
    const titles = { review: 'Review Extracted Barcodes', form: `Sign Form  ${m.v || ''}`, skipped: 'Skipped UPCs', trash: 'Trash', settings: 'Settings' };
    txt(titles[m.type] || '', x + 14, y + 24, { size: 13, weight: 700, color: '#ffffff' }); txt('×', x + w - 14, y + 25, { size: 15, color: C.dim, align: 'center' });
    ctx.fillStyle = C.border; ctx.fillRect(x, y + 36, w, 1);
    const footer = (left, right) => {
      ctx.fillStyle = C.border; ctx.fillRect(x, y + h - 40, w, 1); let rx = x + w - 10;
      [...right].reverse().forEach(([t, primary, danger]) => { const tw = measure(t, { size: 11, weight: 600 }) + 16; fillRR(rx - tw, y + h - 31, tw, 22, 5, danger ? C.redOn : primary ? C.green : C.surface); txt(t, rx - tw / 2, y + h - 16, { size: 11, weight: 600, color: primary ? C.greenDk : '#ffffff', align: 'center' }); rx -= tw + 6; });
      let lx = x + 10; left.forEach(t => { const tw = measure(t, { size: 11 }) + 14; fillRR(lx, y + h - 31, tw, 22, 5, C.surface); txt(t, lx + tw / 2, y + h - 16, { size: 11, color: '#ffffff', align: 'center' }); lx += tw + 6; });
    };
    if (m.type === 'review') {
      checkbox(x + 12, y + 46, 12, false, C.green); txt('Remove last digit (check digit)', x + 30, y + 56, { size: 11, color: '#ffffff' });
      ctx.fillStyle = C.border; ctx.fillRect(x, y + 66, w, 1);
      const rows = [['627987172973', ['TCO 4.99', 'Ticket r9'], false], ['062000001234', ['TCO 3.49', 'Ticket 9'], false], ['012345678905', ['TCO 5.49', 'Already in list'], false], ['070000000001', ['TCO 2.99', 'Exists'], false], ['055000042611', ['TCO 6.49'], false], ['062000009999', ['TCO 1.99'], false]];
      rows.forEach(([v, badges], i) => {
        const ry = y + 76 + i * 26; checkbox(x + 12, ry + 6, 12, true, C.green); txt(v, x + 32, ry + 16, { size: 11, mono: true, color: '#ffffff' });
        let bx = x + 140; badges.forEach(b => { const tco = b.startsWith('TCO'), tk = b.startsWith('Ticket'), ex = b === 'Exists'; const wdt = pill(b, bx, ry + 3, { bg: tco ? '#fef3c7' : tk ? '#dbeafe' : '#fee2e2', color: tco ? '#92400e' : tk ? '#1e40af' : (ex ? '#991b1b' : '#b91c1c') }); bx += wdt + 4; });
      });
      footer(['Select All', 'Deselect All'], [['Cancel'], ['Add Selected', true]]);
    } else if (m.type === 'form') {
      const field = (label, val, fy, wdt) => { txt(label, x + 14, fy, { size: 10, color: C.dim }); fillRR(x + 14, fy + 5, wdt || 150, 24, 5, C.surface); strokeRR(x + 14, fy + 5, wdt || 150, 24, 5, '#3f3f46', 1); txt(val, x + 22, fy + 21, { size: 11, color: '#ffffff' }); txt('▾', x + 14 + (wdt || 150) - 12, fy + 21, { size: 10, color: C.dim, align: 'center' }); };
      field('Format', 'Normal (N)', y + 46); field('Ticket size', '12', y + 46, 150); txt('Format', x + 14, y + 46, { size: 10, color: C.dim }); txt('Ticket size', x + 186, y + 46, { size: 10, color: C.dim });
      fillRR(x + 172, y + 51, 150, 24, 5, C.surface); strokeRR(x + 172, y + 51, 150, 24, 5, '#3f3f46', 1); txt('12', x + 180, y + 67, { size: 11, color: '#ffffff' }); txt('▾', x + 310, y + 67, { size: 10, color: C.dim, align: 'center' });
      field('Sale Price', m.price || '', y + 84); field('Desc 1', m.desc || '', y + 122, 308);
      fillRR(x + 14, y + 160, 308, 24, 5, C.surface); strokeRR(x + 14, y + 160, 308, 24, 5, '#3f3f46', 1); txt('Desc 2', x + 22, y + 176, { size: 11, color: C.mute });
      txt('Empty fields are skipped. Saving with every field empty saves just the ticket-size template.', x + 14, y + 200, { size: 9.5, color: C.mute });
      footer(['Clear Form'], [['Cancel'], ['Save', true]]);
    } else if (m.type === 'skipped') {
      txt('These UPCs have 5 digits or fewer, so they were not added to the batch.', x + 14, y + 52, { size: 10, color: C.dim });
      txt('Search and add them yourself if needed.', x + 14, y + 66, { size: 10, color: C.dim });
      m.items.forEach((v, i) => { const ry = y + 80 + i * 30; fillRR(x + 12, ry, w - 24, 26, 6, C.sidebar); strokeRR(x + 12, ry, w - 24, 26, 6, C.border, 1); txt(v, x + 22, ry + 17, { size: 11, mono: true, color: '#ffffff' }); fillRR(x + w - 78, ry + 4, 62, 18, 4, C.surface); txt('Search', x + w - 47, ry + 17, { size: 10, weight: 600, color: '#ffffff', align: 'center' }); });
      footer([], [['Close']]);
    } else if (m.type === 'trash') {
      const rows = s.panel.trash && s.panel.trash.length ? s.panel.trash : [{ name: 'Bakery', count: 3 }];
      rows.forEach((r, i) => { const ry = y + 50 + i * 36; fillRR(x + 12, ry, w - 24, 32, 6, C.sidebar); strokeRR(x + 12, ry, w - 24, 32, 6, C.border, 1); txt(r.name, x + 22, ry + 20, { size: 11, weight: 600, color: '#ffffff' }); txt(`${r.count} barcodes`, x + 120, ry + 20, { size: 10, color: C.dim }); fillRR(x + w - 150, ry + 6, 60, 20, 4, C.green); txt('Restore', x + w - 120, ry + 20, { size: 10, weight: 700, color: C.greenDk, align: 'center' }); fillRR(x + w - 84, ry + 6, 60, 20, 4, C.surface); txt('Delete', x + w - 54, ry + 20, { size: 10, weight: 600, color: C.red, align: 'center' }); });
      footer(['Empty Trash'], [['Close']]);
    } else if (m.type === 'settings') {
      txt('Blue auto-add — per barcode', x + 14, y + 54, { size: 11, weight: 700, color: '#ffffff' });
      ['1  Type the UPC into the search box', '2  Click search', '3  Tick the result checkbox', '4  Click add'].forEach((t, i) => { txt(t, x + 18, y + 76 + i * 36, { size: 10, color: C.dim }); fillRR(x + 14, y + 82 + i * 36, w - 28, 20, 4, C.surface); txt('//*[@id="search-box"]', x + 22, y + 96 + i * 36, { size: 9.5, mono: true, color: C.mute }); });
      txt('Do not change these unless the owner instructs you to.', x + 14, y + 232, { size: 9.5, color: C.mute });
      footer([], [['Cancel'], ['Save', true]]);
    }
  }

  function drawPanel(s, time) {
    ctx.save(); ctx.beginPath(); ctx.rect(P.x, P.y, P.w, P.h); ctx.clip();
    if (s.panel.screen === 'login') { ctx.fillStyle = C.body; ctx.fillRect(P.x, P.y, P.w, P.h); drawLogin(s, time); ctx.restore(); return; }
    if (s.panel.screen === 'none') { ctx.fillStyle = C.body; ctx.fillRect(P.x, P.y, P.w, P.h); ctx.restore(); return; }
    const p = s.panel;
    // sidebar
    ctx.fillStyle = C.sidebar; ctx.fillRect(P.x, P.y, SBW, P.h); ctx.fillStyle = C.border; ctx.fillRect(P.x + SBW - 1, P.y, 1, P.h);
    txt(p.store, P.x + 10, P.y + 16, { size: 13, weight: 600, color: '#d4d4d8' });
    const dotColor = p.sync === 'green' ? C.green : p.sync === 'yellow' ? C.yellow : C.red;
    ctx.fillStyle = dotColor; ctx.globalAlpha = p.sync === 'yellow' ? 0.55 + 0.45 * Math.sin(time * 6) : 1; ctx.beginPath(); ctx.arc(P.x + 13, P.y + 37, 4, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
    [['settings', 24], ['trash', 48], ['logout', 72], ['plus', 96]].forEach(([n, dx]) => { fillRR(P.x + dx, P.y + 26, 22, 22, 5, C.surface); icon(n, '#d4d4d8', P.x + dx + 4, P.y + 30, 14); });
    // lists
    p.lists.forEach((l, i) => {
      const y = P.y + 54 + i * 32 + (l.name === 'Bakery' && p.drag != null ? p.drag : 0);
      const x = P.x + 6, w = SBW - 12;
      ctx.save();
      if (l.important) { ctx.shadowColor = C.red; ctx.shadowBlur = 8 + 4 * Math.sin(time * 3); }
      if (l.unopened) { ctx.shadowColor = C.green; ctx.shadowBlur = 8 + 4 * Math.sin(time * 3); }
      fillRR(x, y, w, 28, 6, l.active ? C.hi : C.surface);
      ctx.restore();
      if (l.important) strokeRR(x, y, w, 28, 6, 'rgba(248,113,113,0.7)', 1.2);
      if (l.unopened) strokeRR(x, y, w, 28, 6, 'rgba(34,197,94,0.8)', 1.2);
      const tx = x + 22;
      checkbox(x + 6, y + 8.5, 11, p.selected.includes(l.name), C.green);
      txt(l.name.length > 12 ? l.name.slice(0, 11) + '…' : l.name, tx, y + 18, { size: 12, weight: l.active ? 600 : 400, color: l.active ? '#ffffff' : '#d4d4d8' });
      icon('trash', '#a1a1aa', x + w - 19, y + 8, 12);
    });
    if (p.multiSelect) { fillRR(P.x + 6, P.y + P.h - 34, SBW - 12, 28, 6, C.surface); txt(`${p.selected.length} list(s) selected`, P.x + 12, P.y + P.h - 16, { size: 10, color: '#ffffff' }); txt('Clear', P.x + SBW - 14, P.y + P.h - 16, { size: 10, weight: 600, color: C.green, align: 'right' }); }
    // main
    ctx.fillStyle = C.body; ctx.fillRect(Mx, P.y, Mw, P.h);
    const active = p.lists.find(l => l.active);
    const name = active ? (active.name.length > 20 ? active.name.slice(0, 19) + '…' : active.name) : '';
    txt(name, Mx + 12, P.y + 20, { size: 14, weight: 700, color: '#ffffff' });
    if (p.nameEditing && Math.floor(time * 3) % 2 === 0) txt('|', Mx + 12 + measure(name, { size: 14, weight: 700 }), P.y + 20, { size: 14, color: '#ffffff' });
    ctx.fillStyle = '#333333'; ctx.fillRect(Mx + 8, P.y + 26, Mw - 16, 1);
    if (p.status) txt(p.status, Mx + Mw / 2, P.y + 38, { size: 10.5, mono: true, color: C.dim, align: 'center' });
    const inp = L.input(s); fillRR(inp[0], inp[1], inp[2], inp[3], 6, C.surface);
    txt(p.input || 'Enter barcode(s)...', inp[0] + 8, inp[1] + 17, { size: 11.5, color: p.input ? '#ffffff' : C.mute });
    if (p.inputFocus && Math.floor(time * 3) % 2 === 0) txt('|', inp[0] + 8 + measure(p.input.split('\n')[0], { size: 11.5 }), inp[1] + 17, { size: 11.5, color: '#ffffff' });
    // buttons: upload, note, batch|broom, eraser, alert (alert state follows the active list's important flag)
    const alertOn = !!(active && active.important);
    const btns = [['upload', C.orange, C.orangeLt], ['note', C.scrape, C.scrapeLt], [p.running ? 'stop' : (p.tco ? 'broom' : 'sparkles'), p.running ? C.redDeep : (p.tco ? C.yellowBg : C.blueBg), '#e4e4e7'], ['eraser', C.purpleBg, C.purpleLt], ['alert', alertOn ? C.redOn : C.redBg, alertOn ? '#ffffff' : C.red]];
    btns.forEach(([n, bg, fg], i) => { const b = L.btn(s, i); fillRR(b[0], b[1], b[2], b[3], 6, bg); icon(n, fg, b[0] + 6, b[1] + 6, 14); });
    // barcode rows
    p.barcodes.forEach(b => {
      const r = L.row(s, b.v); if (!r) return;
      fillRR(r[0], r[1], r[2], r[3], 6, C.sidebar); strokeRR(r[0], r[1], r[2], r[3], 6, C.border, 1);
      txt(b.v, r[0] + 10, r[1] + 16, { size: 11.5, mono: true, color: b.purple ? C.purple : '#ffffff' });
      if (b.comment) txt(b.comment.split('\n')[0] + (b.comment.includes('\n') ? ' · ' + b.comment.split('\n')[1] : ''), r[0] + 10, r[1] + 32, { size: 9.5, color: C.dim });
      const iy = r[1] + (b.comment ? 14 : 6);
      icon('comment', '#a1a1aa', r[0] + r[2] - 72, iy, 12, !!b.comment);
      icon('form', b.form ? '#4ade80' : '#a1a1aa', r[0] + r[2] - 54, iy, 12, !!b.form);
      icon('search', '#a1a1aa', r[0] + r[2] - 36, iy, 12);
      icon('trash', '#f87171', r[0] + r[2] - 18, iy, 12);
      if (p.commentOpen === b.v) { const cy = r[1] + r[3] + 2; fillRR(r[0] + 8, cy, r[2] - 16, 30, 5, C.surface); strokeRR(r[0] + 8, cy, r[2] - 16, 30, 5, C.green, 1); txt(b.comment || '', r[0] + 14, cy + 18, { size: 10, color: '#ffffff' }); }
    });
    // don't-click-away toast
    if (p.runToast) {
      const tx = Mx - 8, ty = P.y + 112, tw = Mw + 4, th = 92; fillRR(tx, ty, tw, th, 10, C.surface); strokeRR(tx, ty, tw, th, 10, C.hi, 1);
      txt('Don\u2019t click away', tx + 10, ty + 18, { size: 11, weight: 700, color: '#ffffff' }); txt('×', tx + tw - 10, ty + 18, { size: 12, color: C.dim, align: 'center' });
      wrap('Automation is running. Don\u2019t switch tabs or click the site.', tw - 20, { size: 9.5 }).forEach((l, i) => txt(l, tx + 10, ty + 32 + i * 11, { size: 9.5, color: C.dim }));
      fillRR(tx + 10, ty + 56, tw - 20, 6, 3, '#3f3f46'); ctx.fillStyle = C.green; ctx.fillRect(tx + 10, ty + 56, (tw - 20) * clamp((s.t * 0.37) % 1, 0, 1), 6);
      fillRR(tx + 10, ty + 68, 40, 18, 4, C.hi); txt('Hide', tx + 30, ty + 80, { size: 9, color: '#ffffff', align: 'center' }); fillRR(tx + 56, ty + 68, 110, 18, 4, C.hi); txt('Don\u2019t show this again', tx + 111, ty + 80, { size: 9, color: '#ffffff', align: 'center' });
    }
    // toast
    if (p.toast) { const tw = measure(p.toast, { size: 11 }) + 22; fillRR(P.x + P.w / 2 - tw / 2, P.y + P.h - 40, tw, 26, 13, C.surface); txt(p.toast, P.x + P.w / 2, P.y + P.h - 23, { size: 11, color: '#ffffff', align: 'center' }); }
    if (p.modal) drawModal(s, p.modal, time);
    ctx.restore();
  }

  // ───────────────────────── overlay: spotlight, cursor, subtitles ─────────────────────────

  function drawSpotlightDim(s) {
    if (!s.hl) return;
    const r = s.hl, pad = 6;
    ctx.save(); ctx.beginPath(); ctx.rect(BX, CY, BW, CH); ctx.rect(r[0] - pad, r[1] - pad, r[2] + pad * 2, r[3] + pad * 2); ctx.fillStyle = 'rgba(3,3,4,0.55)'; ctx.fill('evenodd'); ctx.restore();
  }

  function drawSpotlightRing(s, cam, time) {
    if (!s.hl) return;
    const k = cam.k, r = s.hl, pad = 6, a = 0.75 + 0.25 * Math.sin(time * 4);
    ctx.save(); ctx.shadowColor = C.green; ctx.shadowBlur = 18 / k;
    ctx.strokeStyle = `rgba(34,197,94,${a})`; ctx.lineWidth = 3 / k; rr(r[0] - pad, r[1] - pad, r[2] + pad * 2, r[3] + pad * 2, 8 / k + 2); ctx.stroke(); ctx.restore();
  }

  function drawCursor(s, cam, time) {
    const c = s.cursor; if (!c) return;
    const k = cam.k, size = 1 / k;
    if (s.click) { const q = s.click.k; ctx.save(); ctx.strokeStyle = `rgba(34,197,94,${1 - q})`; ctx.lineWidth = 3 * size; ctx.beginPath(); ctx.arc(c[0], c[1], (6 + q * 24) * size, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
    ctx.save(); ctx.translate(c[0], c[1]); ctx.scale(size, size);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 17); ctx.lineTo(4.2, 13.2); ctx.lineTo(7.2, 19.5); ctx.lineTo(10.2, 18); ctx.lineTo(7.2, 12); ctx.lineTo(12.5, 12); ctx.closePath();
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#111111'; ctx.lineWidth = 1.4; ctx.fill(); ctx.stroke(); ctx.restore();
  }

  function drawNote(s, cam) {
    if (!s.hl || !s.step.note) return;
    const k = cam.k, r = s.hl, text = s.step.note, size = 13, w = measure(text, { size, weight: 700 }) + 20, h = 26;
    const toX = x => 640 + (x - cam.cx) * k, toY = y => STAGE_CY + (y - cam.cy) * k;
    let cx = toX(r[0] + r[2] / 2), top = toY(r[1]) - 10 - h; if (top < 8) top = toY(r[1] + r[3]) + 10;
    cx = clamp(cx, w / 2 + 8, W - w / 2 - 8);
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 10; fillRR(cx - w / 2, top, w, h, 8, C.green); ctx.restore();
    txt(text, cx, top + 17.5, { size, weight: 700, color: C.greenDk, align: 'center' });
  }

  function drawSubtitles(s) {
    const g = ctx.createLinearGradient(0, BAND_Y - 20, 0, H); g.addColorStop(0, 'rgba(6,6,7,0)'); g.addColorStop(0.3, 'rgba(6,6,7,0.96)'); g.addColorStop(1, 'rgba(6,6,7,1)');
    ctx.fillStyle = g; ctx.fillRect(0, BAND_Y - 20, W, H - BAND_Y + 20);
    if (!cc) return;
    const o = { size: 28, weight: 500 }; let lines = wrap(s.step.cap, 1160, o); let size = 28;
    if (lines.length > 2) { size = 24; lines = wrap(s.step.cap, 1160, { size, weight: 500 }); }
    const lh = size * 1.28, y0 = BAND_Y + (H - BAND_Y - lines.length * lh) / 2 + size;
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 6;
    lines.forEach((l, i) => txt(l, W / 2, y0 + i * lh, { size, weight: 500, color: '#ffffff', align: 'center' }));
    ctx.restore();
  }

  function drawHud(s) {
    const ch = CHAPTERS[s.step.ch];
    fillRR(W - 300, 10, 290, 24, 12, 'rgba(11,11,13,0.78)'); txt(`${s.step.ch + 1} · ${ch.title}`, W - 154, 26, { size: 12, weight: 600, color: '#d4d4d8', align: 'center' });
    fillRR(8, 10, 150, 24, 12, 'rgba(11,11,13,0.78)'); txt(`Step ${s.step.idx + 1} / ${ch.steps.length}`, 83, 26, { size: 12, weight: 600, color: '#a1a1aa', align: 'center' });
    if (s.keys) { const w = 120; fillRR(W / 2 - w / 2, BAND_Y - 64, w, 40, 10, C.surface); strokeRR(W / 2 - w / 2, BAND_Y - 64, w, 40, 10, C.hi, 1.5); txt(s.keys, W / 2, BAND_Y - 37, { size: 16, weight: 700, color: '#ffffff', align: 'center' }); }
    if (s.endcard) {
      const a = ease(s.endcard), x = 320, y = 150, w = 640, h = 300;
      ctx.save(); ctx.globalAlpha = a; ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 40; fillRR(x, y, w, h, 18, 'rgba(11,11,13,0.95)'); ctx.restore();
      ctx.save(); ctx.globalAlpha = a; strokeRR(x, y, w, h, 18, C.green, 2);
      txt('Need more detail?', x + w / 2, y + 64, { size: 30, weight: 800, color: '#ffffff', align: 'center' });
      txt('Download the full SOP — the green button at the top right of this page.', x + w / 2, y + 112, { size: 18, color: '#d4d4d8', align: 'center' });
      txt('Step-by-step instructions, troubleshooting, a FAQ and a printable quick reference card.', x + w / 2, y + 144, { size: 15, color: '#a1a1aa', align: 'center' });
      txt('↗', x + w - 70, y + 54, { size: 44, weight: 800, color: C.green, align: 'center' });
      ctx.restore();
    }
  }

  function render(t) {
    if (!ctx) return;
    const s = stateAt(t), cam = cameraAt(s), time = t;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#060607'; ctx.fillRect(0, 0, W, H);
    ctx.setTransform(cam.k, 0, 0, cam.k, 640 - cam.cx * cam.k, STAGE_CY - cam.cy * cam.k);
    drawBrowser(s, time);
    ctx.save(); ctx.beginPath(); ctx.rect(BX, CY, BW, CH); ctx.clip();
    drawSite(s, time);
    drawPanel(s, time);
    // dim the non-focused half when the camera is zoomed
    if (cam.k > 1.05) {
      const a = clamp((cam.k - 1) / 0.6, 0, 1) * 0.42;
      if ((s.step.view || '') === 'panel') { ctx.fillStyle = `rgba(3,3,4,${a})`; ctx.fillRect(S.x, S.y, S.w, S.h); }
      else if (s.step.view === 'site') { ctx.fillStyle = `rgba(3,3,4,${a})`; ctx.fillRect(P.x, P.y, P.w, P.h); }
      else if (s.step.view === 'toolbar') { ctx.fillStyle = `rgba(3,3,4,${a})`; ctx.fillRect(BX, CY, BW, CH); }
    }
    drawSpotlightDim(s);
    ctx.restore();
    // cursor: eases from the previous step's target to this step's target during the first 40%
    const cur = s.hl ? [s.hl[0] + s.hl[2] / 2, s.hl[1] + s.hl[3] / 2] : null;
    const prevSt = s.index > 0 ? STEPS[s.index - 1] : null;
    const prevHl = prevSt && prevSt.hl ? (typeof prevSt.hl === 'function' ? prevSt.hl(s) : prevSt.hl) : null;
    const prev = prevHl ? [prevHl[0] + prevHl[2] / 2, prevHl[1] + prevHl[3] / 2] : cur;
    if (cur) {
      const e = ease(s.p / 0.4);
      s.cursor = [lerp(prev[0], cur[0], e), lerp(prev[1], cur[1], e)];
      const gate = s.step.after !== undefined ? s.step.after : (s.step.click ? 0.42 : null);
      if (gate !== null && s.p >= gate - 0.06 && s.p < gate + 0.32) s.click = { k: (s.p - gate + 0.06) / 0.38 };
    }
    ctx.save(); ctx.beginPath(); ctx.rect(BX - 6, BY - 6, BW + 12, BH + 12); ctx.clip();
    drawSpotlightRing(s, cam, time);
    drawCursor(s, cam, time);
    ctx.restore();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawNote(s, cam);
    drawSubtitles(s);
    drawHud(s);
    return s;
  }

  // ───────────────────────── player ─────────────────────────

  const canvas = document.getElementById('stage');
  ctx = canvas.getContext('2d');
  preloadIcons();

  let time = 0, playing = false, speed = 1, cc = true, last = 0, raf = 0, recording = null, currentStep = -1;
  const $ = id => document.getElementById(id);
  const bigPlay = $('bigPlay'), playBtn = $('play'), icoPlay = $('icoPlay'), icoPause = $('icoPause'), seek = $('seek'), timeEl = $('time'), nowEl = $('nowStep'), listEl = $('chapterList'), ticksEl = $('ticks');

  const fmt = t => { t = Math.max(0, t); const m = Math.floor(t / 60), s = Math.floor(t % 60); return `${m}:${String(s).padStart(2, '0')}`; };

  function setPlaying(v) {
    playing = v; last = performance.now();
    icoPlay.style.display = v ? 'none' : ''; icoPause.style.display = v ? '' : 'none';
    playBtn.title = playBtn.ariaLabel = v ? 'Pause (Space)' : 'Play (Space)';
    bigPlay.classList.toggle('visible', !v);
    if (v && !raf) raf = requestAnimationFrame(loop);
  }
  function loop(now) {
    raf = 0;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (playing) {
      time += dt * speed;
      if (recording && time >= recording.to) { time = recording.to; setPlaying(false); recording.resolve(); }
      if (time >= TOTAL) { time = TOTAL; setPlaying(false); }
    }
    const s = render(time);
    updateUi(s);
    raf = requestAnimationFrame(loop);
  }

  function updateUi(s) {
    seek.value = String(time / TOTAL * 100);
    timeEl.textContent = `${fmt(time)} / ${fmt(TOTAL)}`;
    const ch = CHAPTERS[s.step.ch];
    nowEl.innerHTML = `<b>${s.step.ch + 1}. ${escapeHtml(ch.title)}</b> · step ${s.step.idx + 1} of ${ch.steps.length}`;
    if (currentStep !== s.index) {
      currentStep = s.index;
      [...listEl.children].forEach((el, i) => { el.classList.toggle('current', i === s.step.ch); el.classList.toggle('done', i < s.step.ch); });
      const curLi = listEl.children[s.step.ch];
      if (curLi) {
        [...curLi.querySelectorAll('.ch-steps button')].forEach((b, i) => b.classList.toggle('current', i === s.step.idx));
        const cur = curLi.querySelector('.ch-steps button.current'); if (cur) cur.scrollIntoView({ block: 'nearest' });
      }
    }
    $('sopBtn').classList.toggle('pulse', !!s.endcard);
    [...ticksEl.children].forEach((el, i) => el.classList.toggle('done', CHAPTERS[i].start <= time));
    const frac = time / TOTAL;
    seek.style.background = `linear-gradient(to right, #22c55e ${frac * 100}%, #27272a ${frac * 100}%)`;
  }
  function escapeHtml(t) { return t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  function buildChapters() {
    CHAPTERS.forEach((ch, ci) => {
      const li = document.createElement('li');
      const head = document.createElement('button'); head.className = 'ch-head'; head.type = 'button';
      head.innerHTML = `<span class="ch-num">${ci + 1}</span><span class="ch-title">${escapeHtml(ch.title)}</span><span class="ch-time">${fmt(ch.start)}</span>`;
      head.addEventListener('click', () => { seekTo(ch.start); setPlaying(true); });
      const ol = document.createElement('ol'); ol.className = 'ch-steps';
      ch.steps.forEach((st, si) => { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = `<span class="n">${si + 1}</span><span>${escapeHtml(st.cap)}</span>`; b.addEventListener('click', () => { seekTo(st.start); setPlaying(true); }); ol.appendChild(b); });
      li.appendChild(head); li.appendChild(ol); listEl.appendChild(li);
      const tick = document.createElement('i'); tick.style.left = `${ch.start / TOTAL * 100}%`; ticksEl.appendChild(tick);
    });
  }

  function seekTo(t) { time = clamp(t, 0, TOTAL); last = performance.now(); if (!raf) raf = requestAnimationFrame(loop); }

  function stepJump(dir) { const i = stepIndexAt(time); const target = dir > 0 ? Math.min(STEPS.length - 1, i + 1) : (time - STEPS[i].start > 1.5 ? i : Math.max(0, i - 1)); seekTo(STEPS[target].start + 0.01); }
  function chapterJump(dir) { const i = stepIndexAt(time); const ci = clamp(STEPS[i].ch + dir, 0, CHAPTERS.length - 1); seekTo(CHAPTERS[ci].start + 0.01); }

  playBtn.addEventListener('click', () => { if (time >= TOTAL) seekTo(0); setPlaying(!playing); });
  bigPlay.addEventListener('click', () => { if (time >= TOTAL) seekTo(0); setPlaying(true); });
  $('prev').addEventListener('click', () => stepJump(-1));
  $('next').addEventListener('click', () => stepJump(1));
  $('prevCh').addEventListener('click', () => chapterJump(-1));
  $('nextCh').addEventListener('click', () => chapterJump(1));
  $('restart').addEventListener('click', () => { seekTo(0); setPlaying(true); });
  seek.addEventListener('input', () => { seekTo(parseFloat(seek.value) / 100 * TOTAL); });
  $('speed').addEventListener('change', e => { speed = parseFloat(e.target.value); });
  $('cc').addEventListener('change', e => { cc = e.target.checked; if (!raf) raf = requestAnimationFrame(loop); });
  canvas.addEventListener('click', () => { if (recording) return; if (time >= TOTAL) seekTo(0); setPlaying(!playing); });
  document.addEventListener('keydown', e => {
    if (recording || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.code === 'Space') { e.preventDefault(); if (time >= TOTAL) seekTo(0); setPlaying(!playing); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); stepJump(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); stepJump(1); }
    else if (e.key === '[') chapterJump(-1);
    else if (e.key === ']') chapterJump(1);
    else if (e.key.toLowerCase() === 'c') { $('cc').checked = !cc; cc = !cc; if (!raf) raf = requestAnimationFrame(loop); }
  });

  // ───────────────────────── export ─────────────────────────

  async function exportVideo(from = 0, to = TOTAL, download = true) {
    if (recording) throw new Error('Already recording');
    if (typeof MediaRecorder === 'undefined') throw new Error('MediaRecorder is not supported in this browser');
    const stream = canvas.captureStream(30);
    const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m)) || '';
    const rec = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: 6_000_000 });
    const chunks = []; rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise(res => { rec.onstop = res; });
    const done = new Promise(res => { recording = { to, resolve: res }; });
    $('recBadge').hidden = false; $('export').disabled = true;
    setPlaying(false); seekTo(from); rec.start(500);
    setPlaying(true);
    await done;
    rec.stop(); await stopped; stream.getTracks().forEach(t => t.stop());
    recording = null; $('recBadge').hidden = true; $('export').disabled = false;
    const blob = new Blob(chunks, { type: mime || 'video/webm' });
    if (download) {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'Barcode-Lists-Training-v7.24.webm'; document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
    }
    return blob;
  }
  $('export').addEventListener('click', async () => {
    try { await exportVideo(0, TOTAL, true); } catch (err) { alert('Could not record the video: ' + err.message); }
  });

  // ───────────────────────── boot ─────────────────────────

  buildChapters();
  $('recTime').textContent = '';
  const api = { seek: seekTo, play: () => setPlaying(true), pause: () => setPlaying(false), exportVideo, TOTAL, STEPS, CHAPTERS, render, get time() { return time; } };
  window.__training = api;
  if (new URLSearchParams(location.search).get('autoplay') !== '0') setPlaying(true);
  raf = requestAnimationFrame(loop);
})();
