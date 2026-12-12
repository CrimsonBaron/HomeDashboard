/**
 * Hemma Native Dashboard — Built-in & Custom Status Badges
 * Pure ES module (browser + Node.js v26 compatible, zero build dependencies).
 */

export const BUILTIN_BADGE_IDS = Object.freeze([
  "climate",
  "lights",
  "people",
  "media",
  "security",
  "energy",
  "covers",
]);

const COLOR_PRESETS = Object.freeze({
  teal: "var(--hemma-color-teal, #00C3D0)",
  cyan: "var(--hemma-color-cyan, #32ADE6)",
  blue: "var(--hemma-color-blue, #0A84FF)",
  indigo: "var(--hemma-color-indigo, #5E5CE6)",
  purple: "var(--hemma-color-purple, #BF5AF2)",
  pink: "var(--hemma-color-pink, #FF375F)",
  red: "var(--hemma-color-red, #FF453A)",
  danger: "var(--hemma-color-red, #FF453A)",
  orange: "var(--hemma-color-orange, #FF9230)",
  warning: "var(--hemma-color-orange, #FF9230)",
  amber: "var(--hemma-color-amber, #FFB340)",
  yellow: "var(--hemma-color-yellow, #FFCC00)",
  green: "var(--hemma-color-green, #30D158)",
  success: "var(--hemma-color-green, #30D158)",
  mint: "var(--hemma-color-mint, #63E6E2)",
  lime: "var(--hemma-color-lime, #A4E82E)",
  gray: "var(--hemma-color-gray, #8E8E93)",
  grey: "var(--hemma-color-gray, #8E8E93)",
  muted: "var(--hemma-color-gray, #8E8E93)",
  white: "#FFFFFF",
  accent: "var(--acc, var(--hemma-color-orange, #FF9230))",
});

const BINARY_DEVICE_CLASS_LABELS = Object.freeze({
  connectivity: ["Connected", "Disconnected"],
  door: ["Open", "Closed"],
  window: ["Open", "Closed"],
  garage_door: ["Open", "Closed"],
  opening: ["Open", "Closed"],
  lock: ["Unlocked", "Locked"],
  motion: ["Detected", "Clear"],
  occupancy: ["Occupied", "Clear"],
  presence: ["Home", "Away"],
  problem: ["Problem", "OK"],
  safety: ["Unsafe", "Safe"],
  tamper: ["Tampered", "Clear"],
  battery: ["Low", "Normal"],
  battery_charging: ["Charging", "Not Charging"],
  moisture: ["Wet", "Dry"],
  smoke: ["Detected", "Clear"],
  gas: ["Detected", "Clear"],
  carbon_monoxide: ["Detected", "Clear"],
  heat: ["Hot", "Normal"],
  cold: ["Cold", "Normal"],
  plug: ["Plugged In", "Unplugged"],
  power: ["On", "Off"],
  running: ["Running", "Idle"],
  update: ["Update", "Up to Date"],
  sound: ["Detected", "Clear"],
  vibration: ["Detected", "Clear"],
  light: ["Detected", "No Light"],
});

const SECURITY_ALERT_BINARY_CLASSES = new Set([
  "door",
  "window",
  "garage_door",
  "opening",
  "lock",
  "motion",
  "occupancy",
  "moisture",
  "smoke",
  "gas",
  "carbon_monoxide",
  "tamper",
  "safety",
  "problem",
]);

const DEFAULT_BUILTIN_ICONS = Object.freeze({
  climate: "thermometer",
  "climate-temp": "thermometer",
  "climate-humidity": "humidity",
  "climate-quality": "air-quality",
  lights: "light",
  people: "person",
  media: "media",
  security: "lock-fill",
  energy: "energy",
  covers: "blinds",
});

const FALLBACK_SVG_PATHS = Object.freeze({
  thermometer: '<path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  humidity: '<path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  "air-quality": '<path d="M4 8h11a2.5 2.5 0 1 0-2.5-2.5M3 12h15a2.5 2.5 0 1 1-2.5 2.5M4 16h8a2 2 0 1 1-2 2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  light: '<path d="M9 18h6M10 21h4M12 2a7 7 0 0 0-4 12.7V16a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-1.3A7 7 0 0 0 12 2z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  person: '<circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M4 20c0-3.5 3.6-6 8-6s8 2.5 8 6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
  media: '<path d="M9 18V5l12-2v13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><circle cx="6" cy="18" r="3" fill="none" stroke="currentColor" stroke-width="1.9"/><circle cx="18" cy="16" r="3" fill="none" stroke="currentColor" stroke-width="1.9"/>',
  "lock-fill": '<rect x="5" y="11" width="14" height="10" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M8 11V7a4 4 0 0 1 8 0v4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
  energy: '<path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  blinds: '<path d="M3 4h18M4 8h16M4 12h16M4 16h16M12 16v4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
  status: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M12 8v4l2.5 2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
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

function escUrl(val) {
  return escHtml(
    String(val == null ? "" : val).replace(/['"()\\]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase())
  );
}

function t(key, fallback, vars) {
  if (typeof globalThis !== "undefined" && typeof globalThis._hemmaT === "function") {
    return globalThis._hemmaT(key, fallback, vars);
  }
  return String(fallback).replace(/\{(\w+)\}/g, (m, p) => (vars && p in vars ? String(vars[p]) : m));
}

function resolveColor(color) {
  if (!color || typeof color !== "string") return null;
  const trimmed = color.trim();
  if (!trimmed || trimmed === "default" || trimmed === "none") return null;
  const lower = trimmed.toLowerCase();
  if (COLOR_PRESETS[lower]) return COLOR_PRESETS[lower];
  return trimmed;
}

function asArray(val) {
  if (Array.isArray(val)) return val.filter((v) => typeof v === "string" && v.trim().length > 0);
  if (typeof val === "string" && val.trim().length > 0) return [val.trim()];
  return [];
}

function domainOf(entityId) {
  return String(entityId || "").split(".")[0];
}

function isAvailableState(stateObj) {
  return !!(stateObj && stateObj.state !== "unavailable" && stateObj.state !== "unknown" && stateObj.state !== "");
}

function parseNumeric(val) {
  if (typeof val === "number") return Number.isFinite(val) ? val : NaN;
  if (typeof val !== "string") return NaN;
  const trimmed = val.trim();
  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) return NaN;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : NaN;
}

function friendlyName(stateObj, entityId) {
  const fn = stateObj && stateObj.attributes && stateObj.attributes.friendly_name;
  if (fn && String(fn).trim()) return String(fn).trim();
  const raw = String(entityId || "").split(".").slice(1).join(".");
  return raw.replace(/_/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
}

/**
 * Expand a group entity (or nested light/cover/etc. groups) into leaf entity IDs.
 */
function expandGroupEntities(entityIds, states, maxDepth = 3) {
  const out = [];
  const seen = new Set();

  function visit(id, depth) {
    if (!id || typeof id !== "string" || seen.has(id)) return;
    seen.add(id);
    const st = states[id];
    const members = st && st.attributes && Array.isArray(st.attributes.entity_id) ? st.attributes.entity_id : null;
    if (members && members.length > 0 && depth < maxDepth) {
      for (const m of members) visit(m, depth + 1);
    } else {
      out.push(id);
    }
  }

  for (const id of entityIds) visit(id, 0);
  return out;
}

function collectRoomCardEntities(room, domains) {
  if (!room) return [];
  const set = new Set();
  const domainSet = new Set(domains);
  for (const sec of room.sections || []) {
    if (!sec || sec.visible === false) continue;
    for (const card of sec.cards || []) {
      if (!card || card.enabled === false) continue;
      if (card.entity && domainSet.has(domainOf(card.entity))) {
        set.add(card.entity);
      }
      if (card.options && Array.isArray(card.options.entities)) {
        for (const eid of card.options.entities) {
          if (domainSet.has(domainOf(eid))) set.add(eid);
        }
      }
    }
  }
  return [...set];
}

function findRoom(config, roomId) {
  if (!roomId || !config || !Array.isArray(config.rooms)) return null;
  return config.rooms.find((r) => r && r.id === roomId) || null;
}

/**
 * Resolve built-in badge display order for home or a specific room.
 */
export function resolveBadgeOrder(config, roomId = null) {
  const room = findRoom(config, roomId);
  const roomOrder = room && room.badges && Array.isArray(room.badges.order) && room.badges.order.length > 0
    ? room.badges.order
    : null;
  const globalOrder = config && config.badges && Array.isArray(config.badges.order) && config.badges.order.length > 0
    ? config.badges.order
    : null;
  const source = roomOrder || globalOrder || BUILTIN_BADGE_IDS;
  const result = [];
  const seen = new Set();
  for (const id of source) {
    if (BUILTIN_BADGE_IDS.includes(id) && !seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  for (const id of BUILTIN_BADGE_IDS) {
    if (!seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  return result;
}

function getEffectiveBuiltinCfg(config, room, key) {
  const globalCfg = (config && config.badges && config.badges.builtin && config.badges.builtin[key]) || {};
  if (!room) return globalCfg;
  const roomBuiltin = (room.badges && room.badges.builtin) || null;
  const roomCfg = roomBuiltin && roomBuiltin[key] ? roomBuiltin[key] : null;
  if (!roomCfg) {
    // Inherit enabled flag from global, but do NOT inherit global entity lists into a room
    return {
      enabled: globalCfg.enabled,
      temp_unit: globalCfg.temp_unit,
      inline: globalCfg.inline,
      thresholds: globalCfg.thresholds,
      normal: globalCfg.normal,
      heavy: globalCfg.heavy,
      extreme: globalCfg.extreme,
    };
  }
  return {
    temp_unit: globalCfg.temp_unit,
    thresholds: globalCfg.thresholds,
    ...roomCfg,
    enabled: roomCfg.enabled !== undefined ? roomCfg.enabled : globalCfg.enabled,
  };
}

function normalizeTempUnit(unit, hass) {
  const raw = String(unit || (hass && hass.config && hass.config.unit_system && hass.config.unit_system.temperature) || "C")
    .replace(/°/g, "")
    .trim()
    .toUpperCase();
  return raw === "F" ? "F" : "C";
}

function convertTemp(value, fromUnit, toUnit) {
  if (!fromUnit || !toUnit) return value;
  const f = String(fromUnit).replace(/°/g, "").trim().toUpperCase();
  const to = String(toUnit).replace(/°/g, "").trim().toUpperCase();
  if (f === to) return value;
  if (f === "F" && to === "C") return ((value - 32) * 5) / 9;
  if (f === "C" && to === "F") return (value * 9) / 5 + 32;
  return value;
}

function evaluateClimateBadge(cfg, states, hass, room) {
  const unit = normalizeTempUnit(cfg.temp_unit, hass);
  const unitLabel = `°${unit}`;

  let tempSensors = asArray(cfg.temp_sensors);
  let climateEntities = asArray(cfg.climate_entities);
  if (cfg.temp_sensor) tempSensors = [...new Set([...tempSensors, cfg.temp_sensor])];
  if (cfg.entities) {
    for (const id of asArray(cfg.entities)) {
      if (domainOf(id) === "climate") climateEntities.push(id);
      else tempSensors.push(id);
    }
  }
  if (room && tempSensors.length === 0 && climateEntities.length === 0) {
    climateEntities = collectRoomCardEntities(room, ["climate"]);
    tempSensors = collectRoomCardEntities(room, ["sensor"]).filter((id) => {
      const s = states[id];
      return s && s.attributes && s.attributes.device_class === "temperature";
    });
  }

  const temps = [];
  const tracked = [];

  for (const id of tempSensors) {
    tracked.push(id);
    const st = states[id];
    if (!isAvailableState(st)) continue;
    const n = parseNumeric(st.state);
    if (Number.isFinite(n)) {
      const srcUnit = st.attributes && st.attributes.unit_of_measurement;
      temps.push(convertTemp(n, srcUnit, unit));
    }
  }

  let activeHvac = null;
  for (const id of climateEntities) {
    tracked.push(id);
    const st = states[id];
    if (!isAvailableState(st)) continue;
    const curT = parseNumeric(st.attributes && st.attributes.current_temperature);
    if (Number.isFinite(curT) && tempSensors.length === 0) {
      const srcUnit = (hass && hass.config && hass.config.unit_system && hass.config.unit_system.temperature) || unit;
      temps.push(convertTemp(curT, srcUnit, unit));
    }
    const action = String((st.attributes && st.attributes.hvac_action) || "").toLowerCase();
    const state = String(st.state || "").toLowerCase();
    if (action === "heating" || (!action && state === "heat")) {
      activeHvac = "heating";
    } else if (action === "cooling" || (!action && state === "cool")) {
      if (activeHvac !== "heating") activeHvac = "cooling";
    } else if (["drying", "fan"].includes(action) || ["heat_cool", "auto", "dry"].includes(state)) {
      if (!activeHvac) activeHvac = action || state;
    }
  }

  const humId = typeof cfg.humidity_sensor === "string" && cfg.humidity_sensor ? cfg.humidity_sensor : null;
  const qualId = typeof cfg.quality_sensor === "string" && cfg.quality_sensor ? cfg.quality_sensor : null;
  if (humId) tracked.push(humId);
  if (qualId) tracked.push(qualId);

  const humState = humId ? states[humId] : null;
  const humVal = isAvailableState(humState) ? parseNumeric(humState.state) : NaN;
  const qualState = qualId ? states[qualId] : null;
  const qualAvail = isAvailableState(qualState);

  const avgTemp = temps.length > 0 ? temps.reduce((a, b) => a + b, 0) / temps.length : NaN;
  const tempDisplay = Number.isFinite(avgTemp) ? `${Math.round(avgTemp * 10) / 10}${unitLabel}` : "—";

  const hvacColor =
    activeHvac === "heating"
      ? COLOR_PRESETS.orange
      : activeHvac === "cooling"
        ? COLOR_PRESETS.blue
        : activeHvac
          ? COLOR_PRESETS.teal
          : null;

  const hvacText =
    activeHvac === "heating"
      ? t("climate.heating", "Heating")
      : activeHvac === "cooling"
        ? t("climate.cooling", "Cooling")
        : activeHvac
          ? activeHvac.charAt(0).toUpperCase() + activeHvac.slice(1)
          : "";

  const defaultTap = cfg.tap_action || { action: "navigate", navigation_path: "climate" };

  if (cfg.inline === true) {
    const out = [];
    out.push({
      id: "builtin:climate-temp",
      kind: "builtin",
      key: "climate",
      subkey: "temp",
      title: t("badge.temperature", "Temperature"),
      value: tempDisplay,
      sub: hvacText,
      icon: cfg.icon || DEFAULT_BUILTIN_ICONS["climate-temp"],
      color: hvacColor,
      active: !!activeHvac,
      alert: false,
      unavailable: !Number.isFinite(avgTemp) && tracked.length > 0,
      entities: [...new Set([...tempSensors, ...climateEntities])],
      tap_action: defaultTap,
      entity: tempSensors[0] || climateEntities[0] || null,
    });

    if (humId && Number.isFinite(humVal)) {
      out.push({
        id: "builtin:climate-humidity",
        kind: "builtin",
        key: "climate",
        subkey: "humidity",
        title: t("badge.humidity", "Humidity"),
        value: `${Math.round(humVal)}%`,
        sub: "",
        icon: DEFAULT_BUILTIN_ICONS["climate-humidity"],
        color: humVal > 65 ? COLOR_PRESETS.blue : null,
        active: humVal > 65,
        alert: false,
        unavailable: false,
        entities: [humId],
        tap_action: { action: "more-info", entity: humId },
        entity: humId,
      });
    }

    if (qualId && qualAvail) {
      const qNum = parseNumeric(qualState.state);
      const qUnit = (qualState.attributes && qualState.attributes.unit_of_measurement) || "";
      const qVal = Number.isFinite(qNum)
        ? `${Math.round(qNum)}${qUnit ? " " + qUnit : ""}`
        : String(qualState.state);
      const qAlert = Number.isFinite(qNum) && qNum > 100;
      out.push({
        id: "builtin:climate-quality",
        kind: "builtin",
        key: "climate",
        subkey: "quality",
        title: t("badge.air_quality", "Air Quality"),
        value: qVal,
        sub: "",
        icon: DEFAULT_BUILTIN_ICONS["climate-quality"],
        color: qAlert ? COLOR_PRESETS.orange : null,
        active: qAlert,
        alert: qAlert,
        unavailable: false,
        entities: [qualId],
        tap_action: { action: "more-info", entity: qualId },
        entity: qualId,
      });
    }

    return out;
  }

  const subParts = [];
  if (hvacText) subParts.push(hvacText);
  if (Number.isFinite(humVal)) subParts.push(`${Math.round(humVal)}%`);
  if (qualAvail && !Number.isFinite(humVal)) {
    const qUnit = (qualState.attributes && qualState.attributes.unit_of_measurement) || "";
    subParts.push(`${qualState.state}${qUnit ? " " + qUnit : ""}`);
  }

  return [
    {
      id: "builtin:climate",
      kind: "builtin",
      key: "climate",
      title: cfg.name || t("filter.climate", "Climate"),
      value: tempDisplay,
      sub: subParts.join(" · "),
      icon: cfg.icon || DEFAULT_BUILTIN_ICONS.climate,
      color: hvacColor,
      active: !!activeHvac,
      alert: false,
      unavailable: !Number.isFinite(avgTemp) && tracked.length > 0,
      entities: [...new Set(tracked)],
      tap_action: defaultTap,
      entity: climateEntities[0] || tempSensors[0] || null,
    },
  ];
}

function evaluateLightsBadge(cfg, states, room) {
  const rawIds = [];
  if (typeof cfg.group_entity === "string" && cfg.group_entity.trim()) {
    rawIds.push(cfg.group_entity.trim());
  }
  for (const id of asArray(cfg.entities)) {
    rawIds.push(id);
  }
  // Support any legacy numbered keys if present without limiting to 3
  for (let i = 1; i <= 20; i++) {
    const k = `light_entity_${i}`;
    if (typeof cfg[k] === "string" && cfg[k].trim()) rawIds.push(cfg[k].trim());
  }

  let candidateIds = expandGroupEntities(rawIds, states);
  if (candidateIds.length === 0 && room) {
    candidateIds = expandGroupEntities(collectRoomCardEntities(room, ["light"]), states);
  }
  if (candidateIds.length === 0 && !room) {
    // Only fall back to all lights if nothing was explicitly configured
    candidateIds = Object.keys(states).filter((id) => id.startsWith("light."));
  }

  const uniqueIds = [...new Set(candidateIds)];
  const available = uniqueIds.filter((id) => isAvailableState(states[id]));
  const onCount = available.filter((id) => states[id].state === "on").length;
  const total = available.length;

  let value;
  if (onCount === 0) {
    value = t("lights.all_off", "All Off");
  } else if (total > 0 && onCount === total) {
    value = t("lights.all_on", "All On");
  } else {
    value = t("lights.n_on", "{n} On", { n: onCount });
  }

  const active = onCount > 0;
  const tracked = [...new Set([...rawIds, ...uniqueIds])];

  return [
    {
      id: "builtin:lights",
      kind: "builtin",
      key: "lights",
      title: cfg.name || t("filter.lights", "Lights"),
      value,
      sub: "",
      icon: cfg.icon || DEFAULT_BUILTIN_ICONS.lights,
      // Explicitly clear active yellow color when All Off
      color: active ? COLOR_PRESETS.yellow : null,
      active,
      alert: false,
      unavailable: uniqueIds.length > 0 && total === 0,
      entities: tracked,
      count: onCount,
      total,
      tap_action: cfg.tap_action || { action: "navigate", navigation_path: "lights" },
      entity: cfg.group_entity || uniqueIds[0] || null,
    },
  ];
}

function evaluatePeopleBadge(cfg, states) {
  let ids = asArray(cfg.entities);
  if (ids.length === 0) {
    ids = Object.keys(states).filter((id) => id.startsWith("person."));
  }
  const uniqueIds = [...new Set(ids)];
  const existing = uniqueIds.filter((id) => states[id] != null);

  const homePeople = [];
  for (const id of existing) {
    const st = states[id];
    const sVal = String(st.state || "").toLowerCase();
    const isHome = domainOf(id) === "binary_sensor" ? sVal === "on" : sVal === "home";
    if (isHome) {
      const name = friendlyName(st, id).split(/\s+/)[0];
      homePeople.push({ id, name });
    }
  }

  let value;
  let sub = "";
  if (homePeople.length === 0) {
    value = t("people.away", "Away");
  } else if (homePeople.length === 1) {
    value = t("people.name_home", "{name} Home", { name: homePeople[0].name });
  } else {
    value = t("people.n_home", "{n} Home", { n: homePeople.length });
    sub = homePeople.slice(0, 3).map((p) => p.name).join(", ");
  }

  const active = homePeople.length > 0;
  return [
    {
      id: "builtin:people",
      kind: "builtin",
      key: "people",
      title: cfg.name || t("filter.presence", "People"),
      value,
      sub,
      icon: cfg.icon || DEFAULT_BUILTIN_ICONS.people,
      color: active ? COLOR_PRESETS.green : null,
      active,
      alert: false,
      unavailable: uniqueIds.length > 0 && existing.length === 0,
      entities: uniqueIds,
      count: homePeople.length,
      total: existing.length,
      tap_action: cfg.tap_action || (uniqueIds.length === 1 ? { action: "more-info", entity: uniqueIds[0] } : { action: "navigate", navigation_path: "people" }),
      entity: uniqueIds[0] || null,
    },
  ];
}

function evaluateMediaBadge(cfg, states, room) {
  let ids = [...asArray(cfg.players), ...asArray(cfg.entities)];
  if (room) {
    // Room view MUST stay strictly room-scoped — never overwritten by global home NP
    if (ids.length === 0 && room.now_playing) {
      ids = [
        ...asArray(room.now_playing.players),
        ...asArray(room.now_playing.entities || room.now_playing.entity),
      ];
    }
    if (ids.length === 0) {
      ids = collectRoomCardEntities(room, ["media_player"]);
    }
  } else if (ids.length === 0) {
    ids = Object.keys(states).filter((id) => id.startsWith("media_player."));
  }

  const uniqueIds = [...new Set(ids)];
  const playing = uniqueIds.filter((id) => states[id] && states[id].state === "playing");
  const playingCount = playing.length;

  let value;
  let sub = "";
  if (playingCount === 0) {
    value = t("media.none_playing", "None Playing");
  } else {
    value = t("media.n_playing", "{n} Playing", { n: playingCount });
    if (playingCount === 1) {
      const attrs = (states[playing[0]] && states[playing[0]].attributes) || {};
      sub = attrs.media_title || friendlyName(states[playing[0]], playing[0]);
    }
  }

  const active = playingCount > 0;
  return [
    {
      id: "builtin:media",
      kind: "builtin",
      key: "media",
      title: cfg.name || t("filter.media", "Media"),
      value,
      sub,
      icon: cfg.icon || DEFAULT_BUILTIN_ICONS.media,
      color: active ? COLOR_PRESETS.teal : null,
      active,
      alert: false,
      unavailable: false,
      entities: uniqueIds,
      count: playingCount,
      tap_action: cfg.tap_action || { action: "navigate", navigation_path: "media" },
      entity: playing[0] || uniqueIds[0] || null,
    },
  ];
}

function evaluateSecurityBadge(cfg, states, room) {
  const doorSensors =
    cfg.door_sensors && typeof cfg.door_sensors === "object" && !Array.isArray(cfg.door_sensors)
      ? asArray(Object.values(cfg.door_sensors))
      : asArray(cfg.door_sensors);
  const configuredIds = [
    ...asArray(cfg.locks),
    ...asArray(cfg.entities),
    ...asArray(cfg.cameras),
    ...doorSensors,
    ...asArray(cfg.alarms),
    ...(typeof cfg.alarm_entity === "string" && cfg.alarm_entity.trim() ? [cfg.alarm_entity.trim()] : []),
  ];

  // Do NOT blindly scan all HA entities when configured (or globally unconfigured).
  let ids = expandGroupEntities(configuredIds, states);
  if (ids.length === 0 && room) {
    ids = collectRoomCardEntities(room, ["lock", "alarm_control_panel", "camera", "cover", "binary_sensor"]).filter(
      (id) => {
        if (domainOf(id) !== "binary_sensor") return true;
        const dc = states[id] && states[id].attributes && states[id].attributes.device_class;
        return SECURITY_ALERT_BINARY_CLASSES.has(dc);
      }
    );
  }

  const uniqueIds = [...new Set(ids)];
  const alerts = [];
  let armedCount = 0;

  for (const id of uniqueIds) {
    const st = states[id];
    if (!isAvailableState(st)) continue;
    const dom = domainOf(id);
    const val = String(st.state || "").toLowerCase();
    const dc = String((st.attributes && st.attributes.device_class) || "").toLowerCase();
    const nm = friendlyName(st, id);

    if (dom === "lock") {
      if (val === "unlocked" || val === "jammed" || val === "open") {
        alerts.push({ id, label: `${nm} ${val === "jammed" ? "Jammed" : "Unlocked"}` });
      }
    } else if (dom === "alarm_control_panel") {
      if (val === "triggered" || val === "pending") {
        alerts.push({ id, label: `${nm} ${val === "triggered" ? "Triggered" : "Pending"}` });
      } else if (val.startsWith("armed_")) {
        armedCount++;
      }
    } else if (dom === "cover") {
      if (val === "open" || val === "opening") {
        alerts.push({ id, label: `${nm} Open` });
      }
    } else if (dom === "binary_sensor") {
      if (val === "on" && (!dc || SECURITY_ALERT_BINARY_CLASSES.has(dc))) {
        const pair = BINARY_DEVICE_CLASS_LABELS[dc] || ["Alert", "Clear"];
        alerts.push({ id, label: `${nm} ${pair[0]}` });
      }
    } else if (dom === "camera") {
      // Cameras are tracked as security devices; recording isn't an intrusion alert unless flagged
    }
  }

  const alertCount = alerts.length;
  const hasAlert = alertCount > 0;
  let value;
  let sub = "";
  if (hasAlert) {
    value = alertCount === 1
      ? t("security.1_alert", "1 Alert")
      : t("security.n_alerts", "{n} Alerts", { n: alertCount });
    sub = alerts[0].label;
  } else if (armedCount > 0) {
    value = t("security.armed", "Armed");
  } else {
    value = t("security.all_secure", "All Secure");
  }

  return [
    {
      id: "builtin:security",
      kind: "builtin",
      key: "security",
      title: cfg.name || t("filter.security", "Security"),
      value,
      sub,
      icon: cfg.icon || DEFAULT_BUILTIN_ICONS.security,
      color: hasAlert ? COLOR_PRESETS.red : armedCount > 0 ? COLOR_PRESETS.green : null,
      active: hasAlert || armedCount > 0,
      alert: hasAlert,
      unavailable: false,
      entities: uniqueIds,
      alertCount,
      tap_action: cfg.tap_action || { action: "navigate", navigation_path: "security" },
      entity: (alerts[0] && alerts[0].id) || uniqueIds[0] || null,
    },
  ];
}

function formatPowerWatts(watts) {
  const abs = Math.abs(watts);
  if (abs >= 1000) {
    const kw = watts / 1000;
    const formatted = Math.abs(kw) >= 10 ? kw.toFixed(1) : kw.toFixed(2).replace(/\.?0+$/, "");
    return `${formatted} kW`;
  }
  return `${Math.round(watts)} W`;
}

function evaluateEnergyBadge(cfg, states) {
  const powerId = typeof cfg.power_entity === "string" && cfg.power_entity.trim() ? cfg.power_entity.trim() : null;
  const costId = typeof cfg.cost_today === "string" && cfg.cost_today.trim() ? cfg.cost_today.trim() : null;
  const energyRaw =
    (typeof cfg.energy_entity === "string" && cfg.energy_entity.trim()) ||
    (typeof cfg.usage_today === "string" && cfg.usage_today.trim()) ||
    "";
  const energyId = energyRaw || null;

  const tracked = [powerId, costId, energyId].filter(Boolean);

  const th = (cfg.thresholds && typeof cfg.thresholds === "object" ? cfg.thresholds : null) || {};
  const normalT = Number.isFinite(Number(th.normal ?? cfg.normal)) ? Number(th.normal ?? cfg.normal) : 1500;
  const heavyT = Number.isFinite(Number(th.heavy ?? cfg.heavy)) ? Number(th.heavy ?? cfg.heavy) : 3000;
  const extremeT = Number.isFinite(Number(th.extreme ?? cfg.extreme)) ? Number(th.extreme ?? cfg.extreme) : 5000;

  const powerSt = powerId ? states[powerId] : null;
  if (isAvailableState(powerSt)) {
    const rawNum = parseNumeric(powerSt.state);
    if (Number.isFinite(rawNum)) {
      const unit = String((powerSt.attributes && powerSt.attributes.unit_of_measurement) || "W").trim();
      const watts = unit.toLowerCase() === "kw" ? rawNum * 1000 : rawNum;

      let color = COLOR_PRESETS.green;
      let alert = false;
      if (watts >= extremeT) {
        color = COLOR_PRESETS.red;
        alert = true;
      } else if (watts >= heavyT) {
        color = COLOR_PRESETS.orange;
      } else if (watts >= normalT) {
        color = COLOR_PRESETS.yellow;
      }

      let sub = "";
      const costSt = costId ? states[costId] : null;
      if (isAvailableState(costSt)) {
        const cUnit = (costSt.attributes && costSt.attributes.unit_of_measurement) || "";
        const cNum = parseNumeric(costSt.state);
        const cText = Number.isFinite(cNum) ? cNum.toFixed(2) : costSt.state;
        sub = cUnit === "$" || cUnit === "€" || cUnit === "£" ? `${cUnit}${cText}` : `${cText}${cUnit ? " " + cUnit : ""}`;
      }

      return [
        {
          id: "builtin:energy",
          kind: "builtin",
          key: "energy",
          title: cfg.name || t("filter.energy", "Energy"),
          value: formatPowerWatts(watts),
          sub,
          icon: cfg.icon || DEFAULT_BUILTIN_ICONS.energy,
          color,
          active: watts > 0,
          alert,
          unavailable: false,
          entities: tracked,
          tap_action: cfg.tap_action || { action: "navigate", navigation_path: "energy" },
          entity: powerId,
        },
      ];
    }
  }

  // Cost fallback
  const costSt = costId ? states[costId] : null;
  if (isAvailableState(costSt)) {
    const cUnit = (costSt.attributes && costSt.attributes.unit_of_measurement) || "";
    const cNum = parseNumeric(costSt.state);
    const cText = Number.isFinite(cNum) ? cNum.toFixed(2) : String(costSt.state);
    const formatted =
      cUnit === "$" || cUnit === "€" || cUnit === "£"
        ? `${cUnit}${cText}`
        : `${cText}${cUnit ? " " + cUnit : ""}`;
    return [
      {
        id: "builtin:energy",
        kind: "builtin",
        key: "energy",
        title: cfg.name || t("filter.energy", "Energy"),
        value: formatted,
        sub: t("energy.today", "Today"),
        icon: cfg.icon || DEFAULT_BUILTIN_ICONS.energy,
        color: COLOR_PRESETS.teal,
        active: true,
        alert: false,
        unavailable: false,
        entities: tracked,
        tap_action: cfg.tap_action || { action: "navigate", navigation_path: "energy" },
        entity: costId,
      },
    ];
  }

  // Energy kWh fallback
  const enSt = energyId ? states[energyId] : null;
  if (isAvailableState(enSt)) {
    const eUnit = (enSt.attributes && enSt.attributes.unit_of_measurement) || "kWh";
    const eNum = parseNumeric(enSt.state);
    const formatted = Number.isFinite(eNum) ? `${eNum.toFixed(1)} ${eUnit}` : `${enSt.state} ${eUnit}`;
    return [
      {
        id: "builtin:energy",
        kind: "builtin",
        key: "energy",
        title: cfg.name || t("filter.energy", "Energy"),
        value: formatted,
        sub: "",
        icon: cfg.icon || DEFAULT_BUILTIN_ICONS.energy,
        color: COLOR_PRESETS.teal,
        active: true,
        alert: false,
        unavailable: false,
        entities: tracked,
        tap_action: cfg.tap_action || { action: "navigate", navigation_path: "energy" },
        entity: energyId,
      },
    ];
  }

  return [
    {
      id: "builtin:energy",
      kind: "builtin",
      key: "energy",
      title: cfg.name || t("filter.energy", "Energy"),
      value: "—",
      sub: "",
      icon: cfg.icon || DEFAULT_BUILTIN_ICONS.energy,
      color: null,
      active: false,
      alert: false,
      unavailable: tracked.length > 0,
      entities: tracked,
      tap_action: cfg.tap_action || { action: "navigate", navigation_path: "energy" },
      entity: tracked[0] || null,
    },
  ];
}

function evaluateCoversBadge(cfg, states, room) {
  const rawIds = asArray(cfg.entities);
  let ids = expandGroupEntities(rawIds, states);
  if (ids.length === 0 && room) {
    ids = expandGroupEntities(collectRoomCardEntities(room, ["cover"]), states);
  }
  if (ids.length === 0 && !room) {
    ids = Object.keys(states).filter((id) => id.startsWith("cover."));
  }

  const uniqueIds = [...new Set(ids)];
  const available = uniqueIds.filter((id) => isAvailableState(states[id]));
  const openCovers = available.filter((id) => {
    const s = String(states[id].state || "").toLowerCase();
    return s === "open" || s === "opening";
  });
  const openCount = openCovers.length;
  const active = openCount > 0;

  return [
    {
      id: "builtin:covers",
      kind: "builtin",
      key: "covers",
      title: cfg.name || t("filter.covers", "Covers"),
      value: active ? t("covers.n_open", "{n} Open", { n: openCount }) : t("covers.all_closed", "All Closed"),
      sub: "",
      icon: cfg.icon || DEFAULT_BUILTIN_ICONS.covers,
      color: active ? COLOR_PRESETS.teal : null,
      active,
      alert: false,
      unavailable: uniqueIds.length > 0 && available.length === 0,
      entities: [...new Set([...rawIds, ...uniqueIds])],
      count: openCount,
      total: available.length,
      tap_action: cfg.tap_action || { action: "navigate", navigation_path: "covers" },
      entity: openCovers[0] || uniqueIds[0] || null,
    },
  ];
}

/**
 * Evaluate all enabled built-in badges for home or a specific room.
 * Strictly honors `enabled === false` (disabled badges are immediately excluded).
 */
export function evaluateBuiltinBadges(config, hass, roomId = null) {
  const states = (hass && hass.states) || {};
  const room = findRoom(config, roomId);
  const order = resolveBadgeOrder(config, roomId);
  const out = [];

  for (const key of order) {
    const cfg = getEffectiveBuiltinCfg(config, room, key);
    if (cfg.enabled === false) continue;

    let produced = [];
    switch (key) {
      case "climate":
        produced = evaluateClimateBadge(cfg, states, hass, room);
        break;
      case "lights":
        produced = evaluateLightsBadge(cfg, states, room);
        break;
      case "people":
        produced = evaluatePeopleBadge(cfg, states);
        break;
      case "media":
        produced = evaluateMediaBadge(cfg, states, room);
        break;
      case "security":
        produced = evaluateSecurityBadge(cfg, states, room);
        break;
      case "energy":
        produced = evaluateEnergyBadge(cfg, states);
        break;
      case "covers":
        produced = evaluateCoversBadge(cfg, states, room);
        break;
      default:
        break;
    }
    for (const b of produced) out.push(b);
  }

  return out;
}

/**
 * Evaluate conditional visibility for a custom status badge.
 */
export function checkBadgeCondition(badge, stateObj) {
  if (!badge || badge.enabled === false) return false;

  const rawState = stateObj ? String(stateObj.state) : "";
  const stateOverride =
    badge.states && typeof badge.states === "object"
      ? badge.states[rawState] || badge.states[rawState.toLowerCase()]
      : null;

  if (stateOverride && stateOverride.show === false) return false;

  const visObj = badge.visibility && typeof badge.visibility === "object" ? badge.visibility : null;
  const vis = String((visObj ? visObj.mode : badge.visibility) || badge.condition || "always").toLowerCase();
  const targetVal = (visObj ? visObj.value : undefined) ?? badge.visibility_value ?? badge.condition_value ?? badge.state_value;

  if (vis === "never") return false;
  if (vis === "always" || !vis) return true;

  if (vis === "when_available") {
    return isAvailableState(stateObj);
  }

  if (vis === "when_on" || vis === "when_active") {
    if (!isAvailableState(stateObj)) return false;
    return ["on", "open", "opening", "playing", "heating", "cooling", "home", "active", "true"].includes(rawState.toLowerCase());
  }

  if (vis === "when_off") {
    if (!isAvailableState(stateObj)) return false;
    return ["off", "closed", "idle", "standby", "away", "false"].includes(rawState.toLowerCase());
  }

  if (vis === "when_state" || vis === "equals") {
    if (!stateObj) return false;
    const targets = Array.isArray(targetVal)
      ? targetVal.map((v) => String(v).trim().toLowerCase())
      : String(targetVal ?? "").split(",").map((v) => v.trim().toLowerCase()).filter(Boolean);
    return targets.includes(rawState.toLowerCase());
  }

  if (vis === "when_not_state" || vis === "not_equals") {
    if (!stateObj) return false;
    const targets = Array.isArray(targetVal)
      ? targetVal.map((v) => String(v).trim().toLowerCase())
      : String(targetVal ?? "").split(",").map((v) => v.trim().toLowerCase()).filter(Boolean);
    return !targets.includes(rawState.toLowerCase());
  }

  if (vis === "when_above" || vis === "above") {
    if (!isAvailableState(stateObj)) return false;
    const num = parseNumeric(stateObj.state);
    const thresh = Number(targetVal);
    return Number.isFinite(num) && Number.isFinite(thresh) && num > thresh;
  }

  if (vis === "when_below" || vis === "below") {
    if (!isAvailableState(stateObj)) return false;
    const num = parseNumeric(stateObj.state);
    const thresh = Number(targetVal);
    return Number.isFinite(num) && Number.isFinite(thresh) && num < thresh;
  }

  return true;
}

function formatTimeEntity(stateObj, nowMs = Date.now()) {
  if (!isAvailableState(stateObj)) return "";
  const raw = String(stateObj.state).trim();
  // Try ISO timestamp countdown
  if (raw.includes("T") || raw.includes("-") || raw.endsWith("Z")) {
    const ts = Date.parse(raw);
    if (Number.isFinite(ts)) {
      const diffSec = Math.round((ts - nowMs) / 1000);
      if (diffSec <= 0) return t("time.done", "Done");
      const hrs = Math.floor(diffSec / 3600);
      const mins = Math.ceil((diffSec % 3600) / 60);
      if (hrs > 0) return `${hrs}h ${mins}m`;
      return `${mins}m`;
    }
  }
  const unit = (stateObj.attributes && stateObj.attributes.unit_of_measurement) || "";
  const n = parseNumeric(raw);
  if (Number.isFinite(n)) {
    if (unit === "s" || unit === "sec" || unit === "seconds") {
      if (n >= 3600) return `${Math.floor(n / 3600)}h ${Math.round((n % 3600) / 60)}m`;
      if (n >= 60) return `${Math.round(n / 60)}m`;
      return `${Math.round(n)}s`;
    }
    if (unit === "min" || unit === "m" || unit === "minutes") {
      if (n >= 60) return `${Math.floor(n / 60)}h ${Math.round(n % 60)}m`;
      return `${Math.round(n)}m`;
    }
    return unit ? `${raw} ${unit}` : raw;
  }
  return raw;
}

/**
 * Format a custom status badge's value, color, icon, and availability metadata.
 */
export function formatCustomBadgeValue(badge, stateObj, hass = null) {
  const attrs = (stateObj && stateObj.attributes) || {};
  const rawState = stateObj ? String(stateObj.state) : "unavailable";
  const lowerState = rawState.toLowerCase();

  // Handle unavailable / unknown cleanly
  if (!stateObj || lowerState === "unavailable" || lowerState === "unknown") {
    const unavailableLabel =
      lowerState === "unknown"
        ? t("state.unknown", "Unknown")
        : t("state.unavailable", "Unavailable");
    return {
      value: unavailableLabel,
      color: COLOR_PRESETS.muted,
      icon: badge.icon || "status",
      active: false,
      unavailable: true,
    };
  }

  // Per-state override
  const stateOverride =
    badge.states && typeof badge.states === "object"
      ? badge.states[rawState] || badge.states[lowerState] || null
      : null;

  const overrideColor = stateOverride && stateOverride.color ? resolveColor(stateOverride.color) : null;
  const baseColor = resolveColor(badge.color);
  const resolvedIcon = (stateOverride && stateOverride.icon) || badge.icon || attrs.icon || "status";

  if (stateOverride && typeof stateOverride.label === "string" && stateOverride.label.length > 0) {
    return {
      value: stateOverride.label,
      color: overrideColor || baseColor,
      icon: resolvedIcon,
      active: !!(overrideColor || baseColor || lowerState === "on"),
      unavailable: false,
    };
  }

  const dom = domainOf(badge.entity || (stateObj && stateObj.entity_id));
  const dc = String(attrs.device_class || "").toLowerCase();

  // Binary sensor localization by device_class
  if (dom === "binary_sensor" || ((lowerState === "on" || lowerState === "off") && BINARY_DEVICE_CLASS_LABELS[dc])) {
    const pair = BINARY_DEVICE_CLASS_LABELS[dc] || [t("state.on", "On"), t("state.off", "Off")];
    const isOn = lowerState === "on";
    const isAlertClass = ["problem", "safety", "tamper", "smoke", "gas", "carbon_monoxide", "moisture", "battery"].includes(dc);
    const autoColor = isOn
      ? isAlertClass
        ? COLOR_PRESETS.red
        : COLOR_PRESETS.teal
      : null;
    return {
      value: isOn ? pair[0] : pair[1],
      color: overrideColor || (isOn ? baseColor || autoColor : null),
      icon: resolvedIcon,
      active: isOn,
      alert: isOn && isAlertClass,
      unavailable: false,
    };
  }

  // Numeric sensor formatting with precision (0..4) and unit
  const num = parseNumeric(rawState);
  const explicitUnit = badge.unit !== undefined && badge.unit !== null ? String(badge.unit) : null;
  const haUnit = attrs.unit_of_measurement != null ? String(attrs.unit_of_measurement) : "";
  const unit = explicitUnit !== null ? explicitUnit : haUnit;

  if (Number.isFinite(num)) {
    let formattedNum;
    if (badge.precision !== undefined && badge.precision !== null && badge.precision !== "") {
      const prec = Math.max(0, Math.min(6, Math.floor(Number(badge.precision))));
      formattedNum = num.toFixed(prec);
    } else {
      formattedNum = rawState;
    }

    let valueStr;
    if (!unit) {
      valueStr = formattedNum;
    } else if (unit === "%" || unit.startsWith("°")) {
      valueStr = `${formattedNum}${unit}`;
    } else {
      valueStr = `${formattedNum} ${unit}`;
    }

    return {
      value: valueStr,
      color: overrideColor || baseColor,
      icon: resolvedIcon,
      active: !!(overrideColor || baseColor),
      unavailable: false,
    };
  }

  // Text / enum sensor
  let textVal = rawState;
  if (hass && typeof hass.formatEntityState === "function") {
    try {
      const f = hass.formatEntityState(stateObj);
      if (f) textVal = f;
    } catch (_) {}
  }
  if (unit && !textVal.endsWith(unit)) {
    textVal = unit === "%" || unit.startsWith("°") ? `${textVal}${unit}` : `${textVal} ${unit}`;
  }

  return {
    value: textVal,
    color: overrideColor || baseColor,
    icon: resolvedIcon,
    active: !!(overrideColor || baseColor),
    unavailable: false,
  };
}

/**
 * Evaluate all custom status badges (`config.badges.custom`) for home or a specific room.
 */
export function evaluateCustomBadges(config, hass, roomId = null) {
  const list = config && config.badges && Array.isArray(config.badges.custom) ? config.badges.custom : [];
  if (!list.length) return [];

  const states = (hass && hass.states) || {};
  const scope = roomId || "home";

  const indexed = list
    .map((badge, idx) => ({ badge, idx }))
    .filter(({ badge }) => {
      if (!badge || badge.enabled === false) return false;
      if (Array.isArray(badge.rooms) && badge.rooms.length > 0) {
        return badge.rooms.includes(scope) || badge.rooms.includes("*");
      }
      // When rooms is omitted or empty, show on home view by default
      return scope === "home";
    })
    .sort((a, b) => {
      const oa = Number.isFinite(Number(a.badge.order)) ? Number(a.badge.order) : 1000 + a.idx;
      const ob = Number.isFinite(Number(b.badge.order)) ? Number(b.badge.order) : 1000 + b.idx;
      return oa - ob || a.idx - b.idx;
    });

  const out = [];
  for (const { badge, idx } of indexed) {
    const entityId = badge.entity || "";
    const stateObj = entityId ? states[entityId] || null : null;
    if (!checkBadgeCondition(badge, stateObj)) continue;

    const formatted = formatCustomBadgeValue(badge, stateObj, hass);
    const timeId = typeof badge.time_entity === "string" && badge.time_entity.trim() ? badge.time_entity.trim() : null;
    const sub = timeId ? formatTimeEntity(states[timeId]) : "";
    const title = badge.name || (stateObj ? friendlyName(stateObj, entityId) : entityId || `Status ${idx + 1}`);
    const entities = [entityId, timeId].filter(Boolean);

    out.push({
      id: `custom:${badge.id || entityId || idx}`,
      kind: "custom",
      key: badge.id || `custom_${idx}`,
      title,
      value: formatted.value,
      sub,
      icon: formatted.icon || "status",
      color: formatted.color,
      active: !!formatted.active,
      alert: !!formatted.alert,
      unavailable: !!formatted.unavailable,
      entities,
      tap_action: badge.tap_action || (entityId ? { action: "more-info", entity: entityId } : { action: "none" }),
      entity: entityId || null,
      order: Number.isFinite(Number(badge.order)) ? Number(badge.order) : 1000 + idx,
      raw: badge,
    });
  }

  return out;
}

/**
 * Evaluate both built-in and custom status badges for the current view.
 */
export function evaluateAllBadges(config, hass, roomId = null) {
  const builtin = evaluateBuiltinBadges(config, hass, roomId);
  const custom = evaluateCustomBadges(config, hass, roomId);
  return [...builtin, ...custom];
}

function renderBadgeIconHtml(iconName) {
  const ic = String(iconName || "status").trim();
  if (ic.startsWith("mdi:") || ic.includes(":")) {
    return `<ha-icon class="hemma-badge-icon" icon="${escHtml(ic)}" aria-hidden="true"></ha-icon>`;
  }
  const hemmaIcons = typeof globalThis !== "undefined" && globalThis.window && globalThis.window.HEMMA_ICONS;
  if (hemmaIcons && hemmaIcons[ic]) {
    return `<i class="hemma-badge-icon hemma-badge-mask" style="--badge-icon:url('${escUrl(hemmaIcons[ic])}')" aria-hidden="true"></i>`;
  }
  const path = FALLBACK_SVG_PATHS[ic] || FALLBACK_SVG_PATHS.status;
  return `<svg class="hemma-badge-icon hemma-badge-svg" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">${path}</svg>`;
}

function buildSingleBadgeInnerHtml(badge) {
  const subHtml = badge.sub ? `<span class="hemma-badge-sub">${escHtml(badge.sub)}</span>` : "";
  return (
    `<span class="hemma-badge-ico">${renderBadgeIconHtml(badge.icon)}</span>` +
    `<span class="hemma-badge-text">` +
    `<span class="hemma-badge-val">${escHtml(badge.value)}</span>` +
    `<span class="hemma-badge-lbl">${escHtml(badge.title)}</span>` +
    subHtml +
    `</span>`
  );
}

function badgeClasses(badge) {
  const cls = ["hemma-badge", `hemma-badge-${badge.kind || "builtin"}`];
  if (badge.active) cls.push("is-active");
  if (badge.alert) cls.push("is-alert");
  if (badge.unavailable) cls.push("is-unavailable");
  const actionType =
    typeof badge.tap_action === "string"
      ? badge.tap_action
      : badge.tap_action && badge.tap_action.action;
  if (actionType && actionType !== "none") cls.push("is-interactive");
  return cls.join(" ");
}

/**
 * Render an array of evaluated badge view-models to HTML.
 */
export function renderBadgesHtml(badges, opts = {}) {
  const list = Array.isArray(badges) ? badges : [];
  if (!list.length) {
    return opts.wrap !== false ? `<div class="hemma-badges" role="list"></div>` : "";
  }
  const items = list
    .map((b) => {
      const styleAttr = b.color ? ` style="--badge-color:${escHtml(b.color)}"` : "";
      const ariaLabel = `${b.title}: ${b.value}${b.sub ? ` (${b.sub})` : ""}`;
      return (
        `<button type="button" class="${badgeClasses(b)}" role="listitem"` +
        ` data-badge-id="${escHtml(b.id)}"` +
        ` data-badge-kind="${escHtml(b.kind || "builtin")}"` +
        ` data-badge-icon="${escHtml(b.icon || "status")}"` +
        ` data-badge-color="${escHtml(b.color || "")}"` +
        ` aria-label="${escHtml(ariaLabel)}"${styleAttr}>` +
        buildSingleBadgeInnerHtml(b) +
        `</button>`
      );
    })
    .join("");

  if (opts.wrap === false) return items;
  return `<div class="hemma-badges" role="list">${items}</div>`;
}

/**
 * Patch badges inside `container` in place without tearing down unchanged DOM nodes.
 * Removes disabled/hidden badges immediately, updates changed value/title/sub/color/icon
 * in place, and preserves exact ordering.
 */
export function updateBadgesDom(container, badges, opts = {}) {
  if (!container) return;
  const list = Array.isArray(badges) ? badges : [];
  const doc = container.ownerDocument || (typeof document !== "undefined" ? document : null);
  if (!doc) return;

  const existingById = new Map();
  for (const child of Array.from(container.children)) {
    const id = child.getAttribute && child.getAttribute("data-badge-id");
    if (id) existingById.set(id, child);
    else child.remove();
  }

  const nextIds = new Set(list.map((b) => b.id));
  for (const [id, el] of existingById.entries()) {
    if (!nextIds.has(id)) {
      el.remove();
      existingById.delete(id);
    }
  }

  let cursor = container.firstElementChild;
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    let el = existingById.get(b.id);

    if (!el) {
      el = doc.createElement("button");
      el.type = "button";
      el.setAttribute("role", "listitem");
      el.setAttribute("data-badge-id", b.id);
      el.setAttribute("data-badge-kind", b.kind || "builtin");
      el.setAttribute("data-badge-icon", b.icon || "status");
      el.setAttribute("data-badge-color", b.color || "");
      el.className = badgeClasses(b);
      if (b.color) el.style.setProperty("--badge-color", b.color);
      el.setAttribute("aria-label", `${b.title}: ${b.value}${b.sub ? ` (${b.sub})` : ""}`);
      el.innerHTML = buildSingleBadgeInnerHtml(b);
      container.insertBefore(el, cursor);
      if (opts.onCreate) opts.onCreate(el, b);
    } else {
      // Update classes
      const nextCls = badgeClasses(b);
      if (el.className !== nextCls) el.className = nextCls;

      // Update color
      const nextColor = b.color || "";
      if (el.getAttribute("data-badge-color") !== nextColor) {
        el.setAttribute("data-badge-color", nextColor);
        if (nextColor) el.style.setProperty("--badge-color", nextColor);
        else el.style.removeProperty("--badge-color");
      }

      // Update icon only if changed
      const nextIcon = b.icon || "status";
      if (el.getAttribute("data-badge-icon") !== nextIcon) {
        el.setAttribute("data-badge-icon", nextIcon);
        const icoWrap = el.querySelector(".hemma-badge-ico");
        if (icoWrap) icoWrap.innerHTML = renderBadgeIconHtml(nextIcon);
      }

      // Update text nodes in place
      const valEl = el.querySelector(".hemma-badge-val");
      if (valEl && valEl.textContent !== String(b.value)) {
        valEl.textContent = String(b.value);
      }
      const lblEl = el.querySelector(".hemma-badge-lbl");
      if (lblEl && lblEl.textContent !== String(b.title)) {
        lblEl.textContent = String(b.title);
      }

      const textWrap = el.querySelector(".hemma-badge-text");
      let subEl = el.querySelector(".hemma-badge-sub");
      if (b.sub) {
        if (!subEl && textWrap) {
          subEl = doc.createElement("span");
          subEl.className = "hemma-badge-sub";
          textWrap.appendChild(subEl);
        }
        if (subEl && subEl.textContent !== String(b.sub)) {
          subEl.textContent = String(b.sub);
        }
      } else if (subEl) {
        subEl.remove();
      }

      const ariaLabel = `${b.title}: ${b.value}${b.sub ? ` (${b.sub})` : ""}`;
      if (el.getAttribute("aria-label") !== ariaLabel) {
        el.setAttribute("aria-label", ariaLabel);
      }

      // Keep DOM order aligned without moving already-ordered nodes
      if (el !== cursor) {
        container.insertBefore(el, cursor);
      } else {
        cursor = cursor.nextElementSibling;
      }
    }
  }
}

/**
 * Execute a badge's configured tap_action (`none`, `more-info`, `toggle`, `navigate`, `call-service`).
 */
export async function executeBadgeTapAction(badge, hass, navigateFn = null, openMoreInfoFn = null) {
  if (!badge) return false;
  const raw = badge.tap_action;
  const cfg = typeof raw === "string" ? { action: raw } : (raw && typeof raw === "object" ? raw : { action: "none" });
  const action = String(cfg.action || "none").toLowerCase();

  if (action === "none") return false;

  if (action === "more-info") {
    const entityId = cfg.entity || badge.entity;
    if (entityId && typeof openMoreInfoFn === "function") {
      openMoreInfoFn(entityId);
      return true;
    }
    return false;
  }

  if (action === "navigate") {
    const path = cfg.navigation_path || cfg.path || badge.key;
    if (path && typeof navigateFn === "function") {
      navigateFn(path);
      return true;
    }
    return false;
  }

  if (action === "toggle") {
    const entityId = cfg.entity || badge.entity;
    if (!entityId || !hass || typeof hass.callService !== "function") return false;
    const dom = domainOf(entityId);
    if (dom === "lock") {
      const st = hass.states && hass.states[entityId];
      const service = st && st.state === "locked" ? "unlock" : "lock";
      await hass.callService("lock", service, { entity_id: entityId });
      return true;
    }
    if (dom === "cover") {
      await hass.callService("cover", "toggle", { entity_id: entityId });
      return true;
    }
    await hass.callService("homeassistant", "toggle", { entity_id: entityId });
    return true;
  }

  if (action === "call-service") {
    if (!hass || typeof hass.callService !== "function") return false;
    const svc = String(cfg.service || cfg.perform_action || "");
    const dot = svc.indexOf(".");
    if (dot <= 0) return false;
    const domain = svc.slice(0, dot);
    const service = svc.slice(dot + 1);
    const serviceData = { ...(cfg.service_data || cfg.data || {}) };
    const target = cfg.target ? { ...cfg.target } : undefined;
    if (!serviceData.entity_id && !target && (cfg.entity || badge.entity)) {
      serviceData.entity_id = cfg.entity || badge.entity;
    }
    await hass.callService(domain, service, serviceData, target);
    return true;
  }

  return false;
}

export const BADGE_CSS = `
.hemma-badges {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 10px;
  overflow-x: auto;
  scrollbar-width: none;
  padding: 4px 2px;
  -webkit-overflow-scrolling: touch;
}
.hemma-badges::-webkit-scrollbar {
  display: none;
}
.hemma-badge {
  all: unset;
  box-sizing: border-box;
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  padding: 6px 14px 6px 8px;
  border-radius: 999px;
  background: var(--hemma-badge-bg, rgba(255, 255, 255, 0.12));
  color: var(--hemma-ink, #fff);
  box-shadow: inset 0 0 0 0.5px rgba(255, 255, 255, 0.14);
  -webkit-backdrop-filter: var(--hemma-blur, blur(18px));
  backdrop-filter: var(--hemma-blur, blur(18px));
  transition: transform 0.15s ease, background-color 0.2s ease, opacity 0.2s ease;
}
.hemma-badge.is-interactive {
  cursor: pointer;
}
.hemma-badge.is-interactive:hover {
  background: var(--hemma-badge-bg-hover, rgba(255, 255, 255, 0.18));
}
.hemma-badge.is-interactive:active {
  transform: scale(0.97);
}
.hemma-badge.is-interactive:focus-visible {
  outline: 2px solid var(--acc, #FF9230);
  outline-offset: 2px;
}
.hemma-badge-ico {
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: rgba(255, 255, 255, 0.12);
  color: var(--badge-color, var(--hemma-icon-color, currentColor));
  transition: background-color 0.2s ease, color 0.2s ease;
}
.hemma-badge.is-active .hemma-badge-ico {
  background: color-mix(in srgb, var(--badge-color, var(--acc, #00C3D0)) 22%, transparent);
  color: var(--badge-color, var(--acc, #00C3D0));
}
.hemma-badge.is-alert {
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--badge-color, #FF453A) 55%, transparent);
}
.hemma-badge.is-alert .hemma-badge-ico {
  background: color-mix(in srgb, var(--badge-color, #FF453A) 28%, transparent);
  color: var(--badge-color, #FF453A);
}
.hemma-badge.is-unavailable {
  opacity: 0.62;
}
.hemma-badge-mask {
  display: block;
  width: 18px;
  height: 18px;
  background: currentColor;
  -webkit-mask: var(--badge-icon) center / contain no-repeat;
  mask: var(--badge-icon) center / contain no-repeat;
}
.hemma-badge-svg {
  display: block;
  width: 18px;
  height: 18px;
}
.hemma-badge ha-icon.hemma-badge-icon {
  --mdc-icon-size: 18px;
  display: flex;
}
.hemma-badge-text {
  display: flex;
  flex-direction: column;
  line-height: 1.18;
  min-width: 0;
}
.hemma-badge-val {
  font-size: calc(13.5px * var(--hemma-font-scale, 1));
  font-weight: 600;
  white-space: nowrap;
}
.hemma-badge-lbl {
  font-size: calc(11.5px * var(--hemma-font-scale, 1));
  color: var(--hemma-ink-sub, rgba(235, 235, 245, 0.68));
  white-space: nowrap;
}
.hemma-badge-sub {
  font-size: calc(10.5px * var(--hemma-font-scale, 1));
  color: var(--hemma-ink-sub, rgba(235, 235, 245, 0.62));
  white-space: nowrap;
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
}
:host(.lt) .hemma-badge {
  background: var(--hemma-badge-bg, rgba(255, 255, 255, 0.68));
  color: var(--hemma-ink, #1c1c1e);
  box-shadow: inset 0 0 0 0.5px rgba(0, 0, 0, 0.08);
}
:host(.lt) .hemma-badge-ico {
  background: rgba(0, 0, 0, 0.08);
}
:host(.perf) .hemma-badge {
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
}
`;
