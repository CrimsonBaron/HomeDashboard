/**
 * Hemma Native Responsive Grid, Section Management & Visual Grid Editor
 *
 * Pure ES module with zero external dependencies.
 * Importable directly in both modern browsers (Shadow DOM & Light DOM) and Node.js v26+.
 */

// ---------------------------------------------------------------------------
// Constants & Presets
// ---------------------------------------------------------------------------

export const BREAKPOINTS = Object.freeze(["mobile", "tablet", "desktop"]);

export const DEFAULT_GRID_BREAKPOINTS = Object.freeze({
  mobile: Object.freeze({ columns: 4, row_height: 68, gap: 8 }),
  tablet: Object.freeze({ columns: 8, row_height: 76, gap: 10 }),
  desktop: Object.freeze({ columns: 12, row_height: 72, gap: 12 }),
});

export const MIN_COL_SPAN = 1;
export const MAX_COL_SPAN = 24;
export const MIN_ROW_SPAN = 1;
export const MAX_ROW_SPAN = 12;

export const VALID_SECTION_TYPES = Object.freeze([
  "now_playing",
  "cameras",
  "scenes",
  "favorites",
  "room",
  "custom",
]);

export const VALID_HEADING_ALIGNS = Object.freeze(["left", "center", "right"]);

/**
 * Convenience size presets.
 * "small" and "large" are retained strictly as quick presets, NOT architectural limits.
 * "full_width" dynamically expands to the active breakpoint's column count.
 */
export const SIZE_PRESETS = Object.freeze({
  small: Object.freeze({ id: "small", label: "Small (2×1)", col_span: 2, row_span: 1, full_width: false }),
  large: Object.freeze({ id: "large", label: "Large (4×2)", col_span: 4, row_span: 2, full_width: false }),
  "1x1": Object.freeze({ id: "1x1", label: "1×1", col_span: 1, row_span: 1, full_width: false }),
  "2x1": Object.freeze({ id: "2x1", label: "2×1", col_span: 2, row_span: 1, full_width: false }),
  "2x2": Object.freeze({ id: "2x2", label: "2×2", col_span: 2, row_span: 2, full_width: false }),
  "3x2": Object.freeze({ id: "3x2", label: "3×2", col_span: 3, row_span: 2, full_width: false }),
  "4x1": Object.freeze({ id: "4x1", label: "4×1", col_span: 4, row_span: 1, full_width: false }),
  "4x2": Object.freeze({ id: "4x2", label: "4×2", col_span: 4, row_span: 2, full_width: false }),
  "6x3": Object.freeze({ id: "6x3", label: "6×3", col_span: 6, row_span: 3, full_width: false }),
  full_width: Object.freeze({ id: "full_width", label: "Full Width", col_span: null, row_span: 1, full_width: true }),
});

// ---------------------------------------------------------------------------
// Internal Utilities
// ---------------------------------------------------------------------------

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function normalizeBreakpoint(bp) {
  return BREAKPOINTS.includes(bp) ? bp : "desktop";
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function slugify(input) {
  const s = String(input ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24);
  return s || "section";
}

function randomToken(length = 6) {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  if (typeof globalThis !== "undefined" && globalThis.crypto && typeof globalThis.crypto.getRandomValues === "function") {
    const buf = new Uint8Array(length);
    globalThis.crypto.getRandomValues(buf);
    let out = "";
    for (let i = 0; i < length; i++) {
      out += alphabet[buf[i] % alphabet.length];
    }
    return out;
  }
  let out = "";
  for (let i = 0; i < length; i++) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

function clonePlainObject(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return {};
  return { ...obj };
}

function isPositiveFinite(val) {
  return val !== null && val !== undefined && val !== "" && Number.isFinite(Number(val)) && Number(val) > 0;
}

function isNonNegativeFinite(val) {
  return val !== null && val !== undefined && val !== "" && Number.isFinite(Number(val)) && Number(val) >= 0;
}

function normalizeGridColumnsMap(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    mobile: isPositiveFinite(src.mobile) ? clampInt(src.mobile, MIN_COL_SPAN, MAX_COL_SPAN, null) : null,
    tablet: isPositiveFinite(src.tablet) ? clampInt(src.tablet, MIN_COL_SPAN, MAX_COL_SPAN, null) : null,
    desktop: isPositiveFinite(src.desktop) ? clampInt(src.desktop, MIN_COL_SPAN, MAX_COL_SPAN, null) : null,
  };
}

function normalizeLayoutOverrides(raw) {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const out = {};
  for (const bp of BREAKPOINTS) {
    if (src[bp] && typeof src[bp] === "object" && !Array.isArray(src[bp])) {
      out[bp] = { ...src[bp] };
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 1. Flexible Responsive Grid System
// ---------------------------------------------------------------------------

/**
 * Deterministic breakpoint resolver.
 * - width <= 768 -> "mobile"
 * - width <= 1180 or coarse-pointer tablet (width <= 1500) -> "tablet"
 * - else -> "desktop"
 */
export function getBreakpoint(width, isCoarse = false) {
  const w = Number(width);
  if (!Number.isFinite(w) || w <= 0) return "desktop";
  if (w <= 768) return "mobile";
  if (w <= 1180 || (Boolean(isCoarse) && w <= 1500)) return "tablet";
  return "desktop";
}

/**
 * Resolves effective grid density for a given (config, section, breakpoint).
 * Respects global config.grid.breakpoints[bp], section.grid_columns[bp],
 * and section.layout_overrides[bp] without overwriting explicit 0 or false.
 */
export function resolveGridConfig(config, section, bp = "desktop") {
  const breakpoint = normalizeBreakpoint(bp);
  const base = DEFAULT_GRID_BREAKPOINTS[breakpoint];
  const cfgBp = config?.grid?.breakpoints?.[breakpoint] || {};
  const secOverride = section?.layout_overrides?.[breakpoint] || {};
  const secCols = section?.grid_columns?.[breakpoint];

  let columns = isPositiveFinite(cfgBp.columns)
    ? clampInt(cfgBp.columns, MIN_COL_SPAN, MAX_COL_SPAN, base.columns)
    : base.columns;

  if (isPositiveFinite(secCols)) {
    columns = clampInt(secCols, MIN_COL_SPAN, MAX_COL_SPAN, columns);
  }
  if (isPositiveFinite(secOverride.columns)) {
    columns = clampInt(secOverride.columns, MIN_COL_SPAN, MAX_COL_SPAN, columns);
  }

  let row_height = isPositiveFinite(cfgBp.row_height)
    ? clampInt(cfgBp.row_height, 32, 320, base.row_height)
    : base.row_height;

  if (isPositiveFinite(secOverride.row_height)) {
    row_height = clampInt(secOverride.row_height, 32, 320, row_height);
  }

  let gap = isNonNegativeFinite(cfgBp.gap)
    ? clampInt(cfgBp.gap, 0, 48, base.gap)
    : base.gap;

  if (isNonNegativeFinite(secOverride.gap)) {
    gap = clampInt(secOverride.gap, 0, 48, gap);
  }

  const full_width =
    secOverride.full_width !== undefined
      ? Boolean(secOverride.full_width)
      : Boolean(section?.full_width ?? false);

  return {
    breakpoint,
    columns,
    row_height,
    gap,
    full_width,
  };
}

/**
 * Resolves a size preset key into concrete `{ col_span, row_span, full_width }` for `gridCols`.
 */
export function resolvePresetSpan(presetKey, gridCols = 12) {
  const cols = clampInt(gridCols, MIN_COL_SPAN, MAX_COL_SPAN, 12);
  const preset = SIZE_PRESETS[presetKey];
  if (!preset) {
    return { col_span: Math.min(2, cols), row_span: 1, full_width: false };
  }
  const fullWidth = Boolean(preset.full_width);
  const colSpan = fullWidth ? cols : clampInt(preset.col_span, MIN_COL_SPAN, cols, Math.min(2, cols));
  const rowSpan = clampInt(preset.row_span, MIN_ROW_SPAN, MAX_ROW_SPAN, 1);
  return { col_span: colSpan, row_span: rowSpan, full_width: fullWidth };
}

/**
 * Resolves a card's responsive span `{ col_span, row_span, full_width, clamped }`
 * for a specific breakpoint and grid column count.
 *
 * Fallback chain: `bp` -> `tablet` -> `desktop` -> (`mobile` if still missing) -> preset/default `2×1`.
 * If `full_width === true`, `col_span` becomes `gridCols`.
 * Always clamps `col_span` to `[1, gridCols]` and `row_span` to `[1, 12]`.
 */
export function resolveCardSpan(card, gridCols, bp = "desktop") {
  const breakpoint = normalizeBreakpoint(bp);
  const cols = clampInt(
    gridCols,
    MIN_COL_SPAN,
    MAX_COL_SPAN,
    DEFAULT_GRID_BREAKPOINTS[breakpoint].columns
  );

  const layout = card && typeof card === "object" && card.layout && typeof card.layout === "object"
    ? card.layout
    : null;

  // Ordered fallback chain: active bp -> tablet -> desktop (deduplicated)
  const fallbackOrder = [];
  for (const key of [breakpoint, "tablet", "desktop", "mobile"]) {
    if (!fallbackOrder.includes(key)) fallbackOrder.push(key);
  }

  let fullWidth;
  let rawColSpan;
  let rawRowSpan;

  if (layout) {
    let matchedPrimary = false;
    for (const key of fallbackOrder) {
      const entry = layout[key];
      if (!entry || typeof entry !== "object") continue;

      if (!matchedPrimary) {
        matchedPrimary = true;
        if (entry.full_width !== undefined) {
          fullWidth = Boolean(entry.full_width);
        } else if (isPositiveFinite(entry.col_span)) {
          // Explicit col_span on this breakpoint means full_width is false here;
          // do not bleed full_width from another breakpoint.
          fullWidth = false;
        }
      } else if (fullWidth === undefined && entry.full_width !== undefined) {
        fullWidth = Boolean(entry.full_width);
      }

      if (rawColSpan === undefined && isPositiveFinite(entry.col_span)) {
        rawColSpan = Math.round(Number(entry.col_span));
      }
      if (rawRowSpan === undefined && isPositiveFinite(entry.row_span)) {
        rawRowSpan = Math.round(Number(entry.row_span));
      }
      if (fullWidth !== undefined && rawColSpan !== undefined && rawRowSpan !== undefined) {
        break;
      }
    }
  }

  // Optional preset/legacy fallback if layout was empty
  if (rawColSpan === undefined && rawRowSpan === undefined && fullWidth === undefined && card && typeof card === "object") {
    if (typeof card.size === "string" && SIZE_PRESETS[card.size]) {
      const p = SIZE_PRESETS[card.size];
      fullWidth = Boolean(p.full_width);
      rawColSpan = p.col_span ?? cols;
      rawRowSpan = p.row_span;
    } else {
      if (card.full_width !== undefined) fullWidth = Boolean(card.full_width);
      if (isPositiveFinite(card.col_span)) rawColSpan = Math.round(Number(card.col_span));
      if (isPositiveFinite(card.row_span)) rawRowSpan = Math.round(Number(card.row_span));
    }
  }

  const effectiveFullWidth = Boolean(fullWidth);
  const requestedCol = effectiveFullWidth
    ? cols
    : (rawColSpan !== undefined ? rawColSpan : 2);
  const requestedRow = rawRowSpan !== undefined ? rawRowSpan : 1;

  const col_span = effectiveFullWidth
    ? cols
    : clampInt(requestedCol, MIN_COL_SPAN, cols, Math.min(2, cols));
  const row_span = clampInt(requestedRow, MIN_ROW_SPAN, MAX_ROW_SPAN, 1);

  return {
    col_span,
    row_span,
    full_width: effectiveFullWidth,
    clamped: !effectiveFullWidth && requestedCol > cols,
  };
}

/**
 * Returns an adaptive internal layout density hint class for a card based on its
 * allocated `(colSpan, rowSpan)` within `gridCols`:
 * - "hgrid-full": occupies all columns of the active grid
 * - "hgrid-compact": 1×1 tight cell
 * - "hgrid-wide": wide single-row or banner ratio (colSpan >= 3, rowSpan === 1, or aspect >= 2.5)
 * - "hgrid-tall": vertical card (rowSpan >= 2 and rowSpan > colSpan)
 * - "hgrid-expanded": multi-row, multi-column rich card (colSpan >= 3 && rowSpan >= 2)
 * - "hgrid-standard": balanced default (2×1, 2×2, etc.)
 */
export function computeCardDensityClass(colSpan, rowSpan, gridCols = 12) {
  const c = Math.max(1, Math.round(Number(colSpan) || 1));
  const r = Math.max(1, Math.round(Number(rowSpan) || 1));
  const g = Math.max(1, Math.round(Number(gridCols) || 12));

  if (c >= g) return "hgrid-full";
  if (c === 1 && r === 1) return "hgrid-compact";
  if (r >= 2 && r > c) return "hgrid-tall";
  if (c >= 3 && (r === 1 || c / r >= 2.5)) return "hgrid-wide";
  if (c >= 3 && r >= 2) return "hgrid-expanded";
  return "hgrid-standard";
}

/**
 * Returns a plain map of CSS custom properties for a resolved grid config.
 */
export function getGridCssVarMap(gridConfig = {}) {
  const cols = clampInt(gridConfig.columns, MIN_COL_SPAN, MAX_COL_SPAN, 12);
  const rowHeight = clampInt(gridConfig.row_height, 32, 320, 72);
  const gap = clampInt(gridConfig.gap, 0, 48, 12);
  return {
    "--hgrid-cols": String(cols),
    "--hgrid-row-h": `${rowHeight}px`,
    "--hgrid-gap": `${gap}px`,
  };
}

/**
 * Emits an inline CSS custom property declaration string for a `.hgrid` container.
 */
export function buildGridCssVars(gridConfig = {}) {
  const vars = getGridCssVarMap(gridConfig);
  return Object.entries(vars)
    .map(([k, v]) => `${k}: ${v};`)
    .join(" ");
}

/**
 * Emits inline CSS grid placement declarations for a card item with strict
 * zero-overflow guarantees (`min-width: 0; max-width: 100%; overflow: hidden;`).
 */
export function buildCardGridStyle(span, gridCols) {
  const s = span && typeof span === "object" ? span : {};
  const cols = isPositiveFinite(gridCols) ? clampInt(gridCols, MIN_COL_SPAN, MAX_COL_SPAN, 12) : MAX_COL_SPAN;
  const fullWidth = Boolean(s.full_width);
  const colSpan = fullWidth
    ? cols
    : clampInt(s.col_span ?? s.colSpan, MIN_COL_SPAN, cols, Math.min(2, cols));
  const rowSpan = clampInt(s.row_span ?? s.rowSpan, MIN_ROW_SPAN, MAX_ROW_SPAN, 1);

  return (
    `grid-column: span ${colSpan}; ` +
    `grid-row: span ${rowSpan}; ` +
    `min-width: 0; ` +
    `max-width: 100%; ` +
    `overflow: hidden; ` +
    `--hgrid-col-span: ${colSpan}; ` +
    `--hgrid-row-span: ${rowSpan};`
  );
}

/**
 * Pure dense CSS Grid auto-placement simulator & layout validator.
 * Simulates `grid-auto-flow: dense` and checks:
 * - Zero horizontal overflow (`col + colSpan <= gridCols`)
 * - Zero overlapping cells
 * - Deterministic placement across breakpoints
 *
 * Returns `{ placements, totalRows, overflows, overlaps, wastedCells }`.
 */
export function validateGridPlacement(cards, gridCols, bp = "desktop") {
  const breakpoint = normalizeBreakpoint(bp);
  const cols = clampInt(
    gridCols,
    MIN_COL_SPAN,
    MAX_COL_SPAN,
    DEFAULT_GRID_BREAKPOINTS[breakpoint].columns
  );
  const list = Array.isArray(cards) ? cards : [];

  /** @type {Array<Array<string|null>>} */
  const grid = [];
  const placements = [];
  const overflows = [];
  const overlaps = [];

  const ensureRows = (needed) => {
    while (grid.length < needed) {
      grid.push(new Array(cols).fill(null));
    }
  };

  const canFit = (row, col, cSpan, rSpan) => {
    if (col < 0 || col + cSpan > cols) return false;
    ensureRows(row + rSpan);
    for (let r = row; r < row + rSpan; r++) {
      for (let c = col; c < col + cSpan; c++) {
        if (grid[r][c] !== null) return false;
      }
    }
    return true;
  };

  let filledCells = 0;

  for (let i = 0; i < list.length; i++) {
    const card = list[i];
    if (!card || typeof card !== "object") continue;
    if (card.enabled === false) continue;

    const id = card.id != null ? String(card.id) : `card_${i}`;
    const span = resolveCardSpan(card, cols, breakpoint);
    const cSpan = span.col_span;
    const rSpan = span.row_span;

    // Dense auto-placement: scan from top-left (row 0, col 0) for first open fit
    let placedRow = 0;
    let placedCol = 0;
    let found = false;

    for (let r = 0; !found; r++) {
      for (let c = 0; c <= cols - cSpan; c++) {
        if (canFit(r, c, cSpan, rSpan)) {
          placedRow = r;
          placedCol = c;
          found = true;
          break;
        }
      }
    }

    // Verify bounds & mark occupancy
    if (placedCol < 0 || placedCol + cSpan > cols) {
      overflows.push({ id, row: placedRow, col: placedCol, colSpan: cSpan, gridCols: cols });
    }

    ensureRows(placedRow + rSpan);
    for (let r = placedRow; r < placedRow + rSpan; r++) {
      for (let c = placedCol; c < placedCol + cSpan; c++) {
        if (grid[r][c] !== null) {
          overlaps.push({ id, otherId: grid[r][c], row: r, col: c });
        } else {
          grid[r][c] = id;
          filledCells++;
        }
      }
    }

    placements.push({
      id,
      index: i,
      row: placedRow,
      col: placedCol,
      colSpan: cSpan,
      rowSpan: rSpan,
      fullWidth: span.full_width,
      densityClass: computeCardDensityClass(cSpan, rSpan, cols),
      clamped: span.clamped,
    });
  }

  let totalRows = 0;
  for (let r = grid.length - 1; r >= 0; r--) {
    if (grid[r].some((cell) => cell !== null)) {
      totalRows = r + 1;
      break;
    }
  }

  const wastedCells = Math.max(0, totalRows * cols - filledCells);

  return {
    placements,
    totalRows,
    overflows,
    overlaps,
    wastedCells,
  };
}

// ---------------------------------------------------------------------------
// 2. Editable Sections & Headings Management (Immutable Helpers)
// ---------------------------------------------------------------------------

/**
 * Generates a stable internal section ID (`sec_<slug>_<rand>`).
 * Renaming a section only mutates `section.title`, never this ID.
 */
export function generateSectionId(title = "section") {
  return `sec_${slugify(title)}_${randomToken(6)}`;
}

/**
 * Normalizes a section object, filling defaults without overwriting explicit
 * `false`, `0`, or `""` values. Returns a fresh object (immutable).
 */
export function normalizeSection(section) {
  const src = section && typeof section === "object" ? section : {};
  const title = src.title !== undefined && src.title !== null ? String(src.title) : "";
  const id = typeof src.id === "string" && src.id.trim().length > 0
    ? src.id.trim()
    : generateSectionId(title || src.type || "section");

  const type = VALID_SECTION_TYPES.includes(src.type) ? src.type : "custom";
  const heading_align = VALID_HEADING_ALIGNS.includes(src.heading_align) ? src.heading_align : "left";

  const normalized = {
    ...src,
    id,
    type,
    title,
    description: src.description !== undefined && src.description !== null ? String(src.description) : "",
    icon: src.icon !== undefined && src.icon !== null ? String(src.icon) : "",
    show_heading: src.show_heading !== undefined ? Boolean(src.show_heading) : true,
    heading_align,
    visible: src.visible !== undefined ? Boolean(src.visible) : true,
    collapsible: src.collapsible !== undefined ? Boolean(src.collapsible) : false,
    collapsed_default: src.collapsed_default !== undefined ? Boolean(src.collapsed_default) : false,
    full_width: src.full_width !== undefined ? Boolean(src.full_width) : false,
    grid_columns: normalizeGridColumnsMap(src.grid_columns),
    layout_overrides: normalizeLayoutOverrides(src.layout_overrides),
    cards: Array.isArray(src.cards) ? src.cards.map((c) => (c && typeof c === "object" ? { ...c } : c)) : [],
  };

  if (src.room_id !== undefined) {
    normalized.room_id = src.room_id;
  }

  return normalized;
}

/**
 * Creates a new custom section (`type: "custom"`) with a stable `sec_<slug>_<rand>` ID.
 */
export function createCustomSection(partial = {}) {
  const src = partial && typeof partial === "object" ? partial : {};
  const title = src.title !== undefined && src.title !== null ? String(src.title) : "New Section";
  const id = typeof src.id === "string" && src.id.trim().length > 0
    ? src.id.trim()
    : generateSectionId(title);

  return normalizeSection({
    ...src,
    id,
    type: "custom",
    title,
    cards: Array.isArray(src.cards) ? src.cards : [],
  });
}

/**
 * Immutably renames a section by stable `sectionId`.
 * Updates ONLY `section.title` — never alters `section.id`, `room_id`, `cards`, or HA entity/area names.
 * Works identically for built-in sections and custom sections.
 */
export function renameSection(sections, sectionId, newTitle) {
  if (!Array.isArray(sections)) return [];
  const nextTitle = newTitle !== undefined && newTitle !== null ? String(newTitle) : "";
  return sections.map((sec) => {
    if (!sec || sec.id !== sectionId) return sec;
    return { ...sec, title: nextTitle };
  });
}

const UPDATABLE_SECTION_FIELDS = new Set([
  "title",
  "description",
  "icon",
  "show_heading",
  "heading_align",
  "visible",
  "collapsible",
  "collapsed_default",
  "full_width",
  "grid_columns",
  "layout_overrides",
]);

/**
 * Immutably updates editable properties on the section matching `sectionId`.
 * Preserves stable `id`, `type`, `room_id`, and `cards`. Respects explicit `false`, `0`, `""`, and `null`.
 */
export function updateSection(sections, sectionId, patch = {}) {
  if (!Array.isArray(sections)) return [];
  if (!patch || typeof patch !== "object") return sections.slice();

  return sections.map((sec) => {
    if (!sec || sec.id !== sectionId) return sec;
    const base = normalizeSection(sec);
    const next = { ...base };

    for (const [key, value] of Object.entries(patch)) {
      if (!UPDATABLE_SECTION_FIELDS.has(key)) continue;

      if (key === "grid_columns" && value && typeof value === "object") {
        const mergedCols = { ...base.grid_columns };
        for (const bp of BREAKPOINTS) {
          if (Object.prototype.hasOwnProperty.call(value, bp)) {
            mergedCols[bp] = value[bp] === null || value[bp] === ""
              ? null
              : clampInt(value[bp], MIN_COL_SPAN, MAX_COL_SPAN, mergedCols[bp]);
          }
        }
        next.grid_columns = mergedCols;
      } else if (key === "layout_overrides" && value && typeof value === "object") {
        const mergedOverrides = normalizeLayoutOverrides(base.layout_overrides);
        for (const bp of BREAKPOINTS) {
          if (Object.prototype.hasOwnProperty.call(value, bp)) {
            if (value[bp] === null) {
              delete mergedOverrides[bp];
            } else if (typeof value[bp] === "object" && !Array.isArray(value[bp])) {
              mergedOverrides[bp] = {
                ...clonePlainObject(mergedOverrides[bp]),
                ...value[bp],
              };
            }
          }
        }
        next.layout_overrides = mergedOverrides;
      } else if (key === "heading_align") {
        if (VALID_HEADING_ALIGNS.includes(value)) {
          next.heading_align = value;
        }
      } else if (key === "title" || key === "description" || key === "icon") {
        next[key] = value !== undefined && value !== null ? String(value) : "";
      } else {
        next[key] = Boolean(value);
      }
    }

    return normalizeSection(next);
  });
}

/**
 * Immutably deletes the section matching `sectionId`.
 */
export function deleteSection(sections, sectionId) {
  if (!Array.isArray(sections)) return [];
  return sections.filter((sec) => !sec || sec.id !== sectionId);
}

/**
 * Immutably reorders sections by moving `fromId` to the index currently held by `toId`.
 */
export function reorderSections(sections, fromId, toId) {
  if (!Array.isArray(sections)) return [];
  if (fromId === toId) return sections.slice();
  const fromIdx = sections.findIndex((s) => s && s.id === fromId);
  const toIdx = sections.findIndex((s) => s && s.id === toId);
  if (fromIdx === -1 || toIdx === -1) return sections.slice();

  const next = sections.slice();
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

/**
 * Immutably moves a card (`cardId`) within its current section or across sections
 * to `(targetSectionId, targetIndex)`.
 */
export function moveCardInSections(sections, cardId, targetSectionId, targetIndex) {
  if (!Array.isArray(sections)) return [];

  let sourceSectionIdx = -1;
  let sourceCardIdx = -1;
  let foundCard = null;

  for (let s = 0; s < sections.length; s++) {
    const cards = Array.isArray(sections[s]?.cards) ? sections[s].cards : [];
    const cIdx = cards.findIndex((c) => c && c.id === cardId);
    if (cIdx !== -1) {
      sourceSectionIdx = s;
      sourceCardIdx = cIdx;
      foundCard = cards[cIdx];
      break;
    }
  }

  const targetSectionIdx = sections.findIndex((s) => s && s.id === targetSectionId);
  if (sourceSectionIdx === -1 || targetSectionIdx === -1 || !foundCard) {
    return sections.slice();
  }

  // Same-section reorder
  if (sourceSectionIdx === targetSectionIdx) {
    const cards = Array.isArray(sections[sourceSectionIdx].cards)
      ? sections[sourceSectionIdx].cards.slice()
      : [];
    const [moved] = cards.splice(sourceCardIdx, 1);
    const insertAt =
      targetIndex === undefined || targetIndex === null || Number(targetIndex) < 0
        ? cards.length
        : Math.max(0, Math.min(cards.length, Math.round(Number(targetIndex))));
    cards.splice(insertAt, 0, moved);

    return sections.map((sec, idx) =>
      idx === sourceSectionIdx ? { ...sec, cards } : sec
    );
  }

  // Cross-section move
  return sections.map((sec, idx) => {
    if (idx === sourceSectionIdx) {
      const nextCards = (Array.isArray(sec.cards) ? sec.cards : []).filter(
        (_, cIdx) => cIdx !== sourceCardIdx
      );
      return { ...sec, cards: nextCards };
    }
    if (idx === targetSectionIdx) {
      const nextCards = Array.isArray(sec.cards) ? sec.cards.slice() : [];
      const insertAt =
        targetIndex === undefined || targetIndex === null || Number(targetIndex) < 0
          ? nextCards.length
          : Math.max(0, Math.min(nextCards.length, Math.round(Number(targetIndex))));
      nextCards.splice(insertAt, 0, foundCard);
      return { ...sec, cards: nextCards };
    }
    return sec;
  });
}

/**
 * Immutably updates a card's responsive span for breakpoint `bp` independently of
 * all other breakpoints (`mobile`, `tablet`, `desktop`).
 */
export function resizeCardSpan(card, bp, colSpan, rowSpan, fullWidth = false, gridCols = null) {
  const src = card && typeof card === "object" ? card : {};
  const breakpoint = normalizeBreakpoint(bp);
  const maxCols = isPositiveFinite(gridCols)
    ? clampInt(gridCols, MIN_COL_SPAN, MAX_COL_SPAN, DEFAULT_GRID_BREAKPOINTS[breakpoint].columns)
    : DEFAULT_GRID_BREAKPOINTS[breakpoint].columns;

  const isFullWidth = Boolean(fullWidth);
  const nextColSpan = isFullWidth
    ? maxCols
    : clampInt(colSpan, MIN_COL_SPAN, maxCols, Math.min(2, maxCols));
  const nextRowSpan = clampInt(rowSpan, MIN_ROW_SPAN, MAX_ROW_SPAN, 1);

  const prevLayout = src.layout && typeof src.layout === "object" ? src.layout : {};
  const nextLayout = {};
  for (const key of Object.keys(prevLayout)) {
    const val = prevLayout[key];
    nextLayout[key] = val && typeof val === "object" ? { ...val } : val;
  }

  nextLayout[breakpoint] = {
    col_span: nextColSpan,
    row_span: nextRowSpan,
    full_width: isFullWidth,
  };

  return {
    ...src,
    layout: nextLayout,
  };
}

/**
 * Convenience helper to apply a named `SIZE_PRESETS` preset to a card for breakpoint `bp`.
 */
export function applySizePreset(card, bp, presetKey, gridCols = null) {
  const breakpoint = normalizeBreakpoint(bp);
  const cols = isPositiveFinite(gridCols)
    ? clampInt(gridCols, MIN_COL_SPAN, MAX_COL_SPAN, DEFAULT_GRID_BREAKPOINTS[breakpoint].columns)
    : DEFAULT_GRID_BREAKPOINTS[breakpoint].columns;
  const resolved = resolvePresetSpan(presetKey, cols);
  return resizeCardSpan(card, breakpoint, resolved.col_span, resolved.row_span, resolved.full_width, cols);
}

// ---------------------------------------------------------------------------
// 3. HTML Renderers (Section Header, Grid Guides, Card Edit Overlay)
// ---------------------------------------------------------------------------

const ICON_SVG = Object.freeze({
  chevron: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>',
  plus: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>',
  pencil: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11.3 2.7a1.5 1.5 0 0 1 2.1 2.1L5.6 12.6 2.5 13.5l.9-3.1 7.9-7.7z"/></svg>',
  sliders: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11"/><circle cx="5.5" cy="4.5" r="1.4" fill="currentColor"/><circle cx="10.5" cy="8" r="1.4" fill="currentColor"/><circle cx="6.5" cy="11.5" r="1.4" fill="currentColor"/></svg>',
  arrowUp: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 12.5V3.5M4.5 7L8 3.5 11.5 7"/></svg>',
  arrowDown: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3.5v9M4.5 9L8 12.5 11.5 9"/></svg>',
  trash: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4.5h11M6 4.5V3a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.5M4 4.5l.7 8.5a1 1 0 0 0 1 .9h4.6a1 1 0 0 0 1-.9l.7-8.5"/></svg>',
});

function renderSectionIconHtml(icon) {
  if (!icon) return "";
  const trimmed = String(icon).trim();
  if (!trimmed) return "";
  if (/^[a-z0-9_-]+:[a-z0-9_-]+$/i.test(trimmed)) {
    return `<ha-icon class="hgrid-sec-icon" icon="${escapeHtml(trimmed)}" aria-hidden="true"></ha-icon>`;
  }
  return `<span class="hgrid-sec-icon" aria-hidden="true">${escapeHtml(trimmed)}</span>`;
}

/**
 * Renders an accessible section header.
 * - Outside edit mode: returns `""` when `section.show_heading === false` or `section.visible === false`.
 * - Inside edit mode: renders a subtle dimmed edit bar even when heading is hidden,
 *   plus Rename, Settings, Move Up/Down, Add Card, and Delete controls.
 */
export function renderSectionHeaderHtml(section, opts = {}) {
  const sec = normalizeSection(section);
  const editMode = Boolean(opts.editMode);
  const collapsed = opts.collapsed !== undefined ? Boolean(opts.collapsed) : Boolean(sec.collapsed_default);
  const canMoveUp = opts.canMoveUp !== undefined ? Boolean(opts.canMoveUp) : true;
  const canMoveDown = opts.canMoveDown !== undefined ? Boolean(opts.canMoveDown) : true;
  const canDelete = opts.canDelete !== undefined ? Boolean(opts.canDelete) : true;
  const showAddCard = opts.showAddCard !== undefined ? Boolean(opts.showAddCard) : true;

  if (!editMode) {
    if (!sec.visible || !sec.show_heading) return "";
  }

  const classes = [
    "hgrid-sec-head",
    `hgrid-align-${sec.heading_align}`,
    editMode ? "hgrid-sec-head--edit" : "",
    editMode && !sec.show_heading ? "hgrid-sec-head--hidden-heading" : "",
    editMode && !sec.visible ? "hgrid-sec-head--hidden-section" : "",
    collapsed ? "hgrid-sec-head--collapsed" : "",
  ].filter(Boolean).join(" ");

  const safeId = escapeHtml(sec.id);
  const safeTitle = escapeHtml(sec.title);
  const safeDesc = escapeHtml(sec.description);
  const iconHtml = renderSectionIconHtml(sec.icon);

  const chevronHtml = sec.collapsible
    ? `<button type="button" class="hgrid-sec-collapse-btn" data-action="toggle-collapse" data-section-id="${safeId}" aria-expanded="${collapsed ? "false" : "true"}" aria-label="${collapsed ? "Expand" : "Collapse"} ${safeTitle || "section"}"><span class="hgrid-sec-chevron">${ICON_SVG.chevron}</span></button>`
    : "";

  const headingTitleHtml = `<h2 class="hgrid-sec-title">${safeTitle || (editMode ? '<span class="hgrid-sec-untitled">Untitled section</span>' : "")}</h2>`;

  const badgesHtml = editMode
    ? [
        !sec.show_heading ? '<span class="hgrid-sec-pill">Heading hidden</span>' : "",
        !sec.visible ? '<span class="hgrid-sec-pill hgrid-sec-pill--warn">Hidden</span>' : "",
      ].filter(Boolean).join("")
    : "";

  const descHtml = sec.description
    ? `<p class="hgrid-sec-desc">${safeDesc}</p>`
    : "";

  const actionsHtml = editMode
    ? `<div class="hgrid-sec-actions" role="toolbar" aria-label="Section actions for ${safeTitle || safeId}">
        ${showAddCard ? `<button type="button" class="hgrid-sec-btn" data-action="add-card" data-section-id="${safeId}" title="Add card" aria-label="Add card to ${safeTitle || "section"}">${ICON_SVG.plus}</button>` : ""}
        <button type="button" class="hgrid-sec-btn" data-action="rename-section" data-section-id="${safeId}" title="Rename section" aria-label="Rename ${safeTitle || "section"}">${ICON_SVG.pencil}</button>
        <button type="button" class="hgrid-sec-btn" data-action="section-settings" data-section-id="${safeId}" title="Section settings" aria-label="Settings for ${safeTitle || "section"}">${ICON_SVG.sliders}</button>
        <button type="button" class="hgrid-sec-btn" data-action="move-section-up" data-section-id="${safeId}" title="Move section up" aria-label="Move ${safeTitle || "section"} up" ${canMoveUp ? "" : "disabled"}>${ICON_SVG.arrowUp}</button>
        <button type="button" class="hgrid-sec-btn" data-action="move-section-down" data-section-id="${safeId}" title="Move section down" aria-label="Move ${safeTitle || "section"} down" ${canMoveDown ? "" : "disabled"}>${ICON_SVG.arrowDown}</button>
        ${canDelete ? `<button type="button" class="hgrid-sec-btn hgrid-sec-btn--danger" data-action="delete-section" data-section-id="${safeId}" title="Delete section" aria-label="Delete ${safeTitle || "section"}">${ICON_SVG.trash}</button>` : ""}
      </div>`
    : "";

  return (
    `<header class="${classes}" data-section-id="${safeId}" data-section-type="${escapeHtml(sec.type)}">` +
      `<div class="hgrid-sec-head-main">` +
        `<div class="hgrid-sec-title-row">${chevronHtml}${iconHtml}${headingTitleHtml}${badgesHtml}</div>` +
        descHtml +
      `</div>` +
      actionsHtml +
    `</header>`
  );
}

/**
 * Renders snapped cell guides for `.hgrid-guides` overlay during edit mode.
 */
export function renderGridGuidesHtml(cols = 12, rows = 4) {
  const c = clampInt(cols, MIN_COL_SPAN, MAX_COL_SPAN, 12);
  const r = clampInt(rows, 1, 24, 4);
  const total = c * r;
  let cells = "";
  for (let i = 0; i < total; i++) {
    cells += '<div class="hgrid-guide-cell" aria-hidden="true"></div>';
  }
  return `<div class="hgrid-guides" aria-hidden="true">${cells}</div>`;
}

/**
 * Renders interactive resize handles (E, S, SE) and accessible quick-span controls
 * to embed inside an editable `.hgrid-item` in Edit View mode.
 */
export function renderCardEditOverlayHtml(card, span, gridCols = 12, opts = {}) {
  const id = escapeHtml(card?.id ?? "");
  const name = escapeHtml(card?.name || card?.entity || "Card");
  const cols = clampInt(gridCols, MIN_COL_SPAN, MAX_COL_SPAN, 12);
  const colSpan = clampInt(span?.col_span, MIN_COL_SPAN, cols, Math.min(2, cols));
  const rowSpan = clampInt(span?.row_span, MIN_ROW_SPAN, MAX_ROW_SPAN, 1);
  const showQuickControls = opts.showQuickControls !== false;

  const quickHtml = showQuickControls
    ? `<div class="hgrid-quick-controls" data-no-drag="true">
        <button type="button" class="hgrid-qbtn" data-hgrid-span-delta="true" data-card-id="${id}" data-col-delta="-1" aria-label="Decrease width of ${name}" ${colSpan <= 1 ? "disabled" : ""}>−W</button>
        <button type="button" class="hgrid-qbtn" data-hgrid-span-delta="true" data-card-id="${id}" data-col-delta="1" aria-label="Increase width of ${name}" ${colSpan >= cols ? "disabled" : ""}>+W</button>
        <button type="button" class="hgrid-qbtn" data-hgrid-span-delta="true" data-card-id="${id}" data-row-delta="-1" aria-label="Decrease height of ${name}" ${rowSpan <= 1 ? "disabled" : ""}>−H</button>
        <button type="button" class="hgrid-qbtn" data-hgrid-span-delta="true" data-card-id="${id}" data-row-delta="1" aria-label="Increase height of ${name}" ${rowSpan >= MAX_ROW_SPAN ? "disabled" : ""}>+H</button>
      </div>`
    : "";

  return (
    quickHtml +
    `<div class="hgrid-rh hgrid-rh-e" data-resize-dir="e" data-card-id="${id}" role="separator" aria-orientation="vertical" aria-label="Resize ${name} horizontally"></div>` +
    `<div class="hgrid-rh hgrid-rh-s" data-resize-dir="s" data-card-id="${id}" role="separator" aria-orientation="horizontal" aria-label="Resize ${name} vertically"></div>` +
    `<div class="hgrid-rh hgrid-rh-se" data-resize-dir="se" data-card-id="${id}" role="separator" aria-label="Resize ${name} width and height"></div>`
  );
}

// ---------------------------------------------------------------------------
// 4. Visual Grid Editor Controller (`GridEditController`)
// ---------------------------------------------------------------------------

function rafSchedule(fn) {
  if (typeof requestAnimationFrame === "function") {
    return { type: "raf", id: requestAnimationFrame(fn) };
  }
  return { type: "timeout", id: setTimeout(fn, 16) };
}

function rafCancel(handle) {
  if (!handle) return;
  if (handle.type === "raf" && typeof cancelAnimationFrame === "function") {
    cancelAnimationFrame(handle.id);
  } else {
    clearTimeout(handle.id);
  }
}

function closestWithin(el, selector, boundary) {
  let cur = el;
  while (cur && cur !== boundary) {
    if (cur.nodeType === 1 && typeof cur.matches === "function" && cur.matches(selector)) {
      return cur;
    }
    cur = cur.parentElement || (cur.getRootNode && cur.getRootNode().host) || null;
  }
  if (cur === boundary && cur && cur.nodeType === 1 && typeof cur.matches === "function" && cur.matches(selector)) {
    return cur;
  }
  return null;
}

export class GridEditController {
  /**
   * @param {HTMLElement} container Root container holding `.hgrid[data-section-id]` grids
   * @param {object} [options]
   */
  constructor(container, options = {}) {
    this.container = container || null;
    this.options = {
      getBreakpoint: options.getBreakpoint || null,
      getGridConfig: options.getGridConfig || null,
      getCardSpan: options.getCardSpan || null,
      onResizePreview: options.onResizePreview || null,
      onResizeCommit: options.onResizeCommit || null,
      onMovePreview: options.onMovePreview || null,
      onMoveCommit: options.onMoveCommit || null,
      onSelectCard: options.onSelectCard || null,
      dragDistanceThreshold: Number.isFinite(options.dragDistanceThreshold) ? options.dragDistanceThreshold : 6,
      enabled: options.enabled !== undefined ? Boolean(options.enabled) : true,
    };

    this._destroyed = false;
    this._enabled = this.options.enabled;
    this._activeResize = null;
    this._activeDrag = null;
    this._rafHandle = null;

    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onWindowPointerMove = this._handleWindowPointerMove.bind(this);
    this._onWindowPointerUp = this._handleWindowPointerUp.bind(this);
    this._onWindowPointerCancel = this._handleWindowPointerCancel.bind(this);
    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onWindowKeyDown = this._handleWindowKeyDown.bind(this);
    this._onClick = this._handleClick.bind(this);

    if (this.container && typeof this.container.addEventListener === "function") {
      this.container.addEventListener("pointerdown", this._onPointerDown);
      this.container.addEventListener("keydown", this._onKeyDown);
      this.container.addEventListener("click", this._onClick);
    }
  }

  setEnabled(enabled) {
    this._enabled = Boolean(enabled);
    if (!this._enabled) {
      this._cancelActiveGesture();
    }
  }

  /**
   * Syncs visible `.hgrid-guides` overlays on all `.hgrid.hgrid-editing` elements
   * inside the container so cell outlines match the active column count and row count.
   */
  syncGridGuides() {
    if (this._destroyed || !this.container || typeof this.container.querySelectorAll !== "function") return;
    const grids = this.container.querySelectorAll(".hgrid.hgrid-editing");
    for (const gridEl of grids) {
      const sectionId = gridEl.dataset?.sectionId || "";
      const bp = this._resolveBreakpoint(gridEl);
      const metrics = this._measureGrid(gridEl, sectionId, bp);
      const items = gridEl.querySelectorAll(":scope > .hgrid-item");
      let approxCells = 0;
      for (const item of items) {
        const c = clampInt(item.dataset?.colSpan, 1, metrics.columns, 2);
        const r = clampInt(item.dataset?.rowSpan, 1, MAX_ROW_SPAN, 1);
        approxCells += c * r;
      }
      const rows = Math.max(3, Math.ceil(approxCells / Math.max(1, metrics.columns)) + 1);
      const needed = metrics.columns * rows;

      let guidesEl = gridEl.querySelector(":scope > .hgrid-guides");
      if (!guidesEl && typeof document !== "undefined") {
        guidesEl = document.createElement("div");
        guidesEl.className = "hgrid-guides";
        guidesEl.setAttribute("aria-hidden", "true");
        gridEl.insertBefore(guidesEl, gridEl.firstChild);
      }
      if (guidesEl && guidesEl.childElementCount !== needed && typeof document !== "undefined") {
        const frag = document.createDocumentFragment();
        for (let i = 0; i < needed; i++) {
          const cell = document.createElement("div");
          cell.className = "hgrid-guide-cell";
          frag.appendChild(cell);
        }
        guidesEl.replaceChildren(frag);
      }
    }
  }

  /**
   * Cleans up every event listener, rAF handle, and transient DOM node.
   */
  destroy() {
    if (this._destroyed) return;
    this._cancelActiveGesture();
    this._destroyed = true;

    if (this._rafHandle) {
      rafCancel(this._rafHandle);
      this._rafHandle = null;
    }

    if (this.container && typeof this.container.removeEventListener === "function") {
      this.container.removeEventListener("pointerdown", this._onPointerDown);
      this.container.removeEventListener("keydown", this._onKeyDown);
      this.container.removeEventListener("click", this._onClick);
    }

    this._detachWindowListeners();
    this.container = null;
  }

  // -------------------------------------------------------------------------
  // Internal Measurement Helpers
  // -------------------------------------------------------------------------

  _resolveBreakpoint(refEl) {
    if (typeof this.options.getBreakpoint === "function") {
      return normalizeBreakpoint(this.options.getBreakpoint());
    }
    const width =
      (refEl && refEl.clientWidth) ||
      (this.container && this.container.clientWidth) ||
      (typeof window !== "undefined" ? window.innerWidth : 1280);
    const isCoarse =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches;
    return getBreakpoint(width, isCoarse);
  }

  _measureGrid(gridEl, sectionId, bp) {
    const fallback = DEFAULT_GRID_BREAKPOINTS[normalizeBreakpoint(bp)];
    let cfg = null;
    if (typeof this.options.getGridConfig === "function") {
      cfg = this.options.getGridConfig(sectionId, bp);
    }

    let columns = cfg?.columns;
    let rowHeight = cfg?.row_height;
    let gap = cfg?.gap;

    if (typeof getComputedStyle === "function" && gridEl) {
      const cs = getComputedStyle(gridEl);
      if (!isPositiveFinite(columns)) {
        columns = parseFloat(cs.getPropertyValue("--hgrid-cols"));
      }
      if (!isPositiveFinite(rowHeight)) {
        rowHeight = parseFloat(cs.getPropertyValue("--hgrid-row-h"));
      }
      if (!isNonNegativeFinite(gap)) {
        const gVar = parseFloat(cs.getPropertyValue("--hgrid-gap"));
        gap = Number.isFinite(gVar) ? gVar : parseFloat(cs.columnGap || cs.gap);
      }
    }

    columns = clampInt(columns, MIN_COL_SPAN, MAX_COL_SPAN, fallback.columns);
    rowHeight = clampInt(rowHeight, 32, 320, fallback.row_height);
    gap = clampInt(gap, 0, 48, fallback.gap);

    const rect = gridEl && typeof gridEl.getBoundingClientRect === "function"
      ? gridEl.getBoundingClientRect()
      : { width: columns * 80, height: rowHeight * 4, left: 0, top: 0 };

    const colWidth = Math.max(16, (rect.width - gap * Math.max(0, columns - 1)) / columns);
    const colStep = Math.max(16, colWidth + gap);
    const rowStep = Math.max(24, rowHeight + gap);

    return { columns, rowHeight, gap, rect, colWidth, colStep, rowStep };
  }

  _readCardSpan(itemEl, cardId, bp, maxCols) {
    if (typeof this.options.getCardSpan === "function") {
      const s = this.options.getCardSpan(cardId, bp);
      if (s && typeof s === "object") {
        const fullWidth = Boolean(s.full_width);
        return {
          col_span: fullWidth ? maxCols : clampInt(s.col_span, 1, maxCols, Math.min(2, maxCols)),
          row_span: clampInt(s.row_span, 1, MAX_ROW_SPAN, 1),
          full_width: fullWidth,
        };
      }
    }

    const fullWidth = itemEl?.dataset?.fullWidth === "true";
    const colSpan = fullWidth
      ? maxCols
      : clampInt(itemEl?.dataset?.colSpan, 1, maxCols, Math.min(2, maxCols));
    const rowSpan = clampInt(itemEl?.dataset?.rowSpan, 1, MAX_ROW_SPAN, 1);
    return { col_span: colSpan, row_span: rowSpan, full_width: fullWidth };
  }

  _attachWindowListeners() {
    if (typeof window === "undefined") return;
    window.addEventListener("pointermove", this._onWindowPointerMove, { passive: false });
    window.addEventListener("pointerup", this._onWindowPointerUp);
    window.addEventListener("pointercancel", this._onWindowPointerCancel);
    window.addEventListener("keydown", this._onWindowKeyDown);
  }

  _detachWindowListeners() {
    if (typeof window === "undefined") return;
    window.removeEventListener("pointermove", this._onWindowPointerMove);
    window.removeEventListener("pointerup", this._onWindowPointerUp);
    window.removeEventListener("pointercancel", this._onWindowPointerCancel);
    window.removeEventListener("keydown", this._onWindowKeyDown);
  }

  // -------------------------------------------------------------------------
  // Pointer Down Routing (Resize vs Drag)
  // -------------------------------------------------------------------------

  _handlePointerDown(ev) {
    if (this._destroyed || !this._enabled) return;
    if (ev.pointerType === "mouse" && ev.button !== 0) return;

    const target = ev.target;
    if (!target || target.nodeType !== 1) return;

    // 1. Check resize handle first
    const handleEl = closestWithin(target, ".hgrid-rh, [data-resize-dir]", this.container);
    if (handleEl) {
      const itemEl = closestWithin(handleEl, ".hgrid-item[data-card-id]", this.container);
      const gridEl = itemEl ? closestWithin(itemEl, ".hgrid[data-section-id]", this.container) : null;
      if (itemEl && gridEl) {
        this._startResize(ev, handleEl, itemEl, gridEl);
      }
      return;
    }

    // 2. Ignore clicks on interactive controls unless inside an explicit drag handle
    const explicitDragHandle = closestWithin(target, "[data-hgrid-drag-handle]", this.container);
    if (!explicitDragHandle) {
      const interactive = closestWithin(
        target,
        "button, input, select, textarea, a, [data-no-drag], .hgrid-quick-controls",
        this.container
      );
      if (interactive) return;
    }

    const itemEl = closestWithin(target, ".hgrid-item[data-card-id]", this.container);
    const gridEl = itemEl ? closestWithin(itemEl, ".hgrid[data-section-id]", this.container) : null;
    if (!itemEl || !gridEl) return;

    this._prepareDrag(ev, itemEl, gridEl);
  }

  // -------------------------------------------------------------------------
  // Resize Lifecycle
  // -------------------------------------------------------------------------

  _startResize(ev, handleEl, itemEl, gridEl) {
    this._cancelActiveGesture();

    const dir =
      handleEl.dataset?.resizeDir ||
      (handleEl.classList.contains("hgrid-rh-se")
        ? "se"
        : handleEl.classList.contains("hgrid-rh-s")
          ? "s"
          : "e");

    const cardId = itemEl.dataset.cardId;
    const sectionId = gridEl.dataset.sectionId || itemEl.dataset.sectionId || "";
    const bp = this._resolveBreakpoint(gridEl);
    const metrics = this._measureGrid(gridEl, sectionId, bp);
    const span = this._readCardSpan(itemEl, cardId, bp, metrics.columns);

    ev.preventDefault();
    ev.stopPropagation();

    try {
      if (typeof handleEl.setPointerCapture === "function" && ev.pointerId !== undefined) {
        handleEl.setPointerCapture(ev.pointerId);
      }
    } catch {
      // Ignore synthetic pointer events without active capture
    }

    const badgeEl = this._ensureSpanBadge(itemEl, span.col_span, span.row_span);
    itemEl.classList.add("hgrid-resizing");
    gridEl.classList.add("hgrid-active-edit");

    this._activeResize = {
      cardId,
      sectionId,
      bp,
      dir,
      handleEl,
      itemEl,
      gridEl,
      badgeEl,
      pointerId: ev.pointerId,
      startX: ev.clientX,
      startY: ev.clientY,
      startColSpan: span.col_span,
      startRowSpan: span.row_span,
      curColSpan: span.col_span,
      curRowSpan: span.row_span,
      prevStyleCol: itemEl.style.gridColumn,
      prevStyleRow: itemEl.style.gridRow,
      metrics,
      latestX: ev.clientX,
      latestY: ev.clientY,
    };

    this._attachWindowListeners();
  }

  _ensureSpanBadge(itemEl, colSpan, rowSpan) {
    if (!itemEl || typeof document === "undefined") return null;
    let badge = itemEl.querySelector(":scope > .hgrid-span-badge");
    if (!badge) {
      badge = document.createElement("div");
      badge.className = "hgrid-span-badge";
      badge.setAttribute("aria-live", "polite");
      itemEl.appendChild(badge);
    }
    badge.textContent = `${colSpan} × ${rowSpan}`;
    return badge;
  }

  _updateResizeFrame() {
    const st = this._activeResize;
    if (!st) return;

    const dx = st.latestX - st.startX;
    const dy = st.latestY - st.startY;
    const { columns, colStep, rowStep } = st.metrics;

    let nextCol = st.startColSpan;
    let nextRow = st.startRowSpan;

    if (st.dir === "e" || st.dir === "se") {
      nextCol = clampInt(st.startColSpan + Math.round(dx / colStep), MIN_COL_SPAN, columns, st.startColSpan);
    }
    if (st.dir === "s" || st.dir === "se") {
      nextRow = clampInt(st.startRowSpan + Math.round(dy / rowStep), MIN_ROW_SPAN, MAX_ROW_SPAN, st.startRowSpan);
    }

    if (nextCol !== st.curColSpan || nextRow !== st.curRowSpan) {
      st.curColSpan = nextCol;
      st.curRowSpan = nextRow;

      st.itemEl.style.gridColumn = `span ${nextCol}`;
      st.itemEl.style.gridRow = `span ${nextRow}`;
      st.itemEl.style.setProperty("--hgrid-col-span", String(nextCol));
      st.itemEl.style.setProperty("--hgrid-row-span", String(nextRow));
      if (st.badgeEl) {
        st.badgeEl.textContent = `${nextCol} × ${nextRow}`;
      }

      if (typeof this.options.onResizePreview === "function") {
        this.options.onResizePreview(st.cardId, nextCol, nextRow, {
          bp: st.bp,
          sectionId: st.sectionId,
          gridCols: columns,
          densityClass: computeCardDensityClass(nextCol, nextRow, columns),
        });
      }
    }
  }

  _finishResize(cancelled) {
    const st = this._activeResize;
    if (!st) return;
    this._activeResize = null;

    if (this._rafHandle) {
      rafCancel(this._rafHandle);
      this._rafHandle = null;
    }
    this._detachWindowListeners();

    try {
      if (st.handleEl && typeof st.handleEl.releasePointerCapture === "function" && st.pointerId !== undefined) {
        st.handleEl.releasePointerCapture(st.pointerId);
      }
    } catch {
      // Ignore if capture was already released
    }

    st.itemEl.classList.remove("hgrid-resizing");
    st.gridEl.classList.remove("hgrid-active-edit");
    if (st.badgeEl && st.badgeEl.parentNode) {
      st.badgeEl.parentNode.removeChild(st.badgeEl);
    }

    if (cancelled) {
      st.itemEl.style.gridColumn = st.prevStyleCol;
      st.itemEl.style.gridRow = st.prevStyleRow;
      if (typeof this.options.onResizePreview === "function") {
        this.options.onResizePreview(st.cardId, st.startColSpan, st.startRowSpan, {
          bp: st.bp,
          sectionId: st.sectionId,
          cancelled: true,
        });
      }
      return;
    }

    if (st.curColSpan !== st.startColSpan || st.curRowSpan !== st.startRowSpan) {
      st.itemEl.dataset.colSpan = String(st.curColSpan);
      st.itemEl.dataset.rowSpan = String(st.curRowSpan);
      if (typeof this.options.onResizeCommit === "function") {
        this.options.onResizeCommit(st.cardId, st.bp, st.curColSpan, st.curRowSpan, {
          sectionId: st.sectionId,
          prevColSpan: st.startColSpan,
          prevRowSpan: st.startRowSpan,
          gridCols: st.metrics.columns,
          source: "pointer",
        });
      }
    }
  }

  // -------------------------------------------------------------------------
  // Drag-and-Drop Reorder Lifecycle
  // -------------------------------------------------------------------------

  _prepareDrag(ev, itemEl, gridEl) {
    this._cancelActiveGesture();

    const cardId = itemEl.dataset.cardId;
    const sourceSectionId = gridEl.dataset.sectionId || itemEl.dataset.sectionId || "";
    const siblings = Array.from(gridEl.querySelectorAll(":scope > .hgrid-item[data-card-id]"));
    const sourceIndex = siblings.indexOf(itemEl);

    const rect = typeof itemEl.getBoundingClientRect === "function"
      ? itemEl.getBoundingClientRect()
      : { left: ev.clientX, top: ev.clientY, width: 140, height: 80 };

    this._activeDrag = {
      cardId,
      sourceSectionId,
      sourceIndex,
      itemEl,
      sourceGridEl: gridEl,
      pointerId: ev.pointerId,
      startX: ev.clientX,
      startY: ev.clientY,
      latestX: ev.clientX,
      latestY: ev.clientY,
      offsetX: ev.clientX - rect.left,
      offsetY: ev.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      started: false,
      ghostEl: null,
      dropTargetEl: null,
      activeGridEl: null,
      targetSectionId: sourceSectionId,
      targetIndex: sourceIndex,
    };

    this._attachWindowListeners();
  }

  _activateDrag(st) {
    st.started = true;
    st.itemEl.classList.add("hgrid-dragging");

    if (typeof document !== "undefined" && document.body) {
      const ghost = st.itemEl.cloneNode(true);
      ghost.classList.remove("hgrid-dragging");
      ghost.classList.add("hgrid-drag-ghost");
      ghost.style.position = "fixed";
      ghost.style.left = "0";
      ghost.style.top = "0";
      ghost.style.width = `${Math.max(40, st.width)}px`;
      ghost.style.height = `${Math.max(40, st.height)}px`;
      ghost.style.margin = "0";
      ghost.style.pointerEvents = "none";
      ghost.style.zIndex = "10000";
      ghost.style.transform = `translate3d(${st.latestX - st.offsetX}px, ${st.latestY - st.offsetY}px, 0) scale(0.98)`;
      document.body.appendChild(ghost);
      st.ghostEl = ghost;
    }
  }

  _updateDragFrame() {
    const st = this._activeDrag;
    if (!st || !st.started) return;

    if (st.ghostEl) {
      st.ghostEl.style.transform = `translate3d(${st.latestX - st.offsetX}px, ${st.latestY - st.offsetY}px, 0) scale(0.98)`;
    }

    if (!this.container || typeof this.container.querySelectorAll !== "function") return;
    const grids = Array.from(this.container.querySelectorAll(".hgrid[data-section-id]"));
    if (grids.length === 0) return;

    // Pick grid under pointer (with slight tolerance, falling back to closest grid)
    let hitGrid = null;
    let bestDist = Infinity;

    for (const g of grids) {
      const r = g.getBoundingClientRect();
      const pad = 16;
      const inX = st.latestX >= r.left - pad && st.latestX <= r.right + pad;
      const inY = st.latestY >= r.top - pad && st.latestY <= r.bottom + pad;
      if (inX && inY) {
        hitGrid = g;
        break;
      }
      const cx = Math.max(r.left, Math.min(st.latestX, r.right));
      const cy = Math.max(r.top, Math.min(st.latestY, r.bottom));
      const dist = Math.hypot(st.latestX - cx, st.latestY - cy);
      if (dist < bestDist) {
        bestDist = dist;
        if (dist < 120) hitGrid = g;
      }
    }

    if (!hitGrid) return;

    const targetSectionId = hitGrid.dataset.sectionId || "";
    const otherItems = Array.from(hitGrid.querySelectorAll(":scope > .hgrid-item[data-card-id]"))
      .filter((el) => el !== st.itemEl);

    // Compute insertion index from spatial reading order
    let targetIndex = otherItems.length;
    let highlightEl = null;

    for (let i = 0; i < otherItems.length; i++) {
      const r = otherItems[i].getBoundingClientRect();
      const midX = r.left + r.width / 2;
      const midY = r.top + r.height / 2;
      const sameRowBand = st.latestY >= r.top - 8 && st.latestY <= r.bottom + 8;

      if (st.latestY < r.top - 8 || (sameRowBand && st.latestX < midX) || (!sameRowBand && st.latestY < midY && st.latestX < r.right)) {
        targetIndex = i;
        highlightEl = otherItems[i];
        break;
      }
    }

    if (st.activeGridEl && st.activeGridEl !== hitGrid) {
      st.activeGridEl.classList.remove("hgrid-section-drop-active");
    }
    hitGrid.classList.add("hgrid-section-drop-active");
    st.activeGridEl = hitGrid;

    if (st.dropTargetEl && st.dropTargetEl !== highlightEl) {
      st.dropTargetEl.classList.remove("hgrid-drop-target");
    }
    if (highlightEl) {
      highlightEl.classList.add("hgrid-drop-target");
    }
    st.dropTargetEl = highlightEl;

    if (targetSectionId !== st.targetSectionId || targetIndex !== st.targetIndex) {
      st.targetSectionId = targetSectionId;
      st.targetIndex = targetIndex;
      if (typeof this.options.onMovePreview === "function") {
        this.options.onMovePreview(st.cardId, targetSectionId, targetIndex);
      }
    }
  }

  _finishDrag(cancelled) {
    const st = this._activeDrag;
    if (!st) return;
    this._activeDrag = null;

    if (this._rafHandle) {
      rafCancel(this._rafHandle);
      this._rafHandle = null;
    }
    this._detachWindowListeners();

    st.itemEl.classList.remove("hgrid-dragging");
    if (st.activeGridEl) {
      st.activeGridEl.classList.remove("hgrid-section-drop-active");
    }
    if (st.dropTargetEl) {
      st.dropTargetEl.classList.remove("hgrid-drop-target");
    }
    if (st.ghostEl && st.ghostEl.parentNode) {
      st.ghostEl.parentNode.removeChild(st.ghostEl);
    }

    if (!st.started) {
      if (!cancelled && typeof this.options.onSelectCard === "function") {
        this.options.onSelectCard(st.cardId, st.sourceSectionId);
      }
      return;
    }

    if (cancelled) return;

    const movedSection = st.targetSectionId && st.targetSectionId !== st.sourceSectionId;
    const movedIndex = st.targetIndex !== st.sourceIndex;
    if (st.targetSectionId && (movedSection || movedIndex)) {
      if (typeof this.options.onMoveCommit === "function") {
        this.options.onMoveCommit(st.cardId, st.targetSectionId, st.targetIndex);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Window Pointer & Escape Handlers
  // -------------------------------------------------------------------------

  _handleWindowPointerMove(ev) {
    if (this._activeResize) {
      ev.preventDefault();
      this._activeResize.latestX = ev.clientX;
      this._activeResize.latestY = ev.clientY;
      if (!this._rafHandle) {
        this._rafHandle = rafSchedule(() => {
          this._rafHandle = null;
          this._updateResizeFrame();
        });
      }
      return;
    }

    if (this._activeDrag) {
      const st = this._activeDrag;
      st.latestX = ev.clientX;
      st.latestY = ev.clientY;
      if (!st.started) {
        const dist = Math.hypot(ev.clientX - st.startX, ev.clientY - st.startY);
        if (dist >= this.options.dragDistanceThreshold) {
          this._activateDrag(st);
        } else {
          return;
        }
      }
      ev.preventDefault();
      if (!this._rafHandle) {
        this._rafHandle = rafSchedule(() => {
          this._rafHandle = null;
          this._updateDragFrame();
        });
      }
    }
  }

  _handleWindowPointerUp() {
    if (this._activeResize) {
      this._updateResizeFrame();
      this._finishResize(false);
    } else if (this._activeDrag) {
      if (this._activeDrag.started) {
        this._updateDragFrame();
      }
      this._finishDrag(false);
    }
  }

  _handleWindowPointerCancel() {
    this._cancelActiveGesture();
  }

  _handleWindowKeyDown(ev) {
    if (ev.key === "Escape") {
      this._cancelActiveGesture();
    }
  }

  _cancelActiveGesture() {
    if (this._activeResize) {
      this._finishResize(true);
    }
    if (this._activeDrag) {
      this._finishDrag(true);
    }
  }

  // -------------------------------------------------------------------------
  // Keyboard Editing & Inline Quick-Span Controls
  // -------------------------------------------------------------------------

  _handleClick(ev) {
    if (this._destroyed || !this._enabled) return;
    const btn = closestWithin(ev.target, "[data-hgrid-span-delta]", this.container);
    if (!btn) return;

    const itemEl = closestWithin(btn, ".hgrid-item[data-card-id]", this.container);
    const gridEl = itemEl ? closestWithin(itemEl, ".hgrid[data-section-id]", this.container) : null;
    if (!itemEl || !gridEl) return;

    ev.preventDefault();
    ev.stopPropagation();

    const cardId = btn.dataset.cardId || itemEl.dataset.cardId;
    const sectionId = gridEl.dataset.sectionId || "";
    const bp = this._resolveBreakpoint(gridEl);
    const metrics = this._measureGrid(gridEl, sectionId, bp);
    const cur = this._readCardSpan(itemEl, cardId, bp, metrics.columns);

    const dCol = parseInt(btn.dataset.colDelta || "0", 10) || 0;
    const dRow = parseInt(btn.dataset.rowDelta || "0", 10) || 0;
    const nextCol = clampInt(cur.col_span + dCol, MIN_COL_SPAN, metrics.columns, cur.col_span);
    const nextRow = clampInt(cur.row_span + dRow, MIN_ROW_SPAN, MAX_ROW_SPAN, cur.row_span);

    if (nextCol !== cur.col_span || nextRow !== cur.row_span) {
      itemEl.dataset.colSpan = String(nextCol);
      itemEl.dataset.rowSpan = String(nextRow);
      if (typeof this.options.onResizeCommit === "function") {
        this.options.onResizeCommit(cardId, bp, nextCol, nextRow, {
          sectionId,
          prevColSpan: cur.col_span,
          prevRowSpan: cur.row_span,
          gridCols: metrics.columns,
          source: "quick-button",
        });
      }
    }
  }

  _handleKeyDown(ev) {
    if (this._destroyed || !this._enabled) return;

    const key = ev.key;
    if (key !== "ArrowLeft" && key !== "ArrowRight" && key !== "ArrowUp" && key !== "ArrowDown") {
      return;
    }

    const target = ev.target;
    if (target && target.nodeType === 1) {
      const tag = target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable) {
        return;
      }
    }

    const itemEl = closestWithin(target, ".hgrid-item[data-card-id]", this.container);
    const gridEl = itemEl ? closestWithin(itemEl, ".hgrid[data-section-id]", this.container) : null;
    if (!itemEl || !gridEl) return;

    const cardId = itemEl.dataset.cardId;
    const sectionId = gridEl.dataset.sectionId || "";

    // Alt+Arrow or Shift+Arrow -> resize col_span / row_span
    if (ev.altKey || ev.shiftKey) {
      ev.preventDefault();
      const bp = this._resolveBreakpoint(gridEl);
      const metrics = this._measureGrid(gridEl, sectionId, bp);
      const cur = this._readCardSpan(itemEl, cardId, bp, metrics.columns);

      let nextCol = cur.col_span;
      let nextRow = cur.row_span;

      if (key === "ArrowRight") nextCol = clampInt(cur.col_span + 1, MIN_COL_SPAN, metrics.columns, cur.col_span);
      else if (key === "ArrowLeft") nextCol = clampInt(cur.col_span - 1, MIN_COL_SPAN, metrics.columns, cur.col_span);
      else if (key === "ArrowDown") nextRow = clampInt(cur.row_span + 1, MIN_ROW_SPAN, MAX_ROW_SPAN, cur.row_span);
      else if (key === "ArrowUp") nextRow = clampInt(cur.row_span - 1, MIN_ROW_SPAN, MAX_ROW_SPAN, cur.row_span);

      if (nextCol !== cur.col_span || nextRow !== cur.row_span) {
        itemEl.dataset.colSpan = String(nextCol);
        itemEl.dataset.rowSpan = String(nextRow);
        if (typeof this.options.onResizeCommit === "function") {
          this.options.onResizeCommit(cardId, bp, nextCol, nextRow, {
            sectionId,
            prevColSpan: cur.col_span,
            prevRowSpan: cur.row_span,
            gridCols: metrics.columns,
            source: "keyboard",
          });
        }
      }
      return;
    }

    // Plain Arrow keys -> reorder card within section (or jump across adjacent sections)
    if (!ev.ctrlKey && !ev.metaKey) {
      const items = Array.from(gridEl.querySelectorAll(":scope > .hgrid-item[data-card-id]"));
      const curIdx = items.indexOf(itemEl);
      if (curIdx === -1) return;

      const delta = key === "ArrowLeft" || key === "ArrowUp" ? -1 : 1;
      const nextIdx = curIdx + delta;

      if (nextIdx >= 0 && nextIdx < items.length) {
        ev.preventDefault();
        if (typeof this.options.onMoveCommit === "function") {
          this.options.onMoveCommit(cardId, sectionId, nextIdx);
        }
        return;
      }

      // Cross-section keyboard move when pressing past the start/end of a section
      if (this.container && typeof this.container.querySelectorAll === "function") {
        const allGrids = Array.from(this.container.querySelectorAll(".hgrid[data-section-id]"));
        const gIdx = allGrids.indexOf(gridEl);
        const adjGrid = allGrids[gIdx + delta];
        if (adjGrid) {
          ev.preventDefault();
          const adjSectionId = adjGrid.dataset.sectionId || "";
          const adjItems = adjGrid.querySelectorAll(":scope > .hgrid-item[data-card-id]");
          const targetIdx = delta < 0 ? adjItems.length : 0;
          if (typeof this.options.onMoveCommit === "function") {
            this.options.onMoveCommit(cardId, adjSectionId, targetIdx);
          }
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 5. Comprehensive Responsive Grid & Visual Editor CSS (`GRID_CSS`)
// ---------------------------------------------------------------------------

export const GRID_CSS = `
/* --- Container & Safe Area Guarantees (Zero Horizontal Overflow) --- */
.hgrid-view,
.hgrid-section,
.hgrid,
.hgrid-item,
.hgrid-item > *,
.hgrid-sec-head {
  box-sizing: border-box;
  max-width: 100%;
}

.hgrid-view {
  width: 100%;
  min-width: 0;
  overflow-x: clip;
  padding-left: env(safe-area-inset-left, 0px);
  padding-right: env(safe-area-inset-right, 0px);
  padding-bottom: env(safe-area-inset-bottom, 0px);
}

.hgrid-section {
  width: 100%;
  min-width: 0;
  margin-bottom: var(--hemma-section-gap, 22px);
}

.hgrid-section--full {
  grid-column: 1 / -1;
  width: 100%;
}

.hgrid-section--collapsed > .hgrid {
  display: none;
}

/* --- Section Headings & Edit Controls --- */
.hgrid-sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 32px;
  margin: 0 0 10px 0;
  padding: 2px 2px;
  color: var(--el-1, #fff);
}

.hgrid-sec-head-main {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.hgrid-sec-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.hgrid-align-left .hgrid-sec-head-main { align-items: flex-start; text-align: left; }
.hgrid-align-left .hgrid-sec-title-row { justify-content: flex-start; }
.hgrid-align-center .hgrid-sec-head-main { align-items: center; text-align: center; }
.hgrid-align-center .hgrid-sec-title-row { justify-content: center; }
.hgrid-align-right .hgrid-sec-head-main { align-items: flex-end; text-align: right; }
.hgrid-align-right .hgrid-sec-title-row { justify-content: flex-end; }

.hgrid-sec-icon {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  color: var(--hemma-icon-color, var(--el-2, rgba(235, 235, 245, 0.72)));
  --mdc-icon-size: 18px;
}

.hgrid-sec-title {
  margin: 0;
  font-size: calc(15px * var(--hemma-font-scale, 1));
  font-weight: 600;
  letter-spacing: -0.01em;
  line-height: 1.25;
  color: inherit;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hgrid-sec-untitled {
  opacity: 0.55;
  font-style: italic;
  font-weight: 400;
}

.hgrid-sec-desc {
  margin: 0;
  font-size: calc(12.5px * var(--hemma-font-scale, 1));
  line-height: 1.35;
  color: var(--el-2, rgba(235, 235, 245, 0.65));
  overflow-wrap: anywhere;
}

.hgrid-sec-collapse-btn {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--el-2, rgba(235, 235, 245, 0.72));
  width: 28px;
  height: 28px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 0;
  flex: 0 0 auto;
  transition: background 140ms ease, color 140ms ease;
}

.hgrid-sec-collapse-btn:hover {
  background: rgba(127, 127, 127, 0.16);
  color: var(--el-1, #fff);
}

.hgrid-sec-chevron {
  display: inline-flex;
  transition: transform 180ms ease;
}

.hgrid-sec-head--collapsed .hgrid-sec-chevron {
  transform: rotate(-90deg);
}

.hgrid-sec-head--hidden-heading {
  opacity: 0.62;
  padding: 6px 10px;
  border-radius: 10px;
  border: 1px dashed rgba(127, 127, 127, 0.4);
  background: rgba(127, 127, 127, 0.08);
}

.hgrid-sec-head--hidden-section {
  opacity: 0.48;
}

.hgrid-sec-pill {
  flex: 0 0 auto;
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
  padding: 3px 7px;
  border-radius: 999px;
  background: rgba(127, 127, 127, 0.22);
  color: var(--el-2, rgba(235, 235, 245, 0.8));
}

.hgrid-sec-pill--warn {
  background: rgba(255, 159, 10, 0.22);
  color: #ffb340;
}

.hgrid-sec-actions {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.hgrid-sec-btn {
  appearance: none;
  border: 1px solid rgba(127, 127, 127, 0.24);
  background: rgba(127, 127, 127, 0.12);
  color: var(--el-1, #fff);
  min-width: 32px;
  min-height: 32px;
  padding: 0 6px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background 140ms ease, border-color 140ms ease, transform 100ms ease;
}

.hgrid-sec-btn:hover:not(:disabled) {
  background: rgba(127, 127, 127, 0.24);
  border-color: var(--acc, #5ad8e6);
}

.hgrid-sec-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.hgrid-sec-btn--danger:hover:not(:disabled) {
  background: rgba(255, 69, 58, 0.22);
  border-color: rgba(255, 69, 58, 0.65);
  color: #ff6961;
}

/* --- Responsive CSS Grid --- */
.hgrid {
  display: grid;
  grid-template-columns: repeat(var(--hgrid-cols, 12), minmax(0, 1fr));
  grid-auto-rows: var(--hgrid-row-h, 72px);
  grid-auto-flow: dense;
  gap: var(--hgrid-gap, 12px);
  width: 100%;
  min-width: 0;
  position: relative;
  align-items: stretch;
  justify-items: stretch;
}

.hgrid-item {
  position: relative;
  min-width: 0;
  min-height: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  border-radius: var(--hemma-radius, 18px);
  container-type: inline-size;
  z-index: 1;
}

.hgrid-item > *:not(.hgrid-rh):not(.hgrid-span-badge):not(.hgrid-quick-controls) {
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
}

/* --- Adaptive Internal Card Density Hints --- */
.hgrid-compact {
  --hgrid-card-pad: 8px;
  --hgrid-card-gap: 4px;
  --hgrid-card-title-size: 12px;
  --hgrid-card-sub-size: 11px;
  --hgrid-card-icon-size: 20px;
  --hgrid-card-dir: column;
}

.hgrid-standard {
  --hgrid-card-pad: 12px;
  --hgrid-card-gap: 8px;
  --hgrid-card-title-size: 14px;
  --hgrid-card-sub-size: 12px;
  --hgrid-card-icon-size: 24px;
  --hgrid-card-dir: row;
}

.hgrid-wide {
  --hgrid-card-pad: 12px 16px;
  --hgrid-card-gap: 12px;
  --hgrid-card-title-size: 15px;
  --hgrid-card-sub-size: 12.5px;
  --hgrid-card-icon-size: 26px;
  --hgrid-card-dir: row;
}

.hgrid-tall {
  --hgrid-card-pad: 14px 12px;
  --hgrid-card-gap: 10px;
  --hgrid-card-title-size: 14px;
  --hgrid-card-sub-size: 12px;
  --hgrid-card-icon-size: 28px;
  --hgrid-card-dir: column;
}

.hgrid-expanded {
  --hgrid-card-pad: 16px;
  --hgrid-card-gap: 12px;
  --hgrid-card-title-size: 16px;
  --hgrid-card-sub-size: 13px;
  --hgrid-card-icon-size: 28px;
  --hgrid-card-dir: column;
}

.hgrid-full {
  --hgrid-card-pad: 14px 16px;
  --hgrid-card-gap: 12px;
  --hgrid-card-title-size: 15px;
  --hgrid-card-sub-size: 13px;
  --hgrid-card-icon-size: 26px;
  --hgrid-card-dir: row;
}

/* --- Visual Edit Mode: Snapped Grid Guides --- */
.hgrid.hgrid-editing {
  min-height: calc(var(--hgrid-row-h, 72px) * 2 + var(--hgrid-gap, 12px));
  padding: 4px;
  border-radius: calc(var(--hemma-radius, 18px) + 4px);
  transition: background 140ms ease, outline-color 140ms ease;
}

.hgrid-guides {
  position: absolute;
  inset: 4px;
  display: grid;
  grid-template-columns: repeat(var(--hgrid-cols, 12), minmax(0, 1fr));
  grid-auto-rows: var(--hgrid-row-h, 72px);
  gap: var(--hgrid-gap, 12px);
  pointer-events: none;
  z-index: 0;
}

.hgrid-guide-cell {
  border-radius: calc(var(--hemma-radius, 18px) * 0.65);
  border: 1px dashed rgba(127, 127, 127, 0.24);
  background: rgba(127, 127, 127, 0.04);
}

.hgrid.hgrid-active-edit .hgrid-guide-cell {
  border-color: color-mix(in srgb, var(--acc, #5ad8e6) 45%, transparent);
  background: color-mix(in srgb, var(--acc, #5ad8e6) 6%, transparent);
}

.hgrid.hgrid-editing > .hgrid-item {
  cursor: grab;
  user-select: none;
  -webkit-user-select: none;
  outline: 1.5px solid rgba(127, 127, 127, 0.28);
  outline-offset: -1.5px;
  transition: outline-color 140ms ease, box-shadow 140ms ease, opacity 140ms ease;
}

.hgrid.hgrid-editing > .hgrid-item:hover {
  outline-color: var(--acc, #5ad8e6);
}

/* --- Keyboard Focus Accessibility --- */
.hgrid-item:focus-visible,
.hgrid-sec-btn:focus-visible,
.hgrid-sec-collapse-btn:focus-visible,
.hgrid-qbtn:focus-visible {
  outline: 2.5px solid var(--acc, #5ad8e6);
  outline-offset: 2px;
  z-index: 5;
}

/* --- Drag-and-Drop Placeholder, Ghost & Drop Indicator --- */
.hgrid-dragging {
  opacity: 0.34 !important;
  outline: 2px dashed var(--acc, #5ad8e6) !important;
  outline-offset: -2px;
  cursor: grabbing !important;
}

.hgrid-drag-ghost {
  box-shadow: 0 18px 42px rgba(0, 0, 0, 0.38), 0 0 0 2px var(--acc, #5ad8e6);
  border-radius: var(--hemma-radius, 18px);
  opacity: 0.94;
  overflow: hidden;
  will-change: transform;
}

.hgrid-drop-target {
  outline: 2.5px solid var(--acc, #5ad8e6) !important;
  outline-offset: -2px;
  box-shadow: inset 0 0 0 3px color-mix(in srgb, var(--acc, #5ad8e6) 22%, transparent);
}

.hgrid-section-drop-active {
  background: color-mix(in srgb, var(--acc, #5ad8e6) 8%, transparent);
  outline: 2px dashed color-mix(in srgb, var(--acc, #5ad8e6) 65%, transparent);
}

/* --- Interactive Resize Handles (E, S, SE) & Live Span Badge --- */
.hgrid-rh {
  position: absolute;
  z-index: 4;
  touch-action: none;
  opacity: 0;
  transition: opacity 140ms ease;
}

.hgrid.hgrid-editing > .hgrid-item:hover .hgrid-rh,
.hgrid.hgrid-editing > .hgrid-item:focus-within .hgrid-rh,
.hgrid.hgrid-editing > .hgrid-item.hgrid-resizing .hgrid-rh {
  opacity: 1;
}

.hgrid-rh-e {
  top: 12px;
  bottom: 24px;
  right: 0;
  width: 18px;
  cursor: ew-resize;
}

.hgrid-rh-e::after {
  content: "";
  position: absolute;
  right: 4px;
  top: 50%;
  transform: translateY(-50%);
  width: 4px;
  height: 24px;
  border-radius: 999px;
  background: var(--acc, #5ad8e6);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
}

.hgrid-rh-s {
  left: 12px;
  right: 24px;
  bottom: 0;
  height: 18px;
  cursor: ns-resize;
}

.hgrid-rh-s::after {
  content: "";
  position: absolute;
  bottom: 4px;
  left: 50%;
  transform: translateX(-50%);
  height: 4px;
  width: 24px;
  border-radius: 999px;
  background: var(--acc, #5ad8e6);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
}

.hgrid-rh-se {
  right: 0;
  bottom: 0;
  width: 24px;
  height: 24px;
  cursor: nwse-resize;
}

.hgrid-rh-se::after {
  content: "";
  position: absolute;
  right: 5px;
  bottom: 5px;
  width: 11px;
  height: 11px;
  border-right: 3px solid var(--acc, #5ad8e6);
  border-bottom: 3px solid var(--acc, #5ad8e6);
  border-bottom-right-radius: 4px;
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.35));
}

.hgrid-resizing {
  z-index: 6 !important;
  outline: 2px solid var(--acc, #5ad8e6) !important;
  outline-offset: -2px;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.28);
}

.hgrid-span-badge {
  position: absolute;
  top: 8px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 8;
  pointer-events: none;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.02em;
  line-height: 1.2;
  background: var(--acc, #5ad8e6);
  color: #0b1116;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.32);
  white-space: nowrap;
}

/* --- Inline Quick-Span Controls --- */
.hgrid-quick-controls {
  position: absolute;
  top: 6px;
  right: 6px;
  z-index: 5;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px;
  border-radius: 8px;
  background: rgba(18, 22, 28, 0.78);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  opacity: 0;
  pointer-events: none;
  transition: opacity 140ms ease;
}

.hgrid.hgrid-editing > .hgrid-item:hover .hgrid-quick-controls,
.hgrid.hgrid-editing > .hgrid-item:focus-within .hgrid-quick-controls {
  opacity: 1;
  pointer-events: auto;
}

.hgrid-qbtn {
  appearance: none;
  border: 0;
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
  font-size: 10.5px;
  font-weight: 600;
  min-width: 24px;
  min-height: 24px;
  padding: 0 5px;
  border-radius: 6px;
  cursor: pointer;
}

.hgrid-qbtn:hover:not(:disabled) {
  background: var(--acc, #5ad8e6);
  color: #0b1116;
}

.hgrid-qbtn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

/* --- Touch / Coarse Pointer Ergonomics (>= 32px Targets) --- */
@media (pointer: coarse) {
  .hgrid.hgrid-editing > .hgrid-item .hgrid-rh,
  .hgrid.hgrid-editing > .hgrid-item .hgrid-quick-controls {
    opacity: 0.92;
    pointer-events: auto;
  }

  .hgrid-rh-e {
    width: 32px;
    top: 8px;
    bottom: 32px;
  }

  .hgrid-rh-s {
    height: 32px;
    left: 8px;
    right: 32px;
  }

  .hgrid-rh-se {
    width: 34px;
    height: 34px;
  }

  .hgrid-sec-btn,
  .hgrid-sec-collapse-btn {
    min-width: 40px;
    min-height: 40px;
  }

  .hgrid-qbtn {
    min-width: 32px;
    min-height: 32px;
    font-size: 11.5px;
  }
}

/* --- Landscape & Reduced Motion Support --- */
@media (orientation: landscape) and (max-height: 500px) {
  .hgrid-section {
    margin-bottom: 14px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .hgrid-sec-chevron,
  .hgrid-sec-btn,
  .hgrid-rh,
  .hgrid-quick-controls,
  .hgrid.hgrid-editing > .hgrid-item {
    transition: none !important;
  }
}
`;
