# AGENTS.md

This file provides guidance to WARP (warp.dev) when working with code in this repository.

## Overview

This is a Chrome Extension (Manifest V3) that runs in the side panel for managing barcode lists. It uses vanilla JavaScript with no build step—load directly from source into Chrome.

## Loading the Extension

1. Open `chrome://extensions/`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked** and select the project folder
4. Click the extension icon to open the side panel

No build, no bundler, no package manager.

## Key Files

| File | Role |
|------|------|
| `background.js` | Service worker that opens side panel on icon click |
| `popup.js` | Application core: state management, DOM rendering, events |
| `supabase.js` | Backend: auth, sync, CRUD via Supabase REST API |
| `training.html` / `training.css` / `training.js` | Standalone training video page: canvas walkthrough with subtitles, chapter/step navigation, `.webm` export. No `chrome.*` calls inside. |
| `sop/Barcode_Lists_SOP.html` | SOP v1.2 source; print to PDF → `Barcode_Lists_SOP_v1.2.pdf` (bundled, downloaded from the training page) |

## Architecture

**State Flow**: `popup.js` manages an in-memory `state` object (categoryOrder, categories, comments, active). All changes save to `chrome.storage.local` immediately, then sync to Supabase if online.

**Sync Strategy**: Incremental. Normal edits use per-row CRUD helpers. `syncToRemote()` diffs local barcodes against remote rows and only inserts missing rows/deletes stale rows; `syncCategoryOrder()` only inserts/deletes/updates changed order rows. Never delete-all-then-reinsert. Background polling (`background.js`) runs once per minute from the Chrome alarm and makes one combined request (`getBarcodePollInfo`) for count + latest timestamp.

**Important Lists (Red Glow)**: Categories can be marked as "important" via the `important_categories` Supabase table. When the companion app sends a list marked as important, it inserts a row into `important_categories(store_id, category_name)` alongside writing barcodes to the `barcodes` table. The extension fetches these during `syncFromRemote()` via `syncImportantCategories()` and stores them in `state.importantCategories`. Important categories display a permanent red pulsing glow until the category is deleted. The red exclamation button in the main toolbar toggles the active list important (`toggleActiveListImportant()` → `markCategoryImportant()` / `unmarkCategoryImportant()`); it is bright red when on and dim red when off.

**Auth**: Store-based auth (not user-based). Each store (e.g., "FMC07") is a separate account. Passwords are hashed with a DJB2-style hash (`simpleHash()` in supabase.js) before storage/transmission.

**Data Model**:
- Categories stored as `{ categoryName: [barcode1, barcode2, ...] }`
- Comments stored separately as `{ barcodeValue: commentText }` (max 250 chars)
- Sign forms stored as `{ barcodeValue: { format, ticketSize, price/priceKg/priceLb, desc1-3, bullet1-3 } }`; local `barcodeData.forms` plus the remote `barcode_forms` table
- Purple "searched" markers stored per list as `{ categoryName: { barcodeValue: true } }`; legacy flat maps and the remote store-wide `copied_barcodes` table are expanded to every list that contains the code. Explicit clears are remembered in `state.clearedInserted` so a store-wide remote flag cannot re-purple a cleared list until the barcode is searched again.
- Local state key: `"barcodeData"` in `chrome.storage.local`
- Session stored in `chrome.storage.session` (auto-clears on browser close)

## Common Tasks

**Adding a barcode**: Call `addBarcode(value)` — validates numeric only, rejects duplicates with toast notification.

**Deleting a barcode**: Call `removeBarcode(value)` — pushes `{ category, value, index }` onto the in-memory `undoStack` (max 50). Ctrl+Z / ⌘+Z calls `undoLastDelete()`, which re-inserts at the original index and re-adds remotely. Undo stack is not persisted; comments survive deletes, so undo restores them automatically.

**Adding a category**: Call `createCategory(name)` — auto-sets as active category. Each sidebar row has its own trash icon; deleting no longer uses a main-header button.

**Clearing purple markers**: The purple eraser button calls `clearActiveListMarkers()` — deletes `state.insertedBarcodes[state.active]`, re-renders, and removes the store-wide remote copied flag for any code no longer marked in another list.

**Toggling important**: The red exclamation button calls `toggleActiveListImportant()` for the active list and syncs the flag to `important_categories`.

**Syncing changes**: Call `saveAndSync()` after any state mutation — saves locally first, then pushes to Supabase if online.

**Skipping short UPCs**: Batch runs (blue auto-add and yellow TCO) never send UPCs with 5 or fewer digits to the site. `prepareRunBatches()` in popup.js splits them out into `skippedShortCodes`; when the run ends, `showSkippedCodesIfAny()` opens a closable dialog listing each skipped UPC with a search button that calls `searchBarcodeInSite()`. Skipped codes stay in the extension list.

**Importing Excel files**: `processExcelFile()` in popup.js finds the column headed "UPC" (searching the first 10 rows of each sheet), strips all non-numeric characters from each cell below it, and dedupes. It also reads `TCO Price` and (when present) `TICKET SIZE` columns per row. Extracted barcodes are grouped under a category named after the file (extension stripped). On add, 12-digit UPCs lose their check digit automatically; the "Remove last digit (check digit)" toggle is off by default and strips the final digit of any barcode when checked.

**TCO modes**: A list is a TCO list when any barcode comment has a `TCO Price:` or `Ticket Size:` line (`TCOUtils.readCommentMeta()`). Comments are parsed line by line (`tco-utils.js`) so both labels coexist; `setBarcodeMeta()` merges a patch without dropping unrelated text. `startTcoBatchAdd()` sends `prices` and `ticketSizes` per UPC. If a batch has ticket sizes, `content.js` runs two passes. `runTicketSizeTemplateLoop()` — per UPC: search → select row → change template → click the mapped `div[1]` card element directly → click `tcoTicketSizeApplyXPath` (sign-edit `cui-button[2]`, fallback modal apply). Then `runTicketSizePriceLoop()` — per UPC: search → edit sign (`tcoEditSignXPath`) → fill the size's sale price field(s) from `tcoTicketSizePriceFields` → save → back to batch. Price fields: `1`/`4`/`9` → `#7079`, `12`/`i9` → `#7054`, `r1`/`r4`/`r9` → `#7098` and `#7099`; the second `r` field receives the price converted with `TCOUtils.convertKgToLb()` (÷ 2.20462, `toFixed(2)`). Blank ticket sizes get neither template nor price. Ticket-size batches open the batch breadcrumb and go straight into the passes — no `location.reload()` and no resume; only the legacy batch-template path still reloads (that resumed run waits for the batch page first). Every per-UPC step waits for its element and retries once before skipping, and `AUTO_TCO_DONE` reports template skips and price skips separately with a reason when nothing was applied. Legacy batches keep `applyTcoTemplate()` + `runTcoEditLoop()` unchanged. Stored `tcoTicketSizeTemplates` entries still matching `TCOUtils.LEGACY_TICKET_SIZE_TEMPLATES` migrate to the new `div[1]` defaults on load; custom paths survive. Settings lists every XPath as a numbered step under its automation so debug order is visible.

**Sign forms (blue button)**: Each barcode row has a form icon that opens `#formModal`. Forms are either `N` (sizes `12,1,4,9,i9`; Sale Price + Desc/Bullet 1-3) or `R` (`r1,r4,r9`; Sale/Kg + Sale/lb(or)g + Desc/Bullet 1-3). `form-utils.js` normalizes them; for `R`, leaving one price empty fills the other with `KG_TO_LB = 2.20462` (`toFixed(2)`). Empty fields are skipped at runtime; saving with no field values stores a template-only form. Template-only forms show the filled icon, sync, and are attached to blue batches; `runFormFieldsLoop()` ignores them silently (no edit-sign pass, no form skip counted). `getMissingXpaths()` requires field/edit/save/back XPaths only when at least one form has text values (`FormUtils.hasFormFields()`); template paths are required for all saved forms. `Clear Form` deletes locally + remotely. The blue button adds every UPC as before, then opens the created batch and runs `runFormTemplateLoop()` (search → select row → change template → click `formTicketSizeTemplates[size]` card → apply) followed by `runFormFieldsLoop()` (search → edit sign → fill non-empty `formFieldXPaths[format]` fields → save → back). `AUTO_FORM_TEMPLATE_PROGRESS` / `AUTO_FORM_FIELDS_PROGRESS` report progress; `AUTO_ADD_DONE` adds `forms`, `formSkipped` and `reason`. The form template map ships with a default card XPath for every ticket size (`FormUtils.TICKET_SIZE_TEMPLATES`) and can still be overridden in Settings; blue refuses to launch a form UPC whose ticket size has no card XPath. Yellow/TCO flows and spreadsheet New/Reduce + Ticket Size imports are unchanged.

**Scraping UPCs from the active tab**: The green note button (`#scrapeUpcBtn`) sends `SCRAPE_UPC_ROWS` to `content.js`. `scrapeUpcRows()` walks `//*[@id="SignView-row-{i}-upc"]` from `i = 0`, stopping at the first missing element or blank value. It follows pagination in-place (SPA): after each page it clicks `//*[@id="SignView-page-link-right"]` (via `closestEnabled`) and waits for the next expected row index (`last + 1`) to appear — row IDs continue across pages, so identical content can't fake a page change. There is no row or page cap; it stops only when the right link is disabled/missing or a page fails to load. It replies with `SCRAPE_UPC_PROGRESS` per page and `SCRAPE_UPC_RESULT { upcs, rows, pages, aborted }`, and `addScrapedUpcs()` in popup.js merges digits-only UPCs into the active list with dedupe, then `saveAndSync()` + per-code `addBarcodeRemote()`. Tab is left on the last page.

**Training page (v7.24)**: `openTrainingVideo()` in popup.js calls `chrome.tabs.create({ url: chrome.runtime.getURL('training.html') })` from `#loginTrainingBtn` (login screen) and `#settingsTrainingBtn` (Settings footer); `tabs.create` needs no permission and opens a new tab in the same window. `training.js` is a deterministic timeline: `CHAPTERS[]` compiles to a flat `STEPS[]` (`start`, `d`). `stateAt(t)` rebuilds state from scratch every frame by running every earlier step's `apply(s)` (final state), gating the current step's `apply` on its `after` fraction, then running its `anim(s, p)` — so seeking/scrubbing is exact, and transient UI set only in `anim` (modals, typing, dropdowns) never leaks into later steps. Anything that must persist belongs in `apply`; anything persistent that a later step should not inherit must be reset in that later step's `apply` (e.g. `site.modal = null`, `site.edit = null`). The canvas mock draws lucide icons from SVG data URLs and the logo from an embedded SVG — never `file://` images, which taint the canvas and break export. Subtitles are drawn on the canvas (burned into exports). Camera `view` per step: `full` (1×), `panel` (1.6×, focused on the highlight), `site` (1.25×), `toolbar` (2.2×). Export records in real time with `canvas.captureStream(30)` + `MediaRecorder` (VP9 → `.webm`); `window.__training` exposes `seek/play/pause/exportVideo(from, to, download)` for automation and `?autoplay=0` disables autoplay. The SOP button is a plain `<a download href="Barcode_Lists_SOP_v1.2.pdf">`. The SOP source (`sop/Barcode_Lists_SOP.html`) is rendered with Playwright `page.pdf` (A4, footer template with `pageNumber`/`totalPages`). Extension pages must keep scripts external (MV3 CSP): `training.html` loads only `training.js`.

**Icons**: `store-assets/logo.svg` is the source of truth (black tile, green `#22c55e` barcode, `#4ade80` list device). Rasterize with headless Chrome at 1024 px, then ffmpeg Lanczos to 16/32/48/128 (`scale=${s}:${s}:flags=lanczos` — brace the variable in zsh, `$s:l` is a modifier). `manifest.json` lists all four sizes.

## Important Patterns

- All barcodes stored as string numeric values (e.g., `"012345678901"`)
- Comments limited to 250 characters
- `isOnlineMode` checked before every sync operation
- `showToast(msg)` for user feedback, `showLoadingOverlay(msg)` for async operations
- File uploads handled in `handleFileUpload()` — supports `.xlsx` and `.xls` only
- Excel parsing uses vendored SheetJS (`xlsx.full.min.js`)