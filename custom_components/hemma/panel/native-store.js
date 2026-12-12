/**
 * Hemma Native Dashboard — Authoritative State Store & Targeted Entity Watcher
 * Pure ES module (browser + Node.js v26 compatible, zero build dependencies).
 */

export const DEFAULT_BREAKPOINTS = Object.freeze({
  mobile: Object.freeze({ columns: 4, row_height: 68, gap: 8 }),
  tablet: Object.freeze({ columns: 8, row_height: 76, gap: 10 }),
  desktop: Object.freeze({ columns: 12, row_height: 72, gap: 12 }),
});

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const MAX_UNDO_STEPS = 50;

const WATCHED_ATTRS = [
  "friendly_name",
  "icon",
  "device_class",
  "unit_of_measurement",
  "supported_features",
  "entity_id",
  "entity_picture",
  "brightness",
  "color_temp",
  "color_temp_kelvin",
  "rgb_color",
  "hs_color",
  "current_position",
  "current_tilt_position",
  "position",
  "current_temperature",
  "temperature",
  "target_temp_high",
  "target_temp_low",
  "hvac_action",
  "hvac_mode",
  "hvac_modes",
  "humidity",
  "current_humidity",
  "media_title",
  "media_artist",
  "media_album_name",
  "media_content_type",
  "volume_level",
  "is_volume_muted",
  "percentage",
  "preset_mode",
  "battery_level",
  "access_token",
];

function isPlainObject(val) {
  if (val === null || typeof val !== "object" || Array.isArray(val)) return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

/**
 * Deep clone JSON-compatible values, Dates, Arrays, and plain objects.
 */
export function deepClone(val) {
  if (val === null || typeof val !== "object") return val;
  if (val instanceof Date) return new Date(val.getTime());
  if (Array.isArray(val)) {
    const out = new Array(val.length);
    for (let i = 0; i < val.length; i++) out[i] = deepClone(val[i]);
    return out;
  }
  if (val instanceof Set) return new Set([...val].map(deepClone));
  if (val instanceof Map) return new Map([...val].map(([k, v]) => [deepClone(k), deepClone(v)]));
  const out = {};
  const keys = Object.keys(val);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    out[k] = deepClone(val[k]);
  }
  return out;
}

/**
 * Structural deep equality comparison.
 */
export function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  if (a instanceof Set && b instanceof Set) {
    if (a.size !== b.size) return false;
    for (const item of a) {
      if (!b.has(item)) return false;
    }
    return true;
  }
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i++) {
    const k = keysA[i];
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
    if (!deepEqual(a[k], b[k])) return false;
  }
  return true;
}

function normalizePath(path) {
  if (Array.isArray(path)) return path.map(String);
  if (typeof path !== "string" || !path) return [];
  return path.split(".").filter((seg) => seg.length > 0);
}

/**
 * Read a nested value by dot-path or segment array.
 */
export function getPath(obj, path, defaultValue = undefined) {
  if (obj == null) return defaultValue;
  const parts = normalizePath(path);
  if (!parts.length) return obj;
  let cur = obj;
  for (let i = 0; i < parts.length; i++) {
    const key = parts[i];
    if (cur == null || typeof cur !== "object") return defaultValue;
    if (UNSAFE_KEYS.has(key)) return defaultValue;
    cur = cur[key];
  }
  return cur === undefined ? defaultValue : cur;
}

/**
 * Set a nested value by dot-path or segment array, creating intermediate
 * containers as needed. Mutates `obj` and returns it.
 */
export function setPath(obj, path, value) {
  if (obj == null || typeof obj !== "object") return obj;
  const parts = normalizePath(path);
  if (!parts.length) return obj;
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i];
    if (UNSAFE_KEYS.has(key)) return obj;
    const nextKey = parts[i + 1];
    const nextIsIndex = /^\d+$/.test(nextKey);
    if (cur[key] == null || typeof cur[key] !== "object") {
      cur[key] = nextIsIndex ? [] : {};
    }
    cur = cur[key];
  }
  const last = parts[parts.length - 1];
  if (!UNSAFE_KEYS.has(last)) {
    cur[last] = value;
  }
  return obj;
}

/**
 * Compute leaf dot-paths that changed between `baseObj` and `nextObj`.
 * Plain objects recurse; arrays and primitives report the path directly.
 */
export function computeChangedPaths(baseObj, nextObj, prefix = "") {
  const out = [];

  function walk(a, b, p) {
    if (deepEqual(a, b)) return;
    if (isPlainObject(a) && isPlainObject(b)) {
      const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
      if (keys.size === 0) return;
      for (const key of keys) {
        const nextPath = p ? `${p}.${key}` : key;
        const hasA = Object.prototype.hasOwnProperty.call(a, key);
        const hasB = Object.prototype.hasOwnProperty.call(b, key);
        if (!hasA || !hasB) {
          out.push(nextPath);
        } else {
          walk(a[key], b[key], nextPath);
        }
      }
      return;
    }
    if (p) out.push(p);
  }

  walk(baseObj, nextObj, prefix);
  out.sort();
  return out;
}

/**
 * Build a structured Error from Home Assistant WebSocket failures so UI
 * never fails silently and can distinguish conflicts vs validation errors.
 */
function buildStoreError(raw, fallbackMessage) {
  const code = (raw && (raw.code || raw.error_code)) || "ws_error";
  const message =
    (raw && typeof raw.message === "string" && raw.message) ||
    (raw instanceof Error && raw.message) ||
    fallbackMessage ||
    "Configuration request failed";
  const err = new Error(message);
  err.name = "HemmaStoreError";
  err.code = code;
  err.isConflict = code === "conflict";
  err.isValidationError = code === "validation_error";
  err.isUnauthorized = code === "unauthorized" || code === "forbidden";
  err.details =
    raw && typeof raw === "object"
      ? {
          current_revision: raw.current_revision,
          current_config: raw.current_config,
          conflicting_paths: raw.conflicting_paths,
          errors: raw.errors,
          ...(raw.details && typeof raw.details === "object" ? raw.details : {}),
        }
      : {};
  err.cause = raw;
  return err;
}

/**
 * Authoritative client store for Hemma v3 configuration.
 * Separates persisted `committed` state from temporary `draft` editing state.
 */
export class HemmaStore {
  constructor(opts = {}) {
    this._maxUndo = Number(opts.maxUndo) > 0 ? Number(opts.maxUndo) : MAX_UNDO_STEPS;
    this._hass = null;
    this._committed = null;
    this._revision = 0;
    this._schemaVersion = 3;
    this._migration = null;

    this._editing = false;
    this._draft = null;
    this._editBaseConfig = null;
    this._editBaseRevision = 0;
    this._remoteRevision = 0;
    this._undoStack = [];
    this._redoStack = [];

    this._unsub = null;
    this._connected = false;
    this._saving = false;
    this._lastError = null;

    this._listeners = new Set();
    this._previewListeners = new Set();
  }

  get committed() {
    return this._committed;
  }

  get draft() {
    return this._draft;
  }

  get activeConfig() {
    return this._editing && this._draft !== null ? this._draft : this._committed;
  }

  get config() {
    return this.activeConfig;
  }

  get revision() {
    return this._revision;
  }

  get remoteRevision() {
    return this._remoteRevision;
  }

  get editBaseRevision() {
    return this._editBaseRevision;
  }

  get schemaVersion() {
    return this._schemaVersion;
  }

  get migration() {
    return this._migration;
  }

  get isEditing() {
    return this._editing;
  }

  get isConnected() {
    return this._connected;
  }

  get isSaving() {
    return this._saving;
  }

  get lastError() {
    return this._lastError;
  }

  get canUndo() {
    return this._editing && this._undoStack.length > 0;
  }

  get canRedo() {
    return this._editing && this._redoStack.length > 0;
  }

  get undoCount() {
    return this._undoStack.length;
  }

  get redoCount() {
    return this._redoStack.length;
  }

  get isDirty() {
    return this._editing && this._draft !== null && !deepEqual(this._editBaseConfig, this._draft);
  }

  get changedPaths() {
    if (!this._editing || !this._draft || !this._editBaseConfig) return [];
    return computeChangedPaths(this._editBaseConfig, this._draft);
  }

  get hasRemoteUpdate() {
    return this._editing && this._remoteRevision > this._editBaseRevision;
  }

  /**
   * Subscribe to store lifecycle & state notifications.
   * Callback receives `{ reason, config, committed, draft, revision, isEditing, isDirty, canUndo, canRedo, hasRemoteUpdate, error }`.
   */
  subscribe(listener) {
    if (typeof listener !== "function") return () => {};
    this._listeners.add(listener);
    return () => {
      this._listeners.delete(listener);
    };
  }

  /**
   * Subscribe specifically to live preview config changes (fires immediately on
   * draft edits, undo/redo, cancel, and committed updates when not editing).
   */
  subscribePreview(listener) {
    if (typeof listener !== "function") return () => {};
    this._previewListeners.add(listener);
    return () => {
      this._previewListeners.delete(listener);
    };
  }

  _snapshotMeta(reason, error = null) {
    return {
      reason,
      config: this.activeConfig,
      committed: this._committed,
      draft: this._draft,
      revision: this._revision,
      remoteRevision: this._remoteRevision,
      editBaseRevision: this._editBaseRevision,
      isEditing: this._editing,
      isDirty: this.isDirty,
      canUndo: this.canUndo,
      canRedo: this.canRedo,
      hasRemoteUpdate: this.hasRemoteUpdate,
      isSaving: this._saving,
      error,
    };
  }

  _notify(reason, { preview = true, error = null } = {}) {
    const meta = this._snapshotMeta(reason, error);
    for (const fn of this._listeners) {
      try {
        fn(meta);
      } catch (e) {
        if (typeof console !== "undefined" && console.error) {
          console.error("[HemmaStore] listener error:", e);
        }
      }
    }
    if (preview) {
      const active = this.activeConfig;
      for (const fn of this._previewListeners) {
        try {
          fn(active, meta);
        } catch (e) {
          if (typeof console !== "undefined" && console.error) {
            console.error("[HemmaStore] preview listener error:", e);
          }
        }
      }
    }
  }

  async _callWS(message) {
    const hass = this._hass;
    if (!hass) {
      throw buildStoreError({ code: "not_connected", message: "HemmaStore is not connected to Home Assistant" });
    }
    try {
      if (typeof hass.callWS === "function") {
        return await hass.callWS(message);
      }
      if (hass.connection && typeof hass.connection.sendMessagePromise === "function") {
        return await hass.connection.sendMessagePromise(message);
      }
      throw { code: "no_ws", message: "Home Assistant WebSocket API is unavailable" };
    } catch (raw) {
      throw buildStoreError(raw, `WebSocket command ${message.type} failed`);
    }
  }

  _handleRemoteUpdate(config, revision, extra = {}) {
    if (!config || typeof config !== "object") return;
    const rev = Number.isFinite(Number(revision)) ? Number(revision) : Number(config.revision) || this._revision;
    if (this._committed && rev < this._revision && !extra.force) return;

    this._committed = deepClone(config);
    this._revision = rev;
    this._remoteRevision = Math.max(this._remoteRevision, rev);
    if (extra.schema_version != null) this._schemaVersion = extra.schema_version;
    if (extra.migration !== undefined) this._migration = extra.migration;

    if (this._editing) {
      // Do NOT overwrite active draft; notify listeners so conflict state is visible
      this._notify("remote_while_editing", { preview: false });
    } else {
      this._notify("remote", { preview: true });
    }
  }

  /**
   * Connect to Home Assistant, subscribe to real-time `hemma/config/subscribe`,
   * and fall back to `hemma/config/get` if needed.
   */
  async connect(hass) {
    if (!hass) {
      throw buildStoreError({ code: "invalid_hass", message: "connect(hass) requires a Home Assistant object" });
    }
    this.disconnect();
    this._hass = hass;
    this._lastError = null;

    let receivedPush = false;
    const onMessage = (msg) => {
      if (!msg || typeof msg !== "object") return;
      const cfg = msg.config || (msg.version === 3 ? msg : null);
      if (!cfg) return;
      receivedPush = true;
      this._handleRemoteUpdate(cfg, msg.revision ?? cfg.revision, {
        schema_version: msg.schema_version,
        migration: msg.migration,
      });
    };

    if (hass.connection && typeof hass.connection.subscribeMessage === "function") {
      try {
        const unsub = await hass.connection.subscribeMessage(onMessage, {
          type: "hemma/config/subscribe",
        });
        this._unsub = typeof unsub === "function" ? unsub : null;
      } catch (subErr) {
        // Subscription failed (e.g. older backend or transient disconnect); fall back to get
        this._unsub = null;
        if (typeof console !== "undefined" && console.warn) {
          console.warn("[HemmaStore] hemma/config/subscribe failed, falling back to get:", subErr);
        }
      }
    }

    if (!receivedPush || !this._committed) {
      const res = await this._callWS({ type: "hemma/config/get" });
      if (res && res.config) {
        this._handleRemoteUpdate(res.config, res.revision ?? res.config.revision, {
          schema_version: res.schema_version,
          migration: res.migration,
        });
      }
    }

    this._connected = true;
    return {
      config: this._committed,
      revision: this._revision,
      schema_version: this._schemaVersion,
      migration: this._migration,
    };
  }

  /**
   * Unsubscribe from backend updates and release subscription resources.
   */
  disconnect() {
    if (this._unsub) {
      try {
        const ret = this._unsub();
        if (ret && typeof ret.catch === "function") ret.catch(() => {});
      } catch (_) {}
      this._unsub = null;
    }
    this._connected = false;
  }

  /**
   * Update the stored `hass` reference without tearing down an active subscription.
   */
  setHass(hass) {
    this._hass = hass;
  }

  /**
   * Begin an editing session by branching `draft` from `committed`.
   */
  beginEdit() {
    if (this._editing && this._draft !== null) return this._draft;
    const base = deepClone(this._committed || {});
    this._editBaseConfig = base;
    this._editBaseRevision = this._revision;
    this._remoteRevision = this._revision;
    this._draft = deepClone(base);
    this._undoStack = [];
    this._redoStack = [];
    this._editing = true;
    this._lastError = null;
    this._notify("begin_edit", { preview: true });
    return this._draft;
  }

  /**
   * Apply an edit to the draft config, pushing the prior state onto the undo stack
   * (up to 50 steps) and immediately notifying preview listeners.
   */
  updateDraft(mutatorFn, label = "") {
    if (typeof mutatorFn !== "function") {
      throw new TypeError("updateDraft(mutatorFn, label?) requires a function");
    }
    if (!this._editing || this._draft === null) {
      this.beginEdit();
    }
    const prev = this._draft;
    const working = deepClone(prev);
    const returned = mutatorFn(working);
    const next = returned !== undefined && returned !== null && typeof returned === "object" ? returned : working;

    if (deepEqual(prev, next)) return false;

    this._undoStack.push({ config: prev, label: String(label || "") });
    if (this._undoStack.length > this._maxUndo) {
      this._undoStack.shift();
    }
    this._redoStack = [];
    this._draft = next;
    this._notify("draft", { preview: true });
    return true;
  }

  undo() {
    if (!this.canUndo) return false;
    const entry = this._undoStack.pop();
    this._redoStack.push({ config: this._draft, label: entry.label });
    this._draft = entry.config;
    this._notify("undo", { preview: true });
    return true;
  }

  redo() {
    if (!this.canRedo) return false;
    const entry = this._redoStack.pop();
    this._undoStack.push({ config: this._draft, label: entry.label });
    if (this._undoStack.length > this._maxUndo) {
      this._undoStack.shift();
    }
    this._draft = entry.config;
    this._notify("redo", { preview: true });
    return true;
  }

  /**
   * Discard unsaved draft changes and restore `committed` state immediately.
   */
  cancelDraft() {
    if (!this._editing) return;
    this._editing = false;
    this._draft = null;
    this._editBaseConfig = null;
    this._editBaseRevision = 0;
    this._undoStack = [];
    this._redoStack = [];
    this._lastError = null;
    this._notify("cancel_edit", { preview: true });
  }

  /**
   * Persist draft changes to backend via `hemma/config/save`.
   * Sends `base_revision` and `changed_paths` for conflict detection / 3-way merge.
   * Throws an explicit structured HemmaStoreError on failure or conflict.
   */
  async saveDraft(note = "", opts = {}) {
    if (!this._editing || !this._draft) {
      return { config: this._committed, revision: this._revision, skipped: true };
    }
    const changedPaths = computeChangedPaths(this._editBaseConfig, this._draft);
    const payload = {
      type: "hemma/config/save",
      config: deepClone(this._draft),
      base_revision: this._editBaseRevision,
      changed_paths: changedPaths,
      note: String(note || ""),
    };
    if (opts && opts.force) payload.force = true;

    this._saving = true;
    this._lastError = null;
    this._notify("saving", { preview: false });

    try {
      const res = await this._callWS(payload);
      const savedConfig = (res && res.config) || this._draft;
      const savedRev = Number.isFinite(Number(res && res.revision))
        ? Number(res.revision)
        : this._revision + 1;

      this._committed = deepClone(savedConfig);
      this._revision = savedRev;
      this._remoteRevision = Math.max(this._remoteRevision, savedRev);

      if (opts && opts.keepEditing) {
        this._editBaseConfig = deepClone(savedConfig);
        this._editBaseRevision = savedRev;
        this._draft = deepClone(savedConfig);
        this._undoStack = [];
        this._redoStack = [];
      } else {
        this._editing = false;
        this._draft = null;
        this._editBaseConfig = null;
        this._editBaseRevision = 0;
        this._undoStack = [];
        this._redoStack = [];
      }

      this._saving = false;
      this._notify("saved", { preview: true });
      return {
        config: this._committed,
        revision: this._revision,
        merged: !!(res && res.merged),
      };
    } catch (err) {
      const storeErr = err && err.name === "HemmaStoreError" ? err : buildStoreError(err, "Failed to save configuration");
      if (storeErr.isConflict && storeErr.details && storeErr.details.current_config) {
        this._committed = deepClone(storeErr.details.current_config);
        if (Number.isFinite(Number(storeErr.details.current_revision))) {
          this._revision = Number(storeErr.details.current_revision);
          this._remoteRevision = this._revision;
        }
      }
      this._saving = false;
      this._lastError = storeErr;
      this._notify("save_error", { preview: false, error: storeErr });
      throw storeErr;
    }
  }

  /**
   * Deep-merge a partial patch into the authoritative backend config.
   */
  async savePatch(patch, note = "", opts = {}) {
    if (!patch || typeof patch !== "object") {
      throw buildStoreError({ code: "invalid_patch", message: "savePatch requires a patch object" });
    }
    const payload = {
      type: "hemma/config/patch",
      patch: deepClone(patch),
      base_revision: opts && opts.base_revision != null ? opts.base_revision : this._revision,
      note: String(note || ""),
    };
    if (opts && opts.force) payload.force = true;

    this._saving = true;
    this._lastError = null;
    try {
      const res = await this._callWS(payload);
      if (res && res.config) {
        this._handleRemoteUpdate(res.config, res.revision ?? res.config.revision, { force: true });
      }
      this._saving = false;
      return res;
    } catch (err) {
      const storeErr = err && err.name === "HemmaStoreError" ? err : buildStoreError(err, "Failed to patch configuration");
      this._saving = false;
      this._lastError = storeErr;
      this._notify("save_error", { preview: false, error: storeErr });
      throw storeErr;
    }
  }

  /**
   * Persist per-user preferences (does not require admin).
   */
  async setUserPref(prefs) {
    if (!prefs || typeof prefs !== "object") {
      throw buildStoreError({ code: "invalid_prefs", message: "setUserPref requires a prefs object" });
    }
    const res = await this._callWS({
      type: "hemma/config/set_user_pref",
      prefs: deepClone(prefs),
    });
    const uid = this._hass && this._hass.user && this._hass.user.id;
    if (uid && this._committed) {
      if (!this._committed.user_preferences || typeof this._committed.user_preferences !== "object") {
        this._committed.user_preferences = {};
      }
      this._committed.user_preferences[uid] = {
        ...(this._committed.user_preferences[uid] || {}),
        ...deepClone(prefs),
      };
      this._notify("user_pref", { preview: !this._editing });
    }
    return res;
  }

  async listHistory() {
    const res = await this._callWS({ type: "hemma/config/history/list" });
    return Array.isArray(res && res.items) ? res.items : [];
  }

  async getHistory(entryId) {
    const res = await this._callWS({ type: "hemma/config/history/get", entry_id: String(entryId) });
    return (res && res.item) || null;
  }

  async restoreHistory(entryId) {
    const res = await this._callWS({ type: "hemma/config/history/restore", entry_id: String(entryId) });
    if (res && res.config) {
      this._editing = false;
      this._draft = null;
      this._editBaseConfig = null;
      this._undoStack = [];
      this._redoStack = [];
      this._handleRemoteUpdate(res.config, res.revision ?? res.config.revision, { force: true });
    }
    return res;
  }

  async updateHistory(entryId, opts = {}) {
    const payload = { type: "hemma/config/history/update", entry_id: String(entryId) };
    if (opts.name !== undefined) payload.name = opts.name;
    if (opts.pinned !== undefined) payload.pinned = !!opts.pinned;
    if (opts.delete !== undefined) payload.delete = !!opts.delete;
    return this._callWS(payload);
  }

  async exportConfig() {
    const res = await this._callWS({ type: "hemma/config/export" });
    return (res && res.export) || res;
  }

  async importConfig(data, note = "") {
    const res = await this._callWS({
      type: "hemma/config/import",
      data,
      note: String(note || ""),
    });
    if (res && res.config) {
      this._editing = false;
      this._draft = null;
      this._editBaseConfig = null;
      this._undoStack = [];
      this._redoStack = [];
      this._handleRemoteUpdate(res.config, res.revision ?? res.config.revision, { force: true });
    }
    return res;
  }
}

/**
 * Compare two HA state objects to detect whether anything relevant to UI rendering changed.
 */
function hasStateObjectChanged(prevState, nextState) {
  if (prevState === nextState) return false;
  if (!prevState || !nextState) return true;
  if (prevState.state !== nextState.state) return true;
  if (prevState.last_changed !== nextState.last_changed) return true;
  if (prevState.last_updated !== nextState.last_updated) return true;

  const pa = prevState.attributes || {};
  const na = nextState.attributes || {};
  if (pa === na) return false;

  for (let i = 0; i < WATCHED_ATTRS.length; i++) {
    const k = WATCHED_ATTRS[i];
    if (!deepEqual(pa[k], na[k])) return true;
  }

  const pKeys = Object.keys(pa);
  const nKeys = Object.keys(na);
  if (pKeys.length !== nKeys.length) return true;
  for (let i = 0; i < nKeys.length; i++) {
    const k = nKeys[i];
    if (!deepEqual(pa[k], na[k])) return true;
  }
  return false;
}

/**
 * Tracks exact entity IDs referenced by currently rendered cards, badges,
 * cameras, and header so `hass` ticks perform O(changed) targeted DOM updates.
 */
export class EntityWatcher {
  constructor(initialEntities = []) {
    this._entities = new Set();
    this._bindings = new Map(); // entityId -> Set<targetKey>
    if (initialEntities) this.setEntities(initialEntities);
  }

  get entities() {
    return this._entities;
  }

  get size() {
    return this._entities.size;
  }

  clear() {
    this._entities.clear();
    this._bindings.clear();
  }

  has(entityId) {
    return this._entities.has(entityId);
  }

  add(entityId, targetKey = null) {
    if (typeof entityId !== "string" || !entityId.includes(".")) return;
    this._entities.add(entityId);
    if (targetKey != null) {
      let set = this._bindings.get(entityId);
      if (!set) {
        set = new Set();
        this._bindings.set(entityId, set);
      }
      set.add(targetKey);
    }
  }

  addMany(entityIds, targetKey = null) {
    if (!entityIds) return;
    for (const id of entityIds) {
      this.add(id, targetKey);
    }
  }

  setEntities(iterable) {
    this.clear();
    if (!iterable) return;
    for (const id of iterable) {
      this.add(id);
    }
  }

  /**
   * Return all registered target keys (e.g. "badge:lights", "card:abc", "header")
   * affected by the given Set of changed entity IDs.
   */
  getTargetsFor(changedIds) {
    const targets = new Set();
    if (!changedIds) return targets;
    for (const id of changedIds) {
      const set = this._bindings.get(id);
      if (set) {
        for (const t of set) targets.add(t);
      }
    }
    return targets;
  }

  /**
   * Populate watched entity IDs from a v3 config (header, badges, cameras,
   * sections, cards) for the currently active view/room.
   */
  collectFromConfig(config, hass = null, roomId = null) {
    this.clear();
    if (!config || typeof config !== "object") return this._entities;

    const states = (hass && hass.states) || {};
    const addWithMembers = (id, targetKey) => {
      if (typeof id !== "string" || !id.includes(".")) return;
      this.add(id, targetKey);
      const st = states[id];
      const members = st && st.attributes && Array.isArray(st.attributes.entity_id) ? st.attributes.entity_id : null;
      if (members) {
        for (const m of members) this.add(m, targetKey);
      }
    };

    // Global header
    const g = config.global || {};
    addWithMembers(g.weather_entity, "header");
    addWithMembers(g.weather_temp_sensor, "header");
    addWithMembers(g.time_entity, "header");
    addWithMembers(g.ai_entity, "header");

    // Badges (global + room)
    const collectBadgeCfg = (badgesObj) => {
      if (!badgesObj || typeof badgesObj !== "object") return;
      const bi = badgesObj.builtin || {};
      for (const [key, cfg] of Object.entries(bi)) {
        if (!cfg || cfg.enabled === false) continue;
        const t = `badge:${key}`;
        addWithMembers(cfg.group_entity, t);
        addWithMembers(cfg.humidity_sensor, t);
        addWithMembers(cfg.quality_sensor, t);
        addWithMembers(cfg.power_entity, t);
        addWithMembers(cfg.cost_today, t);
        addWithMembers(cfg.cost_month, t);
        addWithMembers(cfg.usage_today, t);
        addWithMembers(cfg.usage_month, t);
        addWithMembers(cfg.energy_entity, t);
        addWithMembers(cfg.alarm_entity, t);
        for (const listKey of ["entities", "players", "temp_sensors", "climate_entities", "locks", "cameras", "door_sensors", "alarms"]) {
          if (Array.isArray(cfg[listKey])) {
            for (const eid of cfg[listKey]) addWithMembers(eid, t);
          } else if (listKey === "door_sensors" && cfg[listKey] && typeof cfg[listKey] === "object") {
            for (const eid of Object.values(cfg[listKey])) addWithMembers(eid, t);
          }
        }
      }
      if (Array.isArray(badgesObj.custom)) {
        for (const cb of badgesObj.custom) {
          if (!cb || cb.enabled === false) continue;
          const t = `badge:custom:${cb.id || cb.entity}`;
          addWithMembers(cb.entity, t);
          addWithMembers(cb.time_entity, t);
        }
      }
    };
    collectBadgeCfg(config.badges);

    const room = roomId ? (config.rooms || []).find((r) => r && r.id === roomId) : null;
    if (room) {
      collectBadgeCfg(room.badges);
      addWithMembers(room.motion_entity, `room:${room.id}`);
      if (room.now_playing) {
        for (const eid of [...(Array.isArray(room.now_playing.players) ? room.now_playing.players : []), ...(Array.isArray(room.now_playing.entities) ? room.now_playing.entities : [])]) {
          addWithMembers(eid, "badge:media");
        }
      }
    }

    // Cameras
    const cams = config.cameras || {};
    if (cams.enabled !== false) {
      if (Array.isArray(cams.entities)) {
        for (const eid of cams.entities) addWithMembers(eid, `camera:${eid}`);
      }
      if (cams.preview_from && typeof cams.preview_from === "object") {
        for (const [camId, srcId] of Object.entries(cams.preview_from)) {
          addWithMembers(srcId, `camera:${camId}`);
        }
      }
      addWithMembers(cams.doorbell_sensor, "doorbell");
      addWithMembers(cams.doorbell_camera, "doorbell");
    }

    // Sections & cards
    const sections = room
      ? room.sections || []
      : (config.views && config.views.home && config.views.home.sections) || [];
    for (const sec of sections) {
      if (!sec || sec.visible === false) continue;
      for (const card of sec.cards || []) {
        if (!card || card.enabled === false) continue;
        const t = `card:${card.id || card.entity}`;
        addWithMembers(card.entity, t);
        const opts = card.options || {};
        addWithMembers(opts.preview_from, t);
        if (Array.isArray(opts.entities)) {
          for (const eid of opts.entities) addWithMembers(eid, t);
        }
      }
    }

    return this._entities;
  }

  /**
   * Compute ONLY the entity IDs whose state, last_changed, last_updated,
   * or attributes actually changed between `prevHass` and `nextHass`.
   * Always returns a `Set<string>`.
   */
  diffHass(prevHass, nextHass) {
    const changed = new Set();
    const prevStates = (prevHass && prevHass.states) || {};
    const nextStates = (nextHass && nextHass.states) || {};

    if (prevStates === nextStates) return changed;

    if (this._entities.size > 0) {
      for (const id of this._entities) {
        if (hasStateObjectChanged(prevStates[id], nextStates[id])) {
          changed.add(id);
        }
      }
      return changed;
    }

    // When no explicit entities are registered, diff all states present
    const seen = new Set([...Object.keys(prevStates), ...Object.keys(nextStates)]);
    for (const id of seen) {
      if (hasStateObjectChanged(prevStates[id], nextStates[id])) {
        changed.add(id);
      }
    }
    return changed;
  }
}
