/**
 * Hemma Native Dashboard — Consolidated 4-Mode Visual & Settings Editor
 *
 * Pure ES module (browser + Node.js v26 compatible, zero external build dependencies).
 * Implements four distinct, cleanly separated editing modes:
 *   1. Edit View (`mode: "view"`) — sticky toolbar, breakpoint live preview, grid guides, undo/redo, Save/Cancel
 *   2. Dashboard Settings (`mode: "settings"`) — tabbed drawer covering every v3 schema setting + History/Backup
 *   3. Card Settings (`mode: "card"`) — contextual drawer for entity, type, responsive dimensions, & type options
 *   4. Section Settings (`mode: "section"`) — contextual drawer for heading, visibility, alignment, collapsible, density
 */

import { deepClone, getPath, setPath, DEFAULT_BREAKPOINTS } from "./native-store.js";
import { BUILTIN_BADGE_IDS, resolveBadgeOrder } from "./native-badges.js";
import { ACCENT_PRESETS, PALETTE_PRESETS, BG_COLORS } from "./native-appearance.js";
import {
  BREAKPOINTS,
  SIZE_PRESETS,
  resolveGridConfig,
  resolveCardSpan,
  normalizeSection,
  createCustomSection,
  renameSection,
  updateSection,
  deleteSection,
  reorderSections,
  resizeCardSpan,
  applySizePreset,
} from "./native-grid.js";
import { COVER_VARIANTS } from "./native-cover-card.js";

// ---------------------------------------------------------------------------
// Constants & Metadata
// ---------------------------------------------------------------------------

export const EDITOR_MODES = Object.freeze(["closed", "view", "settings", "card", "section"]);

export const SETTINGS_TABS = Object.freeze([
  Object.freeze({ id: "appearance", label: "Appearance" }),
  Object.freeze({ id: "badges", label: "Badges" }),
  Object.freeze({ id: "cameras", label: "Cameras" }),
  Object.freeze({ id: "grid", label: "Grid & Layout" }),
  Object.freeze({ id: "rooms", label: "Rooms" }),
  Object.freeze({ id: "general", label: "General" }),
  Object.freeze({ id: "history", label: "History & Backup" }),
]);

export const CARD_TYPES = Object.freeze([
  Object.freeze({ id: "tile", label: "Device Tile" }),
  Object.freeze({ id: "light", label: "Light" }),
  Object.freeze({ id: "cover", label: "Cover (3-Button)" }),
  Object.freeze({ id: "camera", label: "Camera" }),
  Object.freeze({ id: "thermostat", label: "Thermostat / Climate" }),
  Object.freeze({ id: "lock", label: "Lock" }),
  Object.freeze({ id: "media", label: "Media Player" }),
  Object.freeze({ id: "fan", label: "Fan" }),
  Object.freeze({ id: "air_purifier", label: "Air Purifier" }),
  Object.freeze({ id: "humidifier", label: "Humidifier" }),
  Object.freeze({ id: "vacuum", label: "Vacuum" }),
  Object.freeze({ id: "plant", label: "Plant" }),
  Object.freeze({ id: "energy", label: "Energy" }),
  Object.freeze({ id: "battery", label: "Battery" }),
  Object.freeze({ id: "network", label: "Network" }),
  Object.freeze({ id: "server", label: "Server" }),
  Object.freeze({ id: "updates", label: "Updates" }),
  Object.freeze({ id: "sensor", label: "Sensor" }),
  Object.freeze({ id: "entity_actions", label: "Entity Actions" }),
  Object.freeze({ id: "custom", label: "Custom" }),
]);

const BUILTIN_BADGE_LABELS = Object.freeze({
  climate: "Climate",
  lights: "Lights",
  people: "People",
  media: "Media",
  security: "Security",
  energy: "Energy",
  covers: "Covers",
});

const BADGE_CONDITIONS = Object.freeze([
  { id: "always", label: "Always show" },
  { id: "when_available", label: "When available" },
  { id: "when_state", label: "When state equals…" },
  { id: "when_not_state", label: "When state is not…" },
  { id: "when_above", label: "When numeric value is above…" },
  { id: "when_below", label: "When numeric value is below…" },
]);

const BADGE_TAP_ACTIONS = Object.freeze([
  { id: "more-info", label: "More Info dialog" },
  { id: "toggle", label: "Toggle entity" },
  { id: "navigate", label: "Navigate to view" },
  { id: "call-service", label: "Call HA service" },
  { id: "none", label: "None" },
]);

const BADGE_COLORS = Object.freeze([
  "", "accent", "teal", "cyan", "blue", "indigo", "purple", "pink", "red", "orange", "amber", "yellow", "green", "mint", "gray",
]);

const PREVIEW_WIDTHS = Object.freeze({
  mobile: 390,
  tablet: 834,
  desktop: null,
});

const ENTITY_ID_RE = /^[a-z0-9_]+\.[a-z0-9_]+$/;
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

// ---------------------------------------------------------------------------
// Pure Helpers (Browser + Node.js testable)
// ---------------------------------------------------------------------------

function esc(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function slug(input, fallback = "item") {
  const s = String(input || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 28);
  return s || fallback;
}

function randId(prefix, seed = "") {
  const tok = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${slug(seed, "item")}_${tok}`.slice(0, 60);
}

function parseCsvList(str) {
  return String(str || "")
    .split(/[,\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function getPreviewWidthForBreakpoint(bp) {
  return Object.prototype.hasOwnProperty.call(PREVIEW_WIDTHS, bp) ? PREVIEW_WIDTHS[bp] : null;
}

export function inferCardTypeFromEntity(entityId) {
  const dom = String(entityId || "").split(".")[0].toLowerCase();
  const map = {
    light: "light",
    cover: "cover",
    camera: "camera",
    climate: "thermostat",
    lock: "lock",
    media_player: "media",
    fan: "fan",
    humidifier: "humidifier",
    vacuum: "vacuum",
    plant: "plant",
    update: "updates",
    sensor: "sensor",
    binary_sensor: "sensor",
  };
  return map[dom] || "tile";
}

export function createCardForEntity(entityId, overrides = {}) {
  const eid = String(entityId || "").trim();
  const type = overrides.type || inferCardTypeFromEntity(eid);
  const isCover = type === "cover";
  const isCam = type === "camera";
  const defaultLayout = isCam
    ? {
        mobile: { col_span: 4, row_span: 3, full_width: true },
        tablet: { col_span: 4, row_span: 3, full_width: false },
        desktop: { col_span: 4, row_span: 3, full_width: false },
      }
    : isCover
      ? {
          mobile: { col_span: 4, row_span: 2, full_width: true },
          tablet: { col_span: 4, row_span: 2, full_width: false },
          desktop: { col_span: 4, row_span: 2, full_width: false },
        }
      : {
          mobile: { col_span: 2, row_span: 1, full_width: false },
          tablet: { col_span: 2, row_span: 1, full_width: false },
          desktop: { col_span: 2, row_span: 1, full_width: false },
        };

  return {
    id: overrides.id || randId("card", eid || type),
    type,
    entity: eid,
    name: overrides.name || "",
    icon: overrides.icon || "",
    enabled: overrides.enabled !== false,
    show_when: overrides.show_when || "always",
    favorite: Boolean(overrides.favorite),
    category: overrides.category || "",
    layout: overrides.layout ? deepClone(overrides.layout) : defaultLayout,
    options: {
      ...(isCover ? { variant: "standard", show_position: true, show_slider: false, show_tilt: false, confirm_open: false } : {}),
      ...(isCam ? { aspect_ratio: "16:9", display_mode: "snapshot", refresh_seconds: 10, preview_from: "" } : {}),
      ...(overrides.options || {}),
    },
  };
}

export function createCustomBadge(partial = {}) {
  const id = SAFE_ID_RE.test(String(partial.id || ""))
    ? String(partial.id)
    : randId("badge", partial.name || partial.entity || "status");
  const cond = String(partial.condition || partial.visibility || "always").toLowerCase();
  const isAlways = !cond || cond === "always";
  return {
    id,
    entity: String(partial.entity || "").trim(),
    name: String(partial.name || "").trim(),
    icon: String(partial.icon || "").trim(),
    color: String(partial.color || "").trim(),
    unit: partial.unit != null ? String(partial.unit) : "",
    precision: partial.precision === "" || partial.precision == null ? null : Math.max(0, Math.min(4, Math.round(Number(partial.precision)))),
    enabled: partial.enabled !== false,
    visibility: cond || "always",
    condition: cond || "always",
    condition_value: partial.condition_value != null ? String(partial.condition_value) : "",
    visibility_value: partial.condition_value != null ? String(partial.condition_value) : "",
    tap_action:
      partial.tap_action && typeof partial.tap_action === "object"
        ? deepClone(partial.tap_action)
        : { action: "more-info" },
    time_entity: partial.time_entity ? String(partial.time_entity).trim() : null,
    rooms: Array.isArray(partial.rooms) && partial.rooms.length ? partial.rooms.slice() : ["home"],
    order: Number.isFinite(Number(partial.order)) ? Number(partial.order) : 100,
    states: partial.states && typeof partial.states === "object" ? deepClone(partial.states) : {},
  };
}

export function validateCustomBadgeDraft(badge) {
  const errors = [];
  if (!badge || typeof badge !== "object") return ["Badge must be an object"];
  if (!SAFE_ID_RE.test(String(badge.id || ""))) {
    errors.push("Badge ID must be alphanumeric, hyphens, or underscores.");
  }
  if (!ENTITY_ID_RE.test(String(badge.entity || "").trim())) {
    errors.push("Entity must be a valid entity_id (e.g. sensor.power_total).");
  }
  if (badge.precision !== null && badge.precision !== undefined && badge.precision !== "") {
    const p = Number(badge.precision);
    if (!Number.isInteger(p) || p < 0 || p > 4) {
      errors.push("Precision must be an integer between 0 and 4.");
    }
  }
  return errors;
}

export function createRoomConfig(partial = {}, hass = null) {
  const name = String(partial.name || "New Room").trim() || "New Room";
  const id = SAFE_ID_RE.test(String(partial.id || "")) ? String(partial.id) : slug(name, "room");
  const areaId = partial.area_id || "";
  const cards = [];

  if (areaId && hass && hass.entities && hass.states) {
    const devs = hass.devices || {};
    const supported = new Set([
      "light", "switch", "cover", "climate", "fan", "lock",
      "media_player", "humidifier", "vacuum", "camera", "sensor",
    ]);
    for (const [eid, reg] of Object.entries(hass.entities)) {
      if (!reg || reg.hidden || reg.hidden_by || reg.disabled || reg.disabled_by) continue;
      const eArea = reg.area_id || (reg.device_id && devs[reg.device_id] ? devs[reg.device_id].area_id : null);
      if (eArea !== areaId) continue;
      const dom = eid.split(".")[0];
      if (!supported.has(dom) || !hass.states[eid]) continue;
      cards.push(createCardForEntity(eid));
      if (cards.length >= 24) break;
    }
  }

  return {
    id,
    name,
    icon: String(partial.icon || "mdi:sofa"),
    image: String(partial.image || ""),
    image_night: String(partial.image_night || ""),
    motion_entity: String(partial.motion_entity || ""),
    smart_sort: partial.smart_sort !== false,
    badges: {},
    now_playing: {},
    sections: [
      createCustomSection({
        id: `sec_${slug(id)}_devices`,
        title: "Devices",
        show_heading: true,
        cards,
      }),
    ],
  };
}

export function filterEntities(hass, query = "", domains = null, limit = 80) {
  const states = (hass && hass.states) || {};
  const q = String(query || "").trim().toLowerCase();
  const domSet = Array.isArray(domains) && domains.length ? new Set(domains) : null;
  const out = [];
  for (const [eid, st] of Object.entries(states)) {
    const dom = eid.split(".")[0];
    if (domSet && !domSet.has(dom)) continue;
    const fn = String((st && st.attributes && st.attributes.friendly_name) || "");
    if (q && !eid.toLowerCase().includes(q) && !fn.toLowerCase().includes(q)) continue;
    out.push({ entity_id: eid, name: fn || eid, domain: dom, state: st ? st.state : "" });
  }
  out.sort((a, b) => a.name.localeCompare(b.name));
  return out.slice(0, limit);
}

export function getViewSections(config, roomId = null) {
  if (!config || typeof config !== "object") return [];
  if (roomId) {
    const room = (config.rooms || []).find((r) => r && r.id === roomId);
    return room && Array.isArray(room.sections) ? room.sections : [];
  }
  return (config.views && config.views.home && Array.isArray(config.views.home.sections))
    ? config.views.home.sections
    : [];
}

export function setViewSections(config, sections, roomId = null) {
  if (roomId) {
    if (!Array.isArray(config.rooms)) config.rooms = [];
    const idx = config.rooms.findIndex((r) => r && r.id === roomId);
    if (idx !== -1) config.rooms[idx].sections = sections;
    return;
  }
  if (!config.views) config.views = {};
  if (!config.views.home) config.views.home = { id: "home", title: "Home", icon: "mdi:home", sections: [] };
  config.views.home.sections = sections;
}

export function findSectionLocation(config, sectionId, roomId = null) {
  const secs = getViewSections(config, roomId);
  const idx = secs.findIndex((s) => s && s.id === sectionId);
  if (idx !== -1) return { roomId, sectionIndex: idx, section: secs[idx] };
  return null;
}

export function findCardLocation(config, cardId, roomId = null) {
  const secs = getViewSections(config, roomId);
  for (let si = 0; si < secs.length; si++) {
    const cards = Array.isArray(secs[si] && secs[si].cards) ? secs[si].cards : [];
    const ci = cards.findIndex((c) => c && c.id === cardId);
    if (ci !== -1) {
      return { roomId, sectionId: secs[si].id, sectionIndex: si, cardIndex: ci, card: cards[ci], section: secs[si] };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Consolidated 4-Mode Editor Controller (`HemmaNativeEditor`)
// ---------------------------------------------------------------------------

export class HemmaNativeEditor {
  constructor(opts = {}) {
    this._store = opts.store;
    this._getHass = opts.getHass || (() => null);
    this._getRoomId = opts.getRoomId || (() => null);
    this._getLiveBreakpoint = opts.getLiveBreakpoint || (() => "desktop");
    this._onStateChange = opts.onStateChange || (() => {});
    this._onNotify = opts.onNotify || (() => {});
    this._toolbarMount = opts.toolbarMount || null;
    this._overlayMount = opts.overlayMount || null;

    this._mode = "closed"; // "closed" | "view" | "settings" | "card" | "section"
    this._returnToView = false;
    this._settingsTab = "appearance";
    this._previewBreakpoint = null; // null = follow live viewport, or "mobile" | "tablet" | "desktop"
    this._showGridGuides = true;

    this._selectedCardId = null;
    this._selectedSectionId = null;
    this._cardDimBp = "desktop";
    this._addCardSectionId = null;
    this._entityQuery = "";
    this._editingBadgeId = null;
    this._badgeRoomScope = "home";
    this._editingRoomId = null;

    this._images = [];
    this._imagesLoaded = false;
    this._historyItems = [];
    this._historyLoaded = false;
    this._conflictError = null;
    this._errorMessage = "";
    this._destroyed = false;

    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onToolbarClick = this._handleToolbarClick.bind(this);
    this._onOverlayClick = this._handleOverlayClick.bind(this);
    this._onOverlayInput = this._handleOverlayInput.bind(this);
    this._onOverlayChange = this._handleOverlayChange.bind(this);

    if (typeof window !== "undefined") {
      window.addEventListener("keydown", this._onKeyDown);
    }
    this._bindMounts();
  }

  // ---- Getters ----

  get mode() {
    return this._mode;
  }

  get isOpen() {
    return this._mode !== "closed";
  }

  get isViewEditMode() {
    return this._mode === "view" || this._returnToView;
  }

  get previewBreakpoint() {
    return this._previewBreakpoint;
  }

  get effectiveBreakpoint() {
    return this._previewBreakpoint || this._getLiveBreakpoint() || "desktop";
  }

  get showGridGuides() {
    return this._showGridGuides;
  }

  get settingsTab() {
    return this._settingsTab;
  }

  setMounts(toolbarMount, overlayMount) {
    this._unbindMounts();
    this._toolbarMount = toolbarMount;
    this._overlayMount = overlayMount;
    this._bindMounts();
    this.renderToolbar();
    this.renderOverlay();
  }

  _bindMounts() {
    if (this._toolbarMount) {
      this._toolbarMount.addEventListener("click", this._onToolbarClick);
    }
    if (this._overlayMount) {
      this._overlayMount.addEventListener("click", this._onOverlayClick);
      this._overlayMount.addEventListener("input", this._onOverlayInput);
      this._overlayMount.addEventListener("change", this._onOverlayChange);
    }
  }

  _unbindMounts() {
    if (this._toolbarMount) {
      this._toolbarMount.removeEventListener("click", this._onToolbarClick);
    }
    if (this._overlayMount) {
      this._overlayMount.removeEventListener("click", this._onOverlayClick);
      this._overlayMount.removeEventListener("input", this._onOverlayInput);
      this._overlayMount.removeEventListener("change", this._onOverlayChange);
    }
  }

  // ---- Mode Transitions ----

  openViewEdit() {
    if (!this._store.isEditing) this._store.beginEdit();
    this._mode = "view";
    this._returnToView = true;
    this._selectedCardId = null;
    this._selectedSectionId = null;
    this._addCardSectionId = null;
    this._errorMessage = "";
    this._conflictError = null;
    this._emitAndRender();
  }

  openDashboardSettings(tab = "appearance") {
    if (!this._store.isEditing) this._store.beginEdit();
    this._returnToView = this._mode === "view" || this._returnToView;
    this._mode = "settings";
    this._settingsTab = SETTINGS_TABS.some((t) => t.id === tab) ? tab : "appearance";
    this._errorMessage = "";
    this._conflictError = null;
    if (this._settingsTab === "appearance" || this._settingsTab === "rooms") {
      this._loadImages();
    }
    if (this._settingsTab === "history") {
      this._loadHistory();
    }
    this._emitAndRender();
  }

  openCardSettings(cardId) {
    if (!this._store.isEditing) this._store.beginEdit();
    this._returnToView = true;
    this._mode = "card";
    this._selectedCardId = cardId;
    this._cardDimBp = this.effectiveBreakpoint;
    this._entityQuery = "";
    this._errorMessage = "";
    this._emitAndRender();
  }

  openSectionSettings(sectionId) {
    if (!this._store.isEditing) this._store.beginEdit();
    this._returnToView = true;
    this._mode = "section";
    this._selectedSectionId = sectionId;
    this._errorMessage = "";
    this._emitAndRender();
  }

  openAddCardModal(sectionId = null) {
    if (!this._store.isEditing) this._store.beginEdit();
    const cfg = this._store.activeConfig;
    const secs = getViewSections(cfg, this._getRoomId());
    const targetSec = sectionId || (secs.find((s) => s.type === "favorites" || s.type === "custom") || secs[0])?.id || "__auto__";
    this._addCardSectionId = targetSec;
    this._entityQuery = "";
    this.renderOverlay();
  }

  closeSubDrawer() {
    this._addCardSectionId = null;
    this._conflictError = null;
    this._errorMessage = "";
    if (this._mode === "card" || this._mode === "section" || (this._mode === "settings" && this._returnToView)) {
      this._mode = "view";
      this._selectedCardId = null;
      this._selectedSectionId = null;
      this._emitAndRender();
    } else if (this._mode === "settings") {
      this.cancelEditing();
    }
  }

  cancelEditing() {
    this._store.cancelDraft();
    this._mode = "closed";
    this._returnToView = false;
    this._previewBreakpoint = null;
    this._selectedCardId = null;
    this._selectedSectionId = null;
    this._addCardSectionId = null;
    this._conflictError = null;
    this._errorMessage = "";
    this._emitAndRender();
  }

  async saveEditing(opts = {}) {
    this._errorMessage = "";
    this._conflictError = null;
    this.renderToolbar();
    try {
      const res = await this._store.saveDraft(opts.note || "Edited dashboard", {
        force: Boolean(opts.force),
        keepEditing: false,
      });
      this._mode = "closed";
      this._returnToView = false;
      this._previewBreakpoint = null;
      this._selectedCardId = null;
      this._selectedSectionId = null;
      this._addCardSectionId = null;
      this._emitAndRender();
      this._onNotify(res && res.merged ? "Saved and merged concurrent changes." : "Dashboard saved.", "success");
      return { ok: true, result: res };
    } catch (err) {
      if (err && err.isConflict) {
        this._conflictError = err;
      } else {
        const details = err && err.details && Array.isArray(err.details.errors)
          ? err.details.errors.join("\n")
          : "";
        this._errorMessage = details ? `${err.message}: ${details}` : (err && err.message) || "Failed to save changes.";
      }
      this.renderToolbar();
      this.renderOverlay();
      this._onNotify(this._errorMessage || "Save conflict detected.", "error");
      return { ok: false, error: err };
    }
  }

  // ---- Toolbar Status Sync (no drawer DOM teardown) ----

  syncToolbarState() {
    this.renderToolbar();
  }

  _emitAndRender() {
    this.renderToolbar();
    this.renderOverlay();
    this._onStateChange({
      mode: this._mode,
      isViewEditMode: this.isViewEditMode,
      previewBreakpoint: this._previewBreakpoint,
      effectiveBreakpoint: this.effectiveBreakpoint,
      showGridGuides: this._showGridGuides,
    });
  }

  // ---- Keyboard Shortcuts ----

  _handleKeyDown(ev) {
    if (this._destroyed || !this.isOpen) return;
    if (ev.key === "Escape") {
      if (this._conflictError || this._addCardSectionId) {
        this._conflictError = null;
        this._addCardSectionId = null;
        this.renderOverlay();
        return;
      }
      if (this._mode === "card" || this._mode === "section" || this._mode === "settings") {
        ev.preventDefault();
        this.closeSubDrawer();
      }
      return;
    }

    const isMod = ev.metaKey || ev.ctrlKey;
    if (!isMod || ev.key.toLowerCase() !== "z") return;

    const active = (ev.composedPath && ev.composedPath()[0]) || ev.target;
    if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.isContentEditable)) {
      return;
    }

    ev.preventDefault();
    if (ev.shiftKey) {
      if (this._store.redo()) {
        this.renderToolbar();
        if (this._mode !== "view" && this._mode !== "closed") this.renderOverlay();
      }
    } else {
      if (this._store.undo()) {
        this.renderToolbar();
        if (this._mode !== "view" && this._mode !== "closed") this.renderOverlay();
      }
    }
  }

  // ---- Async Backend Helpers (Images & History) ----

  async _loadImages(force = false) {
    if (this._imagesLoaded && !force) return;
    const hass = this._getHass();
    if (!hass || typeof hass.fetchWithAuth !== "function") return;
    try {
      const resp = await hass.fetchWithAuth("/api/hemma/images");
      if (resp && resp.ok) {
        const data = await resp.json();
        this._images = Array.isArray(data.images) ? data.images : [];
        this._imagesLoaded = true;
        if (this._mode === "settings" && (this._settingsTab === "appearance" || this._settingsTab === "rooms")) {
          this.renderOverlay();
        }
      }
    } catch (_) {}
  }

  async _uploadImage(file, name, variant = "day") {
    const hass = this._getHass();
    if (!hass || typeof hass.fetchWithAuth !== "function" || !file) return null;
    const safeName = slug(name || file.name.replace(/\.[^.]+$/, ""), "room").replace(/_/g, "-").slice(0, 50);
    const fd = new FormData();
    fd.append("name", safeName);
    fd.append("variant", variant === "night" ? "night" : "day");
    fd.append("file", file);
    try {
      const resp = await hass.fetchWithAuth("/api/hemma/images", { method: "POST", body: fd });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        this._errorMessage = data.message || "Image upload failed.";
        this.renderOverlay();
        return null;
      }
      this._images = Array.isArray(data.images) ? data.images : this._images;
      this._imagesLoaded = true;
      const uploaded = this._images.find((im) => im.name === safeName);
      this._onNotify(`Uploaded photo "${safeName}" (${variant}).`, "success");
      return uploaded ? (variant === "night" ? uploaded.night : uploaded.day) || safeName : safeName;
    } catch (err) {
      this._errorMessage = err.message || "Image upload failed.";
      this.renderOverlay();
      return null;
    }
  }

  async _loadHistory() {
    try {
      this._historyItems = await this._store.listHistory();
      this._historyLoaded = true;
      if (this._mode === "settings" && this._settingsTab === "history") {
        this.renderOverlay();
      }
    } catch (err) {
      this._errorMessage = err.message || "Unable to load history.";
      this.renderOverlay();
    }
  }

  // ---- Section & Card Mutations ----

  addSection(title = "New Section") {
    const roomId = this._getRoomId();
    const sec = createCustomSection({ title });
    this._store.updateDraft((draft) => {
      const secs = getViewSections(draft, roomId).slice();
      secs.push(sec);
      setViewSections(draft, secs, roomId);
    }, "Add section");
    this.openSectionSettings(sec.id);
  }

  addCardToSection(sectionId, entityId) {
    const roomId = this._getRoomId();
    const card = createCardForEntity(entityId);
    this._store.updateDraft((draft) => {
      let secs = getViewSections(draft, roomId).slice();
      let idx = secs.findIndex((s) => s && s.id === sectionId);
      if (idx === -1) {
        const created = createCustomSection({ title: "Devices" });
        secs.push(created);
        idx = secs.length - 1;
      }
      const nextCards = Array.isArray(secs[idx].cards) ? secs[idx].cards.slice() : [];
      nextCards.push(card);
      secs[idx] = { ...secs[idx], cards: nextCards };
      setViewSections(draft, secs, roomId);
    }, "Add card");
    this._addCardSectionId = null;
    this.openCardSettings(card.id);
  }

  removeCard(cardId) {
    const roomId = this._getRoomId();
    this._store.updateDraft((draft) => {
      const secs = getViewSections(draft, roomId).map((s) => ({
        ...s,
        cards: (s.cards || []).filter((c) => c && c.id !== cardId),
      }));
      setViewSections(draft, secs, roomId);
    }, "Remove card");
    if (this._selectedCardId === cardId) {
      this._selectedCardId = null;
      this._mode = "view";
      this._emitAndRender();
    }
  }

  // ---- Rendering: 1. Sticky Edit View Toolbar ----

  renderToolbar() {
    if (!this._toolbarMount) return;
    if (!this.isViewEditMode && this._mode !== "view") {
      this._toolbarMount.innerHTML = "";
      return;
    }

    const dirtyCount = this._store.changedPaths.length;
    const isDirty = this._store.isDirty;
    const bp = this._previewBreakpoint || "desktop";
    const saving = this._store.isSaving;

    this._toolbarMount.innerHTML = `
      <div class="hed-bar" role="toolbar" aria-label="Edit View Toolbar">
        <div class="hed-bar-group">
          <span class="hed-pill ${isDirty ? "hed-pill--dirty" : ""}" aria-live="polite">
            <span class="hed-dot"></span>
            ${isDirty ? `Unsaved (${dirtyCount})` : "Editing"}
          </span>
          <div class="hed-seg" role="group" aria-label="Preview breakpoint">
            ${["desktop", "tablet", "mobile"]
              .map((b) => {
                const active = (this._previewBreakpoint || "desktop") === b;
                const lbl = b.charAt(0).toUpperCase() + b.slice(1);
                return `<button type="button" class="hed-seg-btn ${active ? "is-on" : ""}" data-ed="bp" data-bp="${b}" aria-pressed="${active}" title="Preview ${lbl} layout">${lbl}</button>`;
              })
              .join("")}
          </div>
          <button type="button" class="hed-btn ${this._showGridGuides ? "is-on" : ""}" data-ed="guides" aria-pressed="${this._showGridGuides}" title="Toggle grid guides">Guides</button>
        </div>
        <div class="hed-bar-group">
          <button type="button" class="hed-btn" data-ed="undo" ${this._store.canUndo ? "" : "disabled"} title="Undo (Ctrl/Cmd+Z)" aria-label="Undo">Undo</button>
          <button type="button" class="hed-btn" data-ed="redo" ${this._store.canRedo ? "" : "disabled"} title="Redo (Ctrl/Cmd+Shift+Z)" aria-label="Redo">Redo</button>
          <button type="button" class="hed-btn" data-ed="add-section" title="Add a new section">+ Section</button>
          <button type="button" class="hed-btn" data-ed="add-card" title="Add a card to a section">+ Card</button>
          <button type="button" class="hed-btn" data-ed="settings" title="Open Dashboard Settings">Settings</button>
          <button type="button" class="hed-btn hed-btn--ghost" data-ed="cancel" ${saving ? "disabled" : ""} title="Discard unsaved changes">Cancel</button>
          <button type="button" class="hed-btn hed-btn--primary" data-ed="save" ${saving ? "disabled" : ""} title="Save dashboard changes">${saving ? "Saving…" : "Save"}</button>
        </div>
      </div>
    `;
  }

  // ---- Rendering: 2. Drawers & Modals ----

  renderOverlay() {
    if (!this._overlayMount) return;

    const parts = [];
    if (this._mode === "settings") {
      parts.push(this._renderSettingsDrawer());
    } else if (this._mode === "card" && this._selectedCardId) {
      parts.push(this._renderCardDrawer());
    } else if (this._mode === "section" && this._selectedSectionId) {
      parts.push(this._renderSectionDrawer());
    }

    if (this._addCardSectionId) {
      parts.push(this._renderAddCardModal());
    }
    if (this._conflictError) {
      parts.push(this._renderConflictModal());
    }

    this._overlayMount.innerHTML = parts.join("");
  }

  _renderErrorBanner() {
    if (!this._errorMessage) return "";
    return `<div class="hed-alert hed-alert--err" role="alert">
      <span>${esc(this._errorMessage)}</span>
      <button type="button" class="hed-icon-btn" data-ed="dismiss-err" aria-label="Dismiss error">&times;</button>
    </div>`;
  }

  // ---- 2A. Dashboard Settings Drawer ----

  _renderSettingsDrawer() {
    const cfg = this._store.activeConfig || {};
    const tabNav = SETTINGS_TABS.map(
      (t) =>
        `<button type="button" class="hed-tab ${this._settingsTab === t.id ? "is-on" : ""}" data-ed="tab" data-tab="${t.id}" role="tab" aria-selected="${this._settingsTab === t.id}">${esc(t.label)}</button>`
    ).join("");

    let body = "";
    switch (this._settingsTab) {
      case "appearance":
        body = this._renderTabAppearance(cfg);
        break;
      case "badges":
        body = this._renderTabBadges(cfg);
        break;
      case "cameras":
        body = this._renderTabCameras(cfg);
        break;
      case "grid":
        body = this._renderTabGrid(cfg);
        break;
      case "rooms":
        body = this._renderTabRooms(cfg);
        break;
      case "general":
        body = this._renderTabGeneral(cfg);
        break;
      case "history":
        body = this._renderTabHistory(cfg);
        break;
      default:
        body = "";
    }

    const isDirty = this._store.isDirty;
    return `
      <div class="hed-backdrop" data-ed="close-drawer"></div>
      <aside class="hed-drawer hed-drawer--wide" role="dialog" aria-modal="true" aria-label="Dashboard Settings">
        <header class="hed-drawer-head">
          <div>
            <h2>Dashboard Settings</h2>
            <p class="hed-sub">Changes preview live immediately. Save to persist across all devices.</p>
          </div>
          <div class="hed-head-actions">
            <button type="button" class="hed-btn hed-btn--ghost" data-ed="cancel">Cancel</button>
            <button type="button" class="hed-btn hed-btn--primary" data-ed="save" ${this._store.isSaving ? "disabled" : ""}>${this._store.isSaving ? "Saving…" : isDirty ? "Save Changes" : "Save"}</button>
            <button type="button" class="hed-icon-btn" data-ed="close-drawer" aria-label="Close settings">&times;</button>
          </div>
        </header>
        ${this._renderErrorBanner()}
        <nav class="hed-tabs" role="tablist" aria-label="Settings sections">${tabNav}</nav>
        <div class="hed-drawer-body">${body}</div>
      </aside>
    `;
  }

  _renderTabAppearance(cfg) {
    const a = cfg.appearance || {};
    const mob = a.mobile_overrides || {};
    const opacityPct = Math.round(Number(a.card_opacity ?? 0.85) * 100);
    const radius = Number(a.border_radius ?? 18);
    const fontScale = Number(a.font_scale ?? 1.0);
    const imgOpts = [
      `<option value="">None</option>`,
      `<option value="home" ${a.background_image === "home" ? "selected" : ""}>Default Home</option>`,
      ...this._images.map((im) => {
        const val = im.day || im.name;
        const sel = a.background_image === val || a.background_image === im.name ? "selected" : "";
        return `<option value="${esc(val)}" ${sel}>${esc(im.name)}</option>`;
      }),
    ].join("");

    const nightImgOpts = [
      `<option value="">Same as day</option>`,
      ...this._images
        .filter((im) => im.night)
        .map((im) => `<option value="${esc(im.night)}" ${a.background_image_night === im.night ? "selected" : ""}>${esc(im.name)} (Night)</option>`),
    ].join("");

    const accentSwatches = Object.entries(ACCENT_PRESETS)
      .filter(([k]) => k !== "background")
      .map(([k, hex]) => {
        const active = String(a.accent_color || "").toLowerCase() === k || a.accent_color === hex;
        return `<button type="button" class="hed-swatch ${active ? "is-on" : ""}" style="background:${esc(hex)}" data-ed="set-path" data-path="appearance.accent_color" data-val="${esc(k)}" title="${esc(k)}" aria-label="Accent ${esc(k)}"></button>`;
      })
      .join("");

    return `
      <section class="hed-sec">
        <h3>Visual Style & Theme</h3>
        <div class="hed-grid2">
          <label class="hed-field">
            <span>Style</span>
            <select data-path="appearance.style">
              <option value="glass" ${a.style === "glass" ? "selected" : ""}>Glass</option>
              <option value="minimal" ${a.style === "minimal" ? "selected" : ""}>Minimal</option>
            </select>
          </label>
          <label class="hed-field">
            <span>Theme Mode</span>
            <select data-path="appearance.theme_mode">
              <option value="auto" ${a.theme_mode === "auto" ? "selected" : ""}>Auto (Follow HA)</option>
              <option value="light" ${a.theme_mode === "light" ? "selected" : ""}>Light</option>
              <option value="dark" ${a.theme_mode === "dark" ? "selected" : ""}>Dark</option>
            </select>
          </label>
          <label class="hed-field">
            <span>Backdrop (Desktop / Tablet)</span>
            <select data-path="appearance.backdrop">
              <option value="photo" ${a.backdrop === "photo" ? "selected" : ""}>Photo</option>
              <option value="gradient" ${a.backdrop === "gradient" ? "selected" : ""}>Gradient</option>
              <option value="color" ${a.backdrop === "color" ? "selected" : ""}>Solid Color</option>
            </select>
          </label>
          <label class="hed-field">
            <span>Phone Backdrop</span>
            <select data-path="appearance.backdrop_phone">
              <option value="photo" ${a.backdrop_phone === "photo" ? "selected" : ""}>Photo</option>
              <option value="gradient" ${a.backdrop_phone === "gradient" ? "selected" : ""}>Gradient</option>
              <option value="color" ${a.backdrop_phone === "color" ? "selected" : ""}>Solid Color</option>
            </select>
          </label>
          <label class="hed-field">
            <span>Background Palette</span>
            <select data-path="appearance.background_palette">
              ${Object.keys(PALETTE_PRESETS)
                .map((p) => `<option value="${esc(p)}" ${a.background_palette === p ? "selected" : ""}>${esc(p.charAt(0).toUpperCase() + p.slice(1))}</option>`)
                .join("")}
            </select>
          </label>
          <label class="hed-field">
            <span>Background Color</span>
            <select data-path="appearance.background_color">
              <option value="">Default</option>
              ${Object.keys(BG_COLORS)
                .map((c) => `<option value="${esc(c)}" ${a.background_color === c ? "selected" : ""}>${esc(c.charAt(0).toUpperCase() + c.slice(1))}</option>`)
                .join("")}
            </select>
          </label>
        </div>
      </section>

      <section class="hed-sec">
        <h3>Background Photos</h3>
        <div class="hed-grid2">
          <label class="hed-field">
            <span>Day Background Image</span>
            <select data-path="appearance.background_image">${imgOpts}</select>
          </label>
          <label class="hed-field">
            <span>Night Background Image</span>
            <select data-path="appearance.background_image_night">${nightImgOpts}</select>
          </label>
        </div>
        <div class="hed-upload-row">
          <input type="text" id="hed-img-name" placeholder="Photo name (e.g. living-room)" aria-label="Upload photo name" />
          <select id="hed-img-variant" aria-label="Photo variant">
            <option value="day">Day</option>
            <option value="night">Night</option>
          </select>
          <label class="hed-btn">
            Upload Photo
            <input type="file" accept=".jpg,.jpeg,.png,.webp" data-ed-upload="global" hidden />
          </label>
        </div>
      </section>

      <section class="hed-sec">
        <h3>Colors & Surfaces</h3>
        <div class="hed-field">
          <span>Accent Color</span>
          <div class="hed-swatches">${accentSwatches}</div>
        </div>
        <div class="hed-grid2">
          <label class="hed-field">
            <span>Custom Accent (Hex / CSS)</span>
            <input type="text" data-path="appearance.accent_color" value="${esc(a.accent_color || "")}" placeholder="#FF9230 or blue" />
          </label>
          <label class="hed-toggle">
            <input type="checkbox" data-path="appearance.accent_match_artwork" ${a.accent_match_artwork ? "checked" : ""} />
            <span>Match Accent to Media Artwork</span>
          </label>
          <label class="hed-field">
            <span>Glass Text Color</span>
            <select data-path="appearance.text_color_glass">
              <option value="auto" ${a.text_color_glass === "auto" ? "selected" : ""}>Auto</option>
              <option value="white" ${a.text_color_glass === "white" ? "selected" : ""}>White</option>
              <option value="dark" ${a.text_color_glass === "dark" ? "selected" : ""}>Dark</option>
            </select>
          </label>
          <label class="hed-field">
            <span>Minimal Text Color</span>
            <select data-path="appearance.text_color_minimal">
              <option value="auto" ${a.text_color_minimal === "auto" ? "selected" : ""}>Auto</option>
              <option value="white" ${a.text_color_minimal === "white" ? "selected" : ""}>White</option>
              <option value="dark" ${a.text_color_minimal === "dark" ? "selected" : ""}>Dark</option>
            </select>
          </label>
          <label class="hed-field">
            <span>Phone Minimal Text Color</span>
            <select data-path="appearance.text_color_minimal_phone">
              <option value="auto" ${a.text_color_minimal_phone === "auto" ? "selected" : ""}>Auto</option>
              <option value="white" ${a.text_color_minimal_phone === "white" ? "selected" : ""}>White</option>
              <option value="dark" ${a.text_color_minimal_phone === "dark" ? "selected" : ""}>Dark</option>
            </select>
          </label>
          <label class="hed-field">
            <span>Sidebar Background</span>
            <input type="text" data-path="appearance.sidebar_color" value="${esc(a.sidebar_color || "")}" placeholder="Auto (e.g. rgba(18,20,24,0.72))" />
          </label>
          <label class="hed-field">
            <span>Sidebar Icon Color</span>
            <input type="text" data-path="appearance.sidebar_icon_color" value="${esc(a.sidebar_icon_color || "")}" placeholder="Auto (uses accent)" />
          </label>
          <label class="hed-field">
            <span>Icon Color</span>
            <input type="text" data-path="appearance.icon_color" value="${esc(a.icon_color || "")}" placeholder="Auto" />
          </label>
          <label class="hed-field">
            <span>Card Background</span>
            <input type="text" data-path="appearance.card_background" value="${esc(a.card_background || "")}" placeholder="Auto (e.g. #1c1e22)" />
          </label>
        </div>
      </section>

      <section class="hed-sec">
        <h3>Geometry, Typography & Performance</h3>
        <div class="hed-grid2">
          <label class="hed-field">
            <span>Card Opacity: <strong data-val-for="appearance.card_opacity">${opacityPct}%</strong></span>
            <input type="range" min="0" max="100" step="1" value="${opacityPct}" data-path="appearance.card_opacity" data-scale="0.01" />
          </label>
          <label class="hed-field">
            <span>Border Radius: <strong data-val-for="appearance.border_radius">${radius}px</strong></span>
            <input type="range" min="0" max="32" step="1" value="${radius}" data-path="appearance.border_radius" data-type="int" />
          </label>
          <label class="hed-field">
            <span>Font Family</span>
            <select data-path="appearance.font">
              <option value="hanken" ${a.font === "hanken" || a.font === "hanken-grotesk" ? "selected" : ""}>Hanken Grotesk</option>
              <option value="default" ${a.font === "default" ? "selected" : ""}>SF Pro / Default</option>
              <option value="inter" ${a.font === "inter" ? "selected" : ""}>Inter</option>
              <option value="system" ${a.font === "system" ? "selected" : ""}>System UI</option>
            </select>
          </label>
          <label class="hed-field">
            <span>Font Scale: <strong data-val-for="appearance.font_scale">${fontScale.toFixed(2)}×</strong></span>
            <input type="range" min="0.85" max="1.25" step="0.05" value="${fontScale}" data-path="appearance.font_scale" data-type="float" />
          </label>
          <label class="hed-field">
            <span>Spacing</span>
            <select data-path="appearance.spacing">
              <option value="compact" ${a.spacing === "compact" ? "selected" : ""}>Compact</option>
              <option value="normal" ${a.spacing === "normal" ? "selected" : ""}>Normal</option>
              <option value="relaxed" ${a.spacing === "relaxed" ? "selected" : ""}>Relaxed</option>
            </select>
          </label>
          <label class="hed-field">
            <span>Performance Mode</span>
            <select data-path="appearance.performance">
              <option value="auto" ${a.performance === "auto" ? "selected" : ""}>Auto</option>
              <option value="full" ${a.performance === "full" ? "selected" : ""}>Off (Full Blur & FX)</option>
              <option value="reduced" ${a.performance === "reduced" ? "selected" : ""}>On (Reduced Blur)</option>
            </select>
          </label>
          <label class="hed-field">
            <span>Home Layout (Desktop)</span>
            <select data-path="appearance.home_layout">
              <option value="overview" ${a.home_layout === "overview" ? "selected" : ""}>Overview (Sidebar)</option>
              <option value="rooms" ${a.home_layout === "rooms" ? "selected" : ""}>Focus (Rooms Pill Nav)</option>
              <option value="favorites" ${a.home_layout === "favorites" ? "selected" : ""}>Favorites</option>
              <option value="combined" ${a.home_layout === "combined" ? "selected" : ""}>Combined</option>
            </select>
          </label>
          <label class="hed-field">
            <span>Home Layout (Tablet)</span>
            <select data-path="appearance.home_layout_tablet">
              <option value="overview" ${a.home_layout_tablet === "overview" ? "selected" : ""}>Overview</option>
              <option value="rooms" ${a.home_layout_tablet === "rooms" ? "selected" : ""}>Focus (Rooms)</option>
              <option value="favorites" ${a.home_layout_tablet === "favorites" ? "selected" : ""}>Favorites</option>
              <option value="combined" ${a.home_layout_tablet === "combined" ? "selected" : ""}>Combined</option>
            </select>
          </label>
          <label class="hed-field">
            <span>Tile Width</span>
            <select data-path="appearance.tile_width">
              <option value="auto" ${a.tile_width === "auto" ? "selected" : ""}>Auto</option>
              <option value="compact" ${a.tile_width === "compact" ? "selected" : ""}>Compact</option>
              <option value="normal" ${a.tile_width === "normal" ? "selected" : ""}>Normal</option>
              <option value="wide" ${a.tile_width === "wide" ? "selected" : ""}>Wide</option>
            </select>
          </label>
        </div>
      </section>

      <section class="hed-sec">
        <h3>Mobile Overrides</h3>
        <div class="hed-grid2">
          <label class="hed-field">
            <span>Mobile Spacing</span>
            <select data-path="appearance.mobile_overrides.spacing">
              <option value="">Inherit</option>
              <option value="compact" ${mob.spacing === "compact" ? "selected" : ""}>Compact</option>
              <option value="normal" ${mob.spacing === "normal" ? "selected" : ""}>Normal</option>
              <option value="relaxed" ${mob.spacing === "relaxed" ? "selected" : ""}>Relaxed</option>
            </select>
          </label>
          <label class="hed-field">
            <span>Mobile Border Radius (px)</span>
            <input type="number" min="0" max="32" data-path="appearance.mobile_overrides.border_radius" data-type="opt-int" value="${mob.border_radius != null ? esc(mob.border_radius) : ""}" placeholder="Inherit" />
          </label>
        </div>
      </section>
    `;
  }

  _renderTabBadges(cfg) {
    const rooms = Array.isArray(cfg.rooms) ? cfg.rooms : [];
    const scope = this._badgeRoomScope || "home";
    const isRoom = scope !== "home";
    const roomIdx = isRoom ? rooms.findIndex((r) => r && r.id === scope) : -1;
    const basePrefix = isRoom && roomIdx !== -1 ? `rooms.${roomIdx}.badges` : "badges";
    const order = resolveBadgeOrder(cfg, isRoom ? scope : null);
    const builtinMap = (isRoom && roomIdx !== -1 ? (rooms[roomIdx].badges && rooms[roomIdx].badges.builtin) : (cfg.badges && cfg.badges.builtin)) || {};
    const globalBuiltin = (cfg.badges && cfg.badges.builtin) || {};

    const builtinRows = order
      .map((key, i) => {
        const bCfg = builtinMap[key] || {};
        const enabled = bCfg.enabled !== undefined ? bCfg.enabled !== false : (globalBuiltin[key] && globalBuiltin[key].enabled !== false);
        const path = `${basePrefix}.builtin.${key}`;
        let extras = "";
        if (key === "climate") {
          extras = `
            <div class="hed-grid2 hed-mt">
              <label class="hed-field"><span>Temp Sensors (comma-separated)</span><input type="text" data-path="${path}.temp_sensors" data-type="csv" value="${esc((bCfg.temp_sensors || []).join(", "))}" /></label>
              <label class="hed-field"><span>Climate Entities</span><input type="text" data-path="${path}.climate_entities" data-type="csv" value="${esc((bCfg.climate_entities || []).join(", "))}" /></label>
              <label class="hed-field"><span>Humidity Sensor</span><input type="text" data-path="${path}.humidity_sensor" value="${esc(bCfg.humidity_sensor || "")}" /></label>
              <label class="hed-field"><span>Temp Unit (°C / °F)</span><input type="text" data-path="${path}.temp_unit" value="${esc(bCfg.temp_unit || "")}" placeholder="Auto" /></label>
            </div>`;
        } else if (key === "lights") {
          extras = `
            <div class="hed-grid2 hed-mt">
              <label class="hed-field"><span>Light Group Entity</span><input type="text" data-path="${path}.group_entity" value="${esc(bCfg.group_entity || "")}" /></label>
              <label class="hed-field"><span>Light Entities</span><input type="text" data-path="${path}.entities" data-type="csv" value="${esc((bCfg.entities || []).join(", "))}" /></label>
            </div>`;
        } else if (key === "security") {
          extras = `
            <div class="hed-grid2 hed-mt">
              <label class="hed-field"><span>Locks</span><input type="text" data-path="${path}.locks" data-type="csv" value="${esc((bCfg.locks || []).join(", "))}" /></label>
              <label class="hed-field"><span>Security Entities</span><input type="text" data-path="${path}.entities" data-type="csv" value="${esc((bCfg.entities || []).join(", "))}" /></label>
            </div>`;
        } else if (key === "media") {
          extras = `
            <div class="hed-mt">
              <label class="hed-field"><span>Media Players (comma-separated, blank = auto)</span><input type="text" data-path="${path}.players" data-type="csv" value="${esc((bCfg.players || bCfg.entities || []).join(", "))}" /></label>
            </div>`;
        } else if (key === "energy") {
          extras = `
            <div class="hed-grid2 hed-mt">
              <label class="hed-field"><span>Power Entity (W/kW)</span><input type="text" data-path="${path}.power_entity" value="${esc(bCfg.power_entity || "")}" /></label>
              <label class="hed-field"><span>Usage Today Entity (kWh)</span><input type="text" data-path="${path}.usage_today" value="${esc(bCfg.usage_today || "")}" /></label>
              <label class="hed-field"><span>Cost Today Entity</span><input type="text" data-path="${path}.cost_today" value="${esc(bCfg.cost_today || "")}" /></label>
              <label class="hed-field"><span>Normal / Heavy / Extreme W</span>
                <div class="hed-inline3">
                  <input type="number" data-path="${path}.thresholds.normal" data-type="int" value="${esc((bCfg.thresholds && bCfg.thresholds.normal) ?? 1500)}" aria-label="Normal watts" />
                  <input type="number" data-path="${path}.thresholds.heavy" data-type="int" value="${esc((bCfg.thresholds && bCfg.thresholds.heavy) ?? 3000)}" aria-label="Heavy watts" />
                  <input type="number" data-path="${path}.thresholds.extreme" data-type="int" value="${esc((bCfg.thresholds && bCfg.thresholds.extreme) ?? 5000)}" aria-label="Extreme watts" />
                </div>
              </label>
            </div>`;
        } else {
          extras = `
            <div class="hed-mt">
              <label class="hed-field"><span>Entities (comma-separated, blank = auto)</span><input type="text" data-path="${path}.entities" data-type="csv" value="${esc((bCfg.entities || []).join(", "))}" /></label>
            </div>`;
        }

        return `
          <details class="hed-item-card">
            <summary class="hed-item-row">
              <label class="hed-toggle" onclick="event.stopPropagation()">
                <input type="checkbox" data-path="${path}.enabled" ${enabled ? "checked" : ""} />
                <strong>${esc(BUILTIN_BADGE_LABELS[key] || key)}</strong>
              </label>
              <div class="hed-row-btns" onclick="event.stopPropagation()">
                <button type="button" class="hed-mini-btn" data-ed="badge-move" data-key="${key}" data-dir="-1" ${i === 0 ? "disabled" : ""} aria-label="Move ${key} up">↑</button>
                <button type="button" class="hed-mini-btn" data-ed="badge-move" data-key="${key}" data-dir="1" ${i === order.length - 1 ? "disabled" : ""} aria-label="Move ${key} down">↓</button>
              </div>
            </summary>
            ${extras}
          </details>
        `;
      })
      .join("");

    const customList = Array.isArray(cfg.badges && cfg.badges.custom) ? cfg.badges.custom : [];
    const customRows = customList.length
      ? customList
          .map((cb, idx) => {
            const isEditing = this._editingBadgeId === cb.id;
            const cond = cb.condition || cb.visibility || "always";
            const tapAct = typeof cb.tap_action === "string" ? cb.tap_action : (cb.tap_action && cb.tap_action.action) || "more-info";
            const tapNav = (cb.tap_action && cb.tap_action.navigation_path) || "";
            const tapSvc = (cb.tap_action && cb.tap_action.service) || "";
            return `
              <div class="hed-item-card">
                <div class="hed-item-row">
                  <div>
                    <strong>${esc(cb.name || cb.entity || "Custom Badge")}</strong>
                    <div class="hed-muted">${esc(cb.entity || "No entity")} · ${esc(cond)}</div>
                  </div>
                  <div class="hed-row-btns">
                    <button type="button" class="hed-mini-btn" data-ed="cbadge-move" data-idx="${idx}" data-dir="-1" ${idx === 0 ? "disabled" : ""} aria-label="Move up">↑</button>
                    <button type="button" class="hed-mini-btn" data-ed="cbadge-move" data-idx="${idx}" data-dir="1" ${idx === customList.length - 1 ? "disabled" : ""} aria-label="Move down">↓</button>
                    <button type="button" class="hed-mini-btn" data-ed="cbadge-edit" data-id="${esc(cb.id)}">${isEditing ? "Done" : "Edit"}</button>
                    <button type="button" class="hed-mini-btn hed-mini-btn--danger" data-ed="cbadge-del" data-id="${esc(cb.id)}" aria-label="Delete badge">✕</button>
                  </div>
                </div>
                ${
                  isEditing
                    ? `<div class="hed-grid2 hed-mt">
                        <label class="hed-field"><span>Entity ID *</span><input type="text" data-cbadge="${idx}" data-field="entity" value="${esc(cb.entity || "")}" placeholder="sensor.living_room_co2" /></label>
                        <label class="hed-field"><span>Label / Name</span><input type="text" data-cbadge="${idx}" data-field="name" value="${esc(cb.name || "")}" placeholder="CO₂" /></label>
                        <label class="hed-field"><span>Icon (mdi:… or hemma)</span><input type="text" data-cbadge="${idx}" data-field="icon" value="${esc(cb.icon || "")}" placeholder="mdi:molecule-co2" /></label>
                        <label class="hed-field"><span>Color</span>
                          <select data-cbadge="${idx}" data-field="color">
                            ${BADGE_COLORS.map((c) => `<option value="${esc(c)}" ${(cb.color || "") === c ? "selected" : ""}>${c || "Default"}</option>`).join("")}
                          </select>
                        </label>
                        <label class="hed-field"><span>Unit Override</span><input type="text" data-cbadge="${idx}" data-field="unit" value="${esc(cb.unit || "")}" placeholder="Auto from HA" /></label>
                        <label class="hed-field"><span>Decimal Precision (0–4)</span><input type="number" min="0" max="4" data-cbadge="${idx}" data-field="precision" value="${cb.precision != null ? esc(cb.precision) : ""}" placeholder="Auto" /></label>
                        <label class="hed-field"><span>Visibility Condition</span>
                          <select data-cbadge="${idx}" data-field="condition">
                            ${BADGE_CONDITIONS.map((c) => `<option value="${c.id}" ${cond === c.id ? "selected" : ""}>${esc(c.label)}</option>`).join("")}
                          </select>
                        </label>
                        <label class="hed-field"><span>Condition Value / Threshold</span><input type="text" data-cbadge="${idx}" data-field="condition_value" value="${esc(cb.condition_value ?? cb.visibility_value ?? "")}" placeholder="e.g. off, idle, or 1000" /></label>
                        <label class="hed-field"><span>Tap Action</span>
                          <select data-cbadge="${idx}" data-field="tap_action">
                            ${BADGE_TAP_ACTIONS.map((a) => `<option value="${a.id}" ${tapAct === a.id ? "selected" : ""}>${esc(a.label)}</option>`).join("")}
                          </select>
                        </label>
                        ${
                          tapAct === "navigate"
                            ? `<label class="hed-field"><span>Navigation Path</span><input type="text" data-cbadge="${idx}" data-field="tap_nav" value="${esc(tapNav)}" placeholder="energy or room/kitchen" /></label>`
                            : tapAct === "call-service"
                              ? `<label class="hed-field"><span>Service (domain.service)</span><input type="text" data-cbadge="${idx}" data-field="tap_svc" value="${esc(tapSvc)}" placeholder="script.morning" /></label>`
                              : `<label class="hed-field"><span>Optional Time/Countdown Entity</span><input type="text" data-cbadge="${idx}" data-field="time_entity" value="${esc(cb.time_entity || "")}" placeholder="sensor.washer_remaining" /></label>`
                        }
                        <label class="hed-field"><span>Show in Rooms (comma-sep: home, *, or room IDs)</span><input type="text" data-cbadge="${idx}" data-field="rooms" value="${esc((cb.rooms || ["home"]).join(", "))}" /></label>
                        <label class="hed-toggle"><input type="checkbox" data-cbadge="${idx}" data-field="enabled" ${cb.enabled !== false ? "checked" : ""} /><span>Badge Enabled</span></label>
                      </div>`
                    : ""
                }
              </div>`;
          })
          .join("")
      : `<div class="hed-empty">No custom status badges yet. Add any HA entity (power, CO₂, washer, network, battery, door…) as a live pill badge.</div>`;

    return `
      <section class="hed-sec">
        <div class="hed-sec-top">
          <h3>Built-in Status Badges</h3>
          <select data-ed-scope="badge" aria-label="Badge scope">
            <option value="home" ${scope === "home" ? "selected" : ""}>Home View</option>
            ${rooms.map((r) => `<option value="${esc(r.id)}" ${scope === r.id ? "selected" : ""}>Room: ${esc(r.name)}</option>`).join("")}
          </select>
        </div>
        <div class="hed-stack">${builtinRows}</div>
      </section>

      <section class="hed-sec">
        <div class="hed-sec-top">
          <h3>Custom Status Badges</h3>
          <button type="button" class="hed-btn hed-btn--primary" data-ed="cbadge-add">+ Add Custom Badge</button>
        </div>
        <div class="hed-stack">${customRows}</div>
      </section>
    `;
  }

  _renderTabCameras(cfg) {
    const c = cfg.cameras || {};
    const hass = this._getHass();
    const allCams = filterEntities(hass, "", ["camera"], 100);
    const previewJson = c.preview_from && typeof c.preview_from === "object" ? JSON.stringify(c.preview_from, null, 2) : "";
    const namesJson = c.names && typeof c.names === "object" ? JSON.stringify(c.names, null, 2) : "";

    return `
      <section class="hed-sec">
        <h3>Cameras Section</h3>
        <div class="hed-grid2">
          <label class="hed-toggle">
            <input type="checkbox" data-path="cameras.enabled" ${c.enabled !== false ? "checked" : ""} />
            <span>Enable Cameras Section</span>
          </label>
          <label class="hed-field">
            <span>Layout</span>
            <select data-path="cameras.layout">
              <option value="grid" ${c.layout === "grid" ? "selected" : ""}>Grid</option>
              <option value="row" ${c.layout === "row" ? "selected" : ""}>Horizontal Strip / Row</option>
              <option value="featured" ${c.layout === "featured" ? "selected" : ""}>Featured Cards</option>
              <option value="auto" ${c.layout === "auto" ? "selected" : ""}>Auto</option>
            </select>
          </label>
          <label class="hed-field">
            <span>Aspect Ratio</span>
            <select data-path="cameras.aspect_ratio">
              <option value="16:9" ${c.aspect_ratio === "16:9" ? "selected" : ""}>16:9 Widescreen</option>
              <option value="4:3" ${c.aspect_ratio === "4:3" ? "selected" : ""}>4:3 Standard</option>
              <option value="1:1" ${c.aspect_ratio === "1:1" ? "selected" : ""}>1:1 Square</option>
              <option value="auto" ${c.aspect_ratio === "auto" ? "selected" : ""}>Auto (Native)</option>
            </select>
          </label>
          <label class="hed-field">
            <span>Display Mode</span>
            <select data-path="cameras.display_mode">
              <option value="snapshot" ${c.display_mode === "snapshot" ? "selected" : ""}>Snapshot (Low CPU)</option>
              <option value="live" ${c.display_mode === "live" ? "selected" : ""}>Live Stream (Lazy-loaded)</option>
              <option value="auto" ${c.display_mode === "auto" ? "selected" : ""}>Auto</option>
            </select>
          </label>
          <label class="hed-field">
            <span>Snapshot Refresh (seconds)</span>
            <input type="number" min="1" max="300" data-path="cameras.refresh_seconds" data-type="int" value="${esc(c.refresh_seconds ?? 10)}" />
          </label>
          <label class="hed-field">
            <span>Recent Motion Highlight (minutes)</span>
            <input type="number" min="0" max="120" data-path="cameras.motion_minutes" data-type="int" value="${esc(c.motion_minutes ?? 5)}" />
          </label>
        </div>
        <div class="hed-stack hed-mt">
          <label class="hed-field">
            <span>Ordered Camera Entities (comma-separated, blank = auto-discover ${allCams.length} cameras)</span>
            <input type="text" data-path="cameras.entities" data-type="csv" value="${esc((c.entities || []).join(", "))}" placeholder="${esc(allCams.slice(0, 3).map((x) => x.entity_id).join(", "))}" />
          </label>
          <label class="hed-field">
            <span>Hidden Cameras (comma-separated)</span>
            <input type="text" data-path="cameras.hidden" data-type="csv" value="${esc((c.hidden || []).join(", "))}" />
          </label>
          <label class="hed-field">
            <span>Custom Camera Names (JSON map: {"camera.front": "Porch"})</span>
            <textarea rows="2" data-path="cameras.names" data-type="json-obj">${esc(namesJson)}</textarea>
          </label>
          <label class="hed-field">
            <span>Preview Sub-Stream Map (JSON: {"camera.front_hd": "camera.front_sub"})</span>
            <textarea rows="2" data-path="cameras.preview_from" data-type="json-obj">${esc(previewJson)}</textarea>
          </label>
        </div>
      </section>

      <section class="hed-sec">
        <h3>Doorbell Popup</h3>
        <div class="hed-grid2">
          <label class="hed-toggle">
            <input type="checkbox" data-path="cameras.doorbell_front" ${c.doorbell_front !== false ? "checked" : ""} />
            <span>Bring Doorbell Camera to Front on Ring</span>
          </label>
          <label class="hed-field">
            <span>Doorbell Ring Sensor</span>
            <input type="text" data-path="cameras.doorbell_sensor" value="${esc(c.doorbell_sensor || "")}" placeholder="binary_sensor.doorbell_ding" />
          </label>
          <label class="hed-field">
            <span>Doorbell Camera Entity</span>
            <input type="text" data-path="cameras.doorbell_camera" value="${esc(c.doorbell_camera || "")}" placeholder="camera.front_door" />
          </label>
        </div>
      </section>
    `;
  }

  _renderTabGrid(cfg) {
    const bps = (cfg.grid && cfg.grid.breakpoints) || DEFAULT_BREAKPOINTS;
    return `
      <section class="hed-sec">
        <h3>Responsive Grid Density</h3>
        <p class="hed-sub">Configure independent column counts, row heights, and gaps for Mobile, Tablet, and Desktop viewports.</p>
        <div class="hed-stack">
          ${BREAKPOINTS.map((bp) => {
            const spec = bps[bp] || DEFAULT_BREAKPOINTS[bp];
            const title = bp.charAt(0).toUpperCase() + bp.slice(1);
            return `
              <div class="hed-item-card">
                <strong>${esc(title)}</strong>
                <div class="hed-inline3 hed-mt">
                  <label class="hed-field"><span>Columns (1–24)</span><input type="number" min="1" max="24" data-path="grid.breakpoints.${bp}.columns" data-type="int" value="${esc(spec.columns)}" /></label>
                  <label class="hed-field"><span>Row Height (px)</span><input type="number" min="32" max="240" data-path="grid.breakpoints.${bp}.row_height" data-type="int" value="${esc(spec.row_height)}" /></label>
                  <label class="hed-field"><span>Gap (px)</span><input type="number" min="0" max="48" data-path="grid.breakpoints.${bp}.gap" data-type="int" value="${esc(spec.gap)}" /></label>
                </div>
              </div>
            `;
          }).join("")}
        </div>
      </section>
    `;
  }

  _renderTabRooms(cfg) {
    const rooms = Array.isArray(cfg.rooms) ? cfg.rooms : [];
    const hass = this._getHass();
    const areas = Object.values((hass && hass.areas) || {});
    const existingIds = new Set(rooms.map((r) => r.id));
    const areaSuggestions = areas.filter((a) => a && !existingIds.has(slug(a.name)));

    const roomRows = rooms.length
      ? rooms
          .map((r, idx) => {
            const isEd = this._editingRoomId === r.id;
            return `
              <div class="hed-item-card">
                <div class="hed-item-row">
                  <div>
                    <strong>${esc(r.name || r.id)}</strong>
                    <div class="hed-muted">${esc(r.icon || "mdi:sofa")} · ${(r.sections || []).length} section(s)</div>
                  </div>
                  <div class="hed-row-btns">
                    <button type="button" class="hed-mini-btn" data-ed="room-move" data-idx="${idx}" data-dir="-1" ${idx === 0 ? "disabled" : ""} aria-label="Move room up">↑</button>
                    <button type="button" class="hed-mini-btn" data-ed="room-move" data-idx="${idx}" data-dir="1" ${idx === rooms.length - 1 ? "disabled" : ""} aria-label="Move room down">↓</button>
                    <button type="button" class="hed-mini-btn" data-ed="room-edit" data-id="${esc(r.id)}">${isEd ? "Done" : "Edit"}</button>
                    <button type="button" class="hed-mini-btn hed-mini-btn--danger" data-ed="room-del" data-idx="${idx}" aria-label="Delete room">✕</button>
                  </div>
                </div>
                ${
                  isEd
                    ? `<div class="hed-grid2 hed-mt">
                        <label class="hed-field"><span>Room Name</span><input type="text" data-path="rooms.${idx}.name" value="${esc(r.name || "")}" /></label>
                        <label class="hed-field"><span>Icon</span><input type="text" data-path="rooms.${idx}.icon" value="${esc(r.icon || "")}" placeholder="mdi:sofa" /></label>
                        <label class="hed-field"><span>Day Photo URL / Name</span><input type="text" data-path="rooms.${idx}.image" value="${esc(r.image || "")}" /></label>
                        <label class="hed-field"><span>Night Photo URL / Name</span><input type="text" data-path="rooms.${idx}.image_night" value="${esc(r.image_night || "")}" /></label>
                        <label class="hed-field"><span>Motion / Presence Entity</span><input type="text" data-path="rooms.${idx}.motion_entity" value="${esc(r.motion_entity || "")}" /></label>
                        <label class="hed-toggle"><input type="checkbox" data-path="rooms.${idx}.smart_sort" ${r.smart_sort !== false ? "checked" : ""} /><span>Smart Sort Active Devices First</span></label>
                      </div>`
                    : ""
                }
              </div>`;
          })
          .join("")
      : `<div class="hed-empty">No rooms configured yet. Add a room below or auto-import from Home Assistant Areas.</div>`;

    return `
      <section class="hed-sec">
        <div class="hed-sec-top">
          <h3>Rooms</h3>
          <button type="button" class="hed-btn hed-btn--primary" data-ed="room-add">+ Add Room</button>
        </div>
        ${
          areaSuggestions.length
            ? `<div class="hed-chips">
                <span class="hed-muted">Auto-discover HA Areas:</span>
                ${areaSuggestions
                  .slice(0, 12)
                  .map(
                    (a) =>
                      `<button type="button" class="hed-chip" data-ed="room-add-area" data-area-id="${esc(a.area_id)}" data-area-name="${esc(a.name)}">+ ${esc(a.name)}</button>`
                  )
                  .join("")}
              </div>`
            : ""
        }
        <div class="hed-stack hed-mt">${roomRows}</div>
      </section>
    `;
  }

  _renderTabGeneral(cfg) {
    const g = cfg.global || {};
    const n = cfg.navigation || {};
    const notif = g.notifications || {};
    const ss = g.screensaver || {};
    const pss = g.phone_screensaver || {};
    const sc = g.scenes || {};

    return `
      <section class="hed-sec">
        <h3>Hero Header, Time & Weather</h3>
        <div class="hed-grid2">
          <label class="hed-field"><span>Dashboard Title</span><input type="text" data-path="global.title" value="${esc(g.title || "Home")}" /></label>
          <label class="hed-field"><span>Hero Title ("greeting", "home", or custom text)</span><input type="text" data-path="global.hero_title" value="${esc(g.hero_title || "greeting")}" /></label>
          <label class="hed-field">
            <span>Hero Subtitle Line</span>
            <select data-path="global.hero_line">
              <option value="both" ${g.hero_line === "both" ? "selected" : ""}>Date & Weather</option>
              <option value="weather" ${g.hero_line === "weather" ? "selected" : ""}>Weather Only</option>
              <option value="date" ${g.hero_line === "date" ? "selected" : ""}>Date Only</option>
            </select>
          </label>
          <label class="hed-field">
            <span>Date Style</span>
            <select data-path="global.date_style">
              <option value="auto" ${g.date_style === "auto" || g.date_style === "full" ? "selected" : ""}>Auto</option>
              <option value="short" ${g.date_style === "short" ? "selected" : ""}>Short</option>
              <option value="long" ${g.date_style === "long" ? "selected" : ""}>Long</option>
            </select>
          </label>
          <label class="hed-field">
            <span>Weather Conditions Display</span>
            <select data-path="global.conditions">
              <option value="icon" ${g.conditions === "icon" || g.conditions === true ? "selected" : ""}>Icon Only</option>
              <option value="text" ${g.conditions === "text" ? "selected" : ""}>Text Only</option>
              <option value="both" ${g.conditions === "both" ? "selected" : ""}>Icon & Text</option>
              <option value="none" ${g.conditions === "none" || g.conditions === false ? "selected" : ""}>Hidden</option>
            </select>
          </label>
          <label class="hed-field"><span>Weather Entity</span><input type="text" data-path="global.weather_entity" value="${esc(g.weather_entity || "")}" placeholder="weather.home" /></label>
          <label class="hed-field"><span>Outdoor Temp Sensor</span><input type="text" data-path="global.weather_temp_sensor" value="${esc(g.weather_temp_sensor || "")}" /></label>
          <label class="hed-field"><span>Time Entity (optional)</span><input type="text" data-path="global.time_entity" value="${esc(g.time_entity || "")}" /></label>
          <label class="hed-toggle"><input type="checkbox" data-path="global.use_12h" ${g.use_12h ? "checked" : ""} /><span>12-Hour Clock</span></label>
          <label class="hed-toggle"><input type="checkbox" data-path="global.time_suffix" ${g.time_suffix !== false ? "checked" : ""} /><span>Show AM/PM Suffix</span></label>
          <label class="hed-toggle"><input type="checkbox" data-path="global.show_temp_unit" ${g.show_temp_unit !== false ? "checked" : ""} /><span>Show Temperature Unit (°C/°F)</span></label>
          <label class="hed-toggle"><input type="checkbox" data-path="global.weather_fx" ${g.weather_fx !== false ? "checked" : ""} /><span>Weather Effects</span></label>
        </div>
      </section>

      <section class="hed-sec">
        <h3>Navigation & Behavior</h3>
        <div class="hed-grid2">
          <label class="hed-field">
            <span>Navigation Style</span>
            <select data-path="navigation.nav_style">
              <option value="auto" ${n.nav_style === "auto" ? "selected" : ""}>Auto</option>
              <option value="sidebar" ${n.nav_style === "sidebar" ? "selected" : ""}>Sidebar</option>
              <option value="tabs" ${n.nav_style === "tabs" ? "selected" : ""}>Tabs</option>
              <option value="minimal" ${n.nav_style === "minimal" ? "selected" : ""}>Minimal</option>
            </select>
          </label>
          <label class="hed-field"><span>Return Home After Idle (minutes, 0 = off)</span><input type="number" min="0" max="120" data-path="global.idle_home_minutes" data-type="int" value="${esc(g.idle_home_minutes ?? 0)}" /></label>
          <label class="hed-toggle"><input type="checkbox" data-path="navigation.sidebar_open" ${n.sidebar_open !== false ? "checked" : ""} /><span>Desktop Sidebar Open</span></label>
          <label class="hed-toggle"><input type="checkbox" data-path="navigation.phone_tab_bar" ${n.phone_tab_bar !== false ? "checked" : ""} /><span>Phone Bottom Tab Bar</span></label>
          <label class="hed-toggle"><input type="checkbox" data-path="navigation.show_scenes_nav" ${n.show_scenes_nav !== false ? "checked" : ""} /><span>Show Scenes in Navigation</span></label>
          <label class="hed-toggle"><input type="checkbox" data-path="global.show_assist" ${g.show_assist !== false ? "checked" : ""} /><span>Show Assist Button</span></label>
          <label class="hed-toggle"><input type="checkbox" data-path="global.show_notifications" ${g.show_notifications !== false ? "checked" : ""} /><span>Show Notifications Button</span></label>
          <label class="hed-toggle"><input type="checkbox" data-path="global.smart_sort" ${g.smart_sort !== false ? "checked" : ""} /><span>Smart Sort Active Devices</span></label>
          <label class="hed-field"><span>AI Conversation Entity</span><input type="text" data-path="global.ai_entity" value="${esc(g.ai_entity || "")}" placeholder="conversation.home_assistant" /></label>
          <label class="hed-field"><span>Status Battery Entity</span><input type="text" data-path="global.status_battery" value="${esc(g.status_battery || "")}" /></label>
        </div>
      </section>

      <section class="hed-sec">
        <h3>Scenes</h3>
        <div class="hed-grid2">
          <label class="hed-toggle"><input type="checkbox" data-path="global.scenes.enabled" ${sc.enabled !== false ? "checked" : ""} /><span>Enable Scenes</span></label>
          <label class="hed-field"><span>Scene Order (comma-separated)</span><input type="text" data-path="global.scenes.order" data-type="csv" value="${esc((sc.order || []).join(", "))}" /></label>
          <label class="hed-field"><span>Include Only Scenes</span><input type="text" data-path="global.scenes.include" data-type="csv" value="${esc((sc.include || []).join(", "))}" /></label>
          <label class="hed-field"><span>Exclude Scenes</span><input type="text" data-path="global.scenes.exclude" data-type="csv" value="${esc((sc.exclude || []).join(", "))}" /></label>
        </div>
      </section>

      <section class="hed-sec">
        <h3>Notifications & Screensavers</h3>
        <div class="hed-grid2">
          <label class="hed-field"><span>Low Battery Threshold (%)</span><input type="number" min="1" max="99" data-path="global.notifications.battery_threshold" data-type="int" value="${esc(notif.battery_threshold ?? 20)}" /></label>
          <label class="hed-field"><span>High CO₂ Alert (ppm)</span><input type="number" min="400" max="5000" data-path="global.notifications.co2_ppm" data-type="int" value="${esc(notif.co2_ppm ?? 1200)}" /></label>
          <label class="hed-field"><span>Door/Window Open Alert (min)</span><input type="number" min="1" max="120" data-path="global.notifications.open_minutes" data-type="int" value="${esc(notif.open_minutes ?? 10)}" /></label>
          <label class="hed-toggle"><input type="checkbox" data-path="global.screensaver.enabled" ${ss.enabled ? "checked" : ""} /><span>Desktop/Tablet Screensaver</span></label>
          <label class="hed-field"><span>Screensaver Timeout (min)</span><input type="number" min="1" max="120" data-path="global.screensaver.timeout_minutes" data-type="int" value="${esc(ss.timeout_minutes ?? 5)}" /></label>
          <label class="hed-toggle"><input type="checkbox" data-path="global.phone_screensaver.enabled" ${pss.enabled ? "checked" : ""} /><span>Phone Screensaver</span></label>
        </div>
      </section>
    `;
  }

  _renderTabHistory() {
    const items = this._historyItems || [];
    const rows = items.length
      ? items
          .map(
            (it) => `
            <div class="hed-item-card">
              <div class="hed-item-row">
                <div>
                  <strong>${esc(it.name || `Revision #${it.revision}`)}</strong>
                  ${it.pinned ? '<span class="hed-badge-tag">Pinned</span>' : ""}
                  <div class="hed-muted">${esc(it.at || "")} ${it.user ? `· ${esc(it.user)}` : ""} ${it.note ? `· ${esc(it.note)}` : ""}</div>
                </div>
                <div class="hed-row-btns">
                  <button type="button" class="hed-mini-btn" data-ed="hist-pin" data-id="${esc(it.id)}" data-pinned="${it.pinned ? "0" : "1"}">${it.pinned ? "Unpin" : "Pin"}</button>
                  <button type="button" class="hed-mini-btn" data-ed="hist-rename" data-id="${esc(it.id)}">Rename</button>
                  <button type="button" class="hed-mini-btn hed-btn--primary" data-ed="hist-restore" data-id="${esc(it.id)}">Restore</button>
                  <button type="button" class="hed-mini-btn hed-mini-btn--danger" data-ed="hist-del" data-id="${esc(it.id)}" aria-label="Delete snapshot">✕</button>
                </div>
              </div>
            </div>`
          )
          .join("")
      : `<div class="hed-empty">${this._historyLoaded ? "No saved snapshots yet." : "Loading history…"}</div>`;

    return `
      <section class="hed-sec">
        <h3>Backup & Transfer</h3>
        <div class="hed-row-btns">
          <button type="button" class="hed-btn hed-btn--primary" data-ed="export-json">Export JSON Backup</button>
          <label class="hed-btn">
            Import JSON Backup
            <input type="file" accept=".json,application/json" data-ed-import="json" hidden />
          </label>
          <button type="button" class="hed-btn" data-ed="hist-refresh">Refresh History</button>
        </div>
      </section>
      <section class="hed-sec">
        <h3>Saved Version History</h3>
        <div class="hed-stack">${rows}</div>
      </section>
    `;
  }

  // ---- 2B. Card Settings Drawer ----

  _renderCardDrawer() {
    const cfg = this._store.activeConfig || {};
    const roomId = this._getRoomId();
    const loc = findCardLocation(cfg, this._selectedCardId, roomId);
    if (!loc) return "";

    const card = loc.card;
    const opts = card.options || {};
    const bp = this._cardDimBp || this.effectiveBreakpoint;
    const gridCfg = resolveGridConfig(cfg, loc.section, bp);
    const span = resolveCardSpan(card, gridCfg.columns, bp);
    const entOpts = (cfg.entities && cfg.entities[card.entity]) || {};
    const tapMode = entOpts.tap || "normal";

    const matches = this._entityQuery ? filterEntities(this._getHass(), this._entityQuery, null, 20) : [];

    let typeOptsHtml = "";
    if (card.type === "cover") {
      typeOptsHtml = `
        <section class="hed-sec">
          <h3>Cover Controls</h3>
          <div class="hed-grid2">
            <label class="hed-field">
              <span>Layout Variant</span>
              <select data-card-opt="variant">
                ${COVER_VARIANTS.map((v) => `<option value="${v}" ${(opts.variant || "standard") === v ? "selected" : ""}>${esc(v)}</option>`).join("")}
              </select>
            </label>
            <label class="hed-toggle"><input type="checkbox" data-card-opt="show_position" ${opts.show_position !== false ? "checked" : ""} /><span>Show Position %</span></label>
            <label class="hed-toggle"><input type="checkbox" data-card-opt="show_slider" ${opts.show_slider ? "checked" : ""} /><span>Show Position Slider</span></label>
            <label class="hed-toggle"><input type="checkbox" data-card-opt="show_tilt" ${opts.show_tilt ? "checked" : ""} /><span>Show Tilt Controls</span></label>
            <label class="hed-toggle"><input type="checkbox" data-card-opt="confirm_open" ${opts.confirm_open ? "checked" : ""} /><span>Confirm Before Opening (Garage / Gate)</span></label>
            <label class="hed-field"><span>Open Icon Override</span><input type="text" data-card-opt="icon_open" value="${esc(opts.icon_open || "")}" placeholder="mdi:garage-open" /></label>
            <label class="hed-field"><span>Closed Icon Override</span><input type="text" data-card-opt="icon_closed" value="${esc(opts.icon_closed || "")}" placeholder="mdi:garage" /></label>
            <label class="hed-field"><span>Cover Group Entities (comma-separated)</span><input type="text" data-card-opt="covers" data-type="csv" value="${esc((opts.covers || []).join(", "))}" placeholder="cover.blinds_left, cover.blinds_right" /></label>
          </div>
        </section>`;
    } else if (card.type === "camera") {
      typeOptsHtml = `
        <section class="hed-sec">
          <h3>Camera Card Options</h3>
          <div class="hed-grid2">
            <label class="hed-field">
              <span>Aspect Ratio</span>
              <select data-card-opt="aspect_ratio">
                <option value="16:9" ${(opts.aspect_ratio || "16:9") === "16:9" ? "selected" : ""}>16:9</option>
                <option value="4:3" ${opts.aspect_ratio === "4:3" ? "selected" : ""}>4:3</option>
                <option value="1:1" ${opts.aspect_ratio === "1:1" ? "selected" : ""}>1:1</option>
                <option value="auto" ${opts.aspect_ratio === "auto" ? "selected" : ""}>Auto</option>
              </select>
            </label>
            <label class="hed-field">
              <span>Display Mode</span>
              <select data-card-opt="display_mode">
                <option value="snapshot" ${(opts.display_mode || "snapshot") === "snapshot" ? "selected" : ""}>Snapshot</option>
                <option value="live" ${opts.display_mode === "live" ? "selected" : ""}>Live Stream</option>
              </select>
            </label>
            <label class="hed-field"><span>Refresh Interval (sec)</span><input type="number" min="1" max="300" data-card-opt="refresh_seconds" data-type="int" value="${esc(opts.refresh_seconds ?? 10)}" /></label>
            <label class="hed-field"><span>Preview Sub-Stream Entity</span><input type="text" data-card-opt="preview_from" value="${esc(opts.preview_from || "")}" placeholder="camera.front_sub" /></label>
          </div>
        </section>`;
    } else if (card.type === "thermostat") {
      typeOptsHtml = `
        <section class="hed-sec">
          <h3>Thermostat Options</h3>
          <label class="hed-field"><span>Temperature Step</span><input type="number" min="0.1" max="5" step="0.5" data-card-opt="temp_step" data-type="float" value="${esc(opts.temp_step ?? 0.5)}" /></label>
        </section>`;
    } else if (card.type === "lock") {
      typeOptsHtml = `
        <section class="hed-sec">
          <h3>Lock Options</h3>
          <label class="hed-toggle"><input type="checkbox" data-card-opt="show_battery" ${opts.show_battery ? "checked" : ""} /><span>Show Lock Battery</span></label>
        </section>`;
    } else if (card.type === "light" || card.type === "tile") {
      typeOptsHtml = `
        <section class="hed-sec">
          <h3>Tile Options</h3>
          <label class="hed-toggle"><input type="checkbox" data-card-opt="show_toggle" ${opts.show_toggle !== false ? "checked" : ""} /><span>Tap Icon to Toggle</span></label>
        </section>`;
    }

    const presetButtons = Object.values(SIZE_PRESETS)
      .map(
        (p) =>
          `<button type="button" class="hed-chip" data-ed="card-preset" data-preset="${esc(p.id)}">${esc(p.label)}</button>`
      )
      .join("");

    return `
      <div class="hed-backdrop" data-ed="close-drawer"></div>
      <aside class="hed-drawer" role="dialog" aria-modal="true" aria-label="Card Settings">
        <header class="hed-drawer-head">
          <div>
            <h2>Card Settings</h2>
            <p class="hed-sub">${esc(card.name || card.entity || card.id)}</p>
          </div>
          <button type="button" class="hed-icon-btn" data-ed="close-drawer" aria-label="Close card settings">&times;</button>
        </header>
        ${this._renderErrorBanner()}
        <div class="hed-drawer-body">
          <section class="hed-sec">
            <h3>Entity & Identity</h3>
            <label class="hed-field">
              <span>Entity ID</span>
              <input type="text" data-card-field="entity" value="${esc(card.entity || "")}" placeholder="Search or enter entity_id…" />
            </label>
            <label class="hed-field hed-mt">
              <span>Quick Entity Search</span>
              <input type="search" data-ed-search="card-entity" value="${esc(this._entityQuery)}" placeholder="Type to search HA entities…" />
            </label>
            ${
              matches.length
                ? `<div class="hed-picker-list">${matches
                    .map(
                      (m) =>
                        `<button type="button" class="hed-picker-item" data-ed="pick-card-entity" data-eid="${esc(m.entity_id)}"><strong>${esc(m.name)}</strong><span>${esc(m.entity_id)}</span></button>`
                    )
                    .join("")}</div>`
                : ""
            }
            <div class="hed-grid2 hed-mt">
              <label class="hed-field">
                <span>Card Type</span>
                <select data-card-field="type">
                  ${CARD_TYPES.map((t) => `<option value="${t.id}" ${card.type === t.id ? "selected" : ""}>${esc(t.label)}</option>`).join("")}
                </select>
              </label>
              <label class="hed-field"><span>Custom Name</span><input type="text" data-card-field="name" value="${esc(card.name || "")}" placeholder="Auto from entity" /></label>
              <label class="hed-field"><span>Custom Icon</span><input type="text" data-card-field="icon" value="${esc(card.icon || "")}" placeholder="mdi:…" /></label>
              <label class="hed-field">
                <span>Show When</span>
                <select data-card-field="show_when">
                  <option value="always" ${card.show_when === "always" ? "selected" : ""}>Always</option>
                  <option value="available" ${card.show_when === "available" ? "selected" : ""}>When Available</option>
                  <option value="active" ${card.show_when === "active" ? "selected" : ""}>When Active / On</option>
                </select>
              </label>
              <label class="hed-field">
                <span>Tap Behavior</span>
                <select data-card-tap="true">
                  <option value="normal" ${tapMode === "normal" ? "selected" : ""}>Normal</option>
                  <option value="confirm" ${tapMode === "confirm" ? "selected" : ""}>Confirm Before Action</option>
                  <option value="view" ${tapMode === "view" ? "selected" : ""}>View Only</option>
                </select>
              </label>
              <label class="hed-toggle"><input type="checkbox" data-card-field="favorite" ${card.favorite ? "checked" : ""} /><span>Favorite</span></label>
            </div>
          </section>

          <section class="hed-sec">
            <div class="hed-sec-top">
              <h3>Responsive Dimensions</h3>
              <div class="hed-seg" role="group" aria-label="Dimensions breakpoint">
                ${BREAKPOINTS.map(
                  (b) =>
                    `<button type="button" class="hed-seg-btn ${bp === b ? "is-on" : ""}" data-ed="card-bp" data-bp="${b}">${b.charAt(0).toUpperCase() + b.slice(1)}</button>`
                ).join("")}
              </div>
            </div>
            <div class="hed-grid2 hed-mt">
              <label class="hed-field">
                <span>Columns (1–${gridCfg.columns})</span>
                <input type="number" min="1" max="${gridCfg.columns}" data-card-dim="col_span" value="${span.col_span}" ${span.full_width ? "disabled" : ""} />
              </label>
              <label class="hed-field">
                <span>Rows (1–12)</span>
                <input type="number" min="1" max="12" data-card-dim="row_span" value="${span.row_span}" />
              </label>
              <label class="hed-toggle">
                <input type="checkbox" data-card-dim="full_width" ${span.full_width ? "checked" : ""} />
                <span>Full Width (${gridCfg.columns} cols on ${bp})</span>
              </label>
            </div>
            <div class="hed-chips hed-mt">${presetButtons}</div>
          </section>

          ${typeOptsHtml}

          <section class="hed-sec hed-danger-zone">
            <button type="button" class="hed-btn hed-btn--danger" data-ed="card-delete" data-card-id="${esc(card.id)}">Remove Card from Section</button>
          </section>
        </div>
      </aside>
    `;
  }

  // ---- 2C. Section Settings Drawer ----

  _renderSectionDrawer() {
    const cfg = this._store.activeConfig || {};
    const roomId = this._getRoomId();
    const loc = findSectionLocation(cfg, this._selectedSectionId, roomId);
    if (!loc) return "";

    const sec = normalizeSection(loc.section);
    const secs = getViewSections(cfg, roomId);
    const canUp = loc.sectionIndex > 0;
    const canDown = loc.sectionIndex < secs.length - 1;

    return `
      <div class="hed-backdrop" data-ed="close-drawer"></div>
      <aside class="hed-drawer" role="dialog" aria-modal="true" aria-label="Section Settings">
        <header class="hed-drawer-head">
          <div>
            <h2>Section Settings</h2>
            <p class="hed-sub">Renames only this dashboard section — never modifies Home Assistant entity or area names.</p>
          </div>
          <button type="button" class="hed-icon-btn" data-ed="close-drawer" aria-label="Close section settings">&times;</button>
        </header>
        ${this._renderErrorBanner()}
        <div class="hed-drawer-body">
          <section class="hed-sec">
            <h3>Heading & Visibility</h3>
            <div class="hed-stack">
              <label class="hed-field"><span>Section Heading</span><input type="text" data-sec-field="title" value="${esc(sec.title)}" placeholder="Section title" /></label>
              <label class="hed-field"><span>Optional Description</span><input type="text" data-sec-field="description" value="${esc(sec.description)}" placeholder="Short subtitle under heading" /></label>
              <div class="hed-grid2">
                <label class="hed-field"><span>Optional Icon</span><input type="text" data-sec-field="icon" value="${esc(sec.icon)}" placeholder="mdi:star" /></label>
                <label class="hed-field">
                  <span>Heading Alignment</span>
                  <select data-sec-field="heading_align">
                    <option value="left" ${sec.heading_align === "left" ? "selected" : ""}>Left</option>
                    <option value="center" ${sec.heading_align === "center" ? "selected" : ""}>Center</option>
                    <option value="right" ${sec.heading_align === "right" ? "selected" : ""}>Right</option>
                  </select>
                </label>
                <label class="hed-toggle"><input type="checkbox" data-sec-field="show_heading" ${sec.show_heading ? "checked" : ""} /><span>Show Heading</span></label>
                <label class="hed-toggle"><input type="checkbox" data-sec-field="visible" ${sec.visible ? "checked" : ""} /><span>Section Visible</span></label>
                <label class="hed-toggle"><input type="checkbox" data-sec-field="collapsible" ${sec.collapsible ? "checked" : ""} /><span>Collapsible</span></label>
                <label class="hed-toggle"><input type="checkbox" data-sec-field="collapsed_default" ${sec.collapsed_default ? "checked" : ""} /><span>Collapsed by Default</span></label>
                <label class="hed-toggle"><input type="checkbox" data-sec-field="full_width" ${sec.full_width ? "checked" : ""} /><span>Full-Width Section</span></label>
              </div>
            </div>
          </section>

          <section class="hed-sec">
            <h3>Section Grid Column Overrides</h3>
            <p class="hed-sub">Leave blank to inherit global breakpoint columns.</p>
            <div class="hed-inline3 hed-mt">
              ${BREAKPOINTS.map(
                (bp) =>
                  `<label class="hed-field"><span>${bp.charAt(0).toUpperCase() + bp.slice(1)}</span><input type="number" min="1" max="24" data-sec-cols="${bp}" value="${sec.grid_columns && sec.grid_columns[bp] != null ? esc(sec.grid_columns[bp]) : ""}" placeholder="Inherit" /></label>`
              ).join("")}
            </div>
          </section>

          <section class="hed-sec">
            <h3>Order & Actions</h3>
            <div class="hed-row-btns">
              <button type="button" class="hed-btn" data-ed="sec-move" data-dir="-1" ${canUp ? "" : "disabled"}>Move Up</button>
              <button type="button" class="hed-btn" data-ed="sec-move" data-dir="1" ${canDown ? "" : "disabled"}>Move Down</button>
              <button type="button" class="hed-btn hed-btn--danger" data-ed="sec-delete">Delete Section</button>
            </div>
          </section>
        </div>
      </aside>
    `;
  }

  // ---- 2D. Add Card Modal ----

  _renderAddCardModal() {
    const matches = filterEntities(this._getHass(), this._entityQuery, null, 60);
    return `
      <div class="hed-backdrop" data-ed="close-add-card"></div>
      <div class="hed-modal" role="dialog" aria-modal="true" aria-label="Add Card">
        <header class="hed-drawer-head">
          <h2>Add Card</h2>
          <button type="button" class="hed-icon-btn" data-ed="close-add-card" aria-label="Close">&times;</button>
        </header>
        <div class="hed-drawer-body">
          <label class="hed-field">
            <span>Search Home Assistant Entities</span>
            <input type="search" data-ed-search="add-card" value="${esc(this._entityQuery)}" placeholder="Search lights, covers, cameras, sensors…" autofocus />
          </label>
          <div class="hed-picker-list hed-picker-list--tall hed-mt">
            ${
              matches.length
                ? matches
                    .map(
                      (m) =>
                        `<button type="button" class="hed-picker-item" data-ed="confirm-add-card" data-eid="${esc(m.entity_id)}">
                          <div><strong>${esc(m.name)}</strong><span class="hed-muted">${esc(m.entity_id)}</span></div>
                          <span class="hed-badge-tag">${esc(inferCardTypeFromEntity(m.entity_id))}</span>
                        </button>`
                    )
                    .join("")
                : `<div class="hed-empty">No matching entities found.</div>`
            }
          </div>
        </div>
      </div>
    `;
  }

  // ---- 2E. Conflict Dialog ----

  _renderConflictModal() {
    const err = this._conflictError;
    const paths = (err && err.details && Array.isArray(err.details.conflicting_paths))
      ? err.details.conflicting_paths
      : [];
    return `
      <div class="hed-backdrop"></div>
      <div class="hed-modal" role="alertdialog" aria-modal="true" aria-label="Save Conflict">
        <header class="hed-drawer-head">
          <h2>Configuration Updated Elsewhere</h2>
        </header>
        <div class="hed-drawer-body">
          <p>Another session saved changes (revision #${esc(err.details && err.details.current_revision)}) that conflict with your edits.</p>
          ${paths.length ? `<p class="hed-muted">Conflicting fields: ${esc(paths.join(", "))}</p>` : ""}
          <div class="hed-row-btns hed-mt">
            <button type="button" class="hed-btn" data-ed="conflict-reload">Discard Mine & Reload Latest</button>
            <button type="button" class="hed-btn hed-btn--primary" data-ed="conflict-force">Overwrite With My Changes</button>
          </div>
        </div>
      </div>
    `;
  }

  // ---- Event Handlers ----

  _handleToolbarClick(ev) {
    const btn = ev.target && ev.target.closest ? ev.target.closest("[data-ed]") : null;
    if (!btn) return;
    const act = btn.dataset.ed;
    if (act === "bp") {
      this._previewBreakpoint = btn.dataset.bp === "desktop" ? null : btn.dataset.bp;
      this._emitAndRender();
    } else if (act === "guides") {
      this._showGridGuides = !this._showGridGuides;
      this._emitAndRender();
    } else if (act === "undo") {
      if (this._store.undo()) this.renderToolbar();
    } else if (act === "redo") {
      if (this._store.redo()) this.renderToolbar();
    } else if (act === "add-section") {
      this.addSection("New Section");
    } else if (act === "add-card") {
      this.openAddCardModal();
    } else if (act === "settings") {
      this.openDashboardSettings(this._settingsTab);
    } else if (act === "cancel") {
      this.cancelEditing();
    } else if (act === "save") {
      this.saveEditing();
    }
  }

  async _handleOverlayClick(ev) {
    const btn = ev.target && ev.target.closest ? ev.target.closest("[data-ed]") : null;
    if (!btn) return;
    const act = btn.dataset.ed;

    if (act === "close-drawer") {
      this.closeSubDrawer();
    } else if (act === "close-add-card") {
      this._addCardSectionId = null;
      this.renderOverlay();
    } else if (act === "dismiss-err") {
      this._errorMessage = "";
      this.renderOverlay();
    } else if (act === "cancel") {
      this.cancelEditing();
    } else if (act === "save") {
      await this.saveEditing();
    } else if (act === "tab") {
      this._settingsTab = btn.dataset.tab;
      if (this._settingsTab === "appearance" || this._settingsTab === "rooms") this._loadImages();
      if (this._settingsTab === "history") this._loadHistory();
      this.renderOverlay();
    } else if (act === "set-path") {
      this._store.updateDraft((d) => setPath(d, btn.dataset.path, btn.dataset.val), "Set appearance");
      this.renderToolbar();
      this.renderOverlay();
    } else if (act === "badge-move") {
      const key = btn.dataset.key;
      const dir = Number(btn.dataset.dir) || 0;
      const scope = this._badgeRoomScope || "home";
      this._store.updateDraft((d) => {
        const order = resolveBadgeOrder(d, scope === "home" ? null : scope).slice();
        const idx = order.indexOf(key);
        const nxt = idx + dir;
        if (idx === -1 || nxt < 0 || nxt >= order.length) return;
        [order[idx], order[nxt]] = [order[nxt], order[idx]];
        if (scope === "home") {
          if (!d.badges) d.badges = {};
          d.badges.order = order;
        } else {
          const r = (d.rooms || []).find((x) => x && x.id === scope);
          if (r) {
            if (!r.badges) r.badges = {};
            r.badges.order = order;
          }
        }
      }, "Reorder badges");
      this.renderOverlay();
    } else if (act === "cbadge-add") {
      const hass = this._getHass();
      const firstSensor = Object.keys((hass && hass.states) || {}).find((id) => id.startsWith("sensor.")) || "sensor.status";
      const nb = createCustomBadge({ entity: firstSensor, name: "Status" });
      this._store.updateDraft((d) => {
        if (!d.badges) d.badges = {};
        if (!Array.isArray(d.badges.custom)) d.badges.custom = [];
        d.badges.custom.push(nb);
      }, "Add custom badge");
      this._editingBadgeId = nb.id;
      this.renderOverlay();
    } else if (act === "cbadge-edit") {
      this._editingBadgeId = this._editingBadgeId === btn.dataset.id ? null : btn.dataset.id;
      this.renderOverlay();
    } else if (act === "cbadge-del") {
      const id = btn.dataset.id;
      this._store.updateDraft((d) => {
        if (d.badges && Array.isArray(d.badges.custom)) {
          d.badges.custom = d.badges.custom.filter((b) => b && b.id !== id);
        }
      }, "Delete custom badge");
      if (this._editingBadgeId === id) this._editingBadgeId = null;
      this.renderOverlay();
    } else if (act === "cbadge-move") {
      const idx = Number(btn.dataset.idx);
      const dir = Number(btn.dataset.dir);
      this._store.updateDraft((d) => {
        const list = d.badges && Array.isArray(d.badges.custom) ? d.badges.custom : [];
        const nxt = idx + dir;
        if (idx < 0 || nxt < 0 || nxt >= list.length) return;
        [list[idx], list[nxt]] = [list[nxt], list[idx]];
        list.forEach((b, i) => { b.order = i + 1; });
      }, "Reorder custom badges");
      this.renderOverlay();
    } else if (act === "room-add") {
      const nr = createRoomConfig({ name: `Room ${(this._store.activeConfig?.rooms?.length || 0) + 1}` });
      this._store.updateDraft((d) => {
        if (!Array.isArray(d.rooms)) d.rooms = [];
        d.rooms.push(nr);
      }, "Add room");
      this._editingRoomId = nr.id;
      this.renderOverlay();
    } else if (act === "room-add-area") {
      const nr = createRoomConfig({ name: btn.dataset.areaName, area_id: btn.dataset.areaId }, this._getHass());
      this._store.updateDraft((d) => {
        if (!Array.isArray(d.rooms)) d.rooms = [];
        d.rooms.push(nr);
      }, "Import room from area");
      this._editingRoomId = nr.id;
      this.renderOverlay();
    } else if (act === "room-edit") {
      this._editingRoomId = this._editingRoomId === btn.dataset.id ? null : btn.dataset.id;
      this.renderOverlay();
    } else if (act === "room-move") {
      const idx = Number(btn.dataset.idx);
      const dir = Number(btn.dataset.dir);
      this._store.updateDraft((d) => {
        const list = Array.isArray(d.rooms) ? d.rooms : [];
        const nxt = idx + dir;
        if (idx < 0 || nxt < 0 || nxt >= list.length) return;
        [list[idx], list[nxt]] = [list[nxt], list[idx]];
      }, "Reorder rooms");
      this.renderOverlay();
    } else if (act === "room-del") {
      const idx = Number(btn.dataset.idx);
      this._store.updateDraft((d) => {
        if (Array.isArray(d.rooms)) d.rooms.splice(idx, 1);
      }, "Delete room");
      this.renderOverlay();
    } else if (act === "card-bp") {
      this._cardDimBp = btn.dataset.bp;
      this.renderOverlay();
    } else if (act === "card-preset") {
      const preset = btn.dataset.preset;
      const bp = this._cardDimBp || this.effectiveBreakpoint;
      const roomId = this._getRoomId();
      this._store.updateDraft((d) => {
        const loc = findCardLocation(d, this._selectedCardId, roomId);
        if (!loc) return;
        const gridCfg = resolveGridConfig(d, loc.section, bp);
        loc.section.cards[loc.cardIndex] = applySizePreset(loc.card, bp, preset, gridCfg.columns);
      }, "Apply card size preset");
      this.renderOverlay();
    } else if (act === "pick-card-entity") {
      const eid = btn.dataset.eid;
      const roomId = this._getRoomId();
      this._store.updateDraft((d) => {
        const loc = findCardLocation(d, this._selectedCardId, roomId);
        if (!loc) return;
        loc.card.entity = eid;
        loc.card.type = inferCardTypeFromEntity(eid);
      }, "Change card entity");
      this._entityQuery = "";
      this.renderOverlay();
    } else if (act === "card-delete") {
      this.removeCard(btn.dataset.cardId);
    } else if (act === "confirm-add-card") {
      this.addCardToSection(this._addCardSectionId, btn.dataset.eid);
    } else if (act === "sec-move") {
      const dir = Number(btn.dataset.dir);
      const roomId = this._getRoomId();
      this._store.updateDraft((d) => {
        const secs = getViewSections(d, roomId);
        const idx = secs.findIndex((s) => s && s.id === this._selectedSectionId);
        const nxt = idx + dir;
        if (idx === -1 || nxt < 0 || nxt >= secs.length) return;
        setViewSections(d, reorderSections(secs, secs[idx].id, secs[nxt].id), roomId);
      }, "Reorder section");
      this.renderOverlay();
    } else if (act === "sec-delete") {
      const roomId = this._getRoomId();
      const sid = this._selectedSectionId;
      this._store.updateDraft((d) => {
        setViewSections(d, deleteSection(getViewSections(d, roomId), sid), roomId);
      }, "Delete section");
      this._selectedSectionId = null;
      this._mode = "view";
      this._emitAndRender();
    } else if (act === "conflict-reload") {
      this.cancelEditing();
    } else if (act === "conflict-force") {
      await this.saveEditing({ force: true, note: "Overwrite after conflict" });
    } else if (act === "hist-refresh") {
      await this._loadHistory();
    } else if (act === "hist-pin") {
      await this._store.updateHistory(btn.dataset.id, { pinned: btn.dataset.pinned === "1" });
      await this._loadHistory();
    } else if (act === "hist-rename") {
      const name = typeof window !== "undefined" ? window.prompt("Snapshot name:") : null;
      if (name != null) {
        await this._store.updateHistory(btn.dataset.id, { name });
        await this._loadHistory();
      }
    } else if (act === "hist-del") {
      await this._store.updateHistory(btn.dataset.id, { delete: true });
      await this._loadHistory();
    } else if (act === "hist-restore") {
      try {
        await this._store.restoreHistory(btn.dataset.id);
        this._mode = "closed";
        this._returnToView = false;
        this._emitAndRender();
        this._onNotify("Snapshot restored.", "success");
      } catch (err) {
        this._errorMessage = err.message || "Restore failed.";
        this.renderOverlay();
      }
    } else if (act === "export-json") {
      try {
        const exp = await this._store.exportConfig();
        const blob = new Blob([JSON.stringify(exp, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `hemma-backup-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        this._onNotify("Configuration exported.", "success");
      } catch (err) {
        this._errorMessage = err.message || "Export failed.";
        this.renderOverlay();
      }
    }
  }

  _handleOverlayInput(ev) {
    const el = ev.target;
    if (!el) return;

    if (el.dataset.edSearch) {
      this._entityQuery = el.value;
      const list = this._overlayMount && this._overlayMount.querySelector(".hed-picker-list");
      const mode = el.dataset.edSearch;
      if (list) {
        const matches = filterEntities(this._getHass(), this._entityQuery, null, mode === "add-card" ? 60 : 20);
        list.innerHTML = matches.length
          ? matches
              .map((m) =>
                mode === "add-card"
                  ? `<button type="button" class="hed-picker-item" data-ed="confirm-add-card" data-eid="${esc(m.entity_id)}"><div><strong>${esc(m.name)}</strong><span class="hed-muted">${esc(m.entity_id)}</span></div><span class="hed-badge-tag">${esc(inferCardTypeFromEntity(m.entity_id))}</span></button>`
                  : `<button type="button" class="hed-picker-item" data-ed="pick-card-entity" data-eid="${esc(m.entity_id)}"><strong>${esc(m.name)}</strong><span>${esc(m.entity_id)}</span></button>`
              )
              .join("")
          : `<div class="hed-empty">No matching entities found.</div>`;
      } else {
        this.renderOverlay();
      }
      return;
    }

    // Live slider preview updates without tearing down drawer DOM
    if (el.type === "range" && el.dataset.path) {
      this._applyPathInput(el);
      const valLabel = this._overlayMount && this._overlayMount.querySelector(`[data-val-for="${el.dataset.path}"]`);
      if (valLabel) {
        if (el.dataset.scale === "0.01") valLabel.textContent = `${el.value}%`;
        else if (el.dataset.path.endsWith("border_radius")) valLabel.textContent = `${el.value}px`;
        else if (el.dataset.path.endsWith("font_scale")) valLabel.textContent = `${Number(el.value).toFixed(2)}×`;
      }
    }
  }

  async _handleOverlayChange(ev) {
    const el = ev.target;
    if (!el) return;

    if (el.dataset.edScope === "badge") {
      this._badgeRoomScope = el.value || "home";
      this.renderOverlay();
      return;
    }

    if (el.dataset.edUpload === "global" && el.files && el.files[0]) {
      const nameEl = this._overlayMount && this._overlayMount.querySelector("#hed-img-name");
      const varEl = this._overlayMount && this._overlayMount.querySelector("#hed-img-variant");
      const variant = varEl ? varEl.value : "day";
      const uploadedUrl = await this._uploadImage(el.files[0], nameEl ? nameEl.value : "", variant);
      if (uploadedUrl) {
        this._store.updateDraft((d) => {
          setPath(d, variant === "night" ? "appearance.background_image_night" : "appearance.background_image", uploadedUrl);
        }, "Set uploaded background image");
        this.renderOverlay();
      }
      return;
    }

    if (el.dataset.edImport === "json" && el.files && el.files[0]) {
      try {
        const text = await el.files[0].text();
        const parsed = JSON.parse(text);
        await this._store.importConfig(parsed, "Imported JSON backup");
        this._mode = "closed";
        this._returnToView = false;
        this._emitAndRender();
        this._onNotify("Backup imported successfully.", "success");
      } catch (err) {
        this._errorMessage = err.message || "Invalid JSON backup file.";
        this.renderOverlay();
      }
      return;
    }

    if (el.dataset.path) {
      this._applyPathInput(el);
      return;
    }

    if (el.dataset.cbadge !== undefined) {
      const idx = Number(el.dataset.cbadge);
      const field = el.dataset.field;
      this._store.updateDraft((d) => {
        const cb = d.badges && Array.isArray(d.badges.custom) ? d.badges.custom[idx] : null;
        if (!cb) return;
        if (field === "enabled") cb.enabled = Boolean(el.checked);
        else if (field === "precision") cb.precision = el.value === "" ? null : Math.max(0, Math.min(4, Math.round(Number(el.value))));
        else if (field === "rooms") cb.rooms = parseCsvList(el.value);
        else if (field === "condition") {
          cb.condition = el.value;
          cb.visibility = el.value || "always";
        } else if (field === "condition_value") {
          cb.condition_value = el.value;
          cb.visibility_value = el.value;
        } else if (field === "tap_action") {
          cb.tap_action = { ...(typeof cb.tap_action === "object" ? cb.tap_action : {}), action: el.value };
        } else if (field === "tap_nav") {
          cb.tap_action = { ...(typeof cb.tap_action === "object" ? cb.tap_action : { action: "navigate" }), navigation_path: el.value };
        } else if (field === "tap_svc") {
          cb.tap_action = { ...(typeof cb.tap_action === "object" ? cb.tap_action : { action: "call-service" }), service: el.value };
        } else if (field === "time_entity") {
          cb.time_entity = el.value.trim() || null;
        } else {
          cb[field] = el.value;
        }
      }, "Edit custom badge");
      if (field === "tap_action" || field === "condition") this.renderOverlay();
      else this.renderToolbar();
      return;
    }

    if (el.dataset.cardField) {
      const f = el.dataset.cardField;
      const roomId = this._getRoomId();
      this._store.updateDraft((d) => {
        const loc = findCardLocation(d, this._selectedCardId, roomId);
        if (!loc) return;
        loc.card[f] = el.type === "checkbox" ? Boolean(el.checked) : el.value;
      }, "Edit card");
      if (f === "type") this.renderOverlay();
      else this.renderToolbar();
      return;
    }

    if (el.dataset.cardTap) {
      const roomId = this._getRoomId();
      this._store.updateDraft((d) => {
        const loc = findCardLocation(d, this._selectedCardId, roomId);
        if (!loc || !loc.card.entity) return;
        if (!d.entities) d.entities = {};
        const cur = { ...(d.entities[loc.card.entity] || {}) };
        if (el.value === "normal") delete cur.tap;
        else cur.tap = el.value;
        if (Object.keys(cur).length) d.entities[loc.card.entity] = cur;
        else delete d.entities[loc.card.entity];
      }, "Edit card tap behavior");
      this.renderToolbar();
      return;
    }

    if (el.dataset.cardDim) {
      const dim = el.dataset.cardDim;
      const bp = this._cardDimBp || this.effectiveBreakpoint;
      const roomId = this._getRoomId();
      this._store.updateDraft((d) => {
        const loc = findCardLocation(d, this._selectedCardId, roomId);
        if (!loc) return;
        const gridCfg = resolveGridConfig(d, loc.section, bp);
        const cur = resolveCardSpan(loc.card, gridCfg.columns, bp);
        const nextCol = dim === "col_span" ? Number(el.value) : cur.col_span;
        const nextRow = dim === "row_span" ? Number(el.value) : cur.row_span;
        const nextFull = dim === "full_width" ? Boolean(el.checked) : cur.full_width;
        loc.section.cards[loc.cardIndex] = resizeCardSpan(loc.card, bp, nextCol, nextRow, nextFull, gridCfg.columns);
      }, "Resize card");
      if (dim === "full_width") this.renderOverlay();
      else this.renderToolbar();
      return;
    }

    if (el.dataset.cardOpt) {
      const key = el.dataset.cardOpt;
      const roomId = this._getRoomId();
      this._store.updateDraft((d) => {
        const loc = findCardLocation(d, this._selectedCardId, roomId);
        if (!loc) return;
        if (!loc.card.options) loc.card.options = {};
        if (el.type === "checkbox") loc.card.options[key] = Boolean(el.checked);
        else if (el.dataset.type === "csv") loc.card.options[key] = parseCsvList(el.value);
        else if (el.dataset.type === "int") loc.card.options[key] = Math.round(Number(el.value));
        else if (el.dataset.type === "float") loc.card.options[key] = Number(el.value);
        else loc.card.options[key] = el.value;
      }, "Edit card option");
      this.renderToolbar();
      return;
    }

    if (el.dataset.secField) {
      const f = el.dataset.secField;
      const roomId = this._getRoomId();
      const val = el.type === "checkbox" ? Boolean(el.checked) : el.value;
      this._store.updateDraft((d) => {
        const secs = getViewSections(d, roomId);
        const next = f === "title"
          ? renameSection(secs, this._selectedSectionId, val)
          : updateSection(secs, this._selectedSectionId, { [f]: val });
        setViewSections(d, next, roomId);
      }, "Edit section");
      this.renderToolbar();
      return;
    }

    if (el.dataset.secCols) {
      const bp = el.dataset.secCols;
      const roomId = this._getRoomId();
      const val = el.value === "" ? null : Math.max(1, Math.min(24, Math.round(Number(el.value))));
      this._store.updateDraft((d) => {
        const secs = getViewSections(d, roomId);
        setViewSections(d, updateSection(secs, this._selectedSectionId, { grid_columns: { [bp]: val } }), roomId);
      }, "Edit section columns");
      this.renderToolbar();
    }
  }

  _applyPathInput(el) {
    const path = el.dataset.path;
    let val;
    if (el.type === "checkbox") {
      val = Boolean(el.checked);
    } else if (el.dataset.scale === "0.01") {
      val = Math.round(Number(el.value)) / 100;
    } else if (el.dataset.type === "int") {
      val = Math.round(Number(el.value));
    } else if (el.dataset.type === "opt-int") {
      val = el.value === "" ? undefined : Math.round(Number(el.value));
    } else if (el.dataset.type === "float") {
      val = Number(el.value);
    } else if (el.dataset.type === "csv") {
      val = parseCsvList(el.value);
    } else if (el.dataset.type === "json-obj") {
      if (!el.value.trim()) {
        val = {};
      } else {
        try {
          const parsed = JSON.parse(el.value);
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Expected JSON object");
          val = parsed;
        } catch (err) {
          this._errorMessage = `Invalid JSON for ${path}: ${err.message}`;
          this.renderOverlay();
          return;
        }
      }
    } else {
      val = el.value;
    }

    this._store.updateDraft((d) => {
      if (val === undefined) {
        const parts = path.split(".");
        const parent = getPath(d, parts.slice(0, -1));
        if (parent && typeof parent === "object") delete parent[parts[parts.length - 1]];
      } else {
        setPath(d, path, val);
      }
    }, `Update ${path}`);
    this.renderToolbar();
  }

  destroy() {
    this._destroyed = true;
    this._unbindMounts();
    if (typeof window !== "undefined") {
      window.removeEventListener("keydown", this._onKeyDown);
    }
    if (this._toolbarMount) this._toolbarMount.innerHTML = "";
    if (this._overlayMount) this._overlayMount.innerHTML = "";
  }
}

// ---------------------------------------------------------------------------
// Scoped Editor CSS
// ---------------------------------------------------------------------------

export const EDITOR_CSS = `
.hed-bar {
  position: sticky;
  top: 0;
  z-index: 60;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 14px;
  margin-bottom: 14px;
  border-radius: var(--hemma-radius, 18px);
  background: rgba(18, 20, 26, 0.88);
  color: #fff;
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.34), inset 0 0 0 1px rgba(255, 255, 255, 0.14);
  -webkit-backdrop-filter: blur(18px);
  backdrop-filter: blur(18px);
}
.hed-bar-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.hed-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  background: rgba(255, 255, 255, 0.12);
}
.hed-pill--dirty {
  background: rgba(255, 146, 48, 0.24);
  color: #ffb340;
}
.hed-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
}
.hed-seg {
  display: inline-flex;
  padding: 2px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.1);
}
.hed-seg-btn {
  appearance: none;
  border: 0;
  background: transparent;
  color: rgba(255, 255, 255, 0.78);
  padding: 6px 10px;
  min-height: 32px;
  border-radius: 8px;
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}
.hed-seg-btn.is-on {
  background: var(--acc, #0A84FF);
  color: #fff;
}
.hed-btn {
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
  padding: 7px 12px;
  min-height: 36px;
  border-radius: 10px;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}
.hed-btn:hover:not(:disabled) { background: rgba(255, 255, 255, 0.18); }
.hed-btn:disabled { opacity: 0.4; cursor: not-allowed; }
.hed-btn.is-on { border-color: var(--acc, #0A84FF); background: color-mix(in srgb, var(--acc, #0A84FF) 26%, transparent); }
.hed-btn--primary { background: var(--acc, #0A84FF); border-color: transparent; color: #fff; }
.hed-btn--primary:hover:not(:disabled) { filter: brightness(1.08); background: var(--acc, #0A84FF); }
.hed-btn--ghost { background: transparent; }
.hed-btn--danger { background: rgba(255, 69, 58, 0.2); border-color: rgba(255, 69, 58, 0.5); color: #ff6961; }
.hed-icon-btn {
  appearance: none;
  border: 0;
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
}
.hed-backdrop {
  position: fixed;
  inset: 0;
  z-index: 90;
  background: rgba(0, 0, 0, 0.54);
  backdrop-filter: blur(4px);
}
.hed-drawer {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 95;
  width: min(480px, 100vw);
  display: flex;
  flex-direction: column;
  background: rgba(20, 22, 28, 0.96);
  color: #fff;
  box-shadow: -12px 0 40px rgba(0, 0, 0, 0.5);
  border-left: 1px solid rgba(255, 255, 255, 0.12);
}
.hed-drawer--wide { width: min(720px, 100vw); }
.hed-modal {
  position: fixed;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  z-index: 100;
  width: min(540px, calc(100vw - 24px));
  max-height: min(82vh, 680px);
  display: flex;
  flex-direction: column;
  border-radius: 20px;
  background: rgba(22, 24, 30, 0.98);
  color: #fff;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.6), inset 0 0 0 1px rgba(255, 255, 255, 0.14);
}
.hed-drawer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 20px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
}
.hed-drawer-head h2 { margin: 0; font-size: 18px; font-weight: 700; }
.hed-head-actions { display: flex; align-items: center; gap: 8px; }
.hed-sub { margin: 3px 0 0; font-size: 12.5px; color: rgba(235, 235, 245, 0.65); }
.hed-muted { font-size: 12px; color: rgba(235, 235, 245, 0.62); }
.hed-tabs {
  display: flex;
  gap: 4px;
  overflow-x: auto;
  padding: 10px 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  scrollbar-width: none;
}
.hed-tab {
  appearance: none;
  border: 0;
  flex: none;
  padding: 8px 12px;
  border-radius: 10px;
  background: transparent;
  color: rgba(235, 235, 245, 0.72);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.hed-tab.is-on { background: rgba(255, 255, 255, 0.14); color: #fff; }
.hed-drawer-body {
  flex: 1 1 auto;
  overflow-y: auto;
  padding: 18px 20px 28px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.hed-sec { display: flex; flex-direction: column; gap: 10px; }
.hed-sec h3 { margin: 0; font-size: 14px; font-weight: 700; letter-spacing: 0.01em; color: rgba(255, 255, 255, 0.92); }
.hed-sec-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.hed-grid2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.hed-inline3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.hed-stack { display: flex; flex-direction: column; gap: 10px; }
.hed-mt { margin-top: 8px; }
.hed-field { display: flex; flex-direction: column; gap: 5px; font-size: 12.5px; color: rgba(235, 235, 245, 0.8); }
.hed-field input[type="text"],
.hed-field input[type="number"],
.hed-field input[type="search"],
.hed-field select,
.hed-field textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 9px 11px;
  min-height: 38px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
  font: inherit;
  font-size: 13.5px;
}
.hed-field select option { background: #1c1e24; color: #fff; }
.hed-toggle {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 38px;
  font-size: 13px;
  cursor: pointer;
}
.hed-toggle input { width: 18px; height: 18px; accent-color: var(--acc, #0A84FF); }
.hed-swatches { display: flex; flex-wrap: wrap; gap: 8px; }
.hed-swatch {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 2px solid transparent;
  cursor: pointer;
}
.hed-swatch.is-on { border-color: #fff; box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.4); }
.hed-item-card {
  padding: 12px 14px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.1);
}
.hed-item-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; list-style: none; cursor: pointer; }
.hed-row-btns { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.hed-mini-btn {
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
  padding: 4px 9px;
  min-height: 30px;
  border-radius: 8px;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.hed-mini-btn:disabled { opacity: 0.35; cursor: not-allowed; }
.hed-mini-btn--danger { color: #ff6961; border-color: rgba(255, 69, 58, 0.4); }
.hed-chips { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.hed-chip {
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
  padding: 6px 10px;
  border-radius: 999px;
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.hed-chip:hover { border-color: var(--acc, #0A84FF); }
.hed-upload-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.hed-upload-row input[type="text"], .hed-upload-row select {
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
  font: inherit;
}
.hed-picker-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 220px;
  overflow-y: auto;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 12px;
  padding: 6px;
}
.hed-picker-list--tall { max-height: 360px; }
.hed-picker-item {
  appearance: none;
  border: 0;
  background: transparent;
  color: #fff;
  text-align: left;
  padding: 9px 10px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  cursor: pointer;
  font: inherit;
}
.hed-picker-item:hover { background: rgba(255, 255, 255, 0.1); }
.hed-picker-item span { display: block; font-size: 11.5px; color: rgba(235, 235, 245, 0.62); }
.hed-badge-tag {
  display: inline-block;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  background: rgba(255, 255, 255, 0.14);
}
.hed-alert {
  margin: 10px 20px 0;
  padding: 10px 14px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 13px;
}
.hed-alert--err { background: rgba(255, 69, 58, 0.22); border: 1px solid rgba(255, 69, 58, 0.55); color: #ffb3ae; }
.hed-empty {
  padding: 20px;
  text-align: center;
  border-radius: 14px;
  border: 1px dashed rgba(255, 255, 255, 0.18);
  color: rgba(235, 235, 245, 0.65);
  font-size: 13px;
}
.hed-danger-zone { padding-top: 12px; border-top: 1px solid rgba(255, 255, 255, 0.1); }
@media (max-width: 768px) {
  .hed-grid2 { grid-template-columns: 1fr; }
  .hed-btn, .hed-seg-btn, .hed-tab, .hed-mini-btn, .hed-icon-btn { min-height: 44px; }
}
`;
