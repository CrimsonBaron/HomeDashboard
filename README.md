<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/header-dark.webp" />
  <img src="docs/images/header-light.webp" alt="Hemma. Make Home Assistant feel like home. A native dashboard for your desktop, tablet and phone." />
</picture>

[![Version](https://img.shields.io/badge/version-3.0.0-E07A4E?style=flat-square&labelColor=2A2420)](custom_components/hemma/manifest.json)
[![Home Assistant](https://img.shields.io/badge/Home%20Assistant-2026.9%2B-E07A4E?style=flat-square&labelColor=2A2420&logo=homeassistant&logoColor=white)](https://www.home-assistant.io)
[![HACS](https://img.shields.io/badge/HACS-Custom%20Integration-E07A4E?style=flat-square&labelColor=2A2420)](hacs.json)

<a href="#features">Features</a>&emsp;<a href="#install-through-hacs">Install</a>&emsp;<a href="#migrating-from-upstream-hemma">Migration</a>&emsp;<a href="#editing-your-dashboard">Editing</a>&emsp;<a href="#backup-history-and-restoration">Backup</a>&emsp;<a href="#troubleshooting">Troubleshooting</a>&emsp;<a href="docs/UPSTREAM_DIFFERENCES.md">Upstream Differences</a>

</div>

<br/>

Hemma 3.0 is a **purely native Home Assistant dashboard integration** with a single authoritative configuration store, a flexible responsive grid, editable sections, dedicated three-button cover controls, native built-in and custom status badges, lazy-loaded camera management, and an integrated live editor — all inside a single `/hemma` panel with zero generated Lovelace dashboards.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-dark.webp" />
    <img src="docs/images/hero-light.webp" alt="The Living Room on an iPad and an iPhone, over a photo of the room." />
  </picture>
</p>

<a id="features"></a>
## Features

### Home, Focus & Overview
Home opens with a configurable hero header (greeting or custom title, weather, date, and clock) and live status badges. Choose **Focus** for a full-screen room backdrop with a bottom rail, or **Overview** for multi-section grid layouts — independently configurable for desktop and tablet.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/home-dark.webp" />
    <img src="docs/images/home-light.webp" alt="Home on a desktop in Focus and Overview layouts." />
  </picture>
</p>

### Glass, Minimal & Synchronized Appearance
Switch between **Glass** and **Minimal** looks with **Auto**, **Light**, or **Dark** themes. Every appearance setting in Dashboard Settings updates live in preview and persists natively:
- Accent colours (plus **Match Artwork**), sidebar colours, sidebar icon colours, and global icon tints.
- Room photographs (day & night variants uploaded directly in Settings), solid colours, and eight gradients including **Dynamic** (tracks the sun).
- Card surface backgrounds, card opacity/transparency (`0–100%`), border radius (`0–32 px`), typography (`Inter`, `Hanken Grotesk`, `System`, and `0.85×–1.25×` font scale), spacing (`Compact`, `Normal`, `Relaxed`), mobile appearance overrides, and **Performance Mode** (disables heavy `backdrop-filter` blurs on low-power wall tablets).

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/styles-dark.webp" />
    <img src="docs/images/styles-light.webp" alt="The same room in Glass and in Minimal." />
  </picture>
</p>

### Built-in & Custom Status Badges
- **Built-in badges:** Climate (with optional inline temp/humidity/AQI split and °C/°F unit setting), Lights (with full nested group expansion), People (single or multiple persons), Media (strictly room-scoped on room pages), Security (configured locks, doors, windows, alarms, and cameras), Energy (live power with daily cost fallback and configurable thresholds), and Covers (open/opening count).
  - Independent visibility toggles and ordering globally and per room — disabling any badge removes it immediately.
- **Custom status badges:** Render any Home Assistant entity alongside built-in badges with live state updates (no polling):
  - Supports numeric sensors (network speeds, energy kWh, power W, battery %, temperature, humidity), text sensors, binary sensors (localized by `device_class`), and unavailable/unknown states.
  - Custom name, Hemma or MDI icon, colour, unit override, decimal precision (`0–4`), ordering, room scoping, optional countdown `time_entity`, per-state overrides, conditional visibility (`always`, `when_available`, `when_state`, `when_not_state`, `when_above`, `when_below`), and configurable tap actions (`more-info`, `toggle`, `navigate`, `call-service`, or `none`).

### Dedicated Three-Button Cover Cards
Native control cards built specifically for `cover.*` entities and cover groups (`garage`, `gate`, `shutter`, `blind`, `curtain`, `window`, `awning`, `shade`, `door`, `damper`):
- Distinct, touch-friendly (`>= 44 px`) **Open**, **Stop**, and **Close** buttons wired directly to Home Assistant's `cover.open_cover`, `cover.stop_cover`, and `cover.close_cover` services.
- Respects each entity's `supported_features` bitmask and disables unsupported or unavailable controls automatically — physical state is never fabricated.
- Displays live `open`, `closed`, `opening`, `closing`, `unavailable`, and `current_position` percentage.
- Optional **position slider**, **tilt controls**, and **confirmation prompt before opening** security-sensitive covers (such as garage doors or yard gates).
- Four layout variants selectable independently of entity type: **Compact**, **Standard**, **Expanded**, and **Full-Width** (ideal for garage doors and gates on phones).

### Flexible Responsive Grid & Arbitrary Card Sizing
Cards are no longer locked to fixed Small/Large sizes:
- Configure independent grid density (`columns`, `row_height`, and `gap`) for **Mobile** (default `4` cols), **Tablet** (default `8` cols), and **Desktop** (default `12` cols).
- Assign any card arbitrary `col_span × row_span` dimensions (e.g., `1×1`, `2×1`, `2×2`, `3×2`, `4×1`, `4×2`, `6×3`, **Full Width**, or custom numeric spans) independently per breakpoint — e.g. 4 columns on desktop and full width on mobile.
- Small (`2×1`) and Large (`4×2`) remain available as quick presets.
- Dense placement prevents horizontal overflow, overlaps, and clipped controls across arbitrary viewport sizes and orientations while respecting mobile safe areas.

### Editable Sections & Custom Headings
- Rename, reorder, hide, or configure **every section** — including built-in sections (**Favourites**, **Cameras**, **Scenes**, **Now Playing**, **Rooms**) and **custom sections** — without modifying underlying Home Assistant areas, devices, or entities.
- Create custom sections (e.g., *"Entrance & Garage"*) mixing full-width cover cards, cameras, and sensor tiles in the same grid.
- Configure section descriptions, icons, heading visibility (hide headings completely), heading alignment (`left`, `center`, `right`), collapsible sections with default expanded/collapsed state (remembered per user), full-width layout, and section-specific grid density per breakpoint.

### Native Camera Management
- Control camera selection, ordering, hidden cameras, custom names, layout (`strip`, `grid`, `cards`), aspect ratio (`16:9`, `4:3`, `1:1`, `auto`), live vs. snapshot display mode, refresh interval, sub-stream preview mapping (`preview_from`), and doorbell alerts.
- Place individual camera cards inside any custom section and resize them to arbitrary spans or full mobile width.
- **Lazy loading & stream suspension:** `IntersectionObserver` and Page Visibility automatically pause snapshot timers and detach live streams when cameras scroll offscreen or the dashboard tab becomes inactive, capping concurrent live streams to keep mobile memory low.

### Popups, Now Playing, Screensavers & Standby
All native Hemma popups (lights, climate, fans, media, locks, covers, vacuums, cameras, plants with optional HA AI Task, energy, network, servers, batteries, updates), Now Playing, tablet Screensavers, and landscape phone Standby remain fully supported.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/popups-dark.webp" />
    <img src="docs/images/popups-light.webp" alt="Hemma device popups on mobile." />
  </picture>
</p>

---

<a id="install-through-hacs"></a>
## Install Through HACS

1. Open **HACS** (or **Settings > Marketplace** in Home Assistant 2026.11+).
2. Open the menu (**⋮**) → **Custom repositories**.
3. Add this repository URL with category **Integration**.
4. Download **Hemma** and restart Home Assistant.
5. Go to **Settings > Devices & services > Add integration > Hemma**.
6. Open **Home** (`/hemma`) in your sidebar.

**Requirements:**
- **Home Assistant 2026.9** or newer.
- **No third-party frontend cards required** — Hemma does not require `button-card`, `card-mod`, `layout-card`, or `kiosk-mode`.
- Optionally enable the Hemma HA-wide theme by adding `frontend: themes: !include_dir_merge_named themes` to `configuration.yaml` and toggling **Use Hemma theme everywhere** in Dashboard Settings.

---

<a id="migrating-from-upstream-hemma"></a>
## Migrating from Upstream Hemma (v2.x → v3.0)

Upgrading an existing Hemma installation is automatic, idempotent, and crash-safe:

1. Update the integration and restart Home Assistant.
2. On startup, Hemma detects your existing legacy stores (`.storage/hemma.native`, `.storage/hemma.home`, `.storage/hemma.native_history`) and any Hemma-managed desktop/mobile storage dashboards.
3. **Atomic pre-migration backup:** Before changing anything, Hemma writes a complete JSON backup of all legacy sources to `<config>/hemma_backups/pre-migration-v3-<timestamp>.json`.
4. **Lossless conversion to v3:** All rooms, tiles, positions, Small/Large sizes, favourites, built-in badge visibility/entities, custom status badges, camera settings, backgrounds, room photos, appearance settings, scenes, screensavers, and per-entity tap preferences are migrated into `.storage/hemma.config` (`version: 3`).
5. **Verified cleanup:** Only after `.storage/hemma.config` is atomically written and verified readable does Hemma remove obsolete Hemma-generated storage dashboards, obsolete legacy script resources, and the retired `/hemma-studio` sidebar entry.
6. **Safety guarantees:**
   - Unrelated Home Assistant dashboards (including all YAML dashboards), helpers, and frontend resources are **never** modified or deleted.
   - If Home Assistant restarts or fails mid-migration, the migration ledger (`.storage/hemma.migration`) resumes safely from the untouched backup on the next boot.

---

<a id="editing-your-dashboard"></a>
## Editing Your Dashboard

All configuration happens directly inside `/hemma` via four clear modes (admin-only; non-admin users can browse, control devices, and save personal preferences like collapsed sections):

1. **Edit View** (**`•••` → Edit View**):
   - Drag and drop cards within or across sections with visible grid guides.
   - Drag horizontal, vertical, or corner resize handles with grid snapping (or use keyboard Arrow / Shift+Arrow keys).
   - Switch between **Desktop**, **Tablet**, and **Mobile** breakpoints with live preview sizing to configure responsive overrides independently.
   - Add sections, add cards, undo/redo (`Ctrl/Cmd+Z` / `Ctrl/Cmd+Shift+Z`), see unsaved change counts, **Cancel** to discard changes cleanly, or **Save** atomically.
2. **Dashboard Settings** (**`•••` → Dashboard Settings**):
   - Configure **Appearance** (live preview + day/night room photo uploads), **Badges** (built-in + Custom Status Badge builder), **Cameras**, **Grid & Layout** density, **Rooms** (including HA area auto-discovery), **General** (header, weather, time, navigation, notifications, scenes, screensavers, AI task), and **History & Backup**.
3. **Card Settings** (click a card's settings button in Edit View):
   - Choose entity, card type (including 3-button Cover and Camera cards), name, icon, responsive spans per breakpoint, Full Width toggle, presets, tap action, and type-specific options (such as Cover layout variant, position slider, tilt controls, and confirm-before-open).
4. **Section Settings** (click a section's settings button in Edit View):
   - Rename section headings, add descriptions or icons, hide headings completely, change alignment, enable collapsible state, toggle full width, override grid columns per breakpoint, reorder, or delete custom sections.

Changes saved by one admin automatically broadcast to all other open Hemma clients over WebSocket (`hemma/config/subscribe`). Concurrent edits to unrelated sections merge automatically; conflicting edits to the same path surface an explicit conflict dialog so unrelated changes are never silently overwritten.

---

<a id="backup-history-and-restoration"></a>
## Backup, History and Restoration

- **Automatic Version History:** Every save records a snapshot in `.storage/hemma.history` (up to 40 unpinned snapshots plus unlimited pinned snapshots).
- **Restore, Rename & Pin:** Open **Dashboard Settings → History & Backup** to pin important milestones, rename versions, or restore any previous configuration (your current configuration is backed up automatically before restoring).
- **Export & Import JSON:** Download a portable JSON backup (`hemma_export: 3`) or import a saved JSON configuration directly from **History & Backup**.
- **Pre-Migration Backups:** Upgrades from Hemma 2.x are preserved on disk under `<config>/hemma_backups/pre-migration-v3-*.json`.

---

## Troubleshooting

- **Changes don't appear after upgrading:** Hard-refresh the browser (`Ctrl/Cmd+Shift+R`) or clear the Home Assistant Companion App frontend cache so the v3 `/hemma` module loads cleanly.
- **Migration backup or diagnostics:** Download Diagnostics from **Settings > Devices & services > Hemma > Download diagnostics** to inspect the v3 store summary, revision, and migration status (`hemma/migration/status`) with entity IDs automatically redacted.
- **Save conflict error:** If another admin edited the same setting concurrently, Hemma displays the conflicting paths rather than overwriting their change. Reload the latest version or force-save intentionally.
- **Custom badge shows `Unavailable`:** Check that the configured entity exists in Home Assistant and is not `unavailable`/`unknown`; you can also set its conditional visibility to **When available** to hide offline sensors automatically.
- **Cover button disabled:** Hemma inspects the cover entity's `supported_features` bitmask. If **Stop** or the **position slider** is disabled, the underlying Home Assistant integration does not advertise `STOP` (`8`) or `SET_POSITION` (`4`) support for that cover.
- **Camera stream pauses offscreen:** Expected behavior — `CameraStreamManager` suspends offscreen and background-tab streams to protect mobile battery and memory, resuming immediately when scrolled back into view.

## Known Limitations

- **Live Home Assistant runtime required for full end-to-end device control:** Automated tests verify all backend stores, migrations, WebSocket handlers, frontend modules, DOM rendering, and the 15-step workflow against realistic Home Assistant fixtures; live physical device round-trips depend on each user's Home Assistant hardware integrations.
- **Third-party Lovelace custom cards:** Because Hemma 3.0 no longer generates or hosts Lovelace views, legacy Lovelace YAML templates (`button-card`, `layout-card`, `card-mod` per-card hacks) are retired in favour of native Hemma cards and sections.
- **Concurrent live camera stream cap:** By default, at most 2 simultaneous live `<ha-camera-stream>` views run at once in a grid (additional visible cameras fall back to refreshed snapshots until promoted).

## Upstream Architectural Differences

This repository is maintained as a consolidated native-only fork of [willsanderson/Hemma](https://github.com/willsanderson/Hemma). See **[docs/UPSTREAM_DIFFERENCES.md](docs/UPSTREAM_DIFFERENCES.md)** for a complete architectural diff and merge-resolution guide.

## Languages

Hemma includes translations for English, German, French, Swedish, and Simplified Chinese (`custom_components/hemma/translations/dashboard/`). Verify translations with `python3 tools/i18ncheck.py`.

## Credits & License

- Built on **[Hemma](https://github.com/willsanderson/Hemma)** by [@willsanderson](https://github.com/willsanderson).
- Original concept and base inspiration from **[Homio](https://github.com/iamtherufus/Homio)** by [@iamtherufus](https://github.com/iamtherufus) and **[Casora](https://github.com/SH1FT-W/casora)** by [@SH1FT-W](https://github.com/SH1FT-W).
- French translation contributed in [#101](https://github.com/willsanderson/Hemma/issues/101); Simplified Chinese translation contributed in [#112](https://github.com/willsanderson/Hemma/issues/112).

Licensed under **[GPL-3.0](LICENSE)**. Versions up to 2.4.1 were released under MIT; see **[NOTICE](NOTICE)**.

<sub>Hemma is an independent project and is not affiliated with Home Assistant or Nabu Casa.</sub>
