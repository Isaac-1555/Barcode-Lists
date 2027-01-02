# Barcode Lists

A Chrome Extension (Manifest V3) for retail and store employees to store, organize, and manage barcode/UPC lists. Runs in Chrome's **Side Panel** for quick access without leaving the current tab. Supports cloud sync, Excel barcode import, and fully offline operation.

## Features

### Barcode Management
- Add barcodes manually with numeric validation and duplicate detection
- Delete individual barcodes
- Search any barcode on your ordering site with one click; searched codes turn purple until the list markers are cleared
- Toast notifications for user feedback ("Copied", "Duplicate", etc.)

### Auto-Add Barcodes
- One-click automation that enters every barcode in the active list into an external site, one by one
- Configurable XPath selectors (search box, search button, result checkbox, add button) in Settings
- Runs on the currently active browser tab via the content script
- 1.5-second delay after each automation step (typing, searching, checking, adding) so the page fully loads before the next step
- Adjustable delay between barcodes and result-wait timeout
- Live progress readout (`3/50: 012345678901`) and a stop button that halts mid-loop
- Stops and reports the barcode if any element can't be found
- UPCs with 5 digits or fewer are never sent to the site: they are skipped and listed in a "Skipped UPCs" dialog when the run ends
- Every skipped UPC gets a search button so it can be looked up and added by hand

### TCO Automation (Yellow Button)
- When the active list (or selected lists) contain barcodes with "TCO Price" or "Ticket Size" comments, the blue sparkles button is replaced by a yellow broom-sparkles button
- Creates the batch, names it after the list, then adds every barcode as a sign
- **Legacy sheets (no `TICKET SIZE` column):** applies the "12up Managers' Special" template to all signs, then edits each sign: searches the barcode, opens the sign edit sheet, replaces the price field value with the TCO price from the barcode comment, saves, and returns to the batch list
- **`TICKET SIZE` sheets:** applies one template per UPC instead. Each UPC is searched, selected, change template is clicked, the card mapped from its `TICKET SIZE` value (e.g. `9`, `r9`, `i9`, `12`) is clicked directly, the apply button is clicked. A second pass then searches each UPC again, opens the sign edit, sets the sale price field(s) mapped from its size, and saves (`r1` / `r4` / `r9` also fill the per-pound field with the price ÷ 2.20462, 2 decimals)
- Ticket sizes are stored as a second comment line (`Ticket Size: r9`), survive reload/sync, and show as a `Ticket r9` badge in the review modal
- Unknown sizes and rows with a blank size never abort the run: they are reported and skipped
- Every TCO XPath, the per-UPC apply button, the size → template map, and the size → sale price field map is configurable in Settings, ordered and labelled by the click each one performs

### Sign Forms (Blue Button)
- Every barcode row has a form icon; open it to save a sign form for that UPC
- Pick a format: **Normal (N)** for sizes `12`, `1`, `4`, `9`, `i9`, or **Random Weight (R)** for `r1`, `r4`, `r9`; the ticket-size dropdown then shows only that group
- N fields: Sale Price, Desc 1-3, Bullet 1-3. R fields: Sale/Kg, Sale/lb(or)g, Desc 1-3, Bullet 1-3
- Empty form fields are skipped. Saving with every field empty saves a template-only form: blue applies its ticket-size template card and skips the sign-edit/text-fill pass for that UPC
- For R, filling only one price auto-fills the other with the 2.20462 Kg/lb conversion (2 decimals); filling both keeps the exact values
- The blue button adds every UPC as before, then opens the created batch and, for each form UPC, applies its form template card and fills the non-empty fields
- Clear Form deletes the saved form locally and from the cloud
- The form template card map ships with a default XPath for all eight ticket sizes and is editable in Settings; a missing template skips that UPC
- Forms sync to the cloud in the `barcode_forms` table and survive list moves/restores
- Yellow TCO automation and the uploaded New/Reduce-price and Ticket Size flows are unchanged

### Category Organization
- Create, rename, and delete categories (e.g., "Dairy", "Produce")
- Click the list name to rename it; each sidebar row has its own trash icon
- Drag-and-drop category reordering via HTML5 drag events
- Sidebar navigation with active category highlighting
- Red exclamation button toggles the active list's important flag (bright red when on, dim red when off)

### Barcode Comments
- Add a short note to any barcode (max 250 characters)
- Comments display below each barcode in the list
- Click the comment icon to add or edit a comment
- Comments sync to the cloud with barcode data

### UPC Scrape (Green Note Button)
- Click the green note button next to the upload icon to copy UPCs off the active tab's page
- Reads `SignView-row-0-upc`, `SignView-row-1-upc`, ... incrementing until a row is missing or blank, then stops
- Numbers only; full value kept (no check-digit strip); duplicates and values already in the list are skipped
- Follows pagination automatically: after each page it clicks `SignView-page-link-right` and keeps going until that link is disabled; there is no UPC or page cap
- Page-N rows keep counting up (`SignView-row-20-upc` onward), so progress is detected by waiting for the next expected row index to appear
- Purple eraser button clears the purple "searched" markers for the open list only

### Excel Import
- Upload `.xlsx`/`.xls` files; the extension finds the column headed "UPC", strips all spaces and non-numeric characters, and extracts the barcode numbers
- **Review Modal** -- after extraction, a review modal displays all found barcodes with checkboxes, duplicate detection ("Already in list" / "Exists" badges), select/deselect all, and a toggle to remove the check digit (last digit)

### Cloud Sync
- Bidirectional sync via Supabase (PostgreSQL)
- Works fully offline with local Chrome storage
- Sync status indicator: green (connected), red (offline), yellow/pulsing (syncing)

### Store-Based Authentication
- Each store (e.g., "FMC07") gets its own account
- New stores are auto-created on first login
- Password hashed with a DJB2-style hash before storage

### UI
- Fully dark-themed interface
- Responsive flexbox layout with sidebar + main content area
- Loading overlays during file processing
- Modals for settings, review, and confirmations
- Black-and-green icon set (16/32/48/128 px; source `store-assets/logo.svg`)

### Training Video & SOP
- Built-in animated walkthrough (`training.html`) with burned-in subtitles, 10 chapters / 69 steps and a clickable chapter/step list
- Opens in a new tab from the login screen ("Watch training video") or Settings ("Training video"); exports a `.webm` recording
- "Download SOP (PDF)" button on the training page serves the bundled SOP v1.2 (also in the repo root)

## Architecture

The project is a zero-build-step Chrome Extension using vanilla JavaScript, HTML, and CSS. No bundler, framework, or package manager is required.

```
Barcode_saver/
├── manifest.json        # Chrome Extension manifest (v3)
├── background.js        # Service worker -- enables side panel on icon click
├── content.js           # Page automation -- overlay + auto-add barcode engine
├── tco-utils.js         # TCO comment/ticket-size helpers
├── form-utils.js        # Sign-form groups, validation and Kg/lb conversion
├── popup.html           # Main UI (rendered in Chrome side panel)
├── popup.js             # Core application logic (state, rendering, UI events)
├── popup.css            # Dark theme styling, animations, layout
├── training.html        # Training video page (opens in a new tab)
├── training.css         # Training player + chapter rail styling
├── training.js          # Canvas walkthrough engine, 69-step script, subtitles, .webm export
├── Barcode_Lists_SOP_v1.2.pdf  # Detailed SOP bundled for the training page download
├── sop/                 # SOP source HTML (print-to-PDF)
├── icon16/32/48/128.png # Black/green icons (SVG source: store-assets/logo.svg)
├── supabase.js          # Supabase backend: auth, sync, CRUD via REST API
├── xlsx.full.min.js     # Vendored SheetJS library for Excel parsing
├── privacy_policy.md    # Privacy policy for Chrome Web Store
├── justifications.md    # Chrome Web Store permission justifications
└── README.md
```

### Module Responsibilities

| File | Role |
|---|---|
| `background.js` | Service worker. Sets `chrome.sidePanel` to open when the extension icon is clicked. |
| `popup.js` | Application core. Manages in-memory state, DOM rendering, category/barcode CRUD, file uploads, drag-and-drop, review modal, settings, and auto-add control. |
| `content.js` | Page automation. Overlay notifications and the auto-add engine (blue sparkles: batch + signs, yellow broom: TCO prices) that enters barcodes into the active tab via configurable XPath selectors. |
| `supabase.js` | Data layer. Handles store authentication (`login`/`logout`/`getSession`), connectivity checks (`isOnline`), and bidirectional sync (`syncFromRemote`/`syncToRemote`) via raw `fetch()` calls to Supabase REST. |
| `popup.html` | Single-page UI structure: login screen, main app (sidebar + content), toast element, loading overlay, review modal, settings modal. |
| `popup.css` | Complete dark theme with flexbox layout, modal system, toast notifications, loading spinner, sync status indicator, and styled form controls. |

## Tech Stack

| Technology | Purpose |
|---|---|
| Chrome Extension Manifest V3 | Platform (side panel extension with service worker) |
| Vanilla JavaScript (ES6+) | Application logic (async/await, Promises, template literals) |
| HTML5 / CSS3 | UI markup and dark-themed styling |
| Supabase (REST API) | Cloud database for authentication and data sync |
| SheetJS (xlsx.js) | Client-side Excel file parsing |
| Chrome APIs | `chrome.storage.local`, `chrome.storage.session`, `chrome.sidePanel`, `chrome.tabs`, `chrome.runtime` |
## Data Model

### Local State (Chrome Storage)

Stored under `"barcodeData"` in `chrome.storage.local`:

```json
{
  "categoryOrder": ["Default", "Dairy", "Produce"],
  "categories": {
    "Default": [{"barcode": "012345678901", "comment": "Check price"}, {"barcode": "098765432109", "comment": ""}],
    "Dairy": [{"barcode": "111222333444", "comment": "On sale"}],
    "Produce": []
  },
  "active": "Default"
}
```

### Supabase Tables

**`stores`**

| Column | Type | Description |
|---|---|---|
| `id` | PK | Auto-generated store ID |
| `store_number` | string (unique) | Store identifier (e.g., "FMC07") |
| `password_hash` | string | DJB2 base36 hash of the password |
| `updated_at` | timestamp | Last sync timestamp |

**`barcodes`**

| Column | Type | Description |
|---|---|---|
| `id` | PK | Auto-generated row ID |
| `store_id` | FK -> stores.id | Owning store |
| `category_name` | string | Category this barcode belongs to |
| `barcode_value` | string | The barcode number (numeric string) |
| `created_at` | timestamp | Creation time (used for ordering) |

**`barcode_comments`**

| Column | Type | Description |
|---|---|---|
| `id` | PK | Auto-generated row ID |
| `store_id` | FK -> stores.id | Owning store |
| `barcode_value` | string | The barcode this comment belongs to |
| `comment` | string | The comment text (max 250 chars) |
| `updated_at` | timestamp | Last update time |

**`barcode_forms`**

| Column | Type | Description |
|---|---|---|
| `id` | PK | Auto-generated row ID |
| `store_id` | FK -> stores.id | Owning store |
| `barcode_value` | string | The barcode this form belongs to |
| `format` | string | `N` or `R` |
| `ticket_size` | string | Selected size (`12`, `1`, `4`, `9`, `i9`, `r1`, `r4`, `r9`) |
| `fields` | JSONB | Price, description and bullet values |
| `updated_at` | timestamp | Last update time |

> Apply `supabase/migrations/20261130000001_create_barcode_forms.sql` before using forms across devices.

### Sync Strategy

Sync is incremental: normal edits use per-row CRUD helpers, `syncToRemote` diffs local vs remote barcodes and only inserts missing rows/deletes stale ones, and `syncCategoryOrder` only updates changed category-order rows. Background polling runs once per minute via the Chrome alarm and fetches the barcode count + latest timestamp in a single indexed request.

## Permissions

| Permission | Justification |
|---|---|
| `storage` | Persist barcodes, categories, session, and API key locally |
| `sidePanel` | Render the extension UI in Chrome's side panel |
| `host_permissions: https://*.supabase.co/*` | Cloud sync and authentication via Supabase REST API |

## Installation

1. Clone or download this repository:
   ```bash
   git clone https://github.com/Isaac-1555/Barcode-Lists.git
   ```
2. Open Chrome and navigate to `chrome://extensions/`
3. Enable **Developer mode** (toggle in the top-right corner)
4. Click **Load unpacked** and select the project folder
5. The extension icon will appear in the Chrome toolbar

There is no build step. The extension loads directly from source.

## Usage

### Getting Started
1. Click the extension icon in the Chrome toolbar to open the side panel
2. Enter a store number (e.g., "FMC07") and a password
3. New stores are created automatically on first login
4. Data syncs to the cloud when online; works fully offline otherwise

### Managing Categories
- Click the **+** button in the sidebar to create a new category
- Click the list name in the header field to rename it; each sidebar row has its own trash icon (deleted lists go to the Trash bin in the sidebar header, with restore)
- Drag and drop categories in the sidebar to reorder them
- Tick the checkbox on a row to include that list in a multi-list blue/yellow run
- The red exclamation button marks the open list important (red glow); the purple eraser clears searched markers

### Managing Barcodes
- Type a barcode number in the input field and press **Enter** (multi-line paste adds several at once)
- Only numeric values are accepted; duplicates are rejected with a notification
- Row icons, in order: comment, sign form, search on site, delete
- Searched codes turn purple (per list); the purple eraser clears them for the open list
- Click the delete icon to remove a barcode (Ctrl+Z on Windows/Linux, ⌘+Z on macOS, undoes the last delete when not typing in a field)
- Click the comment icon to add or edit a note on any barcode; `TCO Price:` and `Ticket Size:` lines drive the yellow flow

### Training video & SOP
- Open **login screen → Watch training video**, or **Settings → Training video**; it opens `training.html` in a new tab
- ~7-minute animated walkthrough with burned-in subtitles, 10 chapters / 69 steps, clickable step navigation, speed control and `.webm` export
- The page's green **Download SOP (PDF)** button fetches the bundled `Barcode_Lists_SOP_v1.2.pdf`
- A ready-made recording lives at `training/Barcode-Lists-Training-v7.24.mp4` (1280×720, 7:02, subtitles burned in) for team meetings; regenerate it any time with the page's export button (`.webm`) and `ffmpeg -c:v libx264 -pix_fmt yuv420p`

### Importing from Excel
1. Click the upload button and select an `.xlsx` or `.xls` file
2. The extension finds the column headed "UPC" and strips all spaces and non-numeric characters
3. A review modal shows all extracted barcodes with duplicate detection
4. Select the barcodes you want (optionally removing the check digit) and click **Add Selected**

### Settings
- Open the settings modal (gear icon in the sidebar header) to configure **Auto-Add XPaths** for automating entry into an external site

### Auto-Adding Barcodes
1. Open the external site in a browser tab (the side panel must be on the same window)
2. In Settings, verify the four XPath selectors: search box, search button, result checkbox, add button
3. Click the **blue sparkles / yellow broom button** in the button row to start; it toggles to **stop** while running
4. For each barcode the extension types it, searches, checks the result, and clicks add before moving to the next
5. UPCs with 5 digits or fewer are skipped (never searched on the site) and listed in a closable **Skipped UPCs** dialog when the run ends, with a search button per UPC so it can be added by hand

## Changelog

### 7.25
- Added `barcodes` indexes for store + timestamp polling and unique store/category/barcode lookups; removed four redundant indexes (`20270101000001_add_barcode_indexes_drop_redundant.sql`)
- Background poller now uses the Chrome alarm once per minute and combines count + latest timestamp into one indexed request; 10-second `setInterval` loop removed
- Remote sync is incremental: `syncToRemote` diffs existing rows and only inserts/deletes differences; `syncCategoryOrder` only writes changed order rows
- Docs updated for the incremental sync strategy

### 7.24
- New black-and-green logo and icons at 16/32/48/128 px (vector source: `store-assets/logo.svg`)
- New built-in **Training video** page (`training.html` / `training.css` / `training.js`): a ~7-minute animated walkthrough with burned-in subtitles, 10 chapters and 69 steps, clickable chapter/step navigation, seek bar with chapter ticks, playback speed, CC toggle, keyboard shortcuts, and a one-click `.webm` export (`canvas.captureStream` + `MediaRecorder`)
- Training page opens in a new tab from the login screen ("Watch training video") or Settings ("Training video"); no new permissions (`chrome.tabs.create` needs none)
- **SOP v1.2** (`Barcode_Lists_SOP_v1.2.pdf`) rewritten for the current UI and bundled in the package; the training page has a prominent Download SOP button
- Docs: README, AGENTS.md and Chrome Web Store description updated; stale "copy barcode" claim removed (no clipboard feature exists)

### 7.23
- Saving a sign form with only a format/ticket size selected now persists as a template-only form, no text boxes required
- Template-only forms show the filled form icon, sync to the cloud, and apply their ticket-size template during blue runs without opening the sign edit or counting as a form skip
- Blue XPath validation only requires edit/save/back and form field XPaths when at least one form has text values
- Clear Form still deletes the form locally and remotely

### 7.22
- Form ticket-size card XPaths now ship pre-mapped for all eight sizes (`12`, `1`, `4`, `9`, `i9`, `r1`, `r4`, `r9`), so the blue button can apply form templates without filling in Settings first
- Saved form template maps merge with the new defaults: empty entries no longer shadow them, custom paths still win
- Settings step 8 is pre-filled with the paths; any size left without a path still blocks or skips that UPC

### 7.21
- Every barcode row has a form icon; save a Normal (`12`, `1`, `4`, `9`, `i9`) or Random Weight (`r1`, `r4`, `r9`) sign form per UPC
- Forms hold a sale price, up to three descriptions and three bullets; for Random Weight, entering one price fills the other with the 2.20462 Kg/lb conversion
- The blue run applies each UPC's form template card, then fills only the non-empty fields and saves
- Empty form fields are skipped, an all-empty form is ignored, and forms sync to the cloud in the `barcode_forms` table

### 7.20
- Green scrape button now adds every UPC across the batch; the 2000-UPC and 100-page caps are gone
- Rename button removed; clicking the list name still edits it
- Upload, green scrape, blue/yellow automation, clear, and important buttons moved into one button row below the barcode input
- Delete-list button moved from the header to a trash icon on each sidebar row
- New purple eraser button clears purple search markers for the open list only
- New red exclamation button toggles the active list's important flag (bright red when on, dim red when off)
- Purple markers are stored per list locally; legacy and remote markers migrate to every list that contains the barcode

### 7.19
- Ticket-size runs no longer reload the batch page: the reload is now only used for legacy batch-template runs, which removes the flaky resume step
- When a resume does happen, the run waits for the batch page (search box) before starting the template and price passes
- Every per-UPC step now waits for its element and retries once before skipping, instead of failing instantly on a slow page
- Summary reports template skips and price skips separately, and shows a reason when nothing was applied
- Uncaught automation errors are reported to the side panel instead of silently ending the run

### 7.18
- Ticket-size lists now run a second per-UPC pass that sets the sale price in the sign edit view
- Sale price fields vary by size: `1`/`4`/`9` → `#7079`, `12`/`i9` → `#7054`, `r1`/`r4`/`r9` → `#7098` plus `#7099`
- The second field on `r` sizes receives the price converted from $/kg to $/lb (÷ 2.20462, 2 decimals)
- UPCs with a blank ticket size still get no template and no price
- Settings gains the editable size → sale price field map (`regular | per-pound`)

### 7.17
- Ticket-size template cards moved to the new `div/div[1]` paths and are now clicked directly instead of via their `ppr-card-component` ancestor
- Ticket-size batches click the per-UPC apply button (`cui-button[2]`) after picking the size card; legacy lists keep the modal-footer apply path
- Stored size → card maps migrate from the old `div[2]` paths automatically; custom paths are preserved
- Settings modal rebuilt as numbered, labelled steps grouped per automation (blue auto-add, batch setup, TCO shared, legacy, ticket size) so each XPath maps to the click it performs

### 7.16
- TCO request sheets may add a `TICKET SIZE` column; each UPC gets the template card mapped from its size instead of one template for the whole batch
- Sizes are stored as a second comment line (`Ticket Size: r9`) so they survive reload and sync; review modal shows a `Ticket r9` badge
- TCO sheets with a `TICKET SIZE` column skip the per-sign price pass; legacy sheets keep the existing select-all + price flow unchanged
- Unknown or blank sizes are reported and skipped without aborting the run
- Settings gains the size → card XPath map and the single-sign select XPath
- Excel import no longer strips the last digit by default; only 12-digit UPCs have the check digit removed automatically

### 7.15
- UPCs with 5 digits or fewer are skipped instead of being searched and added on the site
- Skipped UPCs are reported in a closable "Skipped UPCs" dialog when the run ends, with a search button per UPC so it can be added manually
- Applies to both the blue auto-add batch and the yellow TCO batch; skipped codes stay in the extension list

### 7.14
- Scrape button now follows pagination: clicks `SignView-page-link-right` until the link is disabled, recording every page
- Waits for the next page's rows by polling the next expected row index (`SignView-row-20-upc`, ...), so pages with identical content still advance correctly
- Row IDs continue across pages; results are deduped across the whole run
- Caps raised to 2000 UPCs / 100 pages; progress shows the current page and running count
- Stale-timeout guard reports "Page N did not load" instead of silently recording a partial list

### 7.13
- Sidebar action buttons (sync, settings, trash, logout, add list) now sit in a row below the store name instead of beside it
- Settings icon is now a gear
- Ctrl+Z / ⌘+Z undoes the last barcode delete, restoring it to its original position and comment (up to 50 steps, in-memory per session)

### 7.12
- New green note button scrapes consecutive UPC values from the active tab (`SignView-row-N-upc`) into the open list, stopping at the first missing or blank row
- Scraped UPCs are digits-only, deduped against the list, and keep the full value (no check-digit strip)
- Settings gear moved to the sidebar header to make room for the scrape button
- Sidebar action icons resized to 24px so the extra header button fits without clipping

### 7.11
- Previous release

## Privacy

- Barcode data is stored locally in Chrome storage and optionally synced to Supabase
- No personal user data is collected
- See [privacy_policy.md](privacy_policy.md) for the full privacy policy

## License

See the repository for license information.
