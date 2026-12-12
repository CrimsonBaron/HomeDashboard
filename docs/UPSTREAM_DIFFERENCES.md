# Upstream Architectural Differences (`willsanderson/Hemma` → Native v3.0)

This document records how this consolidated fork diverges architecturally from upstream [willsanderson/Hemma](https://github.com/willsanderson/Hemma) (baseline commit `1b26586`, v2.6.4) and identifies areas where future upstream merges will require manual resolution.

## 1. High-Level Architectural Shift

| Dimension | Upstream Hemma (v2.6.4) | Consolidated Native v3.0 |
|---|---|---|
| **Dashboard implementation** | Dual architecture: `/hemma` native renderer coupled to `/hemma-studio` (`hemma-panel.js`) generating hidden desktop + mobile Lovelace storage dashboards | **Single native implementation** (`/hemma` only). Zero Lovelace dashboards generated or required during normal operation |
| **Configuration authority** | Fragmented across desktop Lovelace, mobile Lovelace, `.storage/hemma.native`, `.storage/hemma.home`, `.storage/hemma.theme`, `input_*` helpers, `frontend/*_data`, `localStorage` | **Single authoritative store** (`.storage/hemma.config`, schema v3) with atomic writes, strict validation, 3-way concurrency merge, and live WebSocket push (`hemma/config/subscribe`) |
| **Sidebar panels** | Two visible panels (`Home` + `Hemma Studio`) + hidden `/hemma-native` | **One visible panel** (`Home` at `/hemma`) + hidden `/hemma-native` redirect alias; `hemma-studio` explicitly removed |
| **Lovelace dependency** | Hard `dependencies: ["lovelace"]`, 20s resource restamping timer, `template_refresh.py`, 6 Lovelace-only JS scripts, 90 YAML button-card templates | Moved `lovelace` to `after_dependencies` (read-only during one-time v2→v3 migration only). Zero Lovelace resource syncing at runtime |
| **Frontend structure** | Monolithic `hemma-native.js` (716 KB) + embedded `hemma-panel.js` (1.44 MB) + `hemma-templates.json` (683 KB) | Modular ES architecture: `hemma-native.js` (70 KB) + `native-{store,badges,cameras,appearance,grid,cover-card}.js` + lazy-loaded `native-editor.js` (125 KB) |
| **Grid & Sections** | Fixed `auto-fill` / 2-col phone grid, `.t.big` phone-only, hardcoded Home sections | Configurable Mobile/Tablet/Desktop grid density, arbitrary `col_span × row_span`, full-width mobile, editable/custom/collapsible sections with stable IDs |
| **Cover controls** | Generic 1×1 tile with tap-toggle and popup | Dedicated three-button (`Open` / `Stop` / `Close`) cover card with `supported_features`, position %, slider, tilt, confirm-open, and 4 layout variants |
| **Badges** | Built-in badges ignored `show_*`/`badge_order`; custom status badges not rendered natively | All 7 built-in badges respect visibility/ordering/room scope; full native custom status badge engine with conditional visibility, formatting, and tap actions |

## 2. Removed Upstream Components

Merging upstream PRs targeting any of the following removed files will produce delete/modify conflicts and should be ported to the corresponding native module instead:

| Removed Upstream Path | Native v3 Replacement |
|---|---|
| `custom_components/hemma/panel/hemma-panel.js` | `custom_components/hemma/panel/native-editor.js` |
| `custom_components/hemma/panel/hemma-templates.json` | Native renderers (`native-*.js`) |
| `custom_components/hemma/panel/hemma-studio-i18n.json` | `scripts/hemma-i18n.js` (`translations/dashboard/*.json`) |
| `custom_components/hemma/templates.py` & `template_refresh.py` | Removed (no button-card templates) |
| `custom_components/hemma/scripts/filter-overlay.js` | `native-badges.js` + `hemma-native.js` category views |
| `custom_components/hemma/scripts/smart-row.js` | `native-grid.js` |
| `custom_components/hemma/scripts/layout-card-modified.js` & `layout-offsets.js` | `native-grid.js` |
| `custom_components/hemma/scripts/hemma-redirect.js` | Unified responsive `/hemma` panel |
| `custom_components/hemma/scripts/swipe-card-patch.js` | Dead legacy code removed |
| `dashboards/`, `packages/`, `configuration.yaml`, `sensors.yaml`, `docs/ADVANCED.md` | Pure native integration install via HACS |

## 3. Modified Shared Files Requiring Manual Merge Care

When pulling future upstream updates from `willsanderson/Hemma`:

1. **`custom_components/hemma/scripts/hemma-cards.js` and `hemma-core.js`**:
   - Retained for Hemma's rich device popups, screensavers, Now Playing, and energy card.
   - **Merge care:** Keep the `window.__hemmaNativeCameras` bridge in `CAMS.settings()` and `S.hidden` filtering in `CAMS.list()` inside `hemma-cards.js`.
2. **`custom_components/hemma/scripts/hemma-theme.js`**:
   - Retained for scoped Hemma theme injection on `/hemma`.
   - **Merge care:** Keep `hemma-studio` removed from `isHemma()`.
3. **`custom_components/hemma/__init__.py`, `const.py`, `native.py`, `home.py`, `renames.py`, `helpers.py`, `diagnostics.py`**:
   - Re-architected around `HemmaConfigStore` (`store.py`) and `migration.py`.
   - Upstream bugfixes to `assets.py`, `images.py`, `notify.py`, `plant_ai.py`, `scripts_view.py`, `theme.py`, and `translations/dashboard/*.json` should cherry-pick cleanly with minimal conflict.
4. **`custom_components/hemma/translations/dashboard/*.json` and `tools/i18ncheck.py`**:
   - Upstream translation PRs can be merged cleanly; run `python3 tools/build-i18n.py && python3 tools/i18ncheck.py` after merging.
   - Note that `studio.*` keys remain tolerated in translation JSONs for upstream parity, while `hemma-studio-i18n.json` is no longer emitted.

## 4. Compatibility Preserved with Upstream & Home Assistant

- Integration `domain` remains `"hemma"` and config entry `unique_id` remains `"hemma"`.
- Service `hemma.light_smart_toggle` and shared popup WebSocket commands (`hemma/home/*`, `hemma/notify/*`, `hemma/plant_ai/*`, `hemma/photos/sign`, `hemma/theme/*`, `hemma/setup/*`) remain intact (with `hemma/home/*` backed directly by `HemmaConfigStore`).
- Existing upstream v2.x installations migrate automatically on first boot via `custom_components/hemma/migration.py` with an atomic pre-migration backup in `hemma_backups/`.
- Upstream GPL-3.0 licensing (`LICENSE`), MIT attribution (`NOTICE`), and author credits remain preserved.
