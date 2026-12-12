/**
 * Hemma Native Dashboard — Native Cameras & Lifecycle-Managed Stream Controller
 * Pure ES module (browser + Node.js v26 compatible, zero build dependencies).
 */

export const ASPECT_RATIOS = Object.freeze({
  "16:9": "16 / 9",
  "4:3": "4 / 3",
  "1:1": "1 / 1",
  auto: "auto",
});

function escHtml(val) {
  return String(val == null ? "" : val).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));
}

function normalizeAspect(val) {
  const s = String(val || "16:9").trim().toLowerCase();
  if (s === "16:9" || s === "16/9") return "16:9";
  if (s === "4:3" || s === "4/3") return "4:3";
  if (s === "1:1" || s === "1/1" || s === "square") return "1:1";
  if (s === "auto") return "auto";
  return "16:9";
}

function normalizeDisplayMode(val) {
  const s = String(val || "snapshot").trim().toLowerCase();
  return s === "live" || s === "stream" ? "live" : "snapshot";
}

function normalizeRefresh(val, fallback = 10) {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.max(1, Math.min(300, Math.round(n)));
}

function siblingEntities(hass, entityId) {
  const reg = (hass && hass.entities) || {};
  const entry = reg[entityId];
  const devId = entry && entry.device_id;
  if (!devId) return [];
  const out = [];
  for (const [k, v] of Object.entries(reg)) {
    if (v && v.device_id === devId) out.push(k);
  }
  return out;
}

function hasRecentMotion(hass, entityId, motionMinutes = 5) {
  const states = (hass && hass.states) || {};
  const spanMs = (Number(motionMinutes) > 0 ? Number(motionMinutes) : 5) * 60000;
  const now = Date.now();
  const sibs = siblingEntities(hass, entityId);
  for (const k of sibs) {
    const s = states[k];
    if (!s) continue;
    if (k.startsWith("event.")) {
      const ts = Date.parse(s.state);
      if (Number.isFinite(ts) && now - ts < spanMs) return true;
    } else if (
      k.startsWith("binary_sensor.") &&
      s.attributes &&
      ["motion", "occupancy", "presence"].includes(s.attributes.device_class)
    ) {
      if (s.state === "on") return true;
      const lc = Date.parse(s.last_changed);
      if (Number.isFinite(lc) && now - lc < spanMs) return true;
    }
  }
  return false;
}

function buildSnapshotUrl(hass, entityId, cacheBust = null) {
  const states = (hass && hass.states) || {};
  const st = states[entityId];
  const pic = st && st.attributes && st.attributes.entity_picture;
  if (!pic) return "";
  const url = pic.startsWith("/") && typeof hass.hassUrl === "function" ? hass.hassUrl(pic) : pic;
  if (cacheBust == null) return url;
  return `${url}${url.includes("?") ? "&" : "?"}t=${cacheBust}`;
}

function cameraDisplayName(entityId, configNames, cardName, stateObj) {
  if (cardName && String(cardName).trim()) return String(cardName).trim();
  if (configNames && typeof configNames === "object" && configNames[entityId]) {
    return String(configNames[entityId]).trim();
  }
  const fn = stateObj && stateObj.attributes && stateObj.attributes.friendly_name;
  if (fn && String(fn).trim()) {
    return String(fn).trim().replace(/\s+(Live View|Live)$/i, "");
  }
  return String(entityId || "")
    .replace(/^camera\./, "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

/**
 * Resolve cameras for either:
 * 1. The dedicated Cameras section (`cardOptions == null` or no `entity`/`entities`), OR
 * 2. Individual camera cards placed inside ANY custom section (`cardOptions.entity` / `cardOptions.entities`).
 */
export function resolveCameras(config, hass, cardOptions = null) {
  const camCfg = (config && config.cameras) || {};
  const states = (hass && hass.states) || {};
  const reg = (hass && hass.entities) || {};
  const opts = cardOptions && typeof cardOptions === "object" ? cardOptions : null;

  const isSingleCardMode = !!(opts && (opts.entity || (Array.isArray(opts.entities) && opts.entities.length > 0)));
  if (!isSingleCardMode && camCfg.enabled === false) {
    return [];
  }

  const hiddenSet = new Set(Array.isArray(camCfg.hidden) ? camCfg.hidden : []);
  const namesMap = camCfg.names && typeof camCfg.names === "object" ? camCfg.names : {};
  const previewMap = camCfg.preview_from && typeof camCfg.preview_from === "object" ? camCfg.preview_from : {};
  const defaultAspect = normalizeAspect(camCfg.aspect_ratio);
  const defaultMode = normalizeDisplayMode(camCfg.display_mode);
  const defaultRefresh = normalizeRefresh(camCfg.refresh_seconds, 10);
  const motionMinutes = Number(camCfg.motion_minutes) > 0 ? Number(camCfg.motion_minutes) : 5;

  let orderedIds = [];
  if (isSingleCardMode) {
    if (opts.entity) orderedIds.push(opts.entity);
    if (Array.isArray(opts.entities)) {
      for (const eid of opts.entities) {
        if (eid && !orderedIds.includes(eid)) orderedIds.push(eid);
      }
    }
  } else {
    const configured = Array.isArray(camCfg.entities) ? camCfg.entities.filter(Boolean) : [];
    if (configured.length > 0) {
      orderedIds = configured.filter((id) => !hiddenSet.has(id));
    } else {
      orderedIds = Object.keys(states).filter((id) => {
        if (!id.startsWith("camera.")) return false;
        if (hiddenSet.has(id)) return false;
        if (/record|snapshot/i.test(id)) return false;
        const r = reg[id];
        if (r && (r.hidden || r.hidden_by)) return false;
        return true;
      });
    }
  }

  const resolved = [];
  const seen = new Set();

  for (const entityId of orderedIds) {
    if (!entityId || seen.has(entityId)) continue;
    seen.add(entityId);

    const stateObj = states[entityId] || null;
    if (!stateObj && !(opts && opts.includeMissing)) continue;

    const globalPreviewStr =
      typeof camCfg.preview_from === "string" && camCfg.preview_from.trim() ? camCfg.preview_from.trim() : "";
    const rawPreview =
      (opts && typeof opts.preview_from === "string" && opts.preview_from.trim()) ||
      (previewMap[entityId] ? String(previewMap[entityId]).trim() : "") ||
      (globalPreviewStr && states[globalPreviewStr] ? globalPreviewStr : "");
    const previewEntity = rawPreview && states[rawPreview] ? rawPreview : entityId;

    const aspectRatio = normalizeAspect((opts && opts.aspect_ratio) || defaultAspect);
    const displayMode = normalizeDisplayMode((opts && opts.display_mode) || defaultMode);
    const refreshSeconds = normalizeRefresh(opts && opts.refresh_seconds, defaultRefresh);

    const stateStr = stateObj ? String(stateObj.state || "idle") : "unavailable";
    const unavailable = !stateObj || stateStr === "unavailable" || stateStr === "unknown";
    const motion = hasRecentMotion(hass, entityId, motionMinutes);
    const sibs = siblingEntities(hass, entityId);

    resolved.push({
      entity_id: entityId,
      name: cameraDisplayName(entityId, namesMap, opts && opts.name, stateObj),
      preview_entity: previewEntity,
      aspect_ratio: aspectRatio,
      aspect_css: ASPECT_RATIOS[aspectRatio] || ASPECT_RATIOS["16:9"],
      display_mode: displayMode,
      refresh_seconds: refreshSeconds,
      state: stateStr,
      unavailable,
      motion,
      snapshot_url: buildSnapshotUrl(hass, previewEntity),
      all_entities: [...new Set([entityId, previewEntity, ...sibs])],
    });
  }

  return resolved;
}

/**
 * Construct the native camera settings object and publish `window.__hemmaNativeCameras`
 * so `hemma-cards.js` `CAMS.settings()` works natively without Lovelace `<hui-root>`.
 */
export function buildNativeCamSettings(config) {
  const camCfg = (config && config.cameras) || {};
  const hidden = Array.isArray(camCfg.hidden) ? camCfg.hidden.filter(Boolean) : [];
  const hiddenSet = new Set(hidden);
  const entities = Array.isArray(camCfg.entities)
    ? camCfg.entities.filter((id) => typeof id === "string" && id.trim() && !hiddenSet.has(id))
    : [];
  const previewFrom =
    camCfg.preview_from && typeof camCfg.preview_from === "object" && !Array.isArray(camCfg.preview_from)
      ? { ...camCfg.preview_from }
      : {};
  const names =
    camCfg.names && typeof camCfg.names === "object" && !Array.isArray(camCfg.names)
      ? { ...camCfg.names }
      : {};

  const settings = {
    enabled: camCfg.enabled !== false,
    cameras: entities,
    entities: entities.slice(),
    hidden,
    names,
    preview: previewFrom,
    preview_from: previewFrom,
    aspect_ratio: normalizeAspect(camCfg.aspect_ratio),
    display_mode: normalizeDisplayMode(camCfg.display_mode),
    refresh: normalizeRefresh(camCfg.refresh_seconds, 10),
    refresh_seconds: normalizeRefresh(camCfg.refresh_seconds, 10),
    motion: Number(camCfg.motion_minutes) > 0 ? Number(camCfg.motion_minutes) : 5,
    layout: camCfg.layout || "grid",
    doorbell_front: camCfg.doorbell_front || "",
    doorbell_sensor: camCfg.doorbell_sensor || "",
    doorbell_camera: camCfg.doorbell_camera || "",
    security: true,
  };

  if (typeof globalThis !== "undefined" && globalThis.window) {
    globalThis.window.__hemmaNativeCameras = settings;
  }

  return settings;
}

/**
 * Build HTML markup for a native camera card (works in both dedicated Cameras section
 * and inside any custom section with arbitrary grid span or full-width mobile layout).
 */
export function buildCameraCardHtml(card, config, hass, opts = {}) {
  const cardObj = typeof card === "string" ? { entity: card } : (card || {});
  const cardOpts = {
    entity: cardObj.entity,
    name: cardObj.name,
    ...(cardObj.options || {}),
    ...(opts || {}),
    includeMissing: true,
  };

  const cams = resolveCameras(config, hass, cardOpts);
  const cam = cams[0] || {
    entity_id: cardObj.entity || "",
    name: cardObj.name || "Camera",
    preview_entity: cardObj.entity || "",
    aspect_ratio: normalizeAspect(cardOpts.aspect_ratio || (config && config.cameras && config.cameras.aspect_ratio)),
    aspect_css: ASPECT_RATIOS[normalizeAspect(cardOpts.aspect_ratio)] || ASPECT_RATIOS["16:9"],
    display_mode: normalizeDisplayMode(cardOpts.display_mode || (config && config.cameras && config.cameras.display_mode)),
    refresh_seconds: normalizeRefresh(cardOpts.refresh_seconds || (config && config.cameras && config.cameras.refresh_seconds), 10),
    state: "unavailable",
    unavailable: true,
    motion: false,
    snapshot_url: "",
  };

  const isAutoAspect = cam.aspect_ratio === "auto";
  const aspectStyle = isAutoAspect ? "" : ` style="--cam-aspect:${escHtml(cam.aspect_css)}"`;
  const classes = [
    "hemma-cam-card",
    isAutoAspect ? "is-aspect-auto" : "is-aspect-fixed",
    cam.display_mode === "live" ? "is-live-mode" : "is-snapshot-mode",
    cam.unavailable ? "is-unavailable" : "",
    cam.motion ? "has-motion" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const cardIdAttr = cardObj.id ? ` data-card-id="${escHtml(cardObj.id)}"` : "";
  const statusPill = cam.unavailable
    ? `<span class="hemma-cam-pill is-offline">Offline</span>`
    : cam.motion
      ? `<span class="hemma-cam-pill is-motion"><span class="hemma-cam-dot"></span>Motion</span>`
      : cam.display_mode === "live"
        ? `<span class="hemma-cam-pill is-live"><span class="hemma-cam-dot"></span>Live</span>`
        : "";

  return (
    `<div class="${classes}"${cardIdAttr}` +
    ` data-cam-entity="${escHtml(cam.entity_id)}"` +
    ` data-cam-preview="${escHtml(cam.preview_entity)}"` +
    ` data-cam-mode="${escHtml(cam.display_mode)}"` +
    ` data-cam-refresh="${cam.refresh_seconds}"` +
    ` data-cam-aspect="${escHtml(cam.aspect_ratio)}"${aspectStyle}>` +
    `<div class="hemma-cam-viewport pv" data-id="${escHtml(cam.entity_id)}">` +
    `<img class="hemma-cam-still" alt="${escHtml(cam.name)}" loading="lazy" decoding="async" draggable="false" />` +
    `<div class="hemma-cam-stream-slot" aria-hidden="true"></div>` +
    (cam.unavailable
      ? `<div class="hemma-cam-offline"><span>Unavailable</span></div>`
      : "") +
    `<div class="hemma-cam-scrim"></div>` +
    `<div class="hemma-cam-header">${statusPill}</div>` +
    `<div class="hemma-cam-footer">` +
    `<span class="hemma-cam-name">${escHtml(cam.name)}</span>` +
    `<button type="button" class="hemma-cam-expand" data-cam-open="${escHtml(cam.entity_id)}" aria-label="Open ${escHtml(cam.name)} fullscreen">` +
    `<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
    `<polyline points="13 3 17 3 17 7"/><polyline points="7 17 3 17 3 13"/><line x1="17" y1="3" x2="11.5" y2="8.5"/><line x1="3" y1="17" x2="8.5" y2="11.5"/>` +
    `</svg></button>` +
    `</div>` +
    `</div>` +
    `</div>`
  );
}

/**
 * Lifecycle-managed camera stream & snapshot controller.
 * - Lazy-loads snapshots and live `<ha-camera-stream>` ONLY when visible in viewport AND tab is visible.
 * - Immediately suspends snapshot intervals and detaches live streams when offscreen or tab hidden.
 * - Caps simultaneous live streams (`maxLiveStreams`, default 2) with snapshot fallback for extras.
 */
export class CameraStreamManager {
  constructor(opts = {}) {
    this._maxLiveStreams = Number(opts.maxLiveStreams) > 0 ? Number(opts.maxLiveStreams) : 2;
    this._root = opts.root || null;
    this._rootMargin = opts.rootMargin || "120px";
    this._hass = opts.hass || null;

    this._entries = new Map(); // cardEl -> { entityId, previewId, mode, refreshSec, visible, timerId, streamEl, isLive, pendingImg }
    this._activeLive = new Set(); // Set<cardEl>
    this._pageVisible = typeof document !== "undefined" ? !document.hidden : true;
    this._destroyed = false;

    this._io = null;
    if (typeof IntersectionObserver !== "undefined") {
      this._io = new IntersectionObserver(
        (ioEntries) => this._onIntersect(ioEntries),
        { root: this._root, rootMargin: this._rootMargin, threshold: 0.01 }
      );
    }

    this._onVisibilityChange = () => {
      if (this._destroyed) return;
      this._pageVisible = typeof document !== "undefined" ? !document.hidden : true;
      if (!this._pageVisible) {
        this._suspendAll();
      } else {
        this._resumeVisible();
      }
    };

    if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
      document.addEventListener("visibilitychange", this._onVisibilityChange);
    }
  }

  get maxLiveStreams() {
    return this._maxLiveStreams;
  }

  get activeLiveCount() {
    return this._activeLive.size;
  }

  get observedCount() {
    return this._entries.size;
  }

  /**
   * Observe all `[data-cam-entity]` elements inside `containerEl`.
   */
  attach(containerEl, hass = null) {
    if (this._destroyed || !containerEl) return;
    if (hass) this._hass = hass;
    const cards = containerEl.querySelectorAll ? containerEl.querySelectorAll("[data-cam-entity]") : [];
    const currentSet = new Set(cards);

    // Unobserve elements that were removed from this container
    for (const el of Array.from(this._entries.keys())) {
      if (containerEl.contains && !containerEl.contains(el) && !el.isConnected) {
        this.unobserve(el);
      }
    }

    for (const cardEl of currentSet) {
      this.observe(cardEl, this._hass);
    }
  }

  /**
   * Start managing a single camera card element.
   */
  observe(cardEl, hass = null) {
    if (this._destroyed || !cardEl) return;
    if (hass) this._hass = hass;

    const entityId = cardEl.getAttribute("data-cam-entity") || "";
    if (!entityId) return;
    const previewId = cardEl.getAttribute("data-cam-preview") || entityId;
    const mode = normalizeDisplayMode(cardEl.getAttribute("data-cam-mode"));
    const refreshSec = normalizeRefresh(cardEl.getAttribute("data-cam-refresh"), 10);

    const existing = this._entries.get(cardEl);
    if (existing) {
      const modeChanged = existing.mode !== mode || existing.entityId !== entityId || existing.previewId !== previewId;
      existing.entityId = entityId;
      existing.previewId = previewId;
      existing.mode = mode;
      existing.refreshSec = refreshSec;
      if (modeChanged && existing.visible && this._pageVisible) {
        this._deactivateEntry(cardEl, existing);
        this._activateEntry(cardEl, existing);
      }
      return;
    }

    const entry = {
      entityId,
      previewId,
      mode,
      refreshSec,
      visible: !this._io, // If no IntersectionObserver (SSR/Node), treat as visible only if explicitly activated
      timerId: null,
      streamEl: null,
      isLive: false,
      pendingImg: null,
    };
    this._entries.set(cardEl, entry);

    if (this._io) {
      this._io.observe(cardEl);
    } else if (this._pageVisible) {
      this._activateEntry(cardEl, entry);
    }
  }

  unobserve(cardEl) {
    const entry = this._entries.get(cardEl);
    if (!entry) return;
    if (this._io) {
      try {
        this._io.unobserve(cardEl);
      } catch (_) {}
    }
    this._deactivateEntry(cardEl, entry);
    this._entries.delete(cardEl);
    this._promoteWaitingLive();
  }

  /**
   * Update `hass` on all active live streams and refresh unavailable status.
   */
  updateHass(hass) {
    if (this._destroyed || !hass) return;
    this._hass = hass;
    const states = hass.states || {};

    for (const [cardEl, entry] of this._entries.entries()) {
      const st = states[entry.entityId];
      const unavailable = !st || st.state === "unavailable" || st.state === "unknown";
      if (cardEl.classList) {
        cardEl.classList.toggle("is-unavailable", unavailable);
      }
      if (entry.streamEl && entry.isLive) {
        entry.streamEl.hass = hass;
        if (st) entry.streamEl.stateObj = st;
      }
    }
  }

  /**
   * Manually set visibility for an element (useful in tests or custom scroll containers).
   */
  setElementVisible(cardEl, isVisible) {
    const entry = this._entries.get(cardEl);
    if (!entry) return;
    if (entry.visible === !!isVisible) return;
    entry.visible = !!isVisible;
    if (entry.visible && this._pageVisible) {
      this._activateEntry(cardEl, entry);
    } else {
      this._deactivateEntry(cardEl, entry);
      this._promoteWaitingLive();
    }
  }

  _onIntersect(ioEntries) {
    if (this._destroyed) return;
    let slotFreed = false;
    for (const io of ioEntries) {
      const cardEl = io.target;
      const entry = this._entries.get(cardEl);
      if (!entry) continue;
      const nowVisible = !!io.isIntersecting;
      if (entry.visible === nowVisible) continue;
      entry.visible = nowVisible;
      if (nowVisible && this._pageVisible) {
        this._activateEntry(cardEl, entry);
      } else {
        if (entry.isLive) slotFreed = true;
        this._deactivateEntry(cardEl, entry);
      }
    }
    if (slotFreed && this._pageVisible) {
      this._promoteWaitingLive();
    }
  }

  _activateEntry(cardEl, entry) {
    if (this._destroyed || !this._pageVisible || !entry.visible) return;
    const wantLive = entry.mode === "live" && this._activeLive.size < this._maxLiveStreams;

    // Always load a snapshot first (serves as poster for live stream too)
    this._loadSnapshot(cardEl, entry);

    if (wantLive) {
      this._mountLiveStream(cardEl, entry);
    } else {
      this._startSnapshotTimer(cardEl, entry);
    }
  }

  _deactivateEntry(cardEl, entry) {
    if (entry.timerId != null) {
      clearInterval(entry.timerId);
      entry.timerId = null;
    }
    if (entry.pendingImg) {
      entry.pendingImg.onload = null;
      entry.pendingImg.onerror = null;
      entry.pendingImg = null;
    }
    if (entry.streamEl) {
      try {
        if (typeof entry.streamEl.remove === "function") entry.streamEl.remove();
        else if (entry.streamEl.parentNode) entry.streamEl.parentNode.removeChild(entry.streamEl);
      } catch (_) {}
      entry.streamEl = null;
    }
    if (entry.isLive) {
      entry.isLive = false;
      this._activeLive.delete(cardEl);
      if (cardEl.classList) cardEl.classList.remove("is-streaming");
    }
  }

  _mountLiveStream(cardEl, entry) {
    if (entry.timerId != null) {
      clearInterval(entry.timerId);
      entry.timerId = null;
    }
    const doc = cardEl.ownerDocument || (typeof document !== "undefined" ? document : null);
    const slot = cardEl.querySelector ? cardEl.querySelector(".hemma-cam-stream-slot") : null;
    if (!doc || !slot) {
      this._startSnapshotTimer(cardEl, entry);
      return;
    }

    const st = this._hass && this._hass.states && this._hass.states[entry.entityId];
    if (!st || st.state === "unavailable" || st.state === "unknown") {
      this._startSnapshotTimer(cardEl, entry);
      return;
    }

    const stream = doc.createElement("ha-camera-stream");
    stream.className = "hemma-cam-stream";
    stream.muted = true;
    stream.controls = false;
    stream.allowExoPlayer = true;
    stream.hass = this._hass;
    stream.stateObj = st;
    slot.innerHTML = "";
    slot.appendChild(stream);

    entry.streamEl = stream;
    entry.isLive = true;
    this._activeLive.add(cardEl);
    if (cardEl.classList) cardEl.classList.add("is-streaming");
  }

  _startSnapshotTimer(cardEl, entry) {
    if (entry.timerId != null) return;
    const ms = Math.max(1000, entry.refreshSec * 1000);
    entry.timerId = setInterval(() => {
      if (this._destroyed || !this._pageVisible || !entry.visible || entry.isLive) return;
      this._loadSnapshot(cardEl, entry);
    }, ms);
  }

  _loadSnapshot(cardEl, entry) {
    if (!this._hass) return;
    const imgEl = cardEl.querySelector ? cardEl.querySelector(".hemma-cam-still") : null;
    if (!imgEl) return;

    const url = buildSnapshotUrl(this._hass, entry.previewId || entry.entityId, Date.now());
    if (!url) return;

    if (typeof Image !== "undefined") {
      if (entry.pendingImg) {
        entry.pendingImg.onload = null;
        entry.pendingImg.onerror = null;
      }
      const loader = new Image();
      entry.pendingImg = loader;
      loader.onload = () => {
        if (entry.pendingImg === loader && !this._destroyed) {
          imgEl.src = url;
          if (cardEl.classList) cardEl.classList.add("has-frame");
          entry.pendingImg = null;
        }
      };
      loader.onerror = () => {
        if (entry.pendingImg === loader) entry.pendingImg = null;
      };
      loader.src = url;
    } else {
      imgEl.setAttribute("src", url);
    }
  }

  _suspendAll() {
    for (const [cardEl, entry] of this._entries.entries()) {
      this._deactivateEntry(cardEl, entry);
    }
  }

  _resumeVisible() {
    for (const [cardEl, entry] of this._entries.entries()) {
      if (entry.visible) {
        this._activateEntry(cardEl, entry);
      }
    }
  }

  _promoteWaitingLive() {
    if (this._destroyed || !this._pageVisible) return;
    for (const [cardEl, entry] of this._entries.entries()) {
      if (this._activeLive.size >= this._maxLiveStreams) break;
      if (entry.visible && entry.mode === "live" && !entry.isLive) {
        this._mountLiveStream(cardEl, entry);
      }
    }
  }

  /**
   * Release all observers, timers, event listeners, and mounted streams.
   */
  destroy() {
    this._destroyed = true;
    this._suspendAll();
    if (this._io) {
      try {
        this._io.disconnect();
      } catch (_) {}
      this._io = null;
    }
    if (typeof document !== "undefined" && typeof document.removeEventListener === "function") {
      document.removeEventListener("visibilitychange", this._onVisibilityChange);
    }
    this._entries.clear();
    this._activeLive.clear();
    this._hass = null;
  }
}

export const CAMERA_CARD_CSS = `
.hemma-cam-card {
  position: relative;
  display: block;
  width: 100%;
  border-radius: var(--hemma-radius, 20px);
  overflow: hidden;
  background: var(--hemma-card-bg, rgba(20, 22, 26, 0.72));
  box-shadow: inset 0 0 0 0.5px rgba(255, 255, 255, 0.12);
}
.hemma-cam-viewport {
  position: relative;
  width: 100%;
  background: #14161a;
  overflow: hidden;
}
.hemma-cam-card.is-aspect-fixed .hemma-cam-viewport {
  aspect-ratio: var(--cam-aspect, 16 / 9);
}
.hemma-cam-card.is-aspect-auto .hemma-cam-viewport {
  aspect-ratio: auto;
  min-height: 160px;
}
.hemma-cam-still {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0;
  transition: opacity 0.25s ease;
}
.hemma-cam-card.has-frame .hemma-cam-still {
  opacity: 1;
}
.hemma-cam-card.is-aspect-auto .hemma-cam-still {
  height: auto;
  object-fit: contain;
}
.hemma-cam-stream-slot {
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.25s ease;
}
.hemma-cam-card.is-streaming .hemma-cam-stream-slot {
  opacity: 1;
}
.hemma-cam-stream {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.hemma-cam-scrim {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(
    to bottom,
    rgba(0, 0, 0, 0.36) 0%,
    rgba(0, 0, 0, 0) 32%,
    rgba(0, 0, 0, 0) 60%,
    rgba(0, 0, 0, 0.62) 100%
  );
}
.hemma-cam-header {
  position: absolute;
  top: 10px;
  left: 10px;
  right: 10px;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 6px;
  pointer-events: none;
}
.hemma-cam-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: #fff;
  background: rgba(0, 0, 0, 0.52);
  -webkit-backdrop-filter: var(--hemma-blur, blur(10px));
  backdrop-filter: var(--hemma-blur, blur(10px));
}
.hemma-cam-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #30D158;
}
.hemma-cam-pill.is-motion .hemma-cam-dot {
  background: #FF9230;
}
.hemma-cam-pill.is-offline {
  background: rgba(255, 69, 58, 0.72);
}
.hemma-cam-footer {
  position: absolute;
  left: 12px;
  right: 10px;
  bottom: 10px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.hemma-cam-name {
  font-size: calc(14px * var(--hemma-font-scale, 1));
  font-weight: 600;
  color: #fff;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.55);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.hemma-cam-expand {
  all: unset;
  box-sizing: border-box;
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: #fff;
  background: rgba(0, 0, 0, 0.44);
  cursor: pointer;
  transition: background-color 0.15s ease, transform 0.15s ease;
}
.hemma-cam-expand:hover {
  background: rgba(0, 0, 0, 0.68);
}
.hemma-cam-expand:active {
  transform: scale(0.94);
}
.hemma-cam-expand:focus-visible {
  outline: 2px solid var(--acc, #FF9230);
  outline-offset: 2px;
}
.hemma-cam-offline {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: rgba(16, 18, 22, 0.76);
  color: rgba(235, 235, 245, 0.72);
  font-size: 13px;
  font-weight: 500;
}
:host(.perf) .hemma-cam-pill {
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
}
`;
