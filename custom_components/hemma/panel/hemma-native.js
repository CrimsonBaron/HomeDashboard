/**
 * Hemma Native Dashboard Panel (`<hemma-native-panel>`)
 *
 * Lean, pure-ES-module native dashboard orchestrator backed exclusively by
 * `HemmaStore` (`hemma/config/*`). Zero external build dependencies.
 */

import { HemmaStore, EntityWatcher, deepClone } from "./native-store.js";
import {
  evaluateAllBadges,
  renderBadgesHtml,
  updateBadgesDom,
  executeBadgeTapAction,
  BADGE_CSS,
} from "./native-badges.js";
import {
  resolveCameras,
  buildCameraCardHtml,
  CameraStreamManager,
  buildNativeCamSettings,
  CAMERA_CARD_CSS,
} from "./native-cameras.js";
import {
  applyAppearanceToHost,
  formatHeroHeader,
  APPEARANCE_CSS,
} from "./native-appearance.js";
import {
  getBreakpoint,
  resolveGridConfig,
  resolveCardSpan,
  computeCardDensityClass,
  buildGridCssVars,
  buildCardGridStyle,
  normalizeSection,
  renameSection,
  deleteSection,
  reorderSections,
  moveCardInSections,
  resizeCardSpan,
  renderSectionHeaderHtml,
  renderGridGuidesHtml,
  renderCardEditOverlayHtml,
  GridEditController,
  GRID_CSS,
} from "./native-grid.js";
import {
  renderCoverCardHtml,
  updateCoverCardDom,
  attachCoverCardEvents,
  COVER_CARD_CSS,
} from "./native-cover-card.js";

// ---------------------------------------------------------------------------
// Constants & Shared Helpers
// ---------------------------------------------------------------------------

const SHARED_SCRIPTS = [
  "hemma-i18n.js",
  "hemma-core.js",
  "hemma-icons.js",
  "hemma-cards.js",
];

const TOGGLE_DOMAINS = new Set([
  "light",
  "switch",
  "fan",
  "humidifier",
  "input_boolean",
  "automation",
  "script",
  "siren",
  "water_heater",
]);

const ACTIVE_STATES = new Set([
  "on",
  "open",
  "opening",
  "playing",
  "heating",
  "cooling",
  "drying",
  "cleaning",
  "returning",
  "unlocked",
  "home",
  "armed_away",
  "armed_home",
  "armed_night",
  "triggered",
]);

const DOMAIN_PANEL_MAP = Object.freeze({
  light: "hemma-light-panel",
  climate: "hemma-thermostat-panel",
  lock: "hemma-lock-panel",
  cover: "hemma-cover-panel",
  media_player: "hemma-media-panel",
  fan: "hemma-fan-panel",
  humidifier: "hemma-humidifier-panel",
  vacuum: "hemma-vacuum-panel",
  plant: "hemma-plant-panel",
});

const CARD_TYPE_PANEL_MAP = Object.freeze({
  light: "hemma-light-panel",
  thermostat: "hemma-thermostat-panel",
  lock: "hemma-lock-panel",
  cover: "hemma-cover-panel",
  media: "hemma-media-panel",
  fan: "hemma-fan-panel",
  air_purifier: "hemma-air-panel",
  humidifier: "hemma-humidifier-panel",
  vacuum: "hemma-vacuum-panel",
  plant: "hemma-plant-panel",
  energy: "hemma-energy-panel",
  battery: "hemma-battery-panel",
  network: "hemma-network-panel",
  server: "hemma-server-panel",
  updates: "hemma-updates-panel",
  entity_actions: "hemma-actions-panel",
});

const CATEGORY_DOMAINS = Object.freeze({
  lights: ["light"],
  climate: ["climate", "fan", "humidifier"],
  security: ["lock", "alarm_control_panel", "binary_sensor", "camera"],
  media: ["media_player"],
  energy: ["sensor"],
  covers: ["cover"],
  people: ["person", "device_tracker"],
});

const CATEGORY_TITLES = Object.freeze({
  lights: "Lights",
  climate: "Climate",
  security: "Security",
  media: "Media",
  energy: "Energy",
  covers: "Covers",
  people: "People",
});

function esc(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function domainOf(entityId) {
  return String(entityId || "").split(".")[0].toLowerCase();
}

function friendlyName(stateObj, entityId) {
  const fn = stateObj && stateObj.attributes && stateObj.attributes.friendly_name;
  if (fn && String(fn).trim()) return String(fn).trim();
  const obj = String(entityId || "").split(".").slice(1).join(".");
  return obj.replace(/_/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
}

function isEntityActive(stateObj) {
  if (!stateObj) return false;
  const s = String(stateObj.state || "").toLowerCase();
  if (ACTIVE_STATES.has(s)) return true;
  if (domainOf(stateObj.entity_id) === "climate" && s !== "off" && s !== "unavailable" && s !== "unknown") {
    return true;
  }
  return false;
}

function formatTileState(card, stateObj, hass) {
  if (!stateObj) return { text: "Unavailable", active: false, unavailable: true };
  const raw = String(stateObj.state || "");
  const lower = raw.toLowerCase();
  if (lower === "unavailable" || lower === "unknown") {
    return { text: lower === "unknown" ? "Unknown" : "Unavailable", active: false, unavailable: true };
  }
  const dom = domainOf(stateObj.entity_id || card.entity);
  const attrs = stateObj.attributes || {};
  const active = isEntityActive(stateObj);

  if (dom === "light") {
    if (lower === "on" && Number.isFinite(Number(attrs.brightness))) {
      return { text: `${Math.round((Number(attrs.brightness) / 255) * 100)}%`, active: true, unavailable: false };
    }
    return { text: lower === "on" ? "On" : "Off", active: lower === "on", unavailable: false };
  }
  if (dom === "climate") {
    const cur = attrs.current_temperature;
    const tgt = attrs.temperature;
    const act = attrs.hvac_action || raw;
    const parts = [];
    if (cur != null) parts.push(`${Math.round(Number(cur) * 10) / 10}°`);
    if (lower !== "off" && tgt != null) parts.push(`→ ${tgt}°`);
    else if (act) parts.push(String(act));
    return { text: parts.join(" · ") || raw, active, unavailable: false };
  }
  if (dom === "media_player") {
    const media = attrs.media_title || attrs.app_name || "";
    return { text: active && media ? media : raw.charAt(0).toUpperCase() + raw.slice(1), active, unavailable: false };
  }
  if (dom === "fan" && active && attrs.percentage != null) {
    return { text: `${attrs.percentage}%`, active: true, unavailable: false };
  }
  if (attrs.unit_of_measurement) {
    const u = String(attrs.unit_of_measurement);
    return {
      text: u === "%" || u.startsWith("°") ? `${raw}${u}` : `${raw} ${u}`,
      active,
      unavailable: false,
    };
  }
  if (hass && typeof hass.formatEntityState === "function") {
    try {
      const f = hass.formatEntityState(stateObj);
      if (f) return { text: f, active, unavailable: false };
    } catch (_) {}
  }
  return { text: raw.charAt(0).toUpperCase() + raw.slice(1), active, unavailable: false };
}

function defaultTileIcon(card, stateObj) {
  if (card && card.icon) return card.icon;
  if (stateObj && stateObj.attributes && stateObj.attributes.icon) return stateObj.attributes.icon;
  const dom = domainOf((card && card.entity) || (stateObj && stateObj.entity_id));
  const map = {
    light: "mdi:lightbulb",
    switch: "mdi:toggle-switch",
    cover: "mdi:window-shutter",
    climate: "mdi:thermostat",
    lock: stateObj && stateObj.state === "unlocked" ? "mdi:lock-open" : "mdi:lock",
    media_player: "mdi:speaker",
    fan: "mdi:fan",
    humidifier: "mdi:air-humidifier",
    vacuum: "mdi:robot-vacuum",
    plant: "mdi:flower",
    camera: "mdi:cctv",
    scene: "mdi:palette",
    person: "mdi:account",
    update: "mdi:package-up",
    sensor: "mdi:gauge",
    binary_sensor: "mdi:checkbox-marked-circle-outline",
  };
  return map[dom] || "mdi:home-automation";
}

function normalizeAppearanceForEngine(config) {
  if (!config || !config.appearance) return config;
  const a = { ...config.appearance };
  if (a.performance === "reduced") a.performance = "on";
  else if (a.performance === "full") a.performance = "off";
  if (a.home_layout === "rooms") a.home_layout = "focus";
  if (a.home_layout_tablet === "rooms") a.home_layout_tablet = "focus";
  if (a.font === "hanken-grotesk") a.font = "hanken";
  return { ...config, appearance: a };
}

// ---------------------------------------------------------------------------
// Asset Loader (deduplicated across mounts)
// ---------------------------------------------------------------------------

const _loadedScripts = new Map();
let _fontLoaded = false;

function loadScriptOnce(src) {
  if (typeof document === "undefined") return Promise.resolve();
  if (_loadedScripts.has(src)) return _loadedScripts.get(src);
  const p = new Promise((resolve) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      resolve();
      return;
    }
    const s = document.createElement("script");
    s.src = src;
    s.async = false;
    s.onload = () => resolve();
    s.onerror = () => resolve();
    document.head.appendChild(s);
  });
  _loadedScripts.set(src, p);
  return p;
}

function loadFontOnce(stamp) {
  if (_fontLoaded || typeof document === "undefined") return;
  _fontLoaded = true;
  const href = `/hemma_assets/fonts/hanken-grotesk.css?v=${stamp || 0}`;
  if (document.querySelector(`link[href="${href}"]`)) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  document.head.appendChild(link);
}

// ---------------------------------------------------------------------------
// Route Parser
// ---------------------------------------------------------------------------

export function parseNativeRoute(pathname) {
  const clean = String(pathname || "/hemma").replace(/\/+$/, "");
  const parts = clean.split("/").filter(Boolean);
  // Strip leading "hemma" or "hemma-native"
  const sub = parts[0] === "hemma" || parts[0] === "hemma-native" ? parts.slice(1) : parts;
  if (sub.length === 0) return { view: "home", id: null };
  if (sub[0] === "room" && sub[1]) return { view: "room", id: decodeURIComponent(sub[1]) };
  if (sub[0] === "category" && sub[1]) return { view: "category", id: decodeURIComponent(sub[1]) };
  if (sub[0] === "scenes") return { view: "scenes", id: null };
  return { view: "home", id: null };
}

// ---------------------------------------------------------------------------
// `<hemma-native-panel>` Custom Element
// ---------------------------------------------------------------------------

const BaseElement = typeof HTMLElement !== "undefined" ? HTMLElement : class {};

export class HemmaNativePanel extends BaseElement {
  constructor() {
    super();
    this._hass = null;
    this._panel = null;
    this._narrow = false;
    this._route = { view: "home", id: null };

    this._store = new HemmaStore();
    this._watcher = new EntityWatcher();
    this._camManager = null;
    this._gridCtrl = null;
    this._editor = null;
    this._editorModule = null;
    this._editorStyleInjected = false;
    this._detachCoverEvents = null;

    this._storeUnsub = null;
    this._previewUnsub = null;
    this._connectedToStore = false;
    this._assetsLoaded = false;

    this._width = typeof window !== "undefined" ? window.innerWidth : 1280;
    this._liveBreakpoint = getBreakpoint(this._width, false);
    this._resizeObserver = null;
    this._clockTimer = null;
    this._idleTimer = null;
    this._toastTimer = null;

    this._cardsById = new Map();
    this._badgesById = new Map();
    this._doorbellLastState = null;
    this._bannerError = "";

    this._onPopState = () => this._syncRouteFromLocation();
    this._onActivity = () => this._resetIdleTimer();
    this._onRootClick = this._handleRootClick.bind(this);

    if (typeof this.attachShadow === "function") {
      this._root = this.attachShadow({ mode: "open" });
      this._buildShell();
    } else {
      this._root = null;
    }
  }

  // ---- Home Assistant Panel Property Setters ----

  set panel(val) {
    this._panel = val;
    this._ensureAssets();
  }

  get panel() {
    return this._panel;
  }

  set narrow(val) {
    this._narrow = Boolean(val);
    this._updateViewport();
  }

  set route(val) {
    if (val && typeof val.path === "string") {
      const next = parseNativeRoute(`/hemma${val.path}`);
      if (next.view !== this._route.view || next.id !== this._route.id) {
        this._route = next;
        this._render();
      }
    }
  }

  set hass(nextHass) {
    const prevHass = this._hass;
    this._hass = nextHass;
    this._store.setHass(nextHass);

    if (!this._connectedToStore && nextHass) {
      this._connectStore(nextHass);
      return;
    }

    if (!this._store.activeConfig || !this._root) return;

    // Targeted O(changed) entity diff — ZERO full dashboard re-render on routine hass updates
    const changed = this._watcher.diffHass(prevHass, nextHass);
    if (changed.size > 0) {
      this._applyTargetedHassUpdates(changed);
    }

    // Update doorbell ring detection & active camera streams
    this._checkDoorbell(prevHass, nextHass);
    if (this._camManager) {
      this._camManager.updateHass(nextHass);
    }
  }

  get hass() {
    return this._hass;
  }

  // ---- Lifecycle ----

  connectedCallback() {
    this._syncRouteFromLocation(false);
    this._ensureAssets();

    if (typeof window !== "undefined") {
      window.addEventListener("popstate", this._onPopState);
      window.addEventListener("pointerdown", this._onActivity, { passive: true });
      window.addEventListener("keydown", this._onActivity, { passive: true });
    }

    if (typeof ResizeObserver !== "undefined") {
      this._resizeObserver = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        const w = entry.contentRect.width;
        if (w > 0 && Math.abs(w - this._width) >= 4) {
          this._width = w;
          this._updateViewport();
        }
      });
      this._resizeObserver.observe(this);
    }

    if (!this._camManager) {
      this._camManager = new CameraStreamManager({
        maxLiveStreams: 2,
        hass: this._hass,
      });
    }
    if (this._root && this._store.activeConfig) {
      const content = this._root.querySelector(".hn-content");
      if (content) this._camManager.attach(content, this._hass);
    }

    this._clockTimer = setInterval(() => this._patchHeroHeader(), 30000);
    this._resetIdleTimer();

    if (this._hass && !this._connectedToStore) {
      this._connectStore(this._hass);
    }
  }

  disconnectedCallback() {
    if (this._storeUnsub) {
      this._storeUnsub();
      this._storeUnsub = null;
    }
    if (this._previewUnsub) {
      this._previewUnsub();
      this._previewUnsub = null;
    }
    this._store.disconnect();
    this._connectedToStore = false;

    if (this._camManager) {
      this._camManager.destroy();
      this._camManager = null;
    }
    if (this._gridCtrl) {
      this._gridCtrl.destroy();
      this._gridCtrl = null;
    }
    if (this._editor) {
      this._editor.destroy();
      this._editor = null;
    }
    if (this._detachCoverEvents) {
      this._detachCoverEvents();
      this._detachCoverEvents = null;
    }
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
    if (this._clockTimer) {
      clearInterval(this._clockTimer);
      this._clockTimer = null;
    }
    if (this._idleTimer) {
      clearTimeout(this._idleTimer);
      this._idleTimer = null;
    }
    if (this._toastTimer) {
      clearTimeout(this._toastTimer);
      this._toastTimer = null;
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("popstate", this._onPopState);
      window.removeEventListener("pointerdown", this._onActivity);
      window.removeEventListener("keydown", this._onActivity);
    }
    if (this._root) {
      this._root.removeEventListener("click", this._onRootClick);
    }
  }

  // ---- Shell & Script Boot ----

  _stamps() {
    return (this._panel && this._panel.config && this._panel.config.hemma && this._panel.config.hemma.stamps) || {};
  }

  async _ensureAssets() {
    if (this._assetsLoaded) return;
    this._assetsLoaded = true;
    const stamps = this._stamps();
    loadFontOnce(stamps["hanken-grotesk.css"]);
    for (const file of SHARED_SCRIPTS) {
      await loadScriptOnce(`/hemma_scripts/${file}?v=${stamps[file] || 0}`);
    }
  }

  async _connectStore(hass) {
    this._connectedToStore = true;
    this._bannerError = "";

    this._storeUnsub = this._store.subscribe((meta) => {
      if (meta.reason === "save_error" && meta.error) {
        this._showToast(meta.error.message || "Failed to save configuration", "error");
      }
      if (this._editor) {
        this._editor.syncToolbarState();
      }
    });

    this._previewUnsub = this._store.subscribePreview(() => {
      this._render();
    });

    try {
      await this._store.connect(hass);
      this._render();
    } catch (err) {
      this._bannerError = (err && err.message) || "Failed to connect to Hemma configuration store.";
      this._render();
    }
  }

  _buildShell() {
    this._root.innerHTML = `
      <style>${APPEARANCE_CSS}${BADGE_CSS}${CAMERA_CARD_CSS}${GRID_CSS}${COVER_CARD_CSS}${PANEL_CSS}</style>
      <style id="hed-style"></style>
      <div class="hemma-backdrop" aria-hidden="true"></div>
      <div class="hn-app">
        <aside class="hn-sidebar hemma-sidebar" aria-label="Dashboard navigation"></aside>
        <div class="hn-main-col">
          <div class="hn-toolbar-slot"></div>
          <div class="hn-error-slot"></div>
          <div class="hn-preview-frame">
            <header class="hn-hero"></header>
            <div class="hn-badges-slot"></div>
            <main class="hn-content hgrid-view"></main>
          </div>
        </div>
        <nav class="hn-phone-nav" aria-label="Mobile navigation"></nav>
      </div>
      <div class="hn-editor-overlay"></div>
      <div class="hn-confirm-slot"></div>
      <div class="hn-toast-slot" aria-live="polite"></div>
    `;
    this._root.addEventListener("click", this._onRootClick);
  }

  // ---- Lazy Editor Loading ----

  async _ensureEditor() {
    if (this._editor) return this._editor;
    if (!this._editorModule) {
      const stamps = this._stamps();
      const v = stamps["native-editor.js"] || Date.now();
      this._editorModule = await import(`./native-editor.js?v=${v}`);
    }
    if (!this._editorStyleInjected && this._root) {
      const stEl = this._root.querySelector("#hed-style");
      if (stEl) stEl.textContent = this._editorModule.EDITOR_CSS || "";
      this._editorStyleInjected = true;
    }
    this._editor = new this._editorModule.HemmaNativeEditor({
      store: this._store,
      getHass: () => this._hass,
      getRoomId: () => (this._route.view === "room" ? this._route.id : null),
      getLiveBreakpoint: () => this._liveBreakpoint,
      toolbarMount: this._root ? this._root.querySelector(".hn-toolbar-slot") : null,
      overlayMount: this._root ? this._root.querySelector(".hn-editor-overlay") : null,
      onStateChange: () => this._render(),
      onNotify: (msg, kind) => this._showToast(msg, kind),
    });
    return this._editor;
  }

  async openEditView() {
    const ed = await this._ensureEditor();
    ed.openViewEdit();
  }

  async openSettings(tab = "appearance") {
    const ed = await this._ensureEditor();
    ed.openDashboardSettings(tab);
  }

  // ---- Breakpoints & Navigation ----

  _effectiveBreakpoint() {
    if (this._editor && this._editor.previewBreakpoint) {
      return this._editor.previewBreakpoint;
    }
    return this._liveBreakpoint;
  }

  _updateViewport() {
    const isCoarse =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches;
    const nextBp = getBreakpoint(this._width || window.innerWidth, isCoarse);
    if (nextBp !== this._liveBreakpoint) {
      this._liveBreakpoint = nextBp;
      this._render();
    }
  }

  _syncRouteFromLocation(shouldRender = true) {
    if (typeof window === "undefined") return;
    const next = parseNativeRoute(window.location.pathname);
    if (next.view !== this._route.view || next.id !== this._route.id) {
      this._route = next;
      if (shouldRender) this._render();
    }
  }

  navigate(target) {
    const raw = String(target || "").replace(/^\/+/, "");
    let path = "/hemma";
    if (!raw || raw === "home") {
      this._route = { view: "home", id: null };
      path = "/hemma";
    } else if (raw.startsWith("room/")) {
      const rid = raw.slice(5);
      this._route = { view: "room", id: rid };
      path = `/hemma/room/${encodeURIComponent(rid)}`;
    } else if (raw === "scenes") {
      this._route = { view: "scenes", id: null };
      path = "/hemma/scenes";
    } else if (raw.startsWith("category/")) {
      const cat = raw.slice(9);
      this._route = { view: "category", id: cat };
      path = `/hemma/category/${encodeURIComponent(cat)}`;
    } else if (CATEGORY_DOMAINS[raw]) {
      this._route = { view: "category", id: raw };
      path = `/hemma/category/${encodeURIComponent(raw)}`;
    } else {
      this._route = { view: "home", id: null };
    }
    if (typeof history !== "undefined" && typeof history.pushState === "function") {
      history.pushState(null, "", path);
    }
    this._resetIdleTimer();
    this._render();
  }

  _resetIdleTimer() {
    if (this._idleTimer) {
      clearTimeout(this._idleTimer);
      this._idleTimer = null;
    }
    const cfg = this._store.activeConfig;
    const mins = Number(cfg && cfg.global && cfg.global.idle_home_minutes) || 0;
    if (mins <= 0 || this._route.view === "home") return;
    this._idleTimer = setTimeout(() => {
      if (this._route.view !== "home" && !(this._editor && this._editor.isOpen)) {
        this.navigate("home");
      }
    }, mins * 60000);
  }

  // ---- Main Render (Config / Route / Mode Changes Only) ----

  _render() {
    if (!this._root) return;
    const config = this._store.activeConfig;
    const errSlot = this._root.querySelector(".hn-error-slot");
    if (errSlot) {
      errSlot.innerHTML = this._bannerError
        ? `<div class="hn-banner-err" role="alert"><span>${esc(this._bannerError)}</span><button type="button" data-act="retry-connect">Retry</button></div>`
        : "";
    }
    if (!config) {
      const content = this._root.querySelector(".hn-content");
      if (content && !this._bannerError) {
        content.innerHTML = `<div class="hn-loading">Loading Hemma…</div>`;
      }
      return;
    }

    const bp = this._effectiveBreakpoint();
    const roomId = this._route.view === "room" ? this._route.id : null;
    const room = roomId ? (config.rooms || []).find((r) => r && r.id === roomId) || null : null;
    const isEditMode = Boolean(this._editor && this._editor.isViewEditMode);

    // 1. Appearance tokens & native camera global settings
    const normalizedForAppearance = normalizeAppearanceForEngine(config);
    applyAppearanceToHost(this, this._root, normalizedForAppearance, bp, this._hass, room);
    buildNativeCamSettings(config);

    // 2. Preview width frame in edit mode
    const frame = this._root.querySelector(".hn-preview-frame");
    if (frame) {
      const previewW =
        this._editor && this._editorModule && this._editor.previewBreakpoint
          ? this._editorModule.getPreviewWidthForBreakpoint(this._editor.previewBreakpoint)
          : null;
      frame.style.maxWidth = previewW ? `${previewW}px` : "";
      frame.classList.toggle("is-preview-framed", Boolean(previewW));
    }

    // 3. Navigation (Sidebar / Focus Pill / Phone Tab Bar)
    this._renderNavigation(config, bp);

    // 4. Hero Header
    this._renderHeroHeader(config, room, isEditMode);

    // 5. Status Badges (Built-in + Custom)
    this._renderBadges(config, roomId);

    // 6. Main Content View
    this._cardsById.clear();
    const content = this._root.querySelector(".hn-content");
    if (content) {
      if (this._route.view === "category") {
        content.innerHTML = this._renderCategoryView(config, this._route.id, bp);
      } else if (this._route.view === "scenes") {
        content.innerHTML = this._renderScenesView(config, bp);
      } else {
        content.innerHTML = this._renderSectionsView(config, room, bp, isEditMode);
      }
    }

    // 7. Attach live controllers (EntityWatcher, Cameras, Cover Events, GridEditController)
    this._rebuildEntityWatcher(config, roomId);
    if (this._camManager && content) {
      this._camManager.attach(content, this._hass);
    }
    this._attachCoverDelegation(content);
    this._syncGridController(content, config, roomId, isEditMode);
    if (this._editor) {
      this._editor.renderToolbar();
    }
    this._resetIdleTimer();
  }

  _renderNavigation(config, bp) {
    const nav = config.navigation || {};
    const rooms = Array.isArray(config.rooms) ? config.rooms : [];
    const showScenes = nav.show_scenes_nav !== false;
    const isAdmin = Boolean(this._hass && this._hass.user && this._hass.user.is_admin);
    const isHome = this._route.view === "home";
    const isScenes = this._route.view === "scenes";
    const activeRoom = this._route.view === "room" ? this._route.id : null;

    const sidebarEl = this._root.querySelector(".hn-sidebar");
    const phoneEl = this._root.querySelector(".hn-phone-nav");
    const hideSidebar = bp === "mobile" || nav.sidebar_open === false || nav.nav_style === "minimal";
    this.classList.toggle("hn-no-sidebar", hideSidebar);

    if (sidebarEl) {
      sidebarEl.hidden = hideSidebar;
      sidebarEl.innerHTML = `
        <div class="hn-sb-top">
          <button type="button" class="hn-nav-btn hn-ha-menu" data-act="ha-menu" aria-label="Toggle Home Assistant sidebar" title="Home Assistant Menu">
            <ha-icon icon="mdi:menu"></ha-icon>
          </button>
          <span class="hn-sb-brand">${esc((config.global && config.global.title) || "Home")}</span>
        </div>
        <div class="hn-sb-list">
          <button type="button" class="hn-nav-btn ${isHome ? "is-active" : ""}" data-nav="home">
            <ha-icon class="hemma-sidebar-icon" icon="mdi:home"></ha-icon><span>Home</span>
          </button>
          ${
            showScenes
              ? `<button type="button" class="hn-nav-btn ${isScenes ? "is-active" : ""}" data-nav="scenes">
                  <ha-icon class="hemma-sidebar-icon" icon="mdi:palette"></ha-icon><span>Scenes</span>
                </button>`
              : ""
          }
          ${rooms.length ? `<div class="hn-sb-sep">Rooms</div>` : ""}
          ${rooms
            .map(
              (r) =>
                `<button type="button" class="hn-nav-btn ${activeRoom === r.id ? "is-active" : ""}" data-nav="room/${esc(r.id)}">
                  <ha-icon class="hemma-sidebar-icon" icon="${esc(r.icon || "mdi:sofa")}"></ha-icon>
                  <span>${esc(r.name || r.id)}</span>
                </button>`
            )
            .join("")}
        </div>
        ${
          isAdmin
            ? `<div class="hn-sb-foot">
                <button type="button" class="hn-nav-btn" data-act="edit-view">
                  <ha-icon icon="mdi:view-dashboard-edit"></ha-icon><span>Edit View</span>
                </button>
                <button type="button" class="hn-nav-btn" data-act="open-settings">
                  <ha-icon icon="mdi:cog"></ha-icon><span>Dashboard Settings</span>
                </button>
              </div>`
            : ""
        }
      `;
    }

    if (phoneEl) {
      const showPhone = bp === "mobile" && nav.phone_tab_bar !== false;
      phoneEl.hidden = !showPhone;
      if (showPhone) {
        phoneEl.innerHTML = `
          <button type="button" class="hn-tab-btn ${isHome ? "is-active" : ""}" data-nav="home" aria-label="Home">
            <ha-icon icon="mdi:home"></ha-icon><span>Home</span>
          </button>
          ${
            showScenes
              ? `<button type="button" class="hn-tab-btn ${isScenes ? "is-active" : ""}" data-nav="scenes" aria-label="Scenes">
                  <ha-icon icon="mdi:palette"></ha-icon><span>Scenes</span>
                </button>`
              : ""
          }
          ${rooms
            .slice(0, 2)
            .map(
              (r) =>
                `<button type="button" class="hn-tab-btn ${activeRoom === r.id ? "is-active" : ""}" data-nav="room/${esc(r.id)}" aria-label="${esc(r.name)}">
                  <ha-icon icon="${esc(r.icon || "mdi:sofa")}"></ha-icon><span>${esc(r.name)}</span>
                </button>`
            )
            .join("")}
          ${
            isAdmin
              ? `<button type="button" class="hn-tab-btn" data-act="open-settings" aria-label="Settings">
                  <ha-icon icon="mdi:cog"></ha-icon><span>Settings</span>
                </button>`
              : ""
          }
        `;
      }
    }
  }

  _renderHeroHeader(config, room, isEditMode) {
    const heroEl = this._root.querySelector(".hn-hero");
    if (!heroEl) return;
    const h = formatHeroHeader(config, this._hass, room);
    const g = config.global || {};
    const isAdmin = Boolean(this._hass && this._hass.user && this._hass.user.is_admin);
    const title =
      this._route.view === "category"
        ? CATEGORY_TITLES[this._route.id] || this._route.id
        : this._route.view === "scenes"
          ? "Scenes"
          : h.title;

    const wxIcon =
      h.showWeather && h.weather && h.weather.iconFile
        ? `<img class="hn-wx-icon" src="/hemma_assets/weather/${esc(h.weather.iconFile)}.svg" alt="${esc(h.weather.conditionLabel)}" />`
        : "";

    heroEl.innerHTML = `
      <div class="hn-hero-left">
        <div class="hn-hero-title-row">
          ${this._route.view !== "home" ? `<button type="button" class="hn-circle-btn" data-nav="home" aria-label="Back to Home"><ha-icon icon="mdi:arrow-left"></ha-icon></button>` : ""}
          <h1 class="hn-hero-title">${esc(title)}</h1>
        </div>
        <div class="hn-hero-sub">
          ${wxIcon}
          <span class="hn-hero-subtitle">${esc(h.subtitle)}</span>
        </div>
      </div>
      <div class="hn-hero-right">
        <span class="hn-hero-time">${esc(h.time)}</span>
        ${g.show_assist !== false ? `<button type="button" class="hn-circle-btn" data-act="assist" title="Assist" aria-label="Open Assist"><ha-icon icon="mdi:microphone"></ha-icon></button>` : ""}
        ${g.show_notifications !== false ? `<button type="button" class="hn-circle-btn" data-act="notifications" title="Notifications" aria-label="Notifications"><ha-icon icon="mdi:bell-outline"></ha-icon></button>` : ""}
        ${
          isAdmin && !isEditMode
            ? `<button type="button" class="hn-circle-btn" data-act="edit-view" title="Edit View" aria-label="Edit View"><ha-icon icon="mdi:pencil-outline"></ha-icon></button>
               <button type="button" class="hn-circle-btn" data-act="open-settings" title="Dashboard Settings" aria-label="Dashboard Settings"><ha-icon icon="mdi:cog-outline"></ha-icon></button>`
            : ""
        }
      </div>
    `;
  }

  _patchHeroHeader() {
    if (!this._root || !this._store.activeConfig) return;
    const cfg = this._store.activeConfig;
    const roomId = this._route.view === "room" ? this._route.id : null;
    const room = roomId ? (cfg.rooms || []).find((r) => r && r.id === roomId) || null : null;
    const h = formatHeroHeader(cfg, this._hass, room);
    const timeEl = this._root.querySelector(".hn-hero-time");
    if (timeEl && timeEl.textContent !== h.time) timeEl.textContent = h.time;
    const subEl = this._root.querySelector(".hn-hero-subtitle");
    if (subEl && subEl.textContent !== h.subtitle) subEl.textContent = h.subtitle;
    if (this._route.view === "home") {
      const titleEl = this._root.querySelector(".hn-hero-title");
      if (titleEl && titleEl.textContent !== h.title) titleEl.textContent = h.title;
    }
  }

  _renderBadges(config, roomId) {
    const slot = this._root.querySelector(".hn-badges-slot");
    if (!slot) return;
    const evaluated = evaluateAllBadges(config, this._hass, roomId);
    this._badgesById.clear();
    for (const b of evaluated) this._badgesById.set(b.id, b);

    const existingList = slot.querySelector(".hemma-badges");
    if (existingList) {
      updateBadgesDom(existingList, evaluated);
    } else {
      slot.innerHTML = renderBadgesHtml(evaluated);
    }
  }

  // ---- View Renderers ----

  _getUserCollapsedMap(config) {
    const uid = this._hass && this._hass.user && this._hass.user.id;
    const up = uid && config.user_preferences && config.user_preferences[uid];
    return (up && up.collapsed_sections && typeof up.collapsed_sections === "object")
      ? up.collapsed_sections
      : {};
  }

  _renderSectionsView(config, room, bp, isEditMode) {
    const rawSections = room
      ? room.sections || []
      : (config.views && config.views.home && config.views.home.sections) || [];
    const sections = rawSections.map((s) => normalizeSection(s));
    const collapsedMap = this._getUserCollapsedMap(config);
    const showGuides = isEditMode && (!this._editor || this._editor.showGridGuides);

    const blocks = [];
    for (let i = 0; i < sections.length; i++) {
      const sec = sections[i];
      if (!isEditMode && !sec.visible) continue;

      const collapsed =
        sec.collapsible && Object.prototype.hasOwnProperty.call(collapsedMap, sec.id)
          ? Boolean(collapsedMap[sec.id])
          : Boolean(sec.collapsed_default);

      const headerHtml = renderSectionHeaderHtml(sec, {
        editMode: isEditMode,
        collapsed,
        canMoveUp: i > 0,
        canMoveDown: i < sections.length - 1,
        canDelete: true,
        showAddCard: sec.type === "favorites" || sec.type === "custom" || sec.type === "room",
      });

      const bodyHtml = this._renderSectionBody(sec, config, room, bp, isEditMode, showGuides);
      if (!isEditMode && !bodyHtml) continue;

      const secClasses = [
        "hgrid-section",
        sec.full_width ? "hgrid-section--full" : "",
        collapsed && !isEditMode ? "hgrid-section--collapsed" : "",
      ]
        .filter(Boolean)
        .join(" ");

      blocks.push(
        `<section class="${secClasses}" data-section-id="${esc(sec.id)}" data-section-type="${esc(sec.type)}">${headerHtml}${bodyHtml}</section>`
      );
    }

    if (!blocks.length) {
      return `<div class="hn-empty">
        <p>This view has no visible sections yet.</p>
        ${this._hass?.user?.is_admin ? `<button type="button" class="hn-empty-btn" data-act="edit-view">Customize Dashboard</button>` : ""}
      </div>`;
    }

    return blocks.join("");
  }

  _renderSectionBody(sec, config, room, bp, isEditMode, showGuides) {
    if (sec.type === "now_playing") {
      return this._renderNowPlayingSection(config, room);
    }
    if (sec.type === "cameras") {
      return this._renderCamerasSection(config, bp);
    }
    if (sec.type === "scenes") {
      return this._renderScenesStrip(config, room);
    }

    const gridCfg = resolveGridConfig(config, sec, bp);
    let cards = Array.isArray(sec.cards) ? sec.cards.filter((c) => c && c.enabled !== false) : [];

    // Filter show_when outside edit mode
    if (!isEditMode) {
      cards = cards.filter((c) => {
        if (!c.entity) return true;
        const st = this._hass && this._hass.states && this._hass.states[c.entity];
        if (c.show_when === "available") {
          return Boolean(st && st.state !== "unavailable" && st.state !== "unknown");
        }
        if (c.show_when === "active") {
          return isEntityActive(st);
        }
        return true;
      });
    }

    // Smart Sort active cards first when enabled outside edit mode
    const smartSort = room ? room.smart_sort !== false : config.global && config.global.smart_sort !== false;
    if (!isEditMode && smartSort && cards.length > 1) {
      cards = cards.slice().sort((a, b) => {
        const sa = this._hass && this._hass.states && this._hass.states[a.entity];
        const sb = this._hass && this._hass.states && this._hass.states[b.entity];
        return Number(isEntityActive(sb)) - Number(isEntityActive(sa));
      });
    }

    if (!cards.length && !isEditMode) return "";

    const guidesHtml = showGuides ? renderGridGuidesHtml(gridCfg.columns, Math.max(3, Math.ceil(cards.length / 2) + 1)) : "";
    const itemsHtml = cards.map((card) => this._renderGridCardItem(card, sec, config, gridCfg, bp, isEditMode)).join("");

    return `<div class="hgrid ${isEditMode ? "hgrid-editing" : ""}" data-section-id="${esc(sec.id)}" style="${buildGridCssVars(gridCfg)}">${guidesHtml}${itemsHtml}</div>`;
  }

  _renderGridCardItem(card, sec, config, gridCfg, bp, isEditMode) {
    this._cardsById.set(card.id, card);
    const span = resolveCardSpan(card, gridCfg.columns, bp);
    const density = computeCardDensityClass(span.col_span, span.row_span, gridCfg.columns);
    const gridStyle = buildCardGridStyle(span, gridCfg.columns);

    const innerHtml = this._renderCardInner(card, config);
    const editOverlay = isEditMode
      ? `<button type="button" class="hn-card-edit-btn" data-act="edit-card" data-card-id="${esc(card.id)}" title="Card settings" aria-label="Edit ${esc(card.name || card.entity || "card")}"><ha-icon icon="mdi:cog"></ha-icon></button>` +
        renderCardEditOverlayHtml(card, span, gridCfg.columns)
      : "";

    return `<div class="hgrid-item ${density}" data-card-id="${esc(card.id)}" data-section-id="${esc(sec.id)}" data-card-type="${esc(card.type)}" data-entity-id="${esc(card.entity || "")}" data-col-span="${span.col_span}" data-row-span="${span.row_span}" data-full-width="${span.full_width}" style="${gridStyle}" ${isEditMode ? 'tabindex="0"' : ""}>${innerHtml}${editOverlay}</div>`;
  }

  _renderCardInner(card, config) {
    const st = card.entity && this._hass && this._hass.states ? this._hass.states[card.entity] : null;
    if (card.type === "cover") {
      return renderCoverCardHtml(card, st, this._hass);
    }
    if (card.type === "camera") {
      return buildCameraCardHtml(card, config, this._hass);
    }

    const stateInfo = formatTileState(card, st, this._hass);
    const name = card.name || friendlyName(st, card.entity) || card.type;
    const icon = defaultTileIcon(card, st);
    const classes = [
      "hn-tile hemma-surface",
      stateInfo.active ? "is-on" : "",
      stateInfo.unavailable ? "is-unavailable" : "",
      `hn-tile--${card.type || "tile"}`,
    ]
      .filter(Boolean)
      .join(" ");

    return `<div class="${classes}" data-tile-card="${esc(card.id)}" data-entity="${esc(card.entity || "")}" role="button" tabindex="0" aria-label="${esc(name)}: ${esc(stateInfo.text)}">
      <button type="button" class="hn-tile-ico" data-act="tile-toggle" data-card-id="${esc(card.id)}" aria-label="Toggle ${esc(name)}">
        <ha-icon icon="${esc(icon)}"></ha-icon>
      </button>
      <div class="hn-tile-meta">
        <span class="hn-tile-name">${esc(name)}</span>
        <span class="hn-tile-state">${esc(stateInfo.text)}</span>
      </div>
    </div>`;
  }

  _renderNowPlayingSection(config, room) {
    const states = (this._hass && this._hass.states) || {};
    let ids = [];
    if (room && room.now_playing) {
      const rp = Array.isArray(room.now_playing.players) ? room.now_playing.players : [];
      const re = Array.isArray(room.now_playing.entities) ? room.now_playing.entities : [];
      ids = [...new Set([...rp, ...re])];
    } else if (!room) {
      const mCfg = config.badges && config.badges.builtin && config.badges.builtin.media;
      ids = (mCfg && Array.isArray(mCfg.players) && mCfg.players.length)
        ? mCfg.players
        : Object.keys(states).filter((k) => k.startsWith("media_player."));
    }
    const active = ids
      .map((id) => ({ id, st: states[id] }))
      .filter((x) => x.st && (x.st.state === "playing" || x.st.state === "paused"));
    if (!active.length) return "";

    return `<div class="hn-np-row">${active
      .map(({ id, st }) => {
        const a = st.attributes || {};
        const art = a.entity_picture || "";
        const title = a.media_title || friendlyName(st, id);
        const artist = a.media_artist || a.app_name || friendlyName(st, id);
        return `<div class="hn-np-card hemma-surface" data-act="open-entity" data-entity="${esc(id)}" data-card-type="media" role="button" tabindex="0">
          ${art ? `<img class="hn-np-art" src="${esc(art)}" alt="" loading="lazy" />` : `<div class="hn-np-art hn-np-art--empty"><ha-icon icon="mdi:music"></ha-icon></div>`}
          <div class="hn-np-info">
            <strong class="hn-np-title">${esc(title)}</strong>
            <span class="hn-np-sub">${esc(artist)}</span>
          </div>
          <button type="button" class="hn-circle-btn" data-act="media-playpause" data-entity="${esc(id)}" aria-label="Play or pause">
            <ha-icon icon="${st.state === "playing" ? "mdi:pause" : "mdi:play"}"></ha-icon>
          </button>
        </div>`;
      })
      .join("")}</div>`;
  }

  _renderCamerasSection(config, bp) {
    const cams = resolveCameras(config, this._hass);
    if (!cams.length) return "";
    const layout = (config.cameras && config.cameras.layout) || "grid";
    const cols = bp === "mobile" ? 1 : bp === "tablet" ? 2 : Math.min(3, cams.length);
    return `<div class="hn-cams hn-cams--${esc(layout)}" style="--hn-cam-cols:${cols}">${cams
      .map((c) => buildCameraCardHtml({ id: `cam_${c.entity_id}`, entity: c.entity_id, name: c.name }, config, this._hass))
      .join("")}</div>`;
  }

  _resolveScenes(config) {
    const sc = (config.global && config.global.scenes) || {};
    if (sc.enabled === false) return [];
    const states = (this._hass && this._hass.states) || {};
    const exclude = new Set(Array.isArray(sc.exclude) ? sc.exclude : []);
    let ids =
      Array.isArray(sc.include) && sc.include.length
        ? sc.include.filter((id) => states[id] && !exclude.has(id))
        : Object.keys(states).filter((id) => id.startsWith("scene.") && !id.startsWith("scene.hemma") && !exclude.has(id));
    if (Array.isArray(sc.order) && sc.order.length) {
      const ordered = sc.order.filter((id) => ids.includes(id));
      const rest = ids.filter((id) => !ordered.includes(id));
      ids = [...ordered, ...rest];
    }
    return ids;
  }

  _renderScenesStrip(config) {
    const ids = this._resolveScenes(config);
    if (!ids.length) return "";
    const colors = (config.global && config.global.scenes && config.global.scenes.colors) || {};
    return `<div class="hn-scenes-row">${ids
      .map((id) => {
        const st = this._hass && this._hass.states && this._hass.states[id];
        const name = friendlyName(st, id);
        const icon = (st && st.attributes && st.attributes.icon) || "mdi:palette";
        const col = colors[id] ? ` style="--scene-color:${esc(colors[id])}"` : "";
        return `<button type="button" class="hn-scene-chip hemma-surface" data-act="scene" data-entity="${esc(id)}"${col}>
          <ha-icon icon="${esc(icon)}"></ha-icon><span>${esc(name)}</span>
        </button>`;
      })
      .join("")}</div>`;
  }

  _renderScenesView(config) {
    const ids = this._resolveScenes(config);
    if (!ids.length) return `<div class="hn-empty">No scenes available.</div>`;
    return `<div class="hn-scenes-grid">${ids
      .map((id) => {
        const st = this._hass && this._hass.states && this._hass.states[id];
        const name = friendlyName(st, id);
        const icon = (st && st.attributes && st.attributes.icon) || "mdi:palette";
        return `<button type="button" class="hn-tile hemma-surface" data-act="scene" data-entity="${esc(id)}">
          <span class="hn-tile-ico"><ha-icon icon="${esc(icon)}"></ha-icon></span>
          <span class="hn-tile-meta"><span class="hn-tile-name">${esc(name)}</span><span class="hn-tile-state">Activate</span></span>
        </button>`;
      })
      .join("")}</div>`;
  }

  _renderCategoryView(config, category, bp) {
    const domains = CATEGORY_DOMAINS[category] || [];
    const states = (this._hass && this._hass.states) || {};
    const ids = Object.keys(states).filter((id) => domains.includes(domainOf(id)));
    if (!ids.length) return `<div class="hn-empty">No entities found for ${esc(category)}.</div>`;

    const gridCfg = resolveGridConfig(config, null, bp);
    const cards = ids.slice(0, 60).map((eid) => ({
      id: `cat_${eid}`,
      type: domainOf(eid) === "cover" ? "cover" : domainOf(eid) === "camera" ? "camera" : "tile",
      entity: eid,
      name: "",
      icon: "",
      enabled: true,
      layout: {
        mobile: { col_span: domainOf(eid) === "cover" ? 4 : 2, row_span: domainOf(eid) === "cover" ? 2 : 1, full_width: domainOf(eid) === "cover" },
        tablet: { col_span: domainOf(eid) === "cover" ? 4 : 2, row_span: domainOf(eid) === "cover" ? 2 : 1, full_width: false },
        desktop: { col_span: domainOf(eid) === "cover" ? 4 : 2, row_span: domainOf(eid) === "cover" ? 2 : 1, full_width: false },
      },
      options: domainOf(eid) === "cover" ? { variant: "standard", show_position: true } : {},
    }));

    return `<div class="hgrid" data-section-id="cat_${esc(category)}" style="${buildGridCssVars(gridCfg)}">${cards
      .map((c) => this._renderGridCardItem(c, { id: `cat_${category}` }, config, gridCfg, bp, false))
      .join("")}</div>`;
  }

  // ---- Targeted DOM Updates via EntityWatcher ----

  _rebuildEntityWatcher(config, roomId) {
    this._watcher.collectFromConfig(config, this._hass, roomId);
    for (const [id, badge] of this._badgesById.entries()) {
      this._watcher.addMany(badge.entities, `badge:${id}`);
    }
    for (const [cardId, card] of this._cardsById.entries()) {
      if (card.entity) this._watcher.add(card.entity, `card:${cardId}`);
      if (card.options && Array.isArray(card.options.covers)) {
        this._watcher.addMany(card.options.covers, `card:${cardId}`);
      }
    }
  }

  _applyTargetedHassUpdates(changedIds) {
    const config = this._store.activeConfig;
    const targets = this._watcher.getTargetsFor(changedIds);
    const roomId = this._route.view === "room" ? this._route.id : null;
    let badgeDirty = false;
    let headerDirty = false;

    for (const target of targets) {
      if (target === "header") {
        headerDirty = true;
      } else if (target.startsWith("badge:")) {
        badgeDirty = true;
      } else if (target.startsWith("card:")) {
        const cardId = target.slice(5);
        this._patchCardDom(cardId);
      }
    }

    if (headerDirty) this._patchHeroHeader();
    if (badgeDirty) this._renderBadges(config, roomId);
  }

  _patchCardDom(cardId) {
    const card = this._cardsById.get(cardId);
    if (!card || !this._root) return;
    const itemEl = this._root.querySelector(`.hgrid-item[data-card-id="${CSS.escape(cardId)}"]`);
    if (!itemEl) return;
    const st = card.entity && this._hass && this._hass.states ? this._hass.states[card.entity] : null;

    if (card.type === "cover") {
      updateCoverCardDom(itemEl, card, st, this._hass);
      return;
    }

    const tileEl = itemEl.querySelector(".hn-tile");
    if (!tileEl) return;
    const info = formatTileState(card, st, this._hass);
    tileEl.classList.toggle("is-on", info.active);
    tileEl.classList.toggle("is-unavailable", info.unavailable);
    const stEl = tileEl.querySelector(".hn-tile-state");
    if (stEl && stEl.textContent !== info.text) stEl.textContent = info.text;
    const iconEl = tileEl.querySelector(".hn-tile-ico ha-icon");
    if (iconEl) {
      const nextIcon = defaultTileIcon(card, st);
      if (iconEl.getAttribute("icon") !== nextIcon) iconEl.setAttribute("icon", nextIcon);
    }
  }

  // ---- Interactive Controllers ----

  _attachCoverDelegation(content) {
    if (this._detachCoverEvents) {
      this._detachCoverEvents();
      this._detachCoverEvents = null;
    }
    if (!content) return;
    this._detachCoverEvents = attachCoverCardEvents(
      content,
      (cardId) => this._cardsById.get(cardId) || null,
      () => this._hass,
      (msg) => this._showConfirmModal(msg),
      {
        onMoreInfo: (entityId, card) => this._openEntityPopup(entityId, card),
      }
    );
  }

  _syncGridController(content, config, roomId, isEditMode) {
    if (this._gridCtrl) {
      this._gridCtrl.destroy();
      this._gridCtrl = null;
    }
    if (!isEditMode || !content) return;

    this._gridCtrl = new GridEditController(content, {
      enabled: true,
      getBreakpoint: () => this._effectiveBreakpoint(),
      getGridConfig: (sectionId, bp) => {
        const secs = roomId
          ? ((config.rooms || []).find((r) => r && r.id === roomId)?.sections || [])
          : (config.views?.home?.sections || []);
        const sec = secs.find((s) => s && s.id === sectionId);
        return resolveGridConfig(config, sec, bp);
      },
      getCardSpan: (cardId, bp) => {
        const card = this._cardsById.get(cardId);
        if (!card) return null;
        const secs = roomId
          ? ((config.rooms || []).find((r) => r && r.id === roomId)?.sections || [])
          : (config.views?.home?.sections || []);
        const sec = secs.find((s) => s && (s.cards || []).some((c) => c && c.id === cardId)) || null;
        const gridCfg = resolveGridConfig(config, sec, bp);
        return resolveCardSpan(card, gridCfg.columns, bp);
      },
      onResizeCommit: (cardId, bp, colSpan, rowSpan, meta) => {
        this._store.updateDraft((d) => {
          const secs = roomId
            ? ((d.rooms || []).find((r) => r && r.id === roomId)?.sections || [])
            : (d.views?.home?.sections || []);
          for (const sec of secs) {
            const idx = (sec.cards || []).findIndex((c) => c && c.id === cardId);
            if (idx !== -1) {
              const prevFull = Boolean(sec.cards[idx]?.layout?.[bp]?.full_width);
              const keepFull = prevFull && colSpan === meta.gridCols;
              sec.cards[idx] = resizeCardSpan(sec.cards[idx], bp, colSpan, rowSpan, keepFull, meta.gridCols);
              break;
            }
          }
        }, "Resize card");
      },
      onMoveCommit: (cardId, targetSectionId, targetIndex) => {
        this._store.updateDraft((d) => {
          const secs = roomId
            ? ((d.rooms || []).find((r) => r && r.id === roomId)?.sections || [])
            : (d.views?.home?.sections || []);
          const next = moveCardInSections(secs, cardId, targetSectionId, targetIndex);
          if (roomId) {
            const r = (d.rooms || []).find((x) => x && x.id === roomId);
            if (r) r.sections = next;
          } else if (d.views && d.views.home) {
            d.views.home.sections = next;
          }
        }, "Move card");
      },
      onSelectCard: (cardId) => {
        if (this._editor) this._editor.openCardSettings(cardId);
      },
    });
  }

  // ---- Click Delegation ----

  async _handleRootClick(ev) {
    const target = ev.target;
    if (!target || typeof target.closest !== "function") return;
    // Ignore clicks inside editor toolbar/overlay (editor owns those listeners)
    if (target.closest(".hn-toolbar-slot, .hn-editor-overlay")) return;

    const isEditMode = Boolean(this._editor && this._editor.isViewEditMode);

    // 1. Navigation links
    const navBtn = target.closest("[data-nav]");
    if (navBtn) {
      this.navigate(navBtn.dataset.nav);
      return;
    }

    // 2. Section header edit & collapse actions
    const secAction = target.closest("[data-action][data-section-id]");
    if (secAction) {
      const action = secAction.dataset.action;
      const sid = secAction.dataset.sectionId;
      await this._handleSectionAction(action, sid);
      return;
    }

    // 3. Explicit action buttons
    const actBtn = target.closest("[data-act]");
    if (actBtn) {
      const act = actBtn.dataset.act;
      ev.stopPropagation();
      if (act === "ha-menu") {
        this.dispatchEvent(new CustomEvent("hass-toggle-menu", { bubbles: true, composed: true }));
      } else if (act === "edit-view") {
        await this.openEditView();
      } else if (act === "open-settings") {
        await this.openSettings("appearance");
      } else if (act === "edit-card" && this._editor) {
        this._editor.openCardSettings(actBtn.dataset.cardId);
      } else if (act === "retry-connect" && this._hass) {
        this._connectedToStore = false;
        this._connectStore(this._hass);
      } else if (act === "assist") {
        this.dispatchEvent(new CustomEvent("show-dialog", { detail: { dialogTag: "dialog-voice-command" }, bubbles: true, composed: true }));
      } else if (act === "notifications") {
        this.dispatchEvent(new CustomEvent("hass-show-notifications", { bubbles: true, composed: true }));
      } else if (act === "scene" && this._hass) {
        this._hass.callService("scene", "turn_on", { entity_id: actBtn.dataset.entity });
        this._showToast("Scene activated", "success");
      } else if (act === "media-playpause" && this._hass) {
        this._hass.callService("media_player", "media_play_pause", { entity_id: actBtn.dataset.entity });
      } else if (act === "open-entity") {
        this._openEntityPopup(actBtn.dataset.entity, { type: actBtn.dataset.cardType });
      } else if (act === "tile-toggle" && !isEditMode) {
        await this._handleTileToggle(actBtn.dataset.cardId);
      }
      return;
    }

    // 4. Camera expand / tap
    const camOpen = target.closest("[data-cam-open], .hemma-cam-viewport");
    if (camOpen && !isEditMode) {
      const eid = camOpen.dataset.camOpen || camOpen.dataset.id;
      if (eid) this._openCameraFullscreen(eid);
      return;
    }

    // 5. Status badge tap
    const badgeBtn = target.closest(".hemma-badge[data-badge-id]");
    if (badgeBtn && !isEditMode) {
      const b = this._badgesById.get(badgeBtn.dataset.badgeId);
      if (b) {
        await executeBadgeTapAction(
          b,
          this._hass,
          (path) => this.navigate(path),
          (eid) => this._openEntityPopup(eid)
        );
      }
      return;
    }

    // 6. Tile body tap -> popup / more-info
    const tileEl = target.closest(".hn-tile[data-tile-card]");
    if (tileEl && !isEditMode) {
      const card = this._cardsById.get(tileEl.dataset.tileCard);
      if (card && card.entity) {
        this._openEntityPopup(card.entity, card);
      }
    }
  }

  async _handleSectionAction(action, sectionId) {
    const config = this._store.activeConfig;
    const roomId = this._route.view === "room" ? this._route.id : null;
    if (action === "toggle-collapse") {
      const collapsedMap = { ...this._getUserCollapsedMap(config) };
      const secs = roomId
        ? ((config.rooms || []).find((r) => r && r.id === roomId)?.sections || [])
        : (config.views?.home?.sections || []);
      const sec = secs.find((s) => s && s.id === sectionId);
      const cur = Object.prototype.hasOwnProperty.call(collapsedMap, sectionId)
        ? Boolean(collapsedMap[sectionId])
        : Boolean(sec && sec.collapsed_default);
      collapsedMap[sectionId] = !cur;
      try {
        await this._store.setUserPref({ collapsed_sections: collapsedMap });
      } catch (_) {}
      this._render();
      return;
    }

    if (!this._editor) return;
    if (action === "add-card") {
      this._editor.openAddCardModal(sectionId);
    } else if (action === "section-settings") {
      this._editor.openSectionSettings(sectionId);
    } else if (action === "rename-section") {
      const secs = roomId
        ? ((config.rooms || []).find((r) => r && r.id === roomId)?.sections || [])
        : (config.views?.home?.sections || []);
      const sec = secs.find((s) => s && s.id === sectionId);
      const next = typeof window !== "undefined" ? window.prompt("Section heading:", (sec && sec.title) || "") : null;
      if (next != null) {
        this._store.updateDraft((d) => {
          const list = roomId
            ? ((d.rooms || []).find((r) => r && r.id === roomId)?.sections || [])
            : (d.views?.home?.sections || []);
          const updated = renameSection(list, sectionId, next);
          if (roomId) {
            const r = (d.rooms || []).find((x) => x && x.id === roomId);
            if (r) r.sections = updated;
          } else if (d.views?.home) {
            d.views.home.sections = updated;
          }
        }, "Rename section");
      }
    } else if (action === "move-section-up" || action === "move-section-down") {
      const dir = action === "move-section-up" ? -1 : 1;
      this._store.updateDraft((d) => {
        const list = roomId
          ? ((d.rooms || []).find((r) => r && r.id === roomId)?.sections || [])
          : (d.views?.home?.sections || []);
        const idx = list.findIndex((s) => s && s.id === sectionId);
        const target = idx + dir;
        if (idx === -1 || target < 0 || target >= list.length) return;
        const updated = reorderSections(list, list[idx].id, list[target].id);
        if (roomId) {
          const r = (d.rooms || []).find((x) => x && x.id === roomId);
          if (r) r.sections = updated;
        } else if (d.views?.home) {
          d.views.home.sections = updated;
        }
      }, "Reorder section");
    } else if (action === "delete-section") {
      this._store.updateDraft((d) => {
        const list = roomId
          ? ((d.rooms || []).find((r) => r && r.id === roomId)?.sections || [])
          : (d.views?.home?.sections || []);
        const updated = deleteSection(list, sectionId);
        if (roomId) {
          const r = (d.rooms || []).find((x) => x && x.id === roomId);
          if (r) r.sections = updated;
        } else if (d.views?.home) {
          d.views.home.sections = updated;
        }
      }, "Delete section");
    }
  }

  async _handleTileToggle(cardId) {
    const card = this._cardsById.get(cardId);
    if (!card || !card.entity || !this._hass) return;
    const cfg = this._store.activeConfig || {};
    const tapMode = (cfg.entities && cfg.entities[card.entity] && cfg.entities[card.entity].tap) || "normal";
    if (tapMode === "view") {
      this._openEntityPopup(card.entity, card);
      return;
    }
    if (card.options && card.options.show_toggle === false) {
      this._openEntityPopup(card.entity, card);
      return;
    }
    const st = this._hass.states && this._hass.states[card.entity];
    if (!st || st.state === "unavailable" || st.state === "unknown") return;

    if (tapMode === "confirm") {
      const ok = await this._showConfirmModal(`Toggle ${card.name || friendlyName(st, card.entity)}?`);
      if (!ok) return;
    }

    const dom = domainOf(card.entity);
    if (dom === "lock") {
      const svc = ["unlocked", "open"].includes(st.state) ? "lock" : "unlock";
      await this._hass.callService("lock", svc, { entity_id: card.entity });
    } else if (dom === "climate") {
      await this._hass.callService("climate", st.state === "off" ? "turn_on" : "turn_off", { entity_id: card.entity });
    } else if (dom === "media_player") {
      await this._hass.callService("media_player", st.state === "off" ? "turn_on" : "turn_off", { entity_id: card.entity });
    } else if (TOGGLE_DOMAINS.has(dom)) {
      await this._hass.callService("homeassistant", "toggle", { entity_id: card.entity });
    } else {
      this._openEntityPopup(card.entity, card);
    }
  }

  _openEntityPopup(entityId, card = null) {
    if (!entityId) return;
    const tag = (card && CARD_TYPE_PANEL_MAP[card.type]) || DOMAIN_PANEL_MAP[domainOf(entityId)];
    if (
      tag &&
      typeof customElements !== "undefined" &&
      customElements.get(tag) &&
      typeof window !== "undefined" &&
      window.hemmaPopup &&
      typeof window.hemmaPopup.open === "function"
    ) {
      window.hemmaPopup.open({
        title: "",
        dismissable: true,
        close: false,
        sheet: true,
        content: {
          type: `custom:${tag}`,
          entity: entityId,
          name: (card && card.name) || undefined,
          ...(card && card.options ? card.options : {}),
        },
      });
      return;
    }
    this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId }, bubbles: true, composed: true }));
  }

  _openCameraFullscreen(entityId) {
    const config = this._store.activeConfig || {};
    const cams = resolveCameras(config, this._hass);
    const ids = cams.map((c) => c.entity_id);
    if (!ids.includes(entityId)) ids.unshift(entityId);
    if (typeof window !== "undefined" && window.hemmaCameraView && typeof window.hemmaCameraView.open === "function") {
      window.hemmaCameraView.open(entityId, ids);
      return;
    }
    this._openEntityPopup(entityId);
  }

  _checkDoorbell(prevHass, nextHass) {
    const cfg = this._store.activeConfig;
    const cams = cfg && cfg.cameras;
    if (!cams || cams.doorbell_front === false || !cams.doorbell_sensor || !cams.doorbell_camera) return;
    const prevSt = prevHass && prevHass.states && prevHass.states[cams.doorbell_sensor];
    const nextSt = nextHass && nextHass.states && nextHass.states[cams.doorbell_sensor];
    if (!nextSt) return;
    const curVal = `${nextSt.state}:${nextSt.last_changed}`;
    if (this._doorbellLastState && curVal !== this._doorbellLastState && (nextSt.state === "on" || cams.doorbell_sensor.startsWith("event."))) {
      this._openCameraFullscreen(cams.doorbell_camera);
    }
    this._doorbellLastState = curVal;
  }

  // ---- Native Confirm Modal & Toast ----

  _showConfirmModal(message) {
    if (!this._root) return Promise.resolve(false);
    const slot = this._root.querySelector(".hn-confirm-slot");
    if (!slot) return Promise.resolve(false);

    return new Promise((resolve) => {
      slot.innerHTML = `
        <div class="hn-confirm-backdrop"></div>
        <div class="hn-confirm-box" role="alertdialog" aria-modal="true" aria-label="Confirm action">
          <p>${esc(message)}</p>
          <div class="hn-confirm-actions">
            <button type="button" class="hn-cbtn" data-confirm="no">Cancel</button>
            <button type="button" class="hn-cbtn hn-cbtn--yes" data-confirm="yes">Confirm</button>
          </div>
        </div>
      `;
      const cleanup = (ans) => {
        slot.innerHTML = "";
        resolve(ans);
      };
      slot.querySelector("[data-confirm='no']").addEventListener("click", () => cleanup(false), { once: true });
      slot.querySelector("[data-confirm='yes']").addEventListener("click", () => cleanup(true), { once: true });
      slot.querySelector(".hn-confirm-backdrop").addEventListener("click", () => cleanup(false), { once: true });
    });
  }

  _showToast(message, kind = "info") {
    if (!this._root) return;
    const slot = this._root.querySelector(".hn-toast-slot");
    if (!slot) return;
    if (this._toastTimer) clearTimeout(this._toastTimer);
    slot.innerHTML = `<div class="hn-toast hn-toast--${esc(kind)}">${esc(message)}</div>`;
    this._toastTimer = setTimeout(() => {
      slot.innerHTML = "";
      this._toastTimer = null;
    }, kind === "error" ? 6000 : 3000);
  }
}

// ---------------------------------------------------------------------------
// Panel Layout & Tile CSS
// ---------------------------------------------------------------------------

export const PANEL_CSS = `
:host {
  display: block;
  position: relative;
  width: 100%;
  min-height: 100vh;
  box-sizing: border-box;
  overflow-x: clip;
}
.hn-app {
  position: relative;
  z-index: 1;
  display: flex;
  min-height: 100vh;
  width: 100%;
}
.hn-sidebar {
  width: 236px;
  flex: 0 0 236px;
  display: flex;
  flex-direction: column;
  padding: 16px 12px;
  gap: 8px;
  box-sizing: border-box;
  border-right: 1px solid rgba(255, 255, 255, 0.08);
  -webkit-backdrop-filter: var(--hemma-blur, blur(20px));
  backdrop-filter: var(--hemma-blur, blur(20px));
}
.hn-sidebar[hidden] { display: none; }
.hn-sb-top { display: flex; align-items: center; gap: 10px; padding: 4px 4px 10px; }
.hn-sb-brand { font-size: 17px; font-weight: 700; letter-spacing: -0.01em; }
.hn-sb-list { flex: 1 1 auto; display: flex; flex-direction: column; gap: 4px; overflow-y: auto; }
.hn-sb-sep { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: var(--hemma-ink-sub); padding: 12px 10px 4px; }
.hn-sb-foot { display: flex; flex-direction: column; gap: 4px; padding-top: 10px; border-top: 1px solid rgba(255, 255, 255, 0.08); }
.hn-nav-btn {
  appearance: none;
  border: 0;
  background: transparent;
  color: inherit;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  min-height: 40px;
  border-radius: 12px;
  font: inherit;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
  transition: background 0.16s ease;
}
.hn-nav-btn:hover { background: rgba(255, 255, 255, 0.1); }
.hn-nav-btn.is-active { background: color-mix(in srgb, var(--acc, #0A84FF) 24%, transparent); font-weight: 600; }
.hn-ha-menu { width: 38px; min-height: 38px; padding: 0; justify-content: center; flex: none; }

.hn-main-col {
  flex: 1 1 auto;
  min-width: 0;
  padding: var(--hemma-pad, 20px);
  padding-bottom: 84px;
  box-sizing: border-box;
}
.hn-preview-frame {
  width: 100%;
  margin: 0 auto;
  transition: max-width 0.22s ease;
}
.hn-preview-frame.is-preview-framed {
  padding: 14px;
  border-radius: 26px;
  outline: 2px dashed color-mix(in srgb, var(--acc, #0A84FF) 65%, transparent);
  background: rgba(0, 0, 0, 0.16);
}

.hn-hero {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.hn-hero-title-row { display: flex; align-items: center; gap: 10px; }
.hn-hero-title {
  margin: 0;
  font-size: calc(30px * var(--hemma-font-scale, 1));
  font-weight: 700;
  letter-spacing: -0.025em;
  line-height: 1.12;
}
.hn-hero-sub {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
  color: var(--hemma-ink-sub);
  font-size: calc(14px * var(--hemma-font-scale, 1));
}
.hn-wx-icon { width: 20px; height: 20px; display: block; }
.hn-hero-right { display: flex; align-items: center; gap: 8px; }
.hn-hero-time {
  font-size: calc(20px * var(--hemma-font-scale, 1));
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  margin-right: 4px;
}
.hn-circle-btn {
  appearance: none;
  border: 0;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--hemma-card-bg, rgba(255, 255, 255, 0.14));
  color: var(--hemma-ink, #fff);
  cursor: pointer;
  -webkit-backdrop-filter: var(--hemma-blur, blur(14px));
  backdrop-filter: var(--hemma-blur, blur(14px));
}
.hn-circle-btn:hover { filter: brightness(1.12); }

.hn-badges-slot { margin-bottom: 18px; }

.hn-tile {
  display: flex;
  flex-direction: var(--hgrid-card-dir, row);
  align-items: center;
  gap: var(--hgrid-card-gap, 10px);
  padding: var(--hgrid-card-pad, 12px);
  box-sizing: border-box;
  cursor: pointer;
  color: var(--hemma-ink, #fff);
  box-shadow: inset 0 0 0 0.5px rgba(255, 255, 255, 0.14);
  transition: transform 0.14s ease, background-color 0.2s ease;
}
.hn-tile:active { transform: scale(0.985); }
.hn-tile.is-on {
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--acc, #FF9230) 48%, transparent);
}
.hn-tile.is-unavailable { opacity: 0.55; }
.hn-tile-ico {
  appearance: none;
  border: 0;
  flex: none;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: rgba(255, 255, 255, 0.14);
  color: var(--hemma-icon-color, currentColor);
  cursor: pointer;
}
.hn-tile.is-on .hn-tile-ico {
  background: var(--acc, #FF9230);
  color: #fff;
}
.hn-tile-meta { min-width: 0; flex: 1 1 auto; display: flex; flex-direction: column; gap: 2px; }
.hn-tile-name {
  font-size: var(--hgrid-card-title-size, 14px);
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.hn-tile-state {
  font-size: var(--hgrid-card-sub-size, 12px);
  color: var(--hemma-ink-sub);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hn-card-edit-btn {
  position: absolute;
  top: 6px;
  left: 6px;
  z-index: 6;
  appearance: none;
  border: 0;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  display: grid;
  place-items: center;
  background: rgba(18, 22, 28, 0.82);
  color: #fff;
  cursor: pointer;
}
.hn-card-edit-btn:hover { background: var(--acc, #0A84FF); }

.hn-np-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
.hn-np-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  cursor: pointer;
}
.hn-np-art { width: 48px; height: 48px; border-radius: 10px; object-fit: cover; flex: none; }
.hn-np-art--empty { display: grid; place-items: center; background: rgba(255, 255, 255, 0.12); }
.hn-np-info { min-width: 0; flex: 1 1 auto; display: flex; flex-direction: column; }
.hn-np-title { font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hn-np-sub { font-size: 12px; color: var(--hemma-ink-sub); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.hn-cams { display: grid; grid-template-columns: repeat(var(--hn-cam-cols, 2), minmax(0, 1fr)); gap: var(--hemma-gap, 12px); }
.hn-cams--row { display: flex; overflow-x: auto; gap: 12px; scrollbar-width: none; }
.hn-cams--row > * { flex: 0 0 min(320px, 82vw); }

.hn-scenes-row { display: flex; gap: 8px; overflow-x: auto; scrollbar-width: none; padding: 2px 0; }
.hn-scene-chip {
  appearance: none;
  border: 0;
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 8px 14px;
  color: var(--hemma-ink, #fff);
  font: inherit;
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
}
.hn-scene-chip ha-icon { color: var(--scene-color, var(--acc, #FF9230)); }
.hn-scenes-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 12px; }

.hn-phone-nav {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: space-around;
  padding: 6px 8px calc(6px + env(safe-area-inset-bottom, 0px));
  background: var(--hemma-sidebar-bg, rgba(18, 20, 24, 0.86));
  border-top: 1px solid rgba(255, 255, 255, 0.1);
  -webkit-backdrop-filter: var(--hemma-blur, blur(18px));
  backdrop-filter: var(--hemma-blur, blur(18px));
}
.hn-phone-nav[hidden] { display: none; }
.hn-tab-btn {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--hemma-ink-sub);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  min-width: 56px;
  min-height: 44px;
  justify-content: center;
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}
.hn-tab-btn.is-active { color: var(--acc, #0A84FF); }

.hn-banner-err {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  margin-bottom: 14px;
  border-radius: 14px;
  background: rgba(255, 69, 58, 0.24);
  border: 1px solid rgba(255, 69, 58, 0.6);
  color: #fff;
}
.hn-banner-err button {
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.35);
  background: rgba(255, 255, 255, 0.14);
  color: #fff;
  padding: 6px 12px;
  border-radius: 8px;
  font: inherit;
  cursor: pointer;
}
.hn-loading, .hn-empty {
  padding: 36px 20px;
  text-align: center;
  color: var(--hemma-ink-sub);
}
.hn-empty-btn {
  margin-top: 12px;
  appearance: none;
  border: 0;
  padding: 10px 18px;
  border-radius: 12px;
  background: var(--acc, #0A84FF);
  color: #fff;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.hn-confirm-backdrop {
  position: fixed;
  inset: 0;
  z-index: 120;
  background: rgba(0, 0, 0, 0.56);
}
.hn-confirm-box {
  position: fixed;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  z-index: 125;
  width: min(360px, calc(100vw - 32px));
  padding: 20px;
  border-radius: 18px;
  background: rgba(22, 24, 30, 0.98);
  color: #fff;
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.55), inset 0 0 0 1px rgba(255, 255, 255, 0.14);
}
.hn-confirm-box p { margin: 0 0 16px; font-size: 15px; line-height: 1.4; }
.hn-confirm-actions { display: flex; justify-content: flex-end; gap: 8px; }
.hn-cbtn {
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.2);
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
  padding: 8px 14px;
  min-height: 40px;
  border-radius: 10px;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}
.hn-cbtn--yes { background: var(--acc, #0A84FF); border-color: transparent; }

.hn-toast-slot {
  position: fixed;
  left: 50%;
  bottom: 24px;
  transform: translateX(-50%);
  z-index: 130;
  pointer-events: none;
}
.hn-toast {
  padding: 10px 18px;
  border-radius: 999px;
  font-size: 13.5px;
  font-weight: 600;
  color: #fff;
  background: rgba(22, 24, 30, 0.94);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45), inset 0 0 0 1px rgba(255, 255, 255, 0.14);
}
.hn-toast--error { background: rgba(190, 35, 30, 0.95); }
.hn-toast--success { background: rgba(30, 140, 68, 0.95); }
`;

if (typeof customElements !== "undefined" && !customElements.get("hemma-native-panel")) {
  customElements.define("hemma-native-panel", HemmaNativePanel);
}
