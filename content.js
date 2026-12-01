chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "SHOW_OVERLAY") {
    showOverlay(msg.message);
  }
  if (msg.type === "AUTO_ADD_BATCH_START") {
    startAutoAddBatch(msg.batches, msg.config);
  }
  if (msg.type === "AUTO_TCO_BATCH_START") {
    startTcoBatches(msg.batches, msg.config);
  }
  if (msg.type === "SEARCH_BARCODE") {
    searchBarcode(msg.barcode, msg.config, msg.listName);
  }
  if (msg.type === "AUTO_ADD_STOP") {
    stopAutoAdd();
  }
  if (msg.type === "SCRAPE_UPC_ROWS") {
    scrapeUpcRows();
  }
});

let autoAddState = null;

function getByXPath(xpath) {
  try {
    const result = document.evaluate(
      xpath,
      document,
      null,
      XPathResult.FIRST_ORDERED_NODE_TYPE,
      null
    );
    return result.singleNodeValue;
  } catch (err) {
    return null;
  }
}

function setInputValue(el, value) {
  const proto = Object.getPrototypeOf(el);
  const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
  if (descriptor && descriptor.set) {
    descriptor.set.call(el, value);
  } else {
    el.value = value;
  }
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

function waitForElement(xpath, timeoutMs) {
  return new Promise((resolve) => {
    const start = Date.now();
    const interval = setInterval(() => {
      const el = getByXPath(xpath);
      if (el) {
        clearInterval(interval);
        resolve(el);
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(interval);
        resolve(null);
      }
    }, 200);
  });
}

function closestEnabled(el) {
  let node = el;
  while (node && node.nodeType === 1) {
    if (!node.disabled && !node.hasAttribute("disabled")) return node;
    node = node.parentElement;
  }
  return el;
}

function waitForElementClickable(xpath, timeoutMs) {
  return new Promise((resolve) => {
    const start = Date.now();
    const interval = setInterval(() => {
      const el = getByXPath(xpath);
      const clickable = el ? closestEnabled(el) : null;
      if (clickable) {
        clearInterval(interval);
        resolve(clickable);
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(interval);
        resolve(null);
      }
    }, 200);
  });
}

async function waitForBatchPage(config) {
  const timeout = Math.max((config.timeoutMs || 8000) * 3, 20000);
  const input = await waitForElement(config.searchInputXPath, timeout);
  return !!input;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sendToExtension(msg) {
  try {
    chrome.runtime.sendMessage(msg);
  } catch (err) {
    // extension context may be gone
  }
}

const UPC_PAGE_WAIT_MS = 15000;
const UPC_PAGER_RIGHT_XPATH = '//*[@id="SignView-page-link-right"]';

let scrapeRunning = false;

function readUpcAt(i) {
  const el = getByXPath(`//*[@id="SignView-row-${i}-upc"]`);
  if (!el) return "";
  let raw = typeof el.value === "string" ? el.value : el.textContent;
  if (!raw || !raw.trim()) {
    const inner = el.querySelector && el.querySelector("input, textarea, select");
    if (inner) raw = inner.value;
  }
  return (raw || "").replace(/\D/g, "");
}

function scrapePageFrom(start) {
  const upcs = [];
  let last = start - 1;

  for (let i = start; ; i++) {
    const digits = readUpcAt(i);
    if (!digits) break;
    upcs.push(digits);
    last = i;
  }

  return { upcs, last };
}

function classText(el) {
  if (!el) return "";
  const cls = el.className;
  return typeof cls === "string" ? cls : (el.getAttribute && el.getAttribute("class")) || "";
}

function pagerRightEnabled() {
  const el = getByXPath(UPC_PAGER_RIGHT_XPATH);
  if (!el) return false;
  if (el.disabled || el.hasAttribute("disabled")) return false;
  if ((el.getAttribute("aria-disabled") || "").toLowerCase() === "true") return false;
  if (el.getAttribute("aria-hidden") === "true") return false;
  if (/disabled|inactive|off/.test(classText(el).toLowerCase())) return false;
  const style = window.getComputedStyle && window.getComputedStyle(el);
  if (style && style.pointerEvents === "none") return false;

  let node = el.parentElement;
  for (let depth = 0; node && depth < 4; depth++, node = node.parentElement) {
    if (/disabled|inactive/.test(classText(node).toLowerCase())) return false;
  }

  return !!closestEnabled(el);
}

function waitForRowAt(index, timeoutMs) {
  return new Promise((resolve) => {
    const start = Date.now();
    const tick = () => {
      if (readUpcAt(index)) return resolve(true);
      if (Date.now() - start > timeoutMs) return resolve(false);
      setTimeout(tick, 200);
    };
    tick();
  });
}

function waitForPageSettled(start, timeoutMs) {
  return new Promise((resolve) => {
    const began = Date.now();
    let prev = null;
    let stableSince = Date.now();
    const tick = () => {
      const { upcs } = scrapePageFrom(start);
      const sig = upcs.join(",");
      if (sig !== prev) {
        prev = sig;
        stableSince = Date.now();
      } else if (sig && Date.now() - stableSince >= 600) {
        return resolve(true);
      }
      if (Date.now() - began > timeoutMs) return resolve(!!sig);
      setTimeout(tick, 150);
    };
    tick();
  });
}

async function scrapeUpcRows() {
  if (scrapeRunning) {
    sendToExtension({ type: "SCRAPE_UPC_RESULT", upcs: [], rows: 0, pages: 0, aborted: "Scrape already running" });
    return;
  }
  scrapeRunning = true;

  const all = [];
  const seen = new Set();
  let start = 0;
  let pages = 0;
  let aborted = "";

  try {
    for (let p = 0; ; p++) {
      const { upcs, last } = scrapePageFrom(start);
      if (upcs.length === 0) {
        if (p > 0) aborted = `No rows on page ${p + 1}`;
        break;
      }

      pages = p + 1;
      upcs.forEach((code) => {
        if (!seen.has(code)) {
          seen.add(code);
          all.push(code);
        }
      });

      sendToExtension({ type: "SCRAPE_UPC_PROGRESS", page: pages, count: all.length });

      if (!pagerRightEnabled()) break;

      const nextStart = last + 1;
      const btn = closestEnabled(getByXPath(UPC_PAGER_RIGHT_XPATH));
      if (!btn) break;
      btn.click();

      const loaded = await waitForRowAt(nextStart, UPC_PAGE_WAIT_MS);
      if (!loaded) {
        if (!pagerRightEnabled()) break;
        aborted = `Page ${pages + 1} did not load`;
        break;
      }
      await waitForPageSettled(nextStart, 5000);
      start = nextStart;
    }
  } catch (err) {
    aborted = "Scrape failed";
  } finally {
    scrapeRunning = false;
  }

  sendToExtension({
    type: "SCRAPE_UPC_RESULT",
    upcs: all,
    rows: all.length,
    pages,
    aborted
  });
}

function startAutoAddBatch(batches, config) {
  runAutoAddBatches(batches, config).catch((err) => {
    console.error("[BarcodeLists] auto-add failed", err);
    autoAddState = null;
    sendToExtension({
      type: "AUTO_ADD_ERROR",
      barcode: "-",
      message: `Automation error: ${err && err.message ? err.message : err}`
    });
  });
}

function startTcoBatches(batches, config) {
  runTcoBatches(batches, config).catch((err) => {
    console.error("[BarcodeLists] TCO run failed", err);
    sendToExtension({
      type: "AUTO_ADD_ERROR",
      barcode: "-",
      message: `Automation error: ${err && err.message ? err.message : err}`
    });
  });
}

const TCO_RESUME_KEY = "tcoResume";
const TCO_RESUME_TTL_MS = 120000;

async function setTcoResume(data) {
  try {
    await chrome.storage.local.set({ [TCO_RESUME_KEY]: { ...data, ts: Date.now() } });
  } catch (err) {
    console.log("[BarcodeLists] could not persist TCO resume state");
  }
}

async function getTcoResume() {
  try {
    const result = await chrome.storage.local.get(TCO_RESUME_KEY);
    const data = result[TCO_RESUME_KEY];
    if (!data || !data.batches || !data.config) return null;
    if (Date.now() - (data.ts || 0) > TCO_RESUME_TTL_MS) {
      clearTcoResume();
      return null;
    }
    return data;
  } catch (err) {
    return null;
  }
}

function clearTcoResume() {
  try {
    chrome.storage.local.remove(TCO_RESUME_KEY);
  } catch (err) {}
}

async function runTcoBatches(batches, config, resumeData) {
  if (autoAddState) return;
  const startIndex = resumeData ? resumeData.batchIndex : 0;
  autoAddState = resumeData
    ? {
        stopped: false,
        skipLoop: false,
        totalAdded: resumeData.totalAdded || 0,
        totalSkipped: resumeData.totalSkipped || 0,
        totalEdited: resumeData.totalEdited || 0,
        totalEditSkipped: resumeData.totalEditSkipped || 0,
        totalTemplates: resumeData.totalTemplates || 0,
        totalTemplateSkipped: resumeData.totalTemplateSkipped || 0,
        curAdded: resumeData.curAdded || 0,
        curSkipped: resumeData.curSkipped || 0
      }
    : { stopped: false, skipLoop: false, totalAdded: 0, totalSkipped: 0, totalEdited: 0, totalEditSkipped: 0, totalTemplates: 0, totalTemplateSkipped: 0 };

  let grandTotal = 0;
  batches.forEach(b => { grandTotal += b.barcodes.length; });

  try {
    if (resumeData) {
      sendToExtension({ type: "AUTO_STATUS", message: "Waiting for batch page..." });
      if (!(await waitForBatchPage(config))) {
        autoAddState.failReason = "Batch page did not load after refresh";
        sendToExtension({ type: "AUTO_ADD_ERROR", barcode: "-", message: autoAddState.failReason });
        return;
      }
    }

    for (let b = startIndex; b < batches.length; b++) {
      if (autoAddState.stopped) break;
      const batch = batches[b];
      autoAddState.skipLoop = false;
      const resumedBatch = !!resumeData && b === startIndex;

      if (!resumedBatch) {
        sendToExtension({
          type: "AUTO_ADD_BATCH_STARTING",
          batchName: batch.name,
          batchIndex: b + 1,
          batchCount: batches.length
        });

        await doBatchSetup(config, batch.name);

        if (!autoAddState.skipLoop && !autoAddState.stopped) {
          await runAutoAddLoop(batch.barcodes, config, batch.name, b + 1, batches.length);
        }
      }

      let editSkipped = 0;
      if (!autoAddState.skipLoop && !autoAddState.stopped) {
        const hasTicketSizes = Object.keys(batch.ticketSizes || {}).length > 0;
        const opened = await openBatchAndPrepare(config, batch, b, batches, resumedBatch, !hasTicketSizes, !hasTicketSizes);
        if (opened) {
          if (hasTicketSizes) {
            const templateResult = await runTicketSizeTemplateLoop(batch, config, b + 1, batches.length);
            const priceResult = await runTicketSizePriceLoop(batch, config, b + 1, batches.length);
            editSkipped = templateResult.skipped + priceResult.skipped;
            const expected = Object.keys(batch.ticketSizes || {}).length;
            if (expected > 0 && !templateResult.applied && !priceResult.edited && !autoAddState.failReason) {
              autoAddState.failReason = "No templates or prices were applied";
            }
          } else {
            const editResult = await runTcoEditLoop(batch, config, b + 1, batches.length);
            editSkipped = editResult.skipped;
            const expectedPrices = Object.keys(batch.prices || {}).length;
            if (expectedPrices > 0 && !editResult.edited && !autoAddState.failReason) {
              autoAddState.failReason = "No prices were applied";
            }
          }
        }
      }

      if (autoAddState.reloading) return;

      if (!autoAddState.stopped) {
        clearTcoResume();
        sendToExtension({
          type: "AUTO_ADD_BATCH_DONE",
          batchName: batch.name,
          added: autoAddState.curAdded || 0,
          skipped: (autoAddState.curSkipped || 0) + editSkipped,
          total: batch.barcodes.length
        });
      }
    }
  } finally {
    const wasReloading = autoAddState && autoAddState.reloading;
    const stopped = autoAddState && autoAddState.stopped;
    const added = autoAddState ? (autoAddState.totalAdded || 0) : 0;
    const edited = autoAddState ? (autoAddState.totalEdited || 0) : 0;
    const templates = autoAddState ? (autoAddState.totalTemplates || 0) : 0;
    const templateSkipped = autoAddState ? (autoAddState.totalTemplateSkipped || 0) : 0;
    const priceSkipped = autoAddState ? (autoAddState.totalEditSkipped || 0) : 0;
    const reason = autoAddState ? (autoAddState.failReason || "") : "";
    const skipped = autoAddState ? ((autoAddState.totalSkipped || 0) + priceSkipped + templateSkipped) : 0;
    autoAddState = null;
    if (wasReloading) return;
    clearTcoResume();
    if (stopped) {
      sendToExtension({ type: "AUTO_ADD_STOPPED" });
    } else {
      sendToExtension({
        type: "AUTO_TCO_DONE",
        added,
        edited,
        templates,
        templateSkipped,
        priceSkipped,
        reason,
        skipped,
        total: grandTotal,
        batches: batches.length
      });
    }
  }
}

async function runAutoAddBatches(batches, config) {
  if (autoAddState) return;
  autoAddState = {
    stopped: false,
    skipLoop: false,
    totalAdded: 0,
    totalSkipped: 0,
    totalForms: 0,
    totalFormSkipped: 0
  };

  let grandTotal = 0;
  batches.forEach(b => { grandTotal += b.barcodes.length; });

  try {
    for (let b = 0; b < batches.length; b++) {
      if (autoAddState.stopped) break;
      const batch = batches[b];
      autoAddState.skipLoop = false;

      sendToExtension({
        type: "AUTO_ADD_BATCH_STARTING",
        batchName: batch.name,
        batchIndex: b + 1,
        batchCount: batches.length
      });

      await doBatchSetup(config, batch.name);

      if (!autoAddState.skipLoop && !autoAddState.stopped) {
        await runAutoAddLoop(batch.barcodes, config, batch.name, b + 1, batches.length);
      }

      let formSkipped = 0;
      const hasForms = batch.forms && Object.keys(batch.forms).length > 0;
      if (!autoAddState.stopped && hasForms && !autoAddState.skipLoop) {
        sendToExtension({ type: "AUTO_STATUS", message: "Opening batch for forms..." });
        const opened = await openBatchAndPrepare(config, batch, b, batches, false, false, false);
        if (opened) {
          const templateResult = await runFormTemplateLoop(batch, config, b + 1, batches.length);
          const fieldsResult = await runFormFieldsLoop(batch, config, b + 1, batches.length, templateResult.failed);
          formSkipped = templateResult.skipped + fieldsResult.skipped;
          if (!templateResult.applied && !fieldsResult.filled && !autoAddState.failReason) {
            autoAddState.failReason = "No form templates or fields were applied";
          }
        }
      }

      if (!autoAddState.stopped && config.endStepXPath) {
        const endEl = await waitForElementClickable(config.endStepXPath, config.timeoutMs);
        if (endEl) {
          endEl.click();
          console.log("[BarcodeLists] clicked end step breadcrumb");
        } else {
          sendToExtension({ type: "AUTO_ADD_ERROR", barcode: "-", message: `End step (breadcrumb) not found after: ${batch.name}` });
        }
        await sleep(config.delayMs);
      }

      if (!autoAddState.stopped) {
        sendToExtension({
          type: "AUTO_ADD_BATCH_DONE",
          batchName: batch.name,
          added: autoAddState.curAdded || 0,
          skipped: (autoAddState.curSkipped || 0) + formSkipped,
          total: batch.barcodes.length
        });
      }
    }
  } finally {
    const stopped = autoAddState.stopped;
    const added = autoAddState.totalAdded || 0;
    const skipped = autoAddState.totalSkipped || 0;
    const forms = autoAddState.totalForms || 0;
    const formSkipped = autoAddState.totalFormSkipped || 0;
    const reason = autoAddState.failReason || "";
    autoAddState = null;
    if (stopped) {
      sendToExtension({ type: "AUTO_ADD_STOPPED" });
    } else {
      sendToExtension({
        type: "AUTO_ADD_DONE",
        added,
        skipped,
        total: grandTotal,
        batches: batches.length,
        forms,
        formSkipped,
        reason
      });
    }
  }
}

async function openBatchAndSigns(config, batchName) {
  const batchBtn = await waitForElement(config.batchCreateButtonXPath, config.timeoutMs);
  if (!batchBtn) {
    sendToExtension({ type: "AUTO_ADD_ERROR", barcode: "-", message: "Create batch button not found" });
    autoAddState.skipLoop = true;
    return false;
  }
  batchBtn.click();
  await sleep(config.delayMs);
  console.log("[BarcodeLists] clicked create batch button");

  const nameInput = await waitForElement(config.batchNameInputXPath, config.timeoutMs);
  if (!nameInput) {
    sendToExtension({ type: "AUTO_ADD_ERROR", barcode: "-", message: "Batch name box not found" });
    autoAddState.skipLoop = true;
    return false;
  }
  setInputValue(nameInput, batchName);
  await sleep(config.delayMs);
  console.log("[BarcodeLists] typed batch name:", batchName);

  const confirmBtn = await waitForElementClickable(config.batchCreateConfirmXPath, config.timeoutMs);
  if (!confirmBtn) {
    sendToExtension({ type: "AUTO_ADD_ERROR", barcode: "-", message: "Create (confirm) button not found or disabled" });
    autoAddState.skipLoop = true;
    return false;
  }
  confirmBtn.click();
  console.log("[BarcodeLists] clicked create (confirm) button");
  await sleep(config.delayMs);

  const signsBtn = await waitForElement(config.signsDropdownXPath, config.timeoutMs);
  if (!signsBtn) {
    sendToExtension({ type: "AUTO_ADD_ERROR", barcode: "-", message: "Add signs dropdown not found" });
    autoAddState.skipLoop = true;
    return false;
  }
  signsBtn.click();
  await sleep(config.delayMs);
  return true;
}

async function doBatchSetup(config, batchName) {
  const opened = await openBatchAndSigns(config, batchName);
  if (!opened) return;

  const itemLibrary = await waitForElement(config.itemLibraryOptionXPath, config.timeoutMs);
  if (!itemLibrary) {
    sendToExtension({ type: "AUTO_ADD_ERROR", barcode: "-", message: "Item Library option not found" });
    autoAddState.skipLoop = true;
    return;
  }
  itemLibrary.click();
  await sleep(config.delayMs);
}

async function openBatchAndPrepare(config, batch, batchIndex, batches, skipOpen, applyBatchTemplate, refreshPage = true) {
  if (!skipOpen) {
    sendToExtension({ type: "AUTO_STATUS", message: "Opening batch..." });
    const openEl = await waitForElementClickable(config.tcoOpenBatchXPath, config.timeoutMs);
    if (!openEl) {
      sendToExtension({ type: "AUTO_ADD_ERROR", barcode: "-", message: "Open batch (breadcrumb) not found" });
      autoAddState.skipLoop = true;
      return false;
    }
    openEl.click();
    console.log("[BarcodeLists] opened the created batch");
    await sleep(config.delayMs);

    if (refreshPage) {
      sendToExtension({ type: "AUTO_STATUS", message: "Refreshing batch..." });
      await setTcoResume({
        batches,
        config,
        batchIndex,
        phase: "afterOpen",
        curAdded: autoAddState.curAdded || 0,
        curSkipped: autoAddState.curSkipped || 0,
        totalAdded: autoAddState.totalAdded || 0,
        totalSkipped: autoAddState.totalSkipped || 0,
        totalEdited: autoAddState.totalEdited || 0,
        totalEditSkipped: autoAddState.totalEditSkipped || 0,
        totalTemplates: autoAddState.totalTemplates || 0,
        totalTemplateSkipped: autoAddState.totalTemplateSkipped || 0
      });
      autoAddState.reloading = true;
      location.reload();
      return false;
    }
  }

  if (applyBatchTemplate === false) {
    return true;
  }

  sendToExtension({ type: "AUTO_STATUS", message: "Selecting all signs..." });
  const selectAllEl = await waitForElementClickable(config.tcoSelectAllXPath, config.timeoutMs);
  if (!selectAllEl) {
    sendToExtension({ type: "AUTO_ADD_ERROR", barcode: "-", message: "Select all (checkbox) not found in batch" });
    autoAddState.skipLoop = true;
    return false;
  }
  selectAllEl.click();
  console.log("[BarcodeLists] selected all signs in batch");
  await sleep(config.delayMs);

  const applied = await applyTcoTemplate(config);
  if (!applied) return false;
  return true;
}

async function applyTcoTemplate(config) {
  sendToExtension({ type: "AUTO_STATUS", message: "Applying template..." });

  const changeTemplateBtn = await waitForElementClickable(config.tcoChangeTemplateXPath, config.timeoutMs);
  if (!changeTemplateBtn) {
    sendToExtension({ type: "AUTO_ADD_ERROR", barcode: "-", message: "Change template button not found" });
    autoAddState.skipLoop = true;
    return false;
  }
  changeTemplateBtn.click();
  console.log("[BarcodeLists] clicked change template");
  await sleep(config.delayMs);

  const templateCard = await waitForElementClickable(config.tcoTemplateOptionXPath, config.timeoutMs);
  if (!templateCard) {
    sendToExtension({ type: "AUTO_ADD_ERROR", barcode: "-", message: "Template card (12up Managers' Special) not found" });
    autoAddState.skipLoop = true;
    return false;
  }
  templateCard.click();
  console.log("[BarcodeLists] selected template");
  await sleep(config.delayMs);

  const applyBtn = await waitForElementClickable(config.tcoApplyTemplateXPath, config.timeoutMs);
  if (!applyBtn) {
    sendToExtension({ type: "AUTO_ADD_ERROR", barcode: "-", message: "Apply template button not found or disabled" });
    autoAddState.skipLoop = true;
    return false;
  }
  applyBtn.click();
  console.log("[BarcodeLists] applied template");
  await sleep(config.delayMs);
  return true;
}

async function goBackToBatchList(config) {
  const backEl = await waitForElementClickable(config.tcoBackToBatchXPath, config.timeoutMs);
  if (backEl) {
    backEl.click();
    await sleep(config.delayMs);
  } else {
    sendToExtension({ type: "AUTO_ADD_ERROR", barcode: "-", message: "Back-to-batch breadcrumb not found" });
  }
}

async function selectSignInBatch(barcode, config, attempt = 0) {
  const inputEl = await waitForElement(config.searchInputXPath, config.timeoutMs);
  if (!inputEl) {
    sendToExtension({ type: "AUTO_ADD_ERROR", barcode, message: `Search box not found: ${barcode}` });
    return false;
  }
  setInputValue(inputEl, "");
  setInputValue(inputEl, barcode);
  await sleep(config.delayMs);

  const searchBtn = await waitForElement(config.searchButtonXPath, config.timeoutMs);
  if (!searchBtn) {
    sendToExtension({ type: "AUTO_ADD_ERROR", barcode, message: `Search button not found: ${barcode}` });
    return false;
  }
  searchBtn.click();
  await sleep(config.delayMs);

  const candidates = [
    config.tcoSelectRowXPath,
    '//*[@id="SignView-row-0-select"]/span',
    config.tcoSelectAllXPath
  ].filter(Boolean);

  const perTryTimeout = Math.min(config.timeoutMs, 4000);
  for (const xpath of candidates) {
    if (autoAddState.stopped) return false;
    const el = await waitForElementClickable(xpath, perTryTimeout);
    if (!el) continue;
    el.click();
    await sleep(config.delayMs);
    return true;
  }

  if (attempt < 1) {
    sendToExtension({ type: "AUTO_STATUS", message: `Sign not found for ${barcode}, retrying...` });
    console.log("[BarcodeLists] sign not found, retrying:", barcode);
    await sleep(config.delayMs);
    return selectSignInBatch(barcode, config, attempt + 1);
  }

  sendToExtension({ type: "AUTO_ADD_ERROR", barcode, message: `Sign not found for: ${barcode}` });
  return false;
}

async function applyTemplateCard(barcode, cardXPath, config, attempt = 0) {
  const changeTemplateBtn = await waitForElementClickable(config.tcoChangeTemplateXPath, config.timeoutMs);
  if (!changeTemplateBtn) {
    sendToExtension({ type: "AUTO_ADD_ERROR", barcode, message: "Change template button not found" });
    return false;
  }
  changeTemplateBtn.click();
  console.log("[BarcodeLists] clicked change template for:", barcode);
  await sleep(config.delayMs);

  const cardEl = await waitForElementClickable(cardXPath, config.timeoutMs);
  if (!cardEl) {
    if (attempt < 1) {
      sendToExtension({ type: "AUTO_STATUS", message: `Ticket size card not ready for ${barcode}, retrying...` });
      console.log("[BarcodeLists] ticket size card not found, retrying:", barcode);
      return applyTemplateCard(barcode, cardXPath, config, attempt + 1);
    }
    sendToExtension({ type: "AUTO_ADD_ERROR", barcode, message: `Ticket size card not found for: ${barcode}` });
    return false;
  }
  cardEl.click();
  console.log("[BarcodeLists] clicked ticket size card:", cardXPath);
  await sleep(config.delayMs);

  const applyXPaths = [config.tcoTicketSizeApplyXPath, config.tcoApplyTemplateXPath].filter(Boolean);
  let applyBtn = null;
  for (const xpath of applyXPaths) {
    applyBtn = await waitForElementClickable(xpath, Math.min(config.timeoutMs, 4000));
    if (applyBtn) break;
  }
  if (!applyBtn) {
    if (attempt < 1) {
      sendToExtension({ type: "AUTO_STATUS", message: `Apply button not ready for ${barcode}, retrying...` });
      return applyTemplateCard(barcode, cardXPath, config, attempt + 1);
    }
    sendToExtension({ type: "AUTO_ADD_ERROR", barcode, message: `Apply ticket size button not found for: ${barcode}` });
    return false;
  }
  applyBtn.click();
  console.log("[BarcodeLists] applied ticket size template for:", barcode);
  await sleep(config.delayMs);
  return true;
}

async function searchAndOpenSignEdit(barcode, config) {
  const inputEl = await waitForElement(config.searchInputXPath, config.timeoutMs);
  if (!inputEl) {
    sendToExtension({ type: "AUTO_ADD_ERROR", barcode, message: `Search box not found: ${barcode}` });
    return false;
  }
  setInputValue(inputEl, "");
  setInputValue(inputEl, barcode);
  await sleep(config.delayMs);

  const searchBtn = await waitForElement(config.searchButtonXPath, config.timeoutMs);
  if (!searchBtn) {
    sendToExtension({ type: "AUTO_ADD_ERROR", barcode, message: `Search button not found: ${barcode}` });
    return false;
  }
  searchBtn.click();
  await sleep(config.delayMs);

  let editLink = await waitForElementClickable(config.tcoEditSignXPath, config.timeoutMs);
  if (!editLink) {
    searchBtn.click();
    await sleep(config.delayMs);
    editLink = await waitForElementClickable(config.tcoEditSignXPath, config.timeoutMs);
  }
  if (!editLink) {
    sendToExtension({ type: "AUTO_ADD_ERROR", barcode, message: `Sign not found for: ${barcode}` });
    return false;
  }
  editLink.click();
  await sleep(config.delayMs);
  return true;
}

async function runFormTemplateLoop(batch, config, batchIndex, batchCount) {
  const barcodes = batch.barcodes;
  const forms = batch.forms || {};
  const templates = config.formTicketSizeTemplates || {};
  const failed = new Set();
  let applied = 0;
  let skipped = 0;

  for (let i = 0; i < barcodes.length; i++) {
    if (autoAddState.stopped) break;
    const barcode = barcodes[i];
    const form = forms[barcode];
    if (!form) continue;

    const normalized = FormUtils.normalizeForm(form);
    const cardXPath = templates[normalized.ticketSize];
    if (!cardXPath) {
      sendToExtension({
        type: "AUTO_ADD_ERROR",
        barcode,
        message: `No form template for ticket size "${normalized.ticketSize}"`
      });
      failed.add(barcode);
      skipped++;
      autoAddState.totalFormSkipped++;
      continue;
    }

    sendToExtension({
      type: "AUTO_FORM_TEMPLATE_PROGRESS",
      index: i + 1,
      total: barcodes.length,
      barcode,
      ticketSize: normalized.ticketSize,
      batchName: batch.name,
      batchIndex,
      batchCount
    });

    if (autoAddState.stopped) break;

    const selected = await selectSignInBatch(barcode, config);
    if (!selected) {
      failed.add(barcode);
      skipped++;
      autoAddState.totalFormSkipped++;
      continue;
    }

    const appliedOk = await applyTemplateCard(barcode, cardXPath, config);
    if (!appliedOk) {
      failed.add(barcode);
      skipped++;
      autoAddState.totalFormSkipped++;
      continue;
    }

    applied++;
  }

  return { applied, skipped, failed };
}

async function runFormFieldsLoop(batch, config, batchIndex, batchCount, skipCodes) {
  const barcodes = batch.barcodes;
  const forms = batch.forms || {};
  let filled = 0;
  let skipped = 0;

  for (let i = 0; i < barcodes.length; i++) {
    if (autoAddState.stopped) break;
    const barcode = barcodes[i];
    const form = forms[barcode];
    if (!form) continue;
    if (skipCodes && skipCodes.has(barcode)) continue;

    const normalized = FormUtils.applyPriceConversion(form);
    const fieldMap = (config.formFieldXPaths || {})[normalized.format] || {};
    const fields = FormUtils.buildFieldList(normalized, fieldMap);

    if (fields.length === 0) {
      skipped++;
      autoAddState.totalFormSkipped++;
      continue;
    }

    sendToExtension({
      type: "AUTO_FORM_FIELDS_PROGRESS",
      index: i + 1,
      total: barcodes.length,
      barcode,
      ticketSize: normalized.ticketSize,
      batchName: batch.name,
      batchIndex,
      batchCount
    });

    if (autoAddState.stopped) break;

    const opened = await searchAndOpenSignEdit(barcode, config);
    if (!opened) {
      skipped++;
      autoAddState.totalFormSkipped++;
      continue;
    }

    let failed = false;
    for (const field of fields) {
      const el = await waitForElement(field.xpath, config.timeoutMs);
      if (!el) {
        sendToExtension({
          type: "AUTO_ADD_ERROR",
          barcode,
          message: `Form ${field.key} field not found for: ${barcode}`
        });
        failed = true;
        break;
      }
      setInputValue(el, "");
      setInputValue(el, field.value);
      await sleep(config.delayMs);
    }

    if (failed) {
      skipped++;
      autoAddState.totalFormSkipped++;
      await goBackToBatchList(config);
      continue;
    }

    const saveBtn = await waitForElementClickable(config.tcoSaveButtonXPath, config.timeoutMs);
    if (!saveBtn) {
      sendToExtension({ type: "AUTO_ADD_ERROR", barcode, message: `Save button not found for: ${barcode}` });
      skipped++;
      autoAddState.totalFormSkipped++;
      await goBackToBatchList(config);
      continue;
    }
    saveBtn.click();
    console.log("[BarcodeLists] saved form for:", barcode);
    await sleep(config.delayMs);

    await goBackToBatchList(config);

    filled++;
    autoAddState.totalForms++;
  }

  return { filled, skipped };
}

async function runTicketSizeTemplateLoop(batch, config, batchIndex, batchCount) {
  const barcodes = batch.barcodes;
  const sizes = batch.ticketSizes || {};
  const templates = config.tcoTicketSizeTemplates || {};
  let applied = 0;
  let skipped = 0;

  for (let i = 0; i < barcodes.length; i++) {
    if (autoAddState.stopped) break;
    const barcode = barcodes[i];

    const size = sizes[barcode];
    if (!size) {
      skipped++;
      autoAddState.totalTemplateSkipped++;
      continue;
    }

    const cardXPath = templates[size];
    if (!cardXPath) {
      sendToExtension({ type: "AUTO_ADD_ERROR", barcode, message: `No template for ticket size "${size}"` });
      skipped++;
      autoAddState.totalTemplateSkipped++;
      continue;
    }

    sendToExtension({
      type: "AUTO_TCO_TEMPLATE_PROGRESS",
      index: i + 1,
      total: barcodes.length,
      barcode,
      ticketSize: size,
      batchName: batch.name,
      batchIndex,
      batchCount
    });

    if (autoAddState.stopped) break;

    const selected = await selectSignInBatch(barcode, config);
    if (!selected) {
      skipped++;
      autoAddState.totalTemplateSkipped++;
      continue;
    }

    const appliedOk = await applyTemplateCard(barcode, cardXPath, config);
    if (!appliedOk) {
      skipped++;
      autoAddState.totalTemplateSkipped++;
      continue;
    }

    applied++;
    autoAddState.totalTemplates++;
  }

  return { applied, skipped };
}

async function runTicketSizePriceLoop(batch, config, batchIndex, batchCount) {
  const barcodes = batch.barcodes;
  const prices = batch.prices || {};
  const sizes = batch.ticketSizes || {};
  const priceFields = config.tcoTicketSizePriceFields || {};
  let edited = 0;
  let skipped = 0;

  for (let i = 0; i < barcodes.length; i++) {
    if (autoAddState.stopped) break;
    const barcode = barcodes[i];
    const size = sizes[barcode];

    if (!size) continue;

    if (!prices[barcode]) {
      skipped++;
      autoAddState.totalEditSkipped++;
      continue;
    }

    const fieldXPaths = priceFields[size] || [];
    if (!fieldXPaths.length) {
      sendToExtension({ type: "AUTO_ADD_ERROR", barcode, message: `No price fields for ticket size "${size}"` });
      skipped++;
      autoAddState.totalEditSkipped++;
      continue;
    }

    sendToExtension({
      type: "AUTO_TCO_EDIT_PROGRESS",
      index: i + 1,
      total: barcodes.length,
      barcode,
      ticketSize: size,
      batchName: batch.name,
      batchIndex,
      batchCount
    });

    const inputEl = await waitForElement(config.searchInputXPath, config.timeoutMs);
    if (!inputEl) {
      sendToExtension({ type: "AUTO_ADD_ERROR", barcode, message: `Search box not found: ${barcode}` });
      skipped++;
      autoAddState.totalEditSkipped++;
      continue;
    }
    setInputValue(inputEl, "");
    setInputValue(inputEl, barcode);
    await sleep(config.delayMs);

    const searchBtn = await waitForElement(config.searchButtonXPath, config.timeoutMs);
    if (!searchBtn) {
      sendToExtension({ type: "AUTO_ADD_ERROR", barcode, message: `Search button not found: ${barcode}` });
      skipped++;
      autoAddState.totalEditSkipped++;
      continue;
    }
    searchBtn.click();
    await sleep(config.delayMs);

    let editLink = await waitForElementClickable(config.tcoEditSignXPath, config.timeoutMs);
    if (!editLink) {
      searchBtn.click();
      await sleep(config.delayMs);
      editLink = await waitForElementClickable(config.tcoEditSignXPath, config.timeoutMs);
    }
    if (!editLink) {
      sendToExtension({ type: "AUTO_ADD_ERROR", barcode, message: `Sign not found for: ${barcode}` });
      skipped++;
      autoAddState.totalEditSkipped++;
      continue;
    }
    editLink.click();
    await sleep(config.delayMs);

    let failed = false;
    for (let f = 0; f < fieldXPaths.length; f++) {
      const field = await waitForElement(fieldXPaths[f], config.timeoutMs);
      if (!field) {
        sendToExtension({ type: "AUTO_ADD_ERROR", barcode, message: `Price field ${f + 1} not found for: ${barcode}` });
        failed = true;
        break;
      }
      const value = f === 1 ? TCOUtils.convertKgToLb(prices[barcode]) : prices[barcode];
      if (!value) {
        sendToExtension({ type: "AUTO_ADD_ERROR", barcode, message: `Cannot convert price for: ${barcode}` });
        failed = true;
        break;
      }
      setInputValue(field, "");
      setInputValue(field, value);
      await sleep(config.delayMs);
    }

    if (failed) {
      skipped++;
      autoAddState.totalEditSkipped++;
      await goBackToBatchList(config);
      continue;
    }

    const saveBtn = await waitForElementClickable(config.tcoSaveButtonXPath, config.timeoutMs);
    if (!saveBtn) {
      sendToExtension({ type: "AUTO_ADD_ERROR", barcode, message: `Save button not found for: ${barcode}` });
      skipped++;
      autoAddState.totalEditSkipped++;
      await goBackToBatchList(config);
      continue;
    }
    saveBtn.click();
    console.log("[BarcodeLists] saved TCO sale price for:", barcode);
    await sleep(config.delayMs);

    await goBackToBatchList(config);

    edited++;
    autoAddState.totalEdited++;
  }

  return { edited, skipped };
}

async function runTcoEditLoop(batch, config, batchIndex, batchCount) {
  const barcodes = batch.barcodes;
  const prices = batch.prices || {};
  let edited = 0;
  let skipped = 0;

  for (let i = 0; i < barcodes.length; i++) {
    if (autoAddState.stopped) break;
    const barcode = barcodes[i];

    if (!prices[barcode]) {
      skipped++;
      autoAddState.totalEditSkipped++;
      continue;
    }

    sendToExtension({
      type: "AUTO_TCO_EDIT_PROGRESS",
      index: i + 1,
      total: barcodes.length,
      barcode,
      batchName: batch.name,
      batchIndex,
      batchCount
    });

    const inputEl = await waitForElement(config.searchInputXPath, config.timeoutMs);
    if (!inputEl) {
      sendToExtension({ type: "AUTO_ADD_ERROR", barcode, message: `Search box not found: ${barcode}` });
      skipped++;
      autoAddState.totalEditSkipped++;
      continue;
    }
    setInputValue(inputEl, "");
    setInputValue(inputEl, barcode);
    await sleep(config.delayMs);

    const searchBtn = await waitForElement(config.searchButtonXPath, config.timeoutMs);
    if (!searchBtn) {
      sendToExtension({ type: "AUTO_ADD_ERROR", barcode, message: `Search button not found: ${barcode}` });
      skipped++;
      autoAddState.totalEditSkipped++;
      continue;
    }
    searchBtn.click();
    await sleep(config.delayMs);

    let editLink = await waitForElementClickable(config.tcoEditSignXPath, config.timeoutMs);
    if (!editLink) {
      searchBtn.click();
      await sleep(config.delayMs);
      editLink = await waitForElementClickable(config.tcoEditSignXPath, config.timeoutMs);
    }
    if (!editLink) {
      sendToExtension({ type: "AUTO_ADD_ERROR", barcode, message: `Sign not found for: ${barcode}` });
      skipped++;
      autoAddState.totalEditSkipped++;
      continue;
    }
    editLink.click();
    await sleep(config.delayMs);

    const priceField = await waitForElement(config.tcoPriceFieldXPath, config.timeoutMs);
    if (!priceField) {
      sendToExtension({ type: "AUTO_ADD_ERROR", barcode, message: `Price field not found for: ${barcode}` });
      skipped++;
      autoAddState.totalEditSkipped++;
      await goBackToBatchList(config);
      continue;
    }
    setInputValue(priceField, "");
    setInputValue(priceField, prices[barcode]);
    await sleep(config.delayMs);

    const saveBtn = await waitForElementClickable(config.tcoSaveButtonXPath, config.timeoutMs);
    if (!saveBtn) {
      sendToExtension({ type: "AUTO_ADD_ERROR", barcode, message: `Save button not found for: ${barcode}` });
      skipped++;
      autoAddState.totalEditSkipped++;
      await goBackToBatchList(config);
      continue;
    }
    saveBtn.click();
    console.log("[BarcodeLists] saved TCO price for:", barcode, "=", prices[barcode]);
    await sleep(config.delayMs);

    await goBackToBatchList(config);

    edited++;
    autoAddState.totalEdited++;
  }

  return { edited, skipped };
}

async function runAutoAddLoop(barcodes, config, batchName, batchIndex, batchCount) {
  let added = 0;
  let skipped = 0;

  for (let i = 0; i < barcodes.length; i++) {
    if (autoAddState.stopped) break;
    const barcode = barcodes[i];

    sendToExtension({
      type: "AUTO_ADD_PROGRESS",
      index: i + 1,
      total: barcodes.length,
      barcode,
      batchName,
      batchIndex,
      batchCount
    });

    const inputEl = getByXPath(config.searchInputXPath);
    if (!inputEl) {
      sendToExtension({ type: "AUTO_ADD_ERROR", barcode, message: `Search box not found: ${barcode}` });
      skipped++;
      continue;
    }
    setInputValue(inputEl, barcode);
    await sleep(config.delayMs);

    const searchBtn = getByXPath(config.searchButtonXPath);
    if (!searchBtn) {
      sendToExtension({ type: "AUTO_ADD_ERROR", barcode, message: `Search button not found: ${barcode}` });
      skipped++;
      continue;
    }
    searchBtn.click();
    await sleep(config.delayMs);

    const checkboxEl = await waitForElement(config.checkboxXPath, config.timeoutMs);
    if (!checkboxEl) {
      sendToExtension({ type: "AUTO_ADD_ERROR", barcode, message: `Result not found for: ${barcode}` });
      skipped++;
      continue;
    }
    checkboxEl.click();
    await sleep(config.delayMs);

    const addBtn = getByXPath(config.addButtonXPath);
    if (!addBtn) {
      sendToExtension({ type: "AUTO_ADD_ERROR", barcode, message: `Add button not found: ${barcode}` });
      skipped++;
      continue;
    }
    addBtn.click();

    added++;

    if (i < barcodes.length - 1 && !autoAddState.stopped) {
      await sleep(config.delayMs);
    }
  }

  autoAddState.curAdded = added;
  autoAddState.curSkipped = skipped;
  autoAddState.totalAdded += added;
  autoAddState.totalSkipped += skipped;
}

async function searchBarcode(barcode, config, listName) {
  const inputEl = getByXPath(config.searchInputXPath);
  if (!inputEl) {
    sendToExtension({ type: "SEARCH_BARCODE_ERROR", barcode, message: "Search box not found" });
    return;
  }
  setInputValue(inputEl, "");
  setInputValue(inputEl, barcode);

  const searchBtn = getByXPath(config.searchButtonXPath);
  if (!searchBtn) {
    sendToExtension({ type: "SEARCH_BARCODE_ERROR", barcode, message: "Search button not found" });
    return;
  }
  searchBtn.click();

  sendToExtension({ type: "SEARCH_BARCODE_DONE", barcode, listName });
}

function stopAutoAdd() {
  if (autoAddState) {
    autoAddState.stopped = true;
    clearTcoResume();
    return;
  }
  getTcoResume().then((data) => {
    if (data) {
      clearTcoResume();
      sendToExtension({ type: "AUTO_ADD_STOPPED" });
    }
  });
}

(async function resumeTcoIfPending() {
  const data = await getTcoResume();
  if (!data || autoAddState) return;
  clearTcoResume();
  console.log("[BarcodeLists] resuming TCO automation after refresh");
  runTcoBatches(data.batches, data.config, data);
})();

function showOverlay(message) {
  const div = document.createElement("div");
  div.style.position = "fixed";
  div.style.top = "20px";
  div.style.right = "20px";
  div.style.backgroundColor = "#4CAF50";
  div.style.color = "white";
  div.style.padding = "16px";
  div.style.borderRadius = "8px";
  div.style.zIndex = "999999";
  div.style.fontFamily = "sans-serif";
  div.style.boxShadow = "0 4px 6px rgba(0,0,0,0.1)";
  div.style.cursor = "pointer";
  div.style.transition = "opacity 0.3s";
  
  div.innerHTML = `
    <div style="font-weight: bold; margin-bottom: 4px;">Barcode Lists</div>
    <div>${message}</div>
    <div style="font-size: 12px; margin-top: 8px; opacity: 0.8;">Click to dismiss</div>
  `;
  
  div.onclick = () => {
    div.style.opacity = "0";
    setTimeout(() => div.remove(), 300);
  };
  
  document.body.appendChild(div);
  
  setTimeout(() => {
    div.style.opacity = "0";
    setTimeout(() => div.remove(), 300);
  }, 10000);
}
