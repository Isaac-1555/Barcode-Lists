const storageKey = "barcodeData";
const autoAddStorageKey = "autoAddConfig";
const runToastStorageKey = "dontShowRunToast";
const trashStorageKey = "trashData";

const DEFAULT_AUTO_ADD_CONFIG = {
  searchInputXPath: '//*[@id="undefined_input"]',
  searchButtonXPath: '//*[@id="undefined_rightButton"]',
  checkboxXPath: '//*[@id="ItemView-select-all"]/span',
  addButtonXPath: '//*[@id="addSign"]',
  batchCreateButtonXPath: '//*[@id="batchFilter"]/div[2]/div/div[1]/cui-toolbar/div/cui-toolbar-group[1]/div/cui-button/span/button',
  batchNameInputXPath: '//*[@id="undefined"]',
  batchCreateConfirmXPath: '//*[@id="app_container"]/ppr-batch-create/div/div/div/cui-button[1]/span/button',
  signsDropdownXPath: '//*[@id="copyId_button"]',
  itemLibraryOptionXPath: '//*[@id="actionDropDown"]/span',
  endStepXPath: '//*[@id="cui-breadcrumb_0"]/a/cui-string/span',
  tcoChangeTemplateXPath: '//*[@id="assetFilter"]/div[2]/div/div/div/cui-toolbar/div/cui-toolbar-group[5]/div/cui-button/span/button',
  tcoTemplateOptionXPath: '//*[@id="container"]/div[4]/ppr-card-component/div/div[1]',
  tcoApplyTemplateXPath: '//*[@id="app_container"]/ppr-sign-grid/div/cui-modal/div/div[2]/div[1]/cui-modal-footer/cui-priv-block/div/cui-button[2]/span/button',
  tcoTicketSizeApplyXPath: '//*[@id="app_container"]/ppr-sign-edit/div/div/ppr-single-sign-edit/div/div[1]/div[1]/div/div/div[1]/cui-button[2]/span/button',
  tcoOpenBatchXPath: '//*[@id="cui-breadcrumb_1"]/a/cui-string/span',
  tcoSelectAllXPath: '//*[@id="SignView-select-all"]/span',
  tcoSelectRowXPath: '//*[@id="ItemView-select-all"]/span',
  tcoEditSignXPath: '//*[@id="SignView-row-0-name"]/ppr-data-grid-viewsign-click/a',
  tcoPriceFieldXPath: '//*[@id="7054"]',
  tcoSaveButtonXPath: '//*[@id="app_container"]/ppr-sign-edit/div/div/ppr-single-sign-edit/div/div[1]/div[1]/div/div/div[1]/cui-button[2]/span/button',
  tcoBackToBatchXPath: '//*[@id="cui-breadcrumb_1"]/a/cui-string/span',
  tcoTicketSizeTemplates: { ...TCOUtils.TICKET_SIZE_TEMPLATES },
  tcoTicketSizePriceFields: TCOUtils.copyPriceFields(TCOUtils.TICKET_SIZE_PRICE_FIELDS),
  formFieldXPaths: FormUtils.copyFieldXPaths(),
  formTicketSizeTemplates: { ...FormUtils.TICKET_SIZE_TEMPLATES },
  delayMs: 1500,
  timeoutMs: 8000
};

let autoAddConfig = { ...DEFAULT_AUTO_ADD_CONFIG };
let autoAddRunning = false;
let dontShowRunToast = false;
let runToastSuppressed = false;
let runTipInterval = null;

let state = {
  categoryOrder: [],
  categories: {},
  comments: {},
  forms: {},
  active: null,
  insertedBarcodes: {},
  clearedInserted: {},
  unopenedCategories: {},
  importantCategories: {}
};

let session = null;
let isOnlineMode = false;
let draggedItem = null;
let draggedIndex = -1;
let pendingExtraction = [];
let selectedForExtraction = [];
let trash = [];
let selectedBatches = [];
let runningBatches = [];
let skippedShortCodes = [];
let undoStack = [];
const UNDO_STACK_LIMIT = 50;

// UPCs with this many digits or fewer are not sent to the website batch
const SHORT_UPC_MAX_DIGITS = 5;

// Purple "searched" markers are stored per list locally. Saved data from older
// versions and the remote copied_barcodes table are flat (barcode -> true).
function normalizeInsertedBarcodes(raw, categories, cleared) {
  const nested = {};
  if (!raw || typeof raw !== "object") return nested;

  const isFlat = Object.values(raw).every(v => v === true || v === false);
  if (!isFlat) {
    Object.entries(raw).forEach(([name, map]) => {
      if (!map || typeof map !== "object") return;
      const suppressed = (cleared && cleared[name]) || {};
      const codes = {};
      Object.keys(map).forEach(code => {
        if (map[code] && !suppressed[code]) codes[code] = true;
      });
      if (Object.keys(codes).length > 0) nested[name] = codes;
    });
    return nested;
  }

  Object.keys(categories || {}).forEach(name => {
    const suppressed = (cleared && cleared[name]) || {};
    const codes = (categories[name] || []).filter(code => raw[code] && !suppressed[code]);
    if (codes.length > 0) {
      nested[name] = {};
      codes.forEach(code => { nested[name][code] = true; });
    }
  });
  return nested;
}

function isBarcodeInserted(code, listName) {
  const name = listName || state.active;
  if (!name) return false;
  const map = state.insertedBarcodes[name];
  return !!(map && map[code]);
}

function setBarcodeInserted(code, listName, inserted, suppress) {
  const name = listName || state.active;
  if (!name) return;

  if (inserted) {
    if (!state.insertedBarcodes[name]) state.insertedBarcodes[name] = {};
    state.insertedBarcodes[name][code] = true;
    if (state.clearedInserted[name]) {
      delete state.clearedInserted[name][code];
      if (Object.keys(state.clearedInserted[name]).length === 0) delete state.clearedInserted[name];
    }
    return;
  }

  const map = state.insertedBarcodes[name];
  if (map) {
    delete map[code];
    if (Object.keys(map).length === 0) delete state.insertedBarcodes[name];
  }
  if (suppress) {
    if (!state.clearedInserted[name]) state.clearedInserted[name] = {};
    state.clearedInserted[name][code] = true;
  }
}

function isBarcodeMarkedAnywhere(code) {
  return Object.values(state.insertedBarcodes || {}).some(map => map && map[code]);
}

function unmarkInsertedBarcode(code, listName) {
  setBarcodeInserted(code, listName, false);
  if (isOnlineMode && session && !isBarcodeMarkedAnywhere(code)) {
    unmarkBarcodeCopied(session, code).catch(console.error);
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  chrome.action.setBadgeText({ text: "" }).catch(() => {});
  session = await getSession();
  
  if (session) {
    await initApp();
  } else {
    showLoginScreen();
  }
});

function showLoginScreen() {
  document.getElementById("loginScreen").style.display = "flex";
  document.getElementById("mainApp").style.display = "none";
  
  document.getElementById("loginBtn").onclick = handleLogin;
  document.getElementById("loginPassword").addEventListener("keypress", (e) => {
    if (e.key === "Enter") handleLogin();
  });
  document.getElementById("loginStore").focus();
}

async function handleLogin() {
  const storeInput = document.getElementById("loginStore");
  const passwordInput = document.getElementById("loginPassword");
  const errorEl = document.getElementById("loginError");
  const btn = document.getElementById("loginBtn");
  
  const storeNumber = storeInput.value.trim();
  const password = passwordInput.value;
  
  if (!storeNumber || !password) {
    errorEl.textContent = "Please enter store number and password";
    return;
  }
  
  btn.disabled = true;
  btn.textContent = "Logging in...";
  errorEl.textContent = "";
  
  try {
    session = await login(storeNumber, password);
    await initApp();
  } catch (err) {
    errorEl.textContent = err.message;
    btn.disabled = false;
    btn.textContent = "Login";
  }
}

async function initApp() {
  document.getElementById("loginScreen").style.display = "none";
  document.getElementById("mainApp").style.display = "flex";
  document.getElementById("storeLabel").textContent = session.storeNumber;
  
  await loadState();
  setupEventListeners();
  updateSyncStatus();
  
  if (isOnlineMode) {
    try {
      const previousActive = state.active;
      const remoteState = await syncFromRemote(session);
      state.categoryOrder = remoteState.categoryOrder;
      state.categories = remoteState.categories;
      state.comments = remoteState.comments;
      if (remoteState.forms) state.forms = remoteState.forms;
      state.insertedBarcodes = normalizeInsertedBarcodes(remoteState.insertedBarcodes, state.categories, state.clearedInserted);
      state.importantCategories = remoteState.importantCategories;
      state.active = remoteState.active;
      if (previousActive && remoteState.categoryOrder.includes(previousActive)) {
        state.active = previousActive;
      }
      saveState();
    } catch (err) {
      console.log("Sync failed, using local data:", err);
    }
  }
  
  if (state.categoryOrder.length === 0) {
    createCategory("Default");
  }
  
  render();
}

async function loadRemoteData() {
  if (!isOnlineMode || !session) return;
  try {
    const previousActive = state.active;
    const remoteState = await syncFromRemote(session);
    const oldOrder = state.categoryOrder;
    const newCategories = remoteState.categoryOrder.filter(n => !oldOrder.includes(n));

    state.categoryOrder = remoteState.categoryOrder;
    state.categories = remoteState.categories;
    state.comments = remoteState.comments;
    if (remoteState.forms) state.forms = remoteState.forms;
    state.insertedBarcodes = normalizeInsertedBarcodes(remoteState.insertedBarcodes, state.categories, state.clearedInserted);
    state.importantCategories = remoteState.importantCategories;
    state.active = remoteState.active;
    if (previousActive && remoteState.categoryOrder.includes(previousActive)) {
      state.active = previousActive;
    }
    saveState();

    for (const name of newCategories) {
      state.unopenedCategories[name] = true;
    }

    render();
    if (newCategories.length > 0) {
      showToast("List updated from phone");
    }
  } catch (err) {
    console.log("Auto-sync failed:", err);
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "NEW_DATA") {
    loadRemoteData().then(() => sendResponse(true));
    return true;
  }
  if (msg.type === "AUTO_ADD_PROGRESS") {
    const listCtx = msg.batchCount > 1 ? `List ${msg.batchIndex}/${msg.batchCount} · ` : "";
    updateAutoAddStatus(`${listCtx}${msg.batchName}: ${msg.index}/${msg.total} ${msg.barcode}`);
    if (!dontShowRunToast && !runToastSuppressed) {
      showRunToast(msg.total);
      document.getElementById("runToastProgress").textContent = `${listCtx}${msg.batchName}: ${msg.index} / ${msg.total}`;
    }
  }
  if (msg.type === "AUTO_ADD_BATCH_STARTING") {
    const batch = runningBatches.find(b => b.name === msg.batchName);
    const listCtx = msg.batchCount > 1 ? `List ${msg.batchIndex}/${msg.batchCount} · ` : "";
    updateAutoAddStatus(`Starting ${listCtx}${msg.batchName} (${batch ? batch.barcodes.length : "?"} barcodes)`);
    if (!dontShowRunToast && !runToastSuppressed) {
      showRunToast(batch ? batch.barcodes.length : 0);
    }
  }
  if (msg.type === "AUTO_ADD_BATCH_DONE") {
    const skippedText = msg.skipped > 0 ? ` (${msg.skipped} skipped)` : "";
    updateAutoAddStatus(`List "${msg.batchName}" done: ${msg.added}/${msg.total}${skippedText}`);
  }
  if (msg.type === "AUTO_ADD_DONE") {
    const skipped = msg.skipped || 0;
    const listCount = msg.batches || 1;
    const formText = msg.forms > 0 ? ` · ${msg.forms} form(s) filled` : "";
    const formSkipText = msg.formSkipped > 0 ? ` · ${msg.formSkipped} form skip(s)` : "";
    const reasonText = msg.reason ? ` · ${msg.reason}` : "";
    const summary = skipped > 0
      ? `Done: ${msg.added}/${msg.total} across ${listCount} list(s) (${skipped} skipped)${formText}${formSkipText}${reasonText}`
      : `Done: ${msg.added}/${msg.total} across ${listCount} list(s)${formText}${formSkipText}${reasonText}`;
    finishAutoAdd(summary);
    showToast(skipped > 0 ? `Auto-added ${msg.added}, skipped ${skipped}` : `Auto-added ${msg.added} barcode(s)`);
    if (selectedBatches.length > 0) {
      selectedBatches = [];
      renderCategories();
      renderBatchCount();
    }
    showSkippedCodesIfAny();
  }
  if (msg.type === "AUTO_TCO_EDIT_PROGRESS") {
    const listCtx = msg.batchCount > 1 ? `List ${msg.batchIndex}/${msg.batchCount} · ` : "";
    updateAutoAddStatus(`Prices ${listCtx}${msg.batchName}: ${msg.index}/${msg.total} ${msg.barcode}`);
    if (!dontShowRunToast && !runToastSuppressed) {
      showRunToast(msg.total);
      document.getElementById("runToastProgress").textContent = `Prices ${listCtx}${msg.batchName}: ${msg.index} / ${msg.total}`;
    }
  }
  if (msg.type === "AUTO_TCO_TEMPLATE_PROGRESS") {
    const listCtx = msg.batchCount > 1 ? `List ${msg.batchIndex}/${msg.batchCount} · ` : "";
    const label = `Templates ${listCtx}${msg.batchName}: ${msg.index}/${msg.total} ${msg.barcode} (${msg.ticketSize})`;
    updateAutoAddStatus(label);
    if (!dontShowRunToast && !runToastSuppressed) {
      showRunToast(msg.total);
      document.getElementById("runToastProgress").textContent = label;
    }
  }
  if (msg.type === "AUTO_FORM_TEMPLATE_PROGRESS") {
    const listCtx = msg.batchCount > 1 ? `List ${msg.batchIndex}/${msg.batchCount} · ` : "";
    const label = `Form templates ${listCtx}${msg.batchName}: ${msg.index}/${msg.total} ${msg.barcode} (${msg.ticketSize})`;
    updateAutoAddStatus(label);
    if (!dontShowRunToast && !runToastSuppressed) {
      showRunToast(msg.total);
      document.getElementById("runToastProgress").textContent = label;
    }
  }
  if (msg.type === "AUTO_FORM_FIELDS_PROGRESS") {
    const listCtx = msg.batchCount > 1 ? `List ${msg.batchIndex}/${msg.batchCount} · ` : "";
    const label = `Form fields ${listCtx}${msg.batchName}: ${msg.index}/${msg.total} ${msg.barcode} (${msg.ticketSize})`;
    updateAutoAddStatus(label);
    if (!dontShowRunToast && !runToastSuppressed) {
      showRunToast(msg.total);
      document.getElementById("runToastProgress").textContent = label;
    }
  }
  if (msg.type === "AUTO_TCO_DONE") {
    const listCount = msg.batches || 1;
    const skipParts = [];
    if (msg.templateSkipped) skipParts.push(`${msg.templateSkipped} template`);
    if (msg.priceSkipped) skipParts.push(`${msg.priceSkipped} price`);
    const skipText = skipParts.length
      ? ` (${skipParts.join(" + ")} skipped)`
      : (msg.skipped > 0 ? ` (${msg.skipped} skipped)` : "");
    const summary = msg.reason
      ? `TCO: ${msg.reason}`
      : `TCO done: ${msg.added}/${msg.total} across ${listCount} list(s)${skipText}`;
    finishAutoAdd(summary);

    if (msg.reason) {
      showToast(`TCO: ${msg.reason}`);
    } else if (msg.templates || msg.edited) {
      const parts = [];
      if (msg.templates) parts.push(`${msg.templates} template(s)`);
      if (msg.edited) parts.push(`${msg.edited} price(s)`);
      showToast(`TCO applied ${parts.join(" · ")}`);
    } else if ((msg.total || 0) > 0) {
      showToast("TCO: no templates or prices applied — check the batch page");
    }
    if (selectedBatches.length > 0) {
      selectedBatches = [];
      renderCategories();
      renderBatchCount();
    }
    showSkippedCodesIfAny();
  }
  if (msg.type === "AUTO_STATUS") {
    updateAutoAddStatus(msg.message);
  }
  if (msg.type === "AUTO_ADD_ERROR") {
    updateAutoAddStatus(`Skipped ${msg.barcode}: ${msg.message}`);
    showToast(msg.message);
  }
  if (msg.type === "AUTO_ADD_STOPPED") {
    finishAutoAdd("Stopped by user");
    showToast("Auto-add stopped");
    showSkippedCodesIfAny();
  }
  if (msg.type === "SEARCH_BARCODE_DONE") {
    markInserted(msg.barcode, msg.listName);
    showToast("Searched: " + msg.barcode);
    if (document.getElementById("skippedModal").style.display === "flex") {
      renderSkippedCodes();
    }
  }
  if (msg.type === "SEARCH_BARCODE_ERROR") {
    showToast(msg.message);
  }
  if (msg.type === "SCRAPE_UPC_PROGRESS") {
    showLoadingOverlay(`Scraping page ${msg.page}… (${msg.count} UPCs)`);
  }
  if (msg.type === "SCRAPE_UPC_RESULT") {
    hideLoadingOverlay();
    if (msg.pages || !msg.aborted) addScrapedUpcs(msg.upcs || [], msg.pages || 1);
    if (msg.aborted) setTimeout(() => showToast(msg.aborted), 1600);
  }
});

async function loadState() {
  if (!chrome.storage || !chrome.storage.local) {
    console.error("chrome.storage not available");
    return;
  }

  const result = await chrome.storage.local.get(storageKey);
  if (result[storageKey]) {
    const saved = result[storageKey];
    state.categoryOrder = saved.categoryOrder || [];
    state.categories = saved.categories || {};
    state.comments = saved.comments || {};
    state.forms = saved.forms || {};
    state.active = saved.active || null;
    state.clearedInserted = saved.clearedInserted || {};
    state.insertedBarcodes = normalizeInsertedBarcodes(saved.insertedBarcodes || {}, state.categories, state.clearedInserted);
    state.unopenedCategories = saved.unopenedCategories || {};
    state.importantCategories = saved.importantCategories || {};
  }

  const trashResult = await chrome.storage.local.get(trashStorageKey);
  if (trashResult[trashStorageKey]) {
    trash = trashResult[trashStorageKey];
  }
  
  isOnlineMode = await isOnline();

  const runToastResult = await chrome.storage.local.get(runToastStorageKey);
  dontShowRunToast = !!runToastResult[runToastStorageKey];

  const autoAddResult = await chrome.storage.local.get(autoAddStorageKey);
  if (autoAddResult[autoAddStorageKey]) {
    autoAddConfig = { ...DEFAULT_AUTO_ADD_CONFIG, ...autoAddResult[autoAddStorageKey] };
    const staleDefaults = {
      tcoSelectAllXPath: ['//*[@id="ItemView-select-all"]/span'],
      tcoChangeTemplateXPath: ['//*[@id="itemFilter"]/div[2]/div/div[1]/div[2]/div[1]/div/div/div[2]/span[1]'],
      tcoApplyTemplateXPath: ['//*[@id="app_container"]/ppr-item-lib/div/cui-modal/div/div[2]/div[1]/cui-modal-footer/cui-priv-block/div/cui-button[2]/span/button'],
      tcoBackToBatchXPath: ['//*[@id="cui-breadcrumb_1"]']
    };
    let migrated = false;
    for (const [key, stale] of Object.entries(staleDefaults)) {
      if (stale.includes(autoAddConfig[key])) {
        autoAddConfig[key] = DEFAULT_AUTO_ADD_CONFIG[key];
        migrated = true;
      }
    }

    const savedTemplates = autoAddConfig.tcoTicketSizeTemplates || {};
    const templates = { ...DEFAULT_AUTO_ADD_CONFIG.tcoTicketSizeTemplates };
    let templatesMigrated = false;
    for (const [size, xpath] of Object.entries(savedTemplates)) {
      if (!xpath || xpath === DEFAULT_AUTO_ADD_CONFIG.tcoTicketSizeTemplates[size]) continue;
      if (xpath === TCOUtils.LEGACY_TICKET_SIZE_TEMPLATES[size]) {
        templatesMigrated = true;
        continue;
      }
      templates[size] = xpath;
    }
    autoAddConfig.tcoTicketSizeTemplates = templates;

    const savedFields = autoAddConfig.tcoTicketSizePriceFields || {};
    const priceFields = TCOUtils.copyPriceFields(DEFAULT_AUTO_ADD_CONFIG.tcoTicketSizePriceFields);
    for (const [size, xpaths] of Object.entries(savedFields)) {
      const list = (Array.isArray(xpaths) ? xpaths : []).filter(Boolean);
      if (list.length) priceFields[size] = list;
    }
    autoAddConfig.tcoTicketSizePriceFields = priceFields;

    const savedFormTemplates = autoAddConfig.formTicketSizeTemplates || {};
    const formTemplates = { ...DEFAULT_AUTO_ADD_CONFIG.formTicketSizeTemplates };
    for (const [size, xpath] of Object.entries(savedFormTemplates)) {
      if (!xpath || xpath === DEFAULT_AUTO_ADD_CONFIG.formTicketSizeTemplates[size]) continue;
      formTemplates[size] = xpath;
      templatesMigrated = true;
    }
    autoAddConfig.formTicketSizeTemplates = formTemplates;

    autoAddConfig.formFieldXPaths = FormUtils.copyFieldXPaths(autoAddConfig.formFieldXPaths);

    if (migrated || templatesMigrated) {
      chrome.storage.local.set({ [autoAddStorageKey]: autoAddConfig });
    }
  }
}

function saveState() {
  chrome.storage.local.set({
    [storageKey]: {
      categoryOrder: state.categoryOrder,
      categories: state.categories,
      comments: state.comments,
      forms: state.forms,
      active: state.active,
      insertedBarcodes: state.insertedBarcodes,
      clearedInserted: state.clearedInserted,
      unopenedCategories: state.unopenedCategories,
      importantCategories: state.importantCategories
    }
  });
}

function saveTrash() {
  chrome.storage.local.set({ [trashStorageKey]: trash });
}

async function saveAndSync() {
  saveState();
  
  if (isOnlineMode && session) {
    updateSyncStatus("online");
  }
}

function updateSyncStatus(status) {
  const el = document.getElementById("syncStatus");
  if (status) {
    el.className = "sync-status " + status;
    el.title = status === "online" ? "Connected" : 
               status === "offline" ? "Offline" : "Syncing...";
  } else {
    el.className = "sync-status " + (isOnlineMode ? "online" : "offline");
    el.title = isOnlineMode ? "Connected" : "Offline";
  }
}

function createCategory(name) {
  if (!name) return;
  const isImportant = name.startsWith('*');
  const cleanName = name.replace(/^\*+/, '').trim();
  if (!cleanName) return;
  if (state.categories[cleanName]) return;

  state.categories[cleanName] = [];
  state.categoryOrder.push(cleanName);
  state.active = cleanName;
  if (isImportant) {
    state.importantCategories[cleanName] = true;
  }
  saveAndSync();
  if (isOnlineMode && session) {
    syncCategoryOrder(session, state.categoryOrder).catch(console.error);
    if (isImportant) {
      markCategoryImportant(session, cleanName).catch(console.error);
    }
  }
  render();
}

function deleteCategory(name) {
  if (!confirm("Delete this category? It will go to the trash bin.")) return;

  const deletedName = name;
  const wasActive = state.active === deletedName;
  const barcodes = state.categories[deletedName] || [];
  const important = !!state.importantCategories[deletedName];
  const inserted = { ...(state.insertedBarcodes[deletedName] || {}) };
  const cleared = { ...(state.clearedInserted[deletedName] || {}) };
  const movedComments = {};
  barcodes.forEach(b => {
    if (state.comments && state.comments[b]) {
      movedComments[b] = state.comments[b];
      delete state.comments[b];
    }
  });
  const movedForms = {};
  barcodes.forEach(b => {
    if (state.forms && state.forms[b]) {
      movedForms[b] = state.forms[b];
      delete state.forms[b];
    }
  });

  trash.unshift({
    name: deletedName,
    barcodes,
    comments: movedComments,
    forms: movedForms,
    important,
    inserted,
    cleared,
    deletedAt: new Date().toISOString()
  });
  saveTrash();

  delete state.categories[deletedName];
  delete state.unopenedCategories[deletedName];
  delete state.importantCategories[deletedName];
  delete state.insertedBarcodes[deletedName];
  delete state.clearedInserted[deletedName];
  state.categoryOrder = state.categoryOrder.filter(n => n !== deletedName);
  selectedBatches = selectedBatches.filter(n => n !== deletedName);
  if (wasActive) state.active = state.categoryOrder[0] || null;
  saveAndSync();
  if (isOnlineMode && session) {
    clearCategoryRemote(session, deletedName).catch(console.error);
    deleteCategoryOrder(session, deletedName).catch(console.error);
    unmarkCategoryImportant(session, deletedName).catch(console.error);
  }
  render();
}

function uniqueCategoryName(base) {
  if (!state.categories[base]) return base;
  let n = 2;
  let candidate = `${base} (restored)`;
  while (state.categories[candidate]) {
    candidate = `${base} (restored ${n})`;
    n++;
  }
  return candidate;
}

function restoreCategory(index) {
  const entry = trash[index];
  if (!entry) return;

  const name = uniqueCategoryName(entry.name);
  state.categories[name] = [...entry.barcodes];
  state.categoryOrder.push(name);
  state.active = name;

  if (entry.comments) {
    if (!state.comments) state.comments = {};
    Object.entries(entry.comments).forEach(([b, c]) => {
      state.comments[b] = c;
    });
  }
  if (entry.forms) {
    if (!state.forms) state.forms = {};
    Object.entries(entry.forms).forEach(([b, form]) => {
      state.forms[b] = form;
    });
  }
  if (entry.important) {
    state.importantCategories[name] = true;
  }
  if (entry.inserted && Object.keys(entry.inserted).length > 0) {
    state.insertedBarcodes[name] = { ...entry.inserted };
  }
  if (entry.cleared && Object.keys(entry.cleared).length > 0) {
    state.clearedInserted[name] = { ...entry.cleared };
  }
  saveAndSync();

  if (isOnlineMode && session) {
    syncCategoryOrder(session, state.categoryOrder).catch(console.error);
    if (entry.important) {
      markCategoryImportant(session, name).catch(console.error);
    }
    entry.barcodes.forEach(b => {
      addBarcodeRemote(session, name, b).catch(console.error);
    });
    if (entry.comments) {
      Object.entries(entry.comments).forEach(([b, c]) => {
        saveComment(session.storeId, b, c).catch(console.error);
      });
    }
    if (entry.forms) {
      Object.entries(entry.forms).forEach(([b, form]) => {
        saveForm(session, b, form).catch(console.error);
      });
    }
  }

  trash.splice(index, 1);
  saveTrash();
  closeTrashModal();
  render();
  showToast(`Restored "${name}"`);
}

function deleteTrashEntry(index) {
  const entry = trash[index];
  if (!entry) return;
  if (!confirm(`Permanently delete "${entry.name}" and all ${entry.barcodes.length} barcode(s)?`)) return;

  if (entry.comments) {
    Object.keys(entry.comments).forEach(b => {
      delete state.comments[b];
      if (isOnlineMode && session) {
        deleteComment(session.storeId, b).catch(console.error);
      }
    });
    saveState();
  }

  if (entry.forms) {
    Object.keys(entry.forms).forEach(b => {
      delete state.forms[b];
      if (isOnlineMode && session) {
        deleteForm(session, b).catch(console.error);
      }
    });
    saveState();
  }

  trash.splice(index, 1);
  saveTrash();
  renderTrashModal();
  showToast(`Permanently deleted "${entry.name}"`);
}

function emptyTrash() {
  if (trash.length === 0) return;
  if (!confirm(`Permanently delete all ${trash.length} trashed list(s)?`)) return;

  if (isOnlineMode && session) {
    trash.forEach(entry => {
      if (entry.comments) {
        Object.keys(entry.comments).forEach(b => {
          deleteComment(session.storeId, b).catch(console.error);
        });
      }
      if (entry.forms) {
        Object.keys(entry.forms).forEach(b => {
          deleteForm(session, b).catch(console.error);
        });
      }
    });
  }
  trash.forEach(entry => {
    if (entry.comments) {
      Object.keys(entry.comments).forEach(b => {
        delete state.comments[b];
      });
    }
    if (entry.forms) {
      Object.keys(entry.forms).forEach(b => {
        delete state.forms[b];
      });
    }
  });
  saveState();

  trash = [];
  saveTrash();
  renderTrashModal();
  showToast("Trash emptied");
}

function showTrashModal() {
  renderTrashModal();
  document.getElementById("trashModal").style.display = "flex";
}

function closeTrashModal() {
  document.getElementById("trashModal").style.display = "none";
}

function renderTrashModal() {
  const content = document.getElementById("trashContent");
  content.innerHTML = "";

  if (trash.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "Trash is empty";
    content.appendChild(empty);
    return;
  }

  trash.forEach((entry, index) => {
    const item = document.createElement("div");
    item.className = "trash-item";

    const meta = document.createElement("div");
    meta.className = "trash-item-meta";

    const nameSpan = document.createElement("span");
    nameSpan.className = "trash-item-name";
    nameSpan.textContent = entry.name;
    if (entry.important) {
      nameSpan.classList.add("trash-item-important");
    }

    const info = document.createElement("span");
    info.className = "trash-item-info";
    const date = entry.deletedAt ? new Date(entry.deletedAt) : null;
    const dateStr = date ? date.toLocaleString() : "";
    info.textContent = `${entry.barcodes.length} barcode(s)${entry.important ? " \u2022 important" : ""}${dateStr ? " \u2022 " + dateStr : ""}`;

    meta.appendChild(nameSpan);
    meta.appendChild(info);
    item.appendChild(meta);

    const actions = document.createElement("div");
    actions.className = "trash-item-actions";

    const restoreBtn = document.createElement("button");
    restoreBtn.className = "trash-restore-btn";
    restoreBtn.textContent = "Restore";
    restoreBtn.onclick = () => restoreCategory(index);

    const deleteBtn = document.createElement("button");
    deleteBtn.className = "trash-delete-btn";
    deleteBtn.textContent = "Delete";
    deleteBtn.onclick = () => deleteTrashEntry(index);

    actions.appendChild(restoreBtn);
    actions.appendChild(deleteBtn);
    item.appendChild(actions);

    content.appendChild(item);
  });
}

function renameCategory(oldName, newName) {
  if (!newName || state.categories[newName]) return;

  state.categories[newName] = state.categories[oldName];
  delete state.categories[oldName];
  if (state.unopenedCategories[oldName]) {
    state.unopenedCategories[newName] = true;
    delete state.unopenedCategories[oldName];
  }
  if (state.importantCategories[oldName]) {
    state.importantCategories[newName] = true;
    delete state.importantCategories[oldName];
  }
  if (state.insertedBarcodes[oldName]) {
    state.insertedBarcodes[newName] = state.insertedBarcodes[oldName];
    delete state.insertedBarcodes[oldName];
  }
  if (state.clearedInserted[oldName]) {
    state.clearedInserted[newName] = state.clearedInserted[oldName];
    delete state.clearedInserted[oldName];
  }
  state.categoryOrder = state.categoryOrder.map(n => n === oldName ? newName : n);
  state.active = newName;
  saveAndSync();
  if (isOnlineMode && session) {
    renameCategoryRemote(session, oldName, newName).catch(console.error);
  }
  render();
}

function commitCategoryRename() {
  const input = document.getElementById("categoryName");
  const raw = input.value.trim();
  if (!raw || raw === state.active) {
    input.value = state.active || "";
    return;
  }

  const isImportant = raw.startsWith("*");
  const newName = raw.replace(/^\*+/, "").trim();
  if (!newName || newName === state.active) {
    input.value = state.active || "";
    return;
  }
  if (state.categories[newName]) {
    showToast("A list with that name already exists");
    input.value = state.active || "";
    return;
  }

  const wasImportant = !!state.importantCategories[state.active];
  if (isImportant && !wasImportant) {
    state.importantCategories[newName] = true;
  }
  renameCategory(state.active, newName);
  if (isImportant && !wasImportant && isOnlineMode && session) {
    markCategoryImportant(session, newName).catch(console.error);
  }
}

function generateNewCategoryName() {
  const base = "New List";
  if (!state.categories[base]) return base;
  let i = 2;
  while (state.categories[`${base} ${i}`]) i++;
  return `${base} ${i}`;
}

function addBarcode(value) {
  if (!/^\d+$/.test(value)) {
    showToast("Numbers only");
    return;
  }

  const list = state.categories[state.active];

  if (list.includes(value)) {
    showToast("Duplicate");
    return;
  }

  list.push(value);
  unmarkInsertedBarcode(value, state.active);
  saveAndSync();
  if (isOnlineMode && session) {
    addBarcodeRemote(session, state.active, value).catch(console.error);
  }
  render();
}

function removeBarcode(value) {
  const category = state.active;
  const list = state.categories[category];
  if (!list) return;
  const index = list.indexOf(value);
  if (index === -1) return;

  state.categories[category] = list.filter(v => v !== value);
  unmarkInsertedBarcode(value, category);

  undoStack.push({ category, value, index });
  if (undoStack.length > UNDO_STACK_LIMIT) {
    undoStack.shift();
  }

  saveAndSync();
  if (isOnlineMode && session) {
    removeBarcodeRemote(session, category, value).catch(console.error);
  }
  render();
}

function undoLastDelete() {
  const entry = undoStack.pop();
  if (!entry) return false;

  const list = state.categories[entry.category];
  if (!list) return false;
  if (list.includes(entry.value)) return false;

  const index = Math.min(entry.index, list.length);
  list.splice(index, 0, entry.value);
  unmarkInsertedBarcode(entry.value, entry.category);

  saveAndSync();
  if (isOnlineMode && session) {
    addBarcodeRemote(session, entry.category, entry.value).catch(console.error);
  }
  render();

  showToast(
    entry.category === state.active
      ? "Delete undone"
      : `Delete undone in ${entry.category}`
  );
  return true;
}

function markInserted(code, listName) {
  const name = listName && state.categories[listName] ? listName : state.active;
  if (!name) return;
  setBarcodeInserted(code, name, true);
  saveState();
  if (isOnlineMode && session) {
    copyBarcodeRemote(session, code).catch(console.error);
  }
  render();
}

function render() {
  renderCategories();
  renderBarcodes();
}

function renderCategories() {
  const ul = document.getElementById("categoryList");
  ul.innerHTML = "";

  state.categoryOrder.forEach((name, index) => {
    const li = document.createElement("li");
    li.draggable = true;
    li.dataset.index = index;

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "category-checkbox";
    checkbox.title = "Include this list in batch auto-add";
    checkbox.checked = selectedBatches.includes(name);
    const isSelected = selectedBatches.includes(name);
    if (isSelected) {
      li.classList.add("selected");
    }
    checkbox.addEventListener("click", (e) => {
      e.stopPropagation();
    });
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) {
        if (!selectedBatches.includes(name)) {
          selectedBatches.push(name);
        }
      } else {
        selectedBatches = selectedBatches.filter(n => n !== name);
      }
      li.classList.toggle("selected", checkbox.checked);
      renderBatchCount();
    });
    li.appendChild(checkbox);

    const label = document.createElement("span");
    label.className = "category-name";
    label.textContent = name;
    li.appendChild(label);

    const deleteBtn = document.createElement("span");
    deleteBtn.className = "category-delete";
    deleteBtn.title = "Delete list";
    deleteBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/></svg>`;
    deleteBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      deleteCategory(name);
    });
    li.appendChild(deleteBtn);

    if (name === state.active) {
      li.classList.add("active");
    }

    if (state.unopenedCategories[name]) {
      li.classList.add("unopened");
    }

    if (state.importantCategories[name]) {
      li.classList.add("important");
    }

    li.onclick = () => {
      state.active = name;
      delete state.unopenedCategories[name];
      saveState();
      if (isOnlineMode && session) {
        markCategoryOpened(session, name).catch(console.error);
      }
      render();
    };

    li.addEventListener("dragstart", handleDragStart);
    li.addEventListener("dragover", handleDragOver);
    li.addEventListener("dragenter", handleDragEnter);
    li.addEventListener("dragleave", handleDragLeave);
    li.addEventListener("drop", handleDrop);
    li.addEventListener("dragend", handleDragEnd);

    ul.appendChild(li);
  });

  document.getElementById("categoryName").value = state.active || "";
  renderBatchCount();
  updateImportantButton();
}

function updateImportantButton() {
  const btn = document.getElementById("importantCategoryBtn");
  if (!btn) return;

  const isImportant = !!state.active && !!state.importantCategories[state.active];
  btn.classList.toggle("active", isImportant);
  btn.disabled = !state.active;
  btn.title = !state.active
    ? "Open a list first"
    : isImportant
      ? "Remove important flag"
      : "Mark list important";
}

function toggleActiveListImportant() {
  const name = state.active;
  if (!name) {
    showToast("Open a list first");
    return;
  }

  const makeImportant = !state.importantCategories[name];
  if (makeImportant) {
    state.importantCategories[name] = true;
  } else {
    delete state.importantCategories[name];
  }

  saveAndSync();
  if (isOnlineMode && session) {
    if (makeImportant) {
      markCategoryImportant(session, name).catch(console.error);
    } else {
      unmarkCategoryImportant(session, name).catch(console.error);
    }
  }

  render();
  showToast(makeImportant ? `"${name}" marked important` : `"${name}" no longer important`);
}

function clearActiveListMarkers() {
  const name = state.active;
  if (!name) {
    showToast("Open a list first");
    return;
  }

  const markers = state.insertedBarcodes[name] || {};
  const codes = Object.keys(markers);
  if (codes.length === 0) {
    showToast("No purple markers in this list");
    return;
  }

  codes.forEach(code => setBarcodeInserted(code, name, false, true));
  saveState();
  render();

  if (isOnlineMode && session) {
    codes.forEach(code => {
      if (!isBarcodeMarkedAnywhere(code)) {
        unmarkBarcodeCopied(session, code).catch(console.error);
      }
    });
  }

  showToast(`Cleared ${codes.length} marker${codes.length === 1 ? "" : "s"}`);
}

function renderBatchCount() {
  const bar = document.getElementById("batchSelectionBar");
  const count = selectedBatches.length;
  document.getElementById("batchSelectionCount").textContent = `${count} list${count === 1 ? "" : "s"} selected`;
  bar.style.display = count > 0 ? "flex" : "none";
  updateAutomationButtons();
}

function handleDragStart(e) {
  draggedItem = this;
  draggedIndex = parseInt(this.dataset.index);
  this.style.opacity = "0.5";
  e.dataTransfer.effectAllowed = "move";
  e.dataTransfer.setData("text/html", this.innerHTML);
}

function handleDragOver(e) {
  if (e.preventDefault) {
    e.preventDefault();
  }
  e.dataTransfer.dropEffect = "move";
  return false;
}

function handleDragEnter(e) {
  this.classList.add("over");
}

function handleDragLeave(e) {
  this.classList.remove("over");
}

function handleDrop(e) {
  if (e.stopPropagation) {
    e.stopPropagation();
  }

  if (draggedItem !== this) {
    const dropIndex = parseInt(this.dataset.index);
    
    const [movedItem] = state.categoryOrder.splice(draggedIndex, 1);
    state.categoryOrder.splice(dropIndex, 0, movedItem);
    
    saveAndSync();
    if (isOnlineMode && session) {
      syncCategoryOrder(session, state.categoryOrder).catch(console.error);
    }
    renderCategories();
  }
  return false;
}

function handleDragEnd() {
  this.style.opacity = "1";
  draggedItem = null;
  draggedIndex = -1;
  
  document.querySelectorAll("#categoryList li").forEach(li => {
    li.classList.remove("over");
  });
}

function renderBarcodes() {
  const ul = document.getElementById("barcodeList");
  ul.innerHTML = "";

  if (!state.active) return;

  const list = state.categories[state.active];

  list.forEach(code => {
    const li = document.createElement("li");

    const span = document.createElement("span");
    span.textContent = code;
    if (isBarcodeInserted(code)) {
      span.classList.add("inserted");
    }

    const actions = document.createElement("div");
    actions.style.display = "flex";
    actions.style.gap = "8px";
    actions.style.alignItems = "center";

    const commentBtn = document.createElement("span");
    const hasComment = state.comments && state.comments[code];
    commentBtn.innerHTML = hasComment
      ? `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="comment-icon"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`
      : `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="comment-icon"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`;
    commentBtn.style.cursor = "pointer";
    commentBtn.title = "Comment";
    commentBtn.onclick = (e) => {
      e.stopPropagation();
      toggleCommentInput(code, li);
    };

    const hasForm = Boolean(state.forms && state.forms[code]);
    const formBtn = document.createElement("span");
    formBtn.className = "form-icon-btn" + (hasForm ? " filled" : "");
    formBtn.title = hasForm ? "Edit sign form" : "Add sign form";
    formBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="form-icon"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 8h6"/><path d="M9 12h6"/><path d="M9 16h4"/></svg>`;
    formBtn.onclick = (e) => {
      e.stopPropagation();
      openFormModal(code);
    };

    const searchBtn = document.createElement("span");
    searchBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="search-icon"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`;
    searchBtn.style.cursor = "pointer";
    searchBtn.title = "Search";
    searchBtn.onclick = (e) => {
      e.stopPropagation();
      searchBarcodeInSite(code);
    };

    const del = document.createElement("span");
    del.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="delete-icon"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/></svg>`;
    del.className = "delete-btn";
    del.title = "Delete";
    del.onclick = (e) => {
      e.stopPropagation();
      removeBarcode(code);
    };

    actions.appendChild(commentBtn);
    actions.appendChild(formBtn);
    actions.appendChild(searchBtn);
    actions.appendChild(del);

    li.appendChild(span);
    li.appendChild(actions);

    ul.appendChild(li);
  });
}

function toggleCommentInput(code, li) {
  const existing = li.querySelector('.comment-textarea');
  if (existing) {
    existing.remove();
    return;
  }

  const actions = li.querySelector('div');
  const textarea = document.createElement("textarea");
  textarea.className = "comment-textarea";
  textarea.maxLength = 250;
  textarea.value = (state.comments && state.comments[code]) || "";

  textarea.addEventListener("blur", () => {
    saveBarcodeComment(code, textarea.value);
    render();
  });

  textarea.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      textarea.blur();
    }
  });

  li.appendChild(textarea);
  textarea.focus();
}

function saveBarcodeComment(code, comment) {
  const truncated = comment.slice(0, 250).trim();

  if (!state.comments) {
    state.comments = {};
  }

  if (truncated) {
    state.comments[code] = truncated;
  } else {
    delete state.comments[code];
  }

  saveState();

  if (isOnlineMode && session) {
    saveComment(session.storeId, code, truncated).catch(console.error);
  }
}

let formModalBarcode = null;

function openFormModal(code) {
  formModalBarcode = code;
  const form = FormUtils.normalizeForm((state.forms && state.forms[code]) || {});

  document.getElementById("formModalBarcode").textContent = code;
  document.getElementById("formFormat").value = form.format;
  populateFormTicketSizes(form.format, form.ticketSize);

  document.getElementById("formPriceN").value = form.price || "";
  document.getElementById("formPriceKg").value = form.priceKg || "";
  document.getElementById("formPriceLb").value = form.priceLb || "";
  document.getElementById("formDesc1").value = form.desc1 || "";
  document.getElementById("formDesc2").value = form.desc2 || "";
  document.getElementById("formDesc3").value = form.desc3 || "";
  document.getElementById("formBullet1").value = form.bullet1 || "";
  document.getElementById("formBullet2").value = form.bullet2 || "";
  document.getElementById("formBullet3").value = form.bullet3 || "";

  updateFormFormatUI();
  document.getElementById("formModal").style.display = "flex";
}

function closeFormModal() {
  document.getElementById("formModal").style.display = "none";
  formModalBarcode = null;
}

function populateFormTicketSizes(format, selected) {
  const select = document.getElementById("formTicketSize");
  const sizes = FormUtils.sizesFor(format);
  const keep = sizes.includes(selected) ? selected : sizes[0];

  select.innerHTML = "";
  sizes.forEach(size => {
    const option = document.createElement("option");
    option.value = size;
    option.textContent = size;
    select.appendChild(option);
  });
  select.value = keep;
}

function updateFormFormatUI() {
  const format = FormUtils.formatGroup(document.getElementById("formFormat").value) || "N";
  const sizeSelect = document.getElementById("formTicketSize");
  populateFormTicketSizes(format, sizeSelect.value);

  document.getElementById("formPriceNormal").style.display = format === "N" ? "" : "none";
  document.getElementById("formPriceRandom").style.display = format === "R" ? "" : "none";
}

function readFormModal() {
  const format = FormUtils.formatGroup(document.getElementById("formFormat").value) || "N";
  const ticketSize = document.getElementById("formTicketSize").value;

  const form = {
    format,
    ticketSize,
    desc1: document.getElementById("formDesc1").value,
    desc2: document.getElementById("formDesc2").value,
    desc3: document.getElementById("formDesc3").value,
    bullet1: document.getElementById("formBullet1").value,
    bullet2: document.getElementById("formBullet2").value,
    bullet3: document.getElementById("formBullet3").value
  };

  if (format === "R") {
    form.priceKg = document.getElementById("formPriceKg").value;
    form.priceLb = document.getElementById("formPriceLb").value;
  } else {
    form.price = document.getElementById("formPriceN").value;
  }

  return FormUtils.applyPriceConversion(form);
}

function saveBarcodeForm(code, form) {
  if (!state.forms) state.forms = {};

  const normalized = FormUtils.applyPriceConversion(form);
  state.forms[code] = normalized;

  if (isOnlineMode && session) {
    saveForm(session, code, normalized).catch(console.error);
  }

  saveState();
  render();
}

function clearBarcodeForm(code) {
  if (state.forms) delete state.forms[code];

  if (isOnlineMode && session) {
    deleteForm(session, code).catch(console.error);
  }

  saveState();
  render();
}

function saveFormFromModal() {
  if (!formModalBarcode) return;
  const code = formModalBarcode;
  const form = readFormModal();
  saveBarcodeForm(code, form);
  closeFormModal();
  showToast("Form saved");
}

function clearFormFromModal() {
  if (!formModalBarcode) return;
  if (!confirm("Clear this sign form?")) return;
  const code = formModalBarcode;
  clearBarcodeForm(code);
  closeFormModal();
  showToast("Form cleared");
}

function setupEventListeners() {
  const nameInput = document.getElementById("categoryName");

  document.getElementById("addCategoryBtn").onclick = () => {
    createCategory(generateNewCategoryName());
    nameInput.focus();
    nameInput.select();
  };

  document.getElementById("clearCopiedBtn").onclick = clearActiveListMarkers;
  document.getElementById("importantCategoryBtn").onclick = toggleActiveListImportant;

  nameInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      nameInput.blur();
    } else if (e.key === "Escape") {
      nameInput.value = state.active || "";
      nameInput.blur();
    }
  });

  nameInput.addEventListener("blur", () => {
    commitCategoryRename();
  });

  document.getElementById("barcodeInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const input = document.getElementById("barcodeInput");
      const activeName = state.active;
      const list = state.categories[activeName] || [];
      const toAdd = [];
      let skipped = 0;

      input.value.split(/\r?\n/).forEach(line => {
        const cleaned = line.replace(/\s+/g, "");
        if (!cleaned) return;
        if (!/^\d+$/.test(cleaned)) {
          skipped++;
          return;
        }
        if (list.includes(cleaned) || toAdd.includes(cleaned)) {
          skipped++;
          return;
        }
        toAdd.push(cleaned);
      });

      if (toAdd.length > 0) {
        toAdd.forEach(value => {
          list.push(value);
          unmarkInsertedBarcode(value, activeName);
        });
        saveAndSync();
        if (isOnlineMode && session) {
          toAdd.forEach(value => {
            addBarcodeRemote(session, activeName, value).catch(console.error);
          });
        }
        render();
      }

      const added = toAdd.length;
      input.value = "";
      if (added === 0 && skipped === 0) return;
      showToast(skipped > 0 ? `Added ${added}, skipped ${skipped}` : `Added ${added} barcode(s)`);
    }
  });

  document.getElementById("logoutBtn").onclick = async () => {
    if (!confirm("Logout? Your local data will remain.")) return;
    await logout();
    session = null;
    showLoginScreen();
  };

  document.getElementById("uploadBtn").onclick = () => {
    document.getElementById("fileInput").click();
  };

  document.getElementById("clearBatchSelection").onclick = () => {
    selectedBatches = [];
    renderCategories();
  };

  document.getElementById("fileInput").onchange = handleFileUpload;

  document.getElementById("settingsBtn").onclick = showSettingsModal;
  document.getElementById("scrapeUpcBtn").onclick = scrapeUpcRowsFromSite;

  const openTrainingVideo = () => {
    const url = chrome.runtime.getURL("training.html");
    if (chrome.tabs && typeof chrome.tabs.create === "function") {
      chrome.tabs.create({ url }).catch(() => window.open(url, "_blank"));
    } else {
      window.open(url, "_blank");
    }
  };
  const loginTrainingBtn = document.getElementById("loginTrainingBtn");
  if (loginTrainingBtn) loginTrainingBtn.onclick = openTrainingVideo;
  const settingsTrainingBtn = document.getElementById("settingsTrainingBtn");
  if (settingsTrainingBtn) settingsTrainingBtn.onclick = openTrainingVideo;

  document.getElementById("trashBinBtn").onclick = showTrashModal;
  document.getElementById("closeTrashModal").onclick = closeTrashModal;
  document.getElementById("closeTrashModalBtn").onclick = closeTrashModal;
  document.getElementById("emptyTrashBtn").onclick = emptyTrash;

  document.getElementById("closeSkippedModal").onclick = closeSkippedCodesModal;
  document.getElementById("closeSkippedModalBtn").onclick = closeSkippedCodesModal;

  document.getElementById("batchAddBtn").onclick = () => {
    if (autoAddRunning) {
      stopAutoAdd();
    } else {
      startBatchAdd();
    }
  };

  document.getElementById("tcoBatchAddBtn").onclick = () => {
    if (autoAddRunning) {
      stopAutoAdd();
    } else {
      startTcoBatchAdd();
    }
  };

  document.getElementById("closeReviewModal").onclick = closeReviewModal;
  document.getElementById("cancelReviewBtn").onclick = closeReviewModal;
  document.getElementById("selectAllBtn").onclick = () => selectAllItems(true);
  document.getElementById("deselectAllBtn").onclick = () => selectAllItems(false);
  document.getElementById("addSelectedBtn").onclick = addSelectedBarcodes;

  document.getElementById("closeSettingsModal").onclick = closeSettingsModal;
  document.getElementById("cancelSettingsBtn").onclick = closeSettingsModal;
  document.getElementById("saveSettingsBtn").onclick = saveSettings;

  document.getElementById("closeFormModal").onclick = closeFormModal;
  document.getElementById("cancelFormBtn").onclick = closeFormModal;
  document.getElementById("saveFormBtn").onclick = saveFormFromModal;
  document.getElementById("clearFormBtn").onclick = clearFormFromModal;
  document.getElementById("formFormat").onchange = updateFormFormatUI;

  const kgInput = document.getElementById("formPriceKg");
  const lbInput = document.getElementById("formPriceLb");
  kgInput.addEventListener("blur", () => {
    if (kgInput.value && !lbInput.value) {
      lbInput.value = FormUtils.kgToLb(kgInput.value);
    }
  });
  lbInput.addEventListener("blur", () => {
    if (lbInput.value && !kgInput.value) {
      kgInput.value = FormUtils.lbToKg(lbInput.value);
    }
  });

  document.getElementById("runToastClose").onclick = () => suppressRunToast(false);
  document.getElementById("runToastDismiss").onclick = () => suppressRunToast(false);
  document.getElementById("runToastNever").onclick = () => suppressRunToast(true);

  document.addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey) return;
    if (e.key.toLowerCase() !== "z") return;

    const target = e.target;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
      return;
    }
    if (document.getElementById("mainApp").style.display === "none") return;

    if (undoLastDelete()) {
      e.preventDefault();
    }
  });
}

function showToast(msg) {
  const toast = document.getElementById("toast");
  toast.textContent = msg;
  toast.classList.add("show");

  setTimeout(() => {
    toast.classList.remove("show");
  }, 1500);
}

const autoRunTips = [
  "Upload an Excel file to import hundreds of barcodes at once.",
  "Prices from a TCO Price column are saved as automatic comments.",
  "The yellow broom button runs the TCO automation on lists with TCO price comments.",
  "The check-digit option strips the last digit on import.",
  "Categories named with a leading * glow red as important.",
  "Your lists sync to the phone app when you're online.",
  "Drag categories to reorder them.",
  "Barcodes already in a list are flagged as duplicates on import.",
  "Searched barcodes show purple after they've been added."
];

function showRunToast(total) {
  const el = document.getElementById("runToast");
  runToastSuppressed = false;
  if (total > 0) {
    document.getElementById("runToastProgress").textContent = `0 / ${total} done`;
  }
  rotateRunTip();
  if (runTipInterval) clearInterval(runTipInterval);
  runTipInterval = setInterval(rotateRunTip, 4000);
  el.style.display = "flex";
}

function rotateRunTip() {
  const tip = autoRunTips[Math.floor(Math.random() * autoRunTips.length)];
  document.getElementById("runToastTip").textContent = "\u2728 " + tip;
}

function hideRunToast() {
  const el = document.getElementById("runToast");
  el.style.display = "none";
  if (runTipInterval) {
    clearInterval(runTipInterval);
    runTipInterval = null;
  }
}

async function suppressRunToast(forever) {
  runToastSuppressed = true;
  hideRunToast();
  if (forever) {
    dontShowRunToast = true;
    await chrome.storage.local.set({ [runToastStorageKey]: true });
  }
}

function showLoadingOverlay(msg) {
  const overlay = document.getElementById("loadingOverlay");
  const message = document.getElementById("loadingMessage");
  message.textContent = msg || "Processing...";
  overlay.style.display = "flex";
}

function hideLoadingOverlay() {
  document.getElementById("loadingOverlay").style.display = "none";
}

async function handleFileUpload(event) {
  const file = event.target.files[0];
  if (!file) return;

  const extension = file.name.split(".").pop().toLowerCase();

  if (["xlsx", "xls"].includes(extension)) {
    await processExcelFile(file);
  } else {
    showToast("Unsupported file type");
  }

  event.target.value = "";
}

function cleanUPCValue(val) {
  const cleaned = String(val).replace(/\D+/g, "");
  return cleaned.length >= 5 ? cleaned : null;
}

function findUPCColumn(workbook, sheetName) {
  const sheet = workbook.Sheets[sheetName];
  if (!sheet || !sheet["!ref"]) return null;

  const range = XLSX.utils.decode_range(sheet["!ref"]);
  const maxHeaderRow = Math.min(range.e.r, 9);

  for (let row = range.s.r; row <= maxHeaderRow; row++) {
    for (let col = range.s.c; col <= range.e.c; col++) {
      const cell = sheet[XLSX.utils.encode_cell({ r: row, c: col })];
      if (cell && cell.v !== undefined && cell.v !== null) {
        const header = String(cell.v).trim().toLowerCase();
        if (/\bupc\b/.test(header)) {
          return { headerRow: row, col: col };
        }
      }
    }
  }
  return null;
}

function hasNoChangeComment(sheet, row) {
  const cell = sheet[XLSX.utils.encode_cell({ r: row, c: 7 })];
  if (cell && cell.v !== undefined && cell.v !== null) {
    const comment = String(cell.v).trim().toLowerCase();
    return /\b(?:no|change)\b/.test(comment);
  }
  return false;
}

function findPriceColumn(workbook, sheetName) {
  const sheet = workbook.Sheets[sheetName];
  if (!sheet || !sheet["!ref"]) return null;

  const range = XLSX.utils.decode_range(sheet["!ref"]);
  const maxHeaderRow = Math.min(range.e.r, 9);

  for (let row = range.s.r; row <= maxHeaderRow; row++) {
    for (let col = range.s.c; col <= range.e.c; col++) {
      const cell = sheet[XLSX.utils.encode_cell({ r: row, c: col })];
      if (cell && cell.v !== undefined && cell.v !== null) {
        const header = String(cell.v).trim().toLowerCase();
        if (header.includes("tco") && header.includes("price")) {
          return { headerRow: row, col: col };
        }
      }
    }
  }
  return null;
}

async function processExcelFile(file) {
  showToast("Processing Excel...");

  try {
    const arrayBuffer = await file.arrayBuffer();
    const data = new Uint8Array(arrayBuffer);

    const workbook = XLSX.read(data, { type: "array" });
    const tableName = file.name.replace(/\.(xlsx|xls)$/i, "");
    const barcodes = [];
    const prices = {};
    const ticketSizes = {};

    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet || !sheet["!ref"]) continue;

      const upcCol = findUPCColumn(workbook, sheetName);
      if (!upcCol) continue;

      const priceCol = findPriceColumn(workbook, sheetName);
      const ticketSizeCol = TCOUtils.findTicketSizeColumn(workbook, sheetName, XLSX.utils);

      const range = XLSX.utils.decode_range(sheet["!ref"]);
      for (let row = upcCol.headerRow + 1; row <= range.e.r; row++) {
        if (priceCol && hasNoChangeComment(sheet, row)) continue;
        const cell = sheet[XLSX.utils.encode_cell({ r: row, c: upcCol.col })];
        if (cell && cell.v !== undefined && cell.v !== null) {
          const cleaned = cleanUPCValue(cell.v);
          if (cleaned) {
            barcodes.push(cleaned);
            if (priceCol && prices[cleaned] === undefined) {
              const priceCell = sheet[XLSX.utils.encode_cell({ r: row, c: priceCol.col })];
              if (priceCell && priceCell.v !== undefined && priceCell.v !== null && priceCell.v !== "") {
                const priceVal = typeof priceCell.v === "number"
                  ? priceCell.v.toFixed(2)
                  : String(priceCell.v).trim();
                if (priceVal) {
                  prices[cleaned] = priceVal;
                }
              }
            }
            if (ticketSizeCol && ticketSizes[cleaned] === undefined) {
              const sizeCell = sheet[XLSX.utils.encode_cell({ r: row, c: ticketSizeCol.col })];
              if (sizeCell && sizeCell.v !== undefined && sizeCell.v !== null && sizeCell.v !== "") {
                const sizeVal = TCOUtils.normaliseTicketSize(sizeCell.v);
                if (sizeVal) {
                  ticketSizes[cleaned] = sizeVal;
                }
              }
            }
          }
        }
      }
    }

    const uniqueBarcodes = [...new Set(barcodes)];

    if (uniqueBarcodes.length === 0) {
      showToast("No UPC column found in this file");
      return;
    }

    pendingExtraction = [{
      tableName: tableName,
      barcodes: uniqueBarcodes,
      prices: prices,
      ticketSizes: ticketSizes
    }];
    showReviewModal();

  } catch (err) {
    console.error("Excel processing error:", err);
    showToast("Error processing file");
  }
}

function showReviewModal() {
  const modal = document.getElementById("reviewModal");
  const content = document.getElementById("reviewContent");
  const removeCheckDigitToggle = document.getElementById("removeCheckDigitToggle");
  content.innerHTML = "";
  removeCheckDigitToggle.checked = false;

  selectedForExtraction = [];

  pendingExtraction.forEach((group, groupIndex) => {
    const groupDiv = document.createElement("div");
    groupDiv.className = "table-group";

    const nameRow = document.createElement("div");
    nameRow.className = "table-name-row";

    const groupCheckbox = document.createElement("input");
    groupCheckbox.type = "checkbox";
    groupCheckbox.checked = true;
    groupCheckbox.dataset.group = groupIndex;

    const nameLabel = document.createElement("span");
    nameLabel.className = "table-name-label";
    nameLabel.textContent = group.tableName;
    nameLabel.onclick = () => { groupCheckbox.click(); };

    nameRow.appendChild(groupCheckbox);
    nameRow.appendChild(nameLabel);
    groupDiv.appendChild(nameRow);

    const startIndex = selectedForExtraction.length;

    group.barcodes.forEach((barcode, barcodeIndex) => {
      const index = selectedForExtraction.length;
      const price = group.prices ? group.prices[barcode] : undefined;
      const ticketSize = group.ticketSizes ? group.ticketSizes[barcode] : undefined;
      selectedForExtraction.push({ selected: true, groupIndex, barcode, tableName: group.tableName, price, ticketSize });

      const existingCategories = Object.values(state.categories);
      const isDuplicate = existingCategories.some(cat => cat.includes(barcode));
      const isInCurrentCategory = state.categories[state.active]?.includes(barcode);

      const itemDiv = document.createElement("div");
      itemDiv.className = "barcode-item";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = true;
      checkbox.dataset.index = index;
      checkbox.onchange = (e) => {
        selectedForExtraction[index].selected = e.target.checked;
        updateGroupCheckbox(groupIndex);
      };

      const valueSpan = document.createElement("span");
      valueSpan.className = "barcode-value";
      valueSpan.textContent = barcode;

      itemDiv.appendChild(checkbox);
      itemDiv.appendChild(valueSpan);

      if (price) {
        const priceBadge = document.createElement("span");
        priceBadge.className = "price-badge";
        priceBadge.textContent = `TCO ${price}`;
        itemDiv.appendChild(priceBadge);
      }

      if (ticketSize) {
        const ticketBadge = document.createElement("span");
        ticketBadge.className = "ticket-badge";
        ticketBadge.textContent = `Ticket ${ticketSize}`;
        itemDiv.appendChild(ticketBadge);
      }

      if (isDuplicate || isInCurrentCategory) {
        const badge = document.createElement("span");
        badge.className = "duplicate-badge";
        badge.textContent = isInCurrentCategory ? "Already in list" : "Exists";
        itemDiv.appendChild(badge);
      }

      groupDiv.appendChild(itemDiv);
    });

    const endIndex = selectedForExtraction.length;

    groupCheckbox.onchange = (e) => {
      const checked = e.target.checked;
      for (let i = startIndex; i < endIndex; i++) {
        selectedForExtraction[i].selected = checked;
        const cb = document.querySelector(`input[data-index="${i}"]`);
        if (cb) cb.checked = checked;
      }
    };

    content.appendChild(groupDiv);
  });

  modal.style.display = "flex";
}

function updateGroupCheckbox(groupIndex) {
  const groupItems = selectedForExtraction.filter(item => item.groupIndex === groupIndex);
  const allSelected = groupItems.every(item => item.selected);
  const noneSelected = groupItems.every(item => !item.selected);
  const groupCb = document.querySelector(`input[data-group="${groupIndex}"]`);
  if (groupCb) {
    groupCb.checked = allSelected;
    groupCb.indeterminate = !allSelected && !noneSelected;
  }
}

function closeReviewModal() {
  document.getElementById("reviewModal").style.display = "none";
  pendingExtraction = [];
  selectedForExtraction = [];
}

function selectAllItems(select) {
  selectedForExtraction.forEach((item, index) => {
    item.selected = select;
    const checkbox = document.querySelector(`input[data-index="${index}"]`);
    if (checkbox) checkbox.checked = select;
  });

  document.querySelectorAll('input[data-group]').forEach(gcb => {
    gcb.checked = select;
    gcb.indeterminate = false;
  });
}

function adjustBarcodeForAdd(barcode, removeCheckDigit) {
  const values = String(barcode);
  if (values.length === 12 || (removeCheckDigit && values.length > 1)) {
    return values.slice(0, -1);
  }
  return values;
}

function addSelectedBarcodes() {
  const removeCheckDigit = document.getElementById("removeCheckDigitToggle")?.checked || false;
  const toAdd = [];
  const categoriesToCreate = [];

  if (!state.comments) {
    state.comments = {};
  }

  selectedForExtraction.forEach((item) => {
    if (!item.selected) return;

    const barcode = adjustBarcodeForAdd(item.barcode, removeCheckDigit);
    if (!barcode) return;

    if (item.price || item.ticketSize) {
      setBarcodeMeta(barcode, { price: item.price, ticketSize: item.ticketSize });
    }

    const existingInCategory = state.categories[state.active]?.includes(barcode);
    if (existingInCategory) return;

    const existingAnywhere = Object.values(state.categories).some(cat => cat.includes(barcode));
    if (!existingAnywhere) {
      toAdd.push({ ...item, barcode });
    }
  });

  if (toAdd.length === 0) {
    showToast("No new barcodes to add");
    closeReviewModal();
    return;
  }
  const grouped = {};
  toAdd.forEach((item) => {
    if (!grouped[item.tableName]) {
      grouped[item.tableName] = [];
    }
    grouped[item.tableName].push(item.barcode);
  });

  Object.entries(grouped).forEach(([tableName, barcodes]) => {
    if (!state.categories[tableName]) {
      categoriesToCreate.push(tableName);
      state.categories[tableName] = [];
      state.categoryOrder.push(tableName);
      if (isOnlineMode && session) {
        syncCategoryOrder(session, state.categoryOrder).catch(console.error);
      }
    }
    barcodes.forEach(b => {
      unmarkInsertedBarcode(b, tableName);
      if (isOnlineMode && session) {
        addBarcodeRemote(session, tableName, b).catch(console.error);
      }
    });
    state.categories[tableName].push(...barcodes);
  });

  if (state.active && !categoriesToCreate.includes(state.active)) {
    if (categoriesToCreate.length > 0) {
      state.active = categoriesToCreate[0];
    }
  } else if (categoriesToCreate.length > 0) {
    state.active = categoriesToCreate[0];
  }

  saveAndSync();
  closeReviewModal();
  render();
  showToast(`Added ${toAdd.length} barcode(s)`);
}

function showSettingsModal() {
  const modal = document.getElementById("settingsModal");

  document.getElementById("showRunToastToggle").checked = !dontShowRunToast;

  document.getElementById("autoAddSearchInput").value = autoAddConfig.searchInputXPath || "";
  document.getElementById("autoAddSearchButton").value = autoAddConfig.searchButtonXPath || "";
  document.getElementById("autoAddCheckbox").value = autoAddConfig.checkboxXPath || "";
  document.getElementById("autoAddAddButton").value = autoAddConfig.addButtonXPath || "";
  document.getElementById("batchCreateInput").value = autoAddConfig.batchCreateButtonXPath || "";
  document.getElementById("batchNameInput").value = autoAddConfig.batchNameInputXPath || "";
  document.getElementById("batchConfirmCreate").value = autoAddConfig.batchCreateConfirmXPath || "";
  document.getElementById("batchSignsDropdown").value = autoAddConfig.signsDropdownXPath || "";
  document.getElementById("batchItemLibrary").value = autoAddConfig.itemLibraryOptionXPath || "";
  document.getElementById("batchEndStep").value = autoAddConfig.endStepXPath || "";
  document.getElementById("tcoChangeTemplate").value = autoAddConfig.tcoChangeTemplateXPath || "";
  document.getElementById("tcoTemplateOption").value = autoAddConfig.tcoTemplateOptionXPath || "";
  document.getElementById("tcoApplyTemplate").value = autoAddConfig.tcoApplyTemplateXPath || "";
  document.getElementById("tcoTicketSizeApply").value = autoAddConfig.tcoTicketSizeApplyXPath || "";
  document.getElementById("tcoOpenBatch").value = autoAddConfig.tcoOpenBatchXPath || "";
  document.getElementById("tcoSelectAll").value = autoAddConfig.tcoSelectAllXPath || "";
  document.getElementById("tcoSelectRow").value = autoAddConfig.tcoSelectRowXPath || "";
  document.getElementById("tcoEditSign").value = autoAddConfig.tcoEditSignXPath || "";
  document.getElementById("tcoPriceField").value = autoAddConfig.tcoPriceFieldXPath || "";
  document.getElementById("tcoSaveButton").value = autoAddConfig.tcoSaveButtonXPath || "";
  document.getElementById("tcoBackToBatch").value = autoAddConfig.tcoBackToBatchXPath || "";
  const templateMap = autoAddConfig.tcoTicketSizeTemplates || {};
  document.getElementById("tcoTicketSizeTemplates").value = Object.keys(templateMap)
    .map((size) => `${size}=${templateMap[size]}`)
    .join("\n");
  document.getElementById("tcoTicketSizePriceFields").value = formatTicketSizePriceFields(autoAddConfig.tcoTicketSizePriceFields);
  const formFields = FormUtils.copyFieldXPaths(autoAddConfig.formFieldXPaths);
  document.getElementById("formNPrice").value = formFields.N.price || "";
  document.getElementById("formNDesc1").value = formFields.N.desc1 || "";
  document.getElementById("formNDesc2").value = formFields.N.desc2 || "";
  document.getElementById("formNDesc3").value = formFields.N.desc3 || "";
  document.getElementById("formNBullet1").value = formFields.N.bullet1 || "";
  document.getElementById("formNBullet2").value = formFields.N.bullet2 || "";
  document.getElementById("formNBullet3").value = formFields.N.bullet3 || "";
  document.getElementById("formRPriceKg").value = formFields.R.priceKg || "";
  document.getElementById("formRPriceLb").value = formFields.R.priceLb || "";
  document.getElementById("formRDesc1").value = formFields.R.desc1 || "";
  document.getElementById("formRDesc2").value = formFields.R.desc2 || "";
  document.getElementById("formRDesc3").value = formFields.R.desc3 || "";
  document.getElementById("formRBullet1").value = formFields.R.bullet1 || "";
  document.getElementById("formRBullet2").value = formFields.R.bullet2 || "";
  document.getElementById("formRBullet3").value = formFields.R.bullet3 || "";
  const formTemplates = autoAddConfig.formTicketSizeTemplates || {};
  document.getElementById("formTicketSizeTemplates").value = FormUtils.ALL_SIZES
    .map(size => `${size}=${formTemplates[size] || ""}`)
    .join("\n");
  document.getElementById("autoAddDelay").value = autoAddConfig.delayMs || "";
  document.getElementById("autoAddTimeout").value = autoAddConfig.timeoutMs || "";

  modal.style.display = "flex";
}

function closeSettingsModal() {
  document.getElementById("settingsModal").style.display = "none";
}

function parseTicketSizeTemplates(text) {
  const map = {};
  String(text || "").split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    const separator = trimmed.indexOf("=");
    if (separator <= 0) return;

    const size = trimmed.slice(0, separator).trim().toLowerCase();
    const xpath = trimmed.slice(separator + 1).trim();
    if (size && xpath) {
      map[size] = xpath;
    }
  });
  return map;
}

function parseTicketSizePriceFields(text) {
  const map = {};
  String(text || "").split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    const separator = trimmed.indexOf("=");
    if (separator <= 0) return;

    const size = trimmed.slice(0, separator).trim().toLowerCase();
    const xpaths = trimmed.slice(separator + 1).split("|").map((part) => part.trim()).filter(Boolean);
    if (size && xpaths.length) {
      map[size] = xpaths;
    }
  });
  return map;
}

function formatTicketSizePriceFields(map) {
  return Object.keys(map || {})
    .map((size) => `${size}=${(map[size] || []).join(" | ")}`)
    .join("\n");
}

async function saveSettings() {
  const newConfig = {
    searchInputXPath: document.getElementById("autoAddSearchInput").value.trim(),
    searchButtonXPath: document.getElementById("autoAddSearchButton").value.trim(),
    checkboxXPath: document.getElementById("autoAddCheckbox").value.trim(),
    addButtonXPath: document.getElementById("autoAddAddButton").value.trim(),
    batchCreateButtonXPath: document.getElementById("batchCreateInput").value.trim(),
    batchNameInputXPath: document.getElementById("batchNameInput").value.trim(),
    batchCreateConfirmXPath: document.getElementById("batchConfirmCreate").value.trim(),
    signsDropdownXPath: document.getElementById("batchSignsDropdown").value.trim(),
    itemLibraryOptionXPath: document.getElementById("batchItemLibrary").value.trim(),
    endStepXPath: document.getElementById("batchEndStep").value.trim(),
    tcoChangeTemplateXPath: document.getElementById("tcoChangeTemplate").value.trim(),
    tcoTemplateOptionXPath: document.getElementById("tcoTemplateOption").value.trim(),
    tcoApplyTemplateXPath: document.getElementById("tcoApplyTemplate").value.trim(),
    tcoTicketSizeApplyXPath: document.getElementById("tcoTicketSizeApply").value.trim(),
    tcoOpenBatchXPath: document.getElementById("tcoOpenBatch").value.trim(),
    tcoSelectAllXPath: document.getElementById("tcoSelectAll").value.trim(),
    tcoSelectRowXPath: document.getElementById("tcoSelectRow").value.trim(),
    tcoEditSignXPath: document.getElementById("tcoEditSign").value.trim(),
    tcoPriceFieldXPath: document.getElementById("tcoPriceField").value.trim(),
    tcoSaveButtonXPath: document.getElementById("tcoSaveButton").value.trim(),
    tcoBackToBatchXPath: document.getElementById("tcoBackToBatch").value.trim(),
    tcoTicketSizeTemplates: parseTicketSizeTemplates(document.getElementById("tcoTicketSizeTemplates").value),
    tcoTicketSizePriceFields: parseTicketSizePriceFields(document.getElementById("tcoTicketSizePriceFields").value),
    formFieldXPaths: {
      N: {
        price: document.getElementById("formNPrice").value.trim(),
        desc1: document.getElementById("formNDesc1").value.trim(),
        desc2: document.getElementById("formNDesc2").value.trim(),
        desc3: document.getElementById("formNDesc3").value.trim(),
        bullet1: document.getElementById("formNBullet1").value.trim(),
        bullet2: document.getElementById("formNBullet2").value.trim(),
        bullet3: document.getElementById("formNBullet3").value.trim()
      },
      R: {
        priceKg: document.getElementById("formRPriceKg").value.trim(),
        priceLb: document.getElementById("formRPriceLb").value.trim(),
        desc1: document.getElementById("formRDesc1").value.trim(),
        desc2: document.getElementById("formRDesc2").value.trim(),
        desc3: document.getElementById("formRDesc3").value.trim(),
        bullet1: document.getElementById("formRBullet1").value.trim(),
        bullet2: document.getElementById("formRBullet2").value.trim(),
        bullet3: document.getElementById("formRBullet3").value.trim()
      }
    },
    formTicketSizeTemplates: parseTicketSizeTemplates(document.getElementById("formTicketSizeTemplates").value),
    delayMs: parseInt(document.getElementById("autoAddDelay").value) || 1500,
    timeoutMs: parseInt(document.getElementById("autoAddTimeout").value) || 8000
  };
  autoAddConfig = newConfig;
  chrome.storage.local.set({ [autoAddStorageKey]: autoAddConfig });

  const showRunToast = document.getElementById("showRunToastToggle").checked;
  dontShowRunToast = !showRunToast;
  chrome.storage.local.set({ [runToastStorageKey]: !showRunToast });

  closeSettingsModal();
}

async function scrapeUpcRowsFromSite() {
  if (!state.active) {
    showToast("Open a list first");
    return;
  }

  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];
  if (!tab || tab.id === undefined) {
    showToast("No active tab found");
    return;
  }

  try {
    showLoadingOverlay("Scraping UPCs…");
    await chrome.tabs.sendMessage(tab.id, { type: "SCRAPE_UPC_ROWS" });
  } catch (err) {
    hideLoadingOverlay();
    showToast("Open the target site tab first");
  }
}

function addScrapedUpcs(values, pages) {
  const activeName = state.active;
  const list = state.categories[activeName];
  if (!list) {
    showToast("Open a list first");
    return;
  }

  const toAdd = [];
  let dupes = 0;

  values.forEach(v => {
    const code = String(v).replace(/\s+/g, "");
    if (!/^\d+$/.test(code)) return;
    if (list.includes(code) || toAdd.includes(code)) {
      dupes++;
      return;
    }
    toAdd.push(code);
  });

  const pageText = pages > 1 ? ` from ${pages} pages` : "";

  if (toAdd.length === 0) {
    const dupeText = dupes > 0 ? ` (${dupes} duplicate${dupes === 1 ? "" : "s"})` : "";
    showToast(values.length > 0 ? `No new UPCs${pageText}${dupeText}` : "No UPCs on this page");
    return;
  }

  toAdd.forEach(code => {
    list.push(code);
    unmarkInsertedBarcode(code, activeName);
  });
  saveAndSync();
  if (isOnlineMode && session) {
    toAdd.forEach(code => {
      addBarcodeRemote(session, activeName, code).catch(console.error);
    });
  }
  render();

  showToast(`Added ${toAdd.length} UPC(s)${pageText}` + (dupes > 0 ? `, ${dupes} duplicate` : ""));
}

async function searchBarcodeInSite(code) {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];
  if (!tab || tab.id === undefined) {
    showToast("No active tab found");
    return;
  }
  try {
    await chrome.tabs.sendMessage(tab.id, {
      type: "SEARCH_BARCODE",
      barcode: code,
      listName: state.active,
      config: autoAddConfig
    });
  } catch (err) {
    showToast("Open the target site tab first");
  }
}

function resolveRunBatches() {
  if (selectedBatches.length > 0) {
    return selectedBatches
      .map(n => ({ name: n, barcodes: state.categories[n] || [] }))
      .filter(b => b.barcodes.length > 0);
  }
  const barcodes = state.active ? (state.categories[state.active] || []) : [];
  return barcodes.length > 0 ? [{ name: state.active, barcodes }] : [];
}

function countDigits(code) {
  return String(code).replace(/\D/g, "").length;
}

function isShortUpc(code) {
  return countDigits(code) <= SHORT_UPC_MAX_DIGITS;
}

// Splits UPCs with SHORT_UPC_MAX_DIGITS digits or fewer out of the batches.
// Skipped codes stay in the extension list and are reported in the skipped modal.
function prepareRunBatches() {
  const batches = resolveRunBatches();
  const kept = [];
  const skipped = [];

  batches.forEach(b => {
    const keep = [];
    b.barcodes.forEach(code => {
      if (isShortUpc(code)) {
        skipped.push({ code: String(code), list: b.name });
      } else {
        keep.push(code);
      }
    });
    if (keep.length > 0) {
      kept.push({ ...b, barcodes: keep });
    }
  });

  skippedShortCodes = skipped;
  closeSkippedCodesModal();
  return kept;
}

function showSkippedCodesModal() {
  renderSkippedCodes();
  document.getElementById("skippedModal").style.display = "flex";
}

function closeSkippedCodesModal() {
  document.getElementById("skippedModal").style.display = "none";
}

function showSkippedCodesIfAny() {
  if (skippedShortCodes.length === 0) {
    closeSkippedCodesModal();
    return;
  }
  showSkippedCodesModal();
}

function renderSkippedCodes() {
  const content = document.getElementById("skippedContent");
  content.innerHTML = "";

  if (skippedShortCodes.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "No UPCs were skipped";
    content.appendChild(empty);
    return;
  }

  const showList = new Set(skippedShortCodes.map(s => s.list)).size > 1;

  skippedShortCodes.forEach((entry) => {
    const done = isBarcodeInserted(entry.code, entry.list);

    const item = document.createElement("div");
    item.className = "skipped-item";
    if (done) item.classList.add("done");

    const meta = document.createElement("div");
    meta.className = "skipped-meta";

    const codeSpan = document.createElement("span");
    codeSpan.className = "skipped-code";
    codeSpan.textContent = entry.code;

    const info = document.createElement("span");
    info.className = "skipped-info";
    info.textContent = showList
      ? `${entry.list} • ${countDigits(entry.code)} digits`
      : `${countDigits(entry.code)} digits`;

    meta.appendChild(codeSpan);
    meta.appendChild(info);
    item.appendChild(meta);

    const actions = document.createElement("div");
    actions.className = "skipped-actions";

    const searchBtn = document.createElement("button");
    searchBtn.className = "skipped-search-btn";
    searchBtn.title = done ? "Already searched" : "Search this UPC on the site";
    searchBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`;
    searchBtn.disabled = done;
    searchBtn.onclick = () => {
      searchBarcodeInSite(entry.code);
    };

    const dismissBtn = document.createElement("button");
    dismissBtn.className = "skipped-dismiss-btn";
    dismissBtn.title = "Dismiss";
    dismissBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`;
    dismissBtn.onclick = () => {
      skippedShortCodes = skippedShortCodes.filter(s => s !== entry);
      renderSkippedCodes();
    };

    actions.appendChild(searchBtn);
    actions.appendChild(dismissBtn);
    item.appendChild(actions);

    content.appendChild(item);
  });
}

function getMissingXpaths(includeTco, hasTicketSizes, hasForms, hasFormFields) {
  const missing = [];
  if (!autoAddConfig.batchCreateButtonXPath) missing.push("create batch");
  if (!autoAddConfig.batchNameInputXPath) missing.push("batch name box");
  if (!autoAddConfig.batchCreateConfirmXPath) missing.push("create confirm");
  if (!autoAddConfig.signsDropdownXPath) missing.push("add signs dropdown");
  if (!autoAddConfig.searchInputXPath) missing.push("search box");
  if (!autoAddConfig.searchButtonXPath) missing.push("search button");
  if (!autoAddConfig.checkboxXPath) missing.push("checkbox");
  if (!autoAddConfig.addButtonXPath) missing.push("add button");
  if (!autoAddConfig.itemLibraryOptionXPath) missing.push("item library");
  if (!includeTco && !autoAddConfig.endStepXPath) missing.push("end step");
  if (includeTco) {
    if (!autoAddConfig.tcoChangeTemplateXPath) missing.push("change template");
    if (!autoAddConfig.tcoTemplateOptionXPath) missing.push("template card");
    if (!autoAddConfig.tcoApplyTemplateXPath) missing.push("apply template");
    if (!autoAddConfig.tcoOpenBatchXPath) missing.push("open batch");
    if (!autoAddConfig.tcoSelectAllXPath) missing.push("select all");
    if (!autoAddConfig.tcoEditSignXPath) missing.push("edit sign");
    if (!autoAddConfig.tcoPriceFieldXPath) missing.push("price field");
    if (!autoAddConfig.tcoSaveButtonXPath) missing.push("save button");
    if (!autoAddConfig.tcoBackToBatchXPath) missing.push("back to batch");
    if (hasTicketSizes) {
      const templates = autoAddConfig.tcoTicketSizeTemplates || {};
      if (!Object.keys(templates).length) missing.push("ticket size templates");
      if (!autoAddConfig.tcoSelectRowXPath) missing.push("select sign row");
      if (!autoAddConfig.tcoTicketSizeApplyXPath) missing.push("apply ticket size");
      const priceFields = autoAddConfig.tcoTicketSizePriceFields || {};
      if (!Object.keys(priceFields).length) missing.push("ticket size price fields");
    }
  }
  if (hasForms) {
    if (!autoAddConfig.tcoOpenBatchXPath) missing.push("open batch");
    if (!autoAddConfig.tcoChangeTemplateXPath) missing.push("change template");
    if (!autoAddConfig.tcoSelectRowXPath) missing.push("select sign row");
    if (!autoAddConfig.tcoTicketSizeApplyXPath) missing.push("apply form template");
  }
  if (hasFormFields) {
    if (!autoAddConfig.tcoEditSignXPath) missing.push("edit sign");
    if (!autoAddConfig.tcoSaveButtonXPath) missing.push("save button");
    if (!autoAddConfig.tcoBackToBatchXPath) missing.push("back to batch");

    const fields = FormUtils.copyFieldXPaths(autoAddConfig.formFieldXPaths);
    Object.entries(FormUtils.VALUE_KEYS).forEach(([format, keys]) => {
      keys.forEach((key) => {
        if (!fields[format] || !fields[format][key]) {
          missing.push(`${format} form ${key}`);
        }
      });
    });
  }
  return missing;
}

function attachFormsToBatches(batches) {
  return batches.map((batch) => {
    const forms = {};
    batch.barcodes.forEach((code) => {
      const form = state.forms && state.forms[code];
      if (form) {
        forms[code] = FormUtils.applyPriceConversion(form);
      }
    });
    return { ...batch, forms };
  });
}

function getUsedFormSizes(batches) {
  const sizes = new Set();
  batches.forEach((batch) => {
    Object.values(batch.forms || {}).forEach((form) => {
      sizes.add(FormUtils.normalizeForm(form).ticketSize);
    });
  });
  return sizes;
}

async function launchAutomation(message, batches) {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];
  if (!tab || tab.id === undefined) {
    showToast("No active tab found");
    return false;
  }

  runningBatches = batches;
  setAutoAddRunning(true);

  if (!dontShowRunToast) {
    showRunToast(batches.reduce((sum, b) => sum + b.barcodes.length, 0));
  }

  try {
    await chrome.tabs.sendMessage(tab.id, message);
    return true;
  } catch (err) {
    setAutoAddRunning(false);
    hideRunToast();
    runningBatches = [];
    updateAutoAddStatus("No content script on this page");
    showToast("Open the target site tab first");
    return false;
  }
}

async function startBatchAdd() {
  const baseBatches = prepareRunBatches();

  if (baseBatches.length === 0) {
    if (skippedShortCodes.length > 0) {
      showSkippedCodesModal();
      showToast(`All ${skippedShortCodes.length} UPC(s) had ${SHORT_UPC_MAX_DIGITS} digits or fewer`);
    } else {
      showToast("No barcodes in the selected list(s)");
    }
    return;
  }

  const batches = attachFormsToBatches(baseBatches);
  const hasForms = batches.some(b => Object.keys(b.forms || {}).length > 0);
  const hasFormFields = batches.some(b =>
    Object.values(b.forms || {}).some(form => FormUtils.hasFormFields(form))
  );

  const missing = getMissingXpaths(false, false, hasForms, hasFormFields);
  if (missing.length > 0) {
    showToast("Missing XPath: " + missing.join(", ") + ". Check Settings");
    return;
  }

  if (hasForms) {
    const templates = autoAddConfig.formTicketSizeTemplates || {};
    const missingSizes = [...getUsedFormSizes(batches)].filter(size => !templates[size]);
    if (missingSizes.length > 0) {
      showToast(`Missing form template XPath for ticket size(s): ${missingSizes.join(", ")}`);
      return;
    }
  }

  await launchAutomation({
    type: "AUTO_ADD_BATCH_START",
    batches: batches.map(b => ({ name: b.name, barcodes: b.barcodes, forms: b.forms })),
    config: autoAddConfig
  }, batches);
}

function getTcoPrice(barcode) {
  const comment = state.comments ? state.comments[barcode] : null;
  return TCOUtils.readCommentMeta(comment).price;
}

function getTicketSize(barcode) {
  const comment = state.comments ? state.comments[barcode] : null;
  return TCOUtils.readCommentMeta(comment).ticketSize;
}

function setBarcodeMeta(barcode, patch) {
  const comment = TCOUtils.mergeCommentMeta(state.comments ? state.comments[barcode] : null, patch);
  const changed = comment !== ((state.comments && state.comments[barcode]) || "");

  if (!state.comments) {
    state.comments = {};
  }

  if (comment) {
    state.comments[barcode] = comment;
  } else {
    delete state.comments[barcode];
  }

  if (!isOnlineMode || !session) return;

  if (comment) {
    saveComment(session.storeId, barcode, comment).catch(console.error);
  } else if (changed) {
    deleteComment(session.storeId, barcode).catch(console.error);
  }
}

function isTcoList(name) {
  const barcodes = state.categories[name] || [];
  return barcodes.some(b => getTcoPrice(b) || getTicketSize(b));
}

function updateAutomationButtons() {
  const lists = selectedBatches.length > 0 ? selectedBatches : (state.active ? [state.active] : []);
  const isTco = lists.some(isTcoList);
  document.getElementById("batchAddBtn").style.display = isTco ? "none" : "";
  document.getElementById("tcoBatchAddBtn").style.display = isTco ? "" : "none";
}

async function startTcoBatchAdd() {
  const batches = prepareRunBatches();

  if (batches.length === 0) {
    if (skippedShortCodes.length > 0) {
      showSkippedCodesModal();
      showToast(`All ${skippedShortCodes.length} UPC(s) had ${SHORT_UPC_MAX_DIGITS} digits or fewer`);
    } else {
      showToast("No barcodes in the selected list(s)");
    }
    return;
  }

  batches.forEach(b => {
    b.prices = {};
    b.ticketSizes = {};
    b.barcodes.forEach(code => {
      const price = getTcoPrice(code);
      const size = getTicketSize(code);
      if (price) b.prices[code] = price;
      if (size) b.ticketSizes[code] = size;
    });
  });

  const hasTicketSizes = batches.some(b => Object.keys(b.ticketSizes || {}).length > 0);

  if (hasTicketSizes) {
    const templates = autoAddConfig.tcoTicketSizeTemplates || {};
    const unknownSizes = new Set();
    batches.forEach(b => {
      Object.values(b.ticketSizes || {}).forEach(size => {
        if (!templates[size]) unknownSizes.add(size);
      });
    });
    if (unknownSizes.size > 0) {
      showToast(`No template for ticket size(s): ${[...unknownSizes].join(", ")}`);
      return;
    }

    const priceFields = autoAddConfig.tcoTicketSizePriceFields || {};
    const unknownPriceSizes = new Set();
    batches.forEach(b => {
      Object.entries(b.ticketSizes || {}).forEach(([code, size]) => {
        if (b.prices[code] && !(priceFields[size] || []).length) unknownPriceSizes.add(size);
      });
    });
    if (unknownPriceSizes.size > 0) {
      showToast(`No sale price fields for ticket size(s): ${[...unknownPriceSizes].join(", ")}`);
      return;
    }
  }

  const missing = getMissingXpaths(true, hasTicketSizes);
  if (missing.length > 0) {
    showToast("Missing XPath: " + missing.join(", ") + ". Check Settings");
    return;
  }

  await launchAutomation({
    type: "AUTO_TCO_BATCH_START",
    batches: batches.map(b => ({ name: b.name, barcodes: b.barcodes, prices: b.prices, ticketSizes: b.ticketSizes })),
    config: autoAddConfig
  }, batches);
}

async function stopAutoAdd() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];
  if (tab && tab.id !== undefined) {
    chrome.tabs.sendMessage(tab.id, { type: "AUTO_ADD_STOP" }).catch(() => {});
  }
}

function setAutoAddRunning(running) {
  autoAddRunning = running;

  const stopIcon = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="6" width="12" height="12" rx="1"/></svg>';
  const sparklesIcon = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3H8"/><path d="m15.007 5.008 3.987 3.986"/><path d="M20 15v4"/><path d="M21.174 6.813a2.82 2.82 0 0 0-3.986-3.987L3.842 16.175a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="M22 17h-4"/><path d="M4 5v4"/><path d="M6 7H2"/><path d="M9 2v2"/></svg>';

  const batchBtn = document.getElementById("batchAddBtn");

  batchBtn.classList.toggle("running", running);
  batchBtn.title = running ? "Stop batch add" : "Create batch and auto-add";
  batchBtn.innerHTML = running ? stopIcon : sparklesIcon;

  setTcoRunning(running);
}

function setTcoRunning(running) {
  const stopIcon = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="6" width="12" height="12" rx="1"/></svg>';
  const broomIcon = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 2v2"/><path d="M12 3h-2"/><path d="M13.5 10.5 22 2"/><path d="M14.734 13.841a2 2 0 0 0-.314-2.42L12.58 9.58a2 2 0 0 0-2.421-.314l-7.657 4.461A1 1 0 0 0 2.3 15.3l6.403 6.403a1 1 0 0 0 1.571-.204z"/><path d="M20 15v4"/><path d="M22 17h-4"/><path d="M4 4v4"/><path d="m5 18 2-2"/><path d="M6 6H2"/><path d="m7.699 10.7 5.602 5.601"/></svg>';

  const tcoBtn = document.getElementById("tcoBatchAddBtn");

  tcoBtn.classList.toggle("running", running);
  tcoBtn.title = running ? "Stop TCO automation" : "Create batch, add signs and set TCO prices";
  tcoBtn.innerHTML = running ? stopIcon : broomIcon;
}

function updateAutoAddStatus(text) {
  const el = document.getElementById("autoAddStatus");
  el.textContent = text;
  el.style.display = "flex";
}

function finishAutoAdd(text) {
  setAutoAddRunning(false);
  hideRunToast();
  runningBatches = [];
  updateAutoAddStatus(text);
  setTimeout(() => {
    if (!autoAddRunning) {
      document.getElementById("autoAddStatus").style.display = "none";
    }
  }, 4000);
}
