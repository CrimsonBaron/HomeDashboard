/**
 * Hemma Native Cover Card — Dedicated three-button cover control module.
 *
 * Pure browser & Node.js ES module (zero external build dependencies).
 * Supports single Home Assistant `cover.*` entities and cover groups,
 * full CoverEntityFeature bitmask inspection, device-class icons & labels,
 * four responsive layout variants, optional position slider, tilt controls,
 * security-sensitive open confirmation, and accessible touch targets.
 */

// ---------------------------------------------------------------------------
// 1. Home Assistant CoverEntityFeature Bitmask Constants
// ---------------------------------------------------------------------------

export const COVER_FEATURES = Object.freeze({
  OPEN: 1,
  CLOSE: 2,
  SET_POSITION: 4,
  STOP: 8,
  OPEN_TILT: 16,
  CLOSE_TILT: 32,
  STOP_TILT: 64,
  SET_TILT_POSITION: 128,
});

// ---------------------------------------------------------------------------
// 2. Supported Responsive Layout Variants
// ---------------------------------------------------------------------------

export const COVER_VARIANTS = Object.freeze([
  "compact",
  "standard",
  "expanded",
  "full-width",
]);

// ---------------------------------------------------------------------------
// 3. Cover Device Classes (Icons, Labels & Security Metadata)
// ---------------------------------------------------------------------------

export const COVER_DEVICE_CLASSES = Object.freeze({
  garage: Object.freeze({
    label: "Garage Door",
    securitySensitive: true,
    icons: Object.freeze({
      open: "mdi:garage-open",
      closed: "mdi:garage",
      opening: "mdi:garage-open-variant",
      closing: "mdi:garage-variant",
      unavailable: "mdi:garage-alert",
      unknown: "mdi:garage-alert",
    }),
  }),
  gate: Object.freeze({
    label: "Gate",
    securitySensitive: true,
    icons: Object.freeze({
      open: "mdi:gate-open",
      closed: "mdi:gate",
      opening: "mdi:gate-arrow-right",
      closing: "mdi:gate-arrow-left",
      unavailable: "mdi:gate-alert",
      unknown: "mdi:gate-alert",
    }),
  }),
  shutter: Object.freeze({
    label: "Shutter",
    securitySensitive: false,
    icons: Object.freeze({
      open: "mdi:window-shutter-open",
      closed: "mdi:window-shutter",
      opening: "mdi:arrow-up-bold-box-outline",
      closing: "mdi:arrow-down-bold-box-outline",
      unavailable: "mdi:window-shutter-alert",
      unknown: "mdi:window-shutter-alert",
    }),
  }),
  blind: Object.freeze({
    label: "Blind",
    securitySensitive: false,
    icons: Object.freeze({
      open: "mdi:blinds-open",
      closed: "mdi:blinds",
      opening: "mdi:blinds-horizontal",
      closing: "mdi:blinds-horizontal-closed",
      unavailable: "mdi:blinds-vertical-closed",
      unknown: "mdi:blinds-vertical-closed",
    }),
  }),
  curtain: Object.freeze({
    label: "Curtain",
    securitySensitive: false,
    icons: Object.freeze({
      open: "mdi:curtains",
      closed: "mdi:curtains-closed",
      opening: "mdi:arrow-expand-horizontal",
      closing: "mdi:arrow-collapse-horizontal",
      unavailable: "mdi:curtains-closed",
      unknown: "mdi:curtains-closed",
    }),
  }),
  window: Object.freeze({
    label: "Window",
    securitySensitive: false,
    icons: Object.freeze({
      open: "mdi:window-open",
      closed: "mdi:window-closed",
      opening: "mdi:window-open-variant",
      closing: "mdi:window-closed-variant",
      unavailable: "mdi:window-closed",
      unknown: "mdi:window-closed",
    }),
  }),
  awning: Object.freeze({
    label: "Awning",
    securitySensitive: false,
    icons: Object.freeze({
      open: "mdi:awning-outline",
      closed: "mdi:awning",
      opening: "mdi:arrow-expand-down",
      closing: "mdi:arrow-collapse-up",
      unavailable: "mdi:awning",
      unknown: "mdi:awning",
    }),
  }),
  shade: Object.freeze({
    label: "Shade",
    securitySensitive: false,
    icons: Object.freeze({
      open: "mdi:roller-shade",
      closed: "mdi:roller-shade-closed",
      opening: "mdi:arrow-up-box",
      closing: "mdi:arrow-down-box",
      unavailable: "mdi:roller-shade-closed",
      unknown: "mdi:roller-shade-closed",
    }),
  }),
  door: Object.freeze({
    label: "Door",
    securitySensitive: false,
    icons: Object.freeze({
      open: "mdi:door-open",
      closed: "mdi:door-closed",
      opening: "mdi:door-sliding-open",
      closing: "mdi:door-sliding",
      unavailable: "mdi:door-closed-lock",
      unknown: "mdi:door-closed-lock",
    }),
  }),
  damper: Object.freeze({
    label: "Damper",
    securitySensitive: false,
    icons: Object.freeze({
      open: "mdi:valve-open",
      closed: "mdi:valve-closed",
      opening: "mdi:valve",
      closing: "mdi:air-filter",
      unavailable: "mdi:valve-closed",
      unknown: "mdi:valve-closed",
    }),
  }),
  default: Object.freeze({
    label: "Cover",
    securitySensitive: false,
    icons: Object.freeze({
      open: "mdi:window-shutter-open",
      closed: "mdi:window-shutter",
      opening: "mdi:arrow-up-circle-outline",
      closing: "mdi:arrow-down-circle-outline",
      unavailable: "mdi:window-shutter-alert",
      unknown: "mdi:window-shutter-alert",
    }),
  }),
});

// ---------------------------------------------------------------------------
// Internal Helpers
// ---------------------------------------------------------------------------

const VALID_STATES = new Set([
  "open",
  "closed",
  "opening",
  "closing",
  "unavailable",
  "unknown",
]);

const ACTION_CONFIG = Object.freeze({
  open: Object.freeze({
    service: "open_cover",
    capKey: "canOpen",
    feature: COVER_FEATURES.OPEN,
  }),
  stop: Object.freeze({
    service: "stop_cover",
    capKey: "canStop",
    feature: COVER_FEATURES.STOP,
  }),
  close: Object.freeze({
    service: "close_cover",
    capKey: "canClose",
    feature: COVER_FEATURES.CLOSE,
  }),
  set_position: Object.freeze({
    service: "set_cover_position",
    capKey: "canSetPosition",
    feature: COVER_FEATURES.SET_POSITION,
    paramKey: "position",
  }),
  set_tilt_position: Object.freeze({
    service: "set_cover_tilt_position",
    capKey: "canSetTilt",
    feature: COVER_FEATURES.SET_TILT_POSITION,
    paramKey: "tilt_position",
  }),
  open_tilt: Object.freeze({
    service: "open_cover_tilt",
    capKey: "canOpenTilt",
    feature: COVER_FEATURES.OPEN_TILT,
  }),
  stop_tilt: Object.freeze({
    service: "stop_cover_tilt",
    capKey: "canStopTilt",
    feature: COVER_FEATURES.STOP_TILT,
  }),
  close_tilt: Object.freeze({
    service: "close_cover_tilt",
    capKey: "canCloseTilt",
    feature: COVER_FEATURES.CLOSE_TILT,
  }),
});

function t(key, fallback, vars) {
  if (typeof globalThis !== "undefined" && typeof globalThis._hemmaT === "function") {
    return globalThis._hemmaT(key, fallback, vars);
  }
  return String(fallback).replace(/\{(\w+)\}/g, (match, name) =>
    vars && name in vars ? String(vars[name]) : match
  );
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function clampPercent(value) {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return null;
  return Math.round(Math.min(100, Math.max(0, num)));
}

function parseOptionalPercent(value) {
  if (value === null || value === undefined || value === "") return null;
  return clampPercent(value);
}

function normalizeDeviceClass(raw) {
  if (typeof raw === "string") {
    const key = raw.trim().toLowerCase();
    if (key && Object.prototype.hasOwnProperty.call(COVER_DEVICE_CLASSES, key)) {
      return key;
    }
  }
  return "default";
}

function normalizeVariant(raw) {
  if (typeof raw === "string") {
    const key = raw.trim().toLowerCase();
    if (COVER_VARIANTS.includes(key)) {
      return key;
    }
  }
  return "standard";
}

function formatEntityFallbackName(entityId) {
  if (typeof entityId !== "string" || !entityId) return "";
  const objectId = entityId.includes(".") ? entityId.split(".").slice(1).join(".") : entityId;
  return objectId
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .trim();
}

function getGroupEntityIds(card) {
  const covers = card?.options?.covers;
  if (!Array.isArray(covers) || covers.length === 0) return null;
  const unique = [];
  const seen = new Set();
  for (const id of covers) {
    if (typeof id === "string") {
      const trimmed = id.trim();
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        unique.push(trimmed);
      }
    }
  }
  return unique.length > 0 ? unique : null;
}

function resolveCoverIcon(card, deviceClass, state, stateObj) {
  const opts = card?.options || {};
  const isOpenish = state === "open" || state === "opening";
  const isClosedish = state === "closed" || state === "closing";

  if (state === "opening" && typeof opts.icon_opening === "string" && opts.icon_opening.trim()) {
    return opts.icon_opening.trim();
  }
  if (state === "closing" && typeof opts.icon_closing === "string" && opts.icon_closing.trim()) {
    return opts.icon_closing.trim();
  }
  if (isOpenish && typeof opts.icon_open === "string" && opts.icon_open.trim()) {
    return opts.icon_open.trim();
  }
  if (isClosedish && typeof opts.icon_closed === "string" && opts.icon_closed.trim()) {
    return opts.icon_closed.trim();
  }
  if (typeof card?.icon === "string" && card.icon.trim()) {
    return card.icon.trim();
  }

  const dcDef = COVER_DEVICE_CLASSES[deviceClass] || COVER_DEVICE_CLASSES.default;
  if (dcDef.icons[state]) {
    return dcDef.icons[state];
  }
  if (typeof stateObj?.attributes?.icon === "string" && stateObj.attributes.icon.trim()) {
    return stateObj.attributes.icon.trim();
  }
  return dcDef.icons.closed;
}

function localizedStateWord(state) {
  switch (state) {
    case "open":
      return t("cover.state.open", "Open");
    case "closed":
      return t("cover.state.closed", "Closed");
    case "opening":
      return t("cover.state.opening", "Opening");
    case "closing":
      return t("cover.state.closing", "Closing");
    case "unknown":
      return t("cover.state.unknown", "Unknown");
    case "unavailable":
    default:
      return t("cover.state.unavailable", "Unavailable");
  }
}

// ---------------------------------------------------------------------------
// 4. Capability Detection
// ---------------------------------------------------------------------------

/**
 * Inspect a Home Assistant cover state object and return its exact capabilities
 * derived from `attributes.supported_features` bitmasks.
 *
 * Unavailable, unknown, or missing state objects always return `available: false`
 * with all action flags disabled.
 */
export function getCoverCapabilities(stateObj) {
  const attrs = stateObj?.attributes || {};
  const deviceClass = normalizeDeviceClass(attrs.device_class);
  const rawState = typeof stateObj?.state === "string" ? stateObj.state.toLowerCase() : "unavailable";
  const available = Boolean(stateObj) && rawState !== "unavailable" && rawState !== "unknown";

  if (!available) {
    return {
      available: false,
      canOpen: false,
      canStop: false,
      canClose: false,
      canSetPosition: false,
      canOpenTilt: false,
      canCloseTilt: false,
      canStopTilt: false,
      canSetTilt: false,
      position: null,
      tiltPosition: null,
      deviceClass,
    };
  }

  const position = parseOptionalPercent(attrs.current_position);
  const tiltPosition = parseOptionalPercent(attrs.current_tilt_position);

  const hasNumericFeatures =
    typeof attrs.supported_features === "number" &&
    Number.isFinite(attrs.supported_features);

  // If supported_features is explicitly provided as a number (including 0),
  // check exact HA bitmasks. If omitted, safely default to basic open & close.
  const mask = hasNumericFeatures
    ? attrs.supported_features
    : COVER_FEATURES.OPEN | COVER_FEATURES.CLOSE;

  return {
    available: true,
    canOpen: (mask & COVER_FEATURES.OPEN) !== 0,
    canStop: (mask & COVER_FEATURES.STOP) !== 0,
    canClose: (mask & COVER_FEATURES.CLOSE) !== 0,
    canSetPosition: (mask & COVER_FEATURES.SET_POSITION) !== 0,
    canOpenTilt: (mask & COVER_FEATURES.OPEN_TILT) !== 0,
    canCloseTilt: (mask & COVER_FEATURES.CLOSE_TILT) !== 0,
    canStopTilt: (mask & COVER_FEATURES.STOP_TILT) !== 0,
    canSetTilt: (mask & COVER_FEATURES.SET_TILT_POSITION) !== 0,
    position,
    tiltPosition,
    deviceClass,
  };
}

// ---------------------------------------------------------------------------
// 5. Visual State Representation (Single Cover & Cover Groups)
// ---------------------------------------------------------------------------

/**
 * Compute the complete visual & interactive state for a cover card or cover group.
 * Strictly reflects real Home Assistant state and never fabricates physical state.
 */
export function getCoverVisualState(card, stateObj, hass) {
  const safeCard = card || {};
  const opts = safeCard.options || {};
  const variant = normalizeVariant(opts.variant);
  const groupIds = getGroupEntityIds(safeCard);
  const showTiltOpt = Boolean(opts.show_tilt);
  const showSliderOpt = Boolean(opts.show_slider);
  const confirmOpen = Boolean(opts.confirm_open);

  let isGroup = false;
  let entityIds = [];
  let primaryEntityId = "";
  let state = "unavailable";
  let capabilities;
  let name = "";
  let stateLabel = "";
  let stateText = "";
  let groupStats;
  let primaryStateObj = stateObj || null;

  if (groupIds) {
    isGroup = true;
    entityIds = groupIds;
    primaryEntityId = groupIds[0];

    let availableCount = 0;
    let unavailableCount = 0;
    let unknownCount = 0;
    let openCount = 0;
    let closedCount = 0;
    let openingCount = 0;
    let closingCount = 0;

    let canOpen = false;
    let canStop = false;
    let canClose = false;
    let canSetPosition = false;
    let canOpenTilt = false;
    let canCloseTilt = false;
    let canStopTilt = false;
    let canSetTilt = false;

    const positions = [];
    const tiltPositions = [];
    const deviceClasses = [];

    for (const eid of groupIds) {
      const memberState =
        hass?.states?.[eid] ||
        (stateObj && stateObj.entity_id === eid ? stateObj : null);
      const cap = getCoverCapabilities(memberState);
      const raw = typeof memberState?.state === "string" ? memberState.state.toLowerCase() : "unavailable";

      if (cap.deviceClass !== "default") {
        deviceClasses.push(cap.deviceClass);
      }

      if (!cap.available) {
        unavailableCount += 1;
        if (raw === "unknown") unknownCount += 1;
        continue;
      }

      availableCount += 1;
      if (raw === "open") openCount += 1;
      else if (raw === "closed") closedCount += 1;
      else if (raw === "opening") openingCount += 1;
      else if (raw === "closing") closingCount += 1;

      if (cap.canOpen) canOpen = true;
      if (cap.canStop) canStop = true;
      if (cap.canClose) canClose = true;
      if (cap.canSetPosition) canSetPosition = true;
      if (cap.canOpenTilt) canOpenTilt = true;
      if (cap.canCloseTilt) canCloseTilt = true;
      if (cap.canStopTilt) canStopTilt = true;
      if (cap.canSetTilt) canSetTilt = true;

      if (cap.position !== null) positions.push(cap.position);
      if (cap.tiltPosition !== null) tiltPositions.push(cap.tiltPosition);
    }

    const totalCount = groupIds.length;
    const avgPosition =
      positions.length > 0
        ? Math.round(positions.reduce((acc, v) => acc + v, 0) / positions.length)
        : null;
    const avgTilt =
      tiltPositions.length > 0
        ? Math.round(tiltPositions.reduce((acc, v) => acc + v, 0) / tiltPositions.length)
        : null;

    let resolvedDc = "default";
    if (typeof opts.device_class === "string" && opts.device_class.trim()) {
      resolvedDc = normalizeDeviceClass(opts.device_class);
    } else if (deviceClasses.length > 0) {
      const allSame = deviceClasses.every((dc) => dc === deviceClasses[0]);
      resolvedDc = allSame ? deviceClasses[0] : deviceClasses[0];
    }

    if (availableCount === 0) {
      state = unknownCount === totalCount ? "unknown" : "unavailable";
    } else if (openingCount > 0 && closingCount === 0) {
      state = "opening";
    } else if (closingCount > 0 && openingCount === 0) {
      state = "closing";
    } else if (openingCount > 0 && closingCount > 0) {
      state = "opening";
    } else if (openCount > 0) {
      state = "open";
    } else {
      state = "closed";
    }

    capabilities = {
      available: availableCount > 0,
      canOpen,
      canStop,
      canClose,
      canSetPosition,
      canOpenTilt,
      canCloseTilt,
      canStopTilt,
      canSetTilt,
      position: avgPosition,
      tiltPosition: avgTilt,
      deviceClass: resolvedDc,
    };

    groupStats = {
      total: totalCount,
      available: availableCount,
      unavailable: unavailableCount,
      open: openCount,
      closed: closedCount,
      opening: openingCount,
      closing: closingCount,
    };

    const dcDef = COVER_DEVICE_CLASSES[resolvedDc] || COVER_DEVICE_CLASSES.default;
    name =
      (typeof safeCard.name === "string" && safeCard.name.trim()) ||
      t("cover.group.default_name", "{label} Group", { label: dcDef.label });

    if (availableCount === 0) {
      stateLabel = localizedStateWord(state);
    } else if (openingCount > 0 && closingCount > 0) {
      stateLabel = t("cover.group.moving_mixed", "{opening} opening · {closing} closing", {
        opening: openingCount,
        closing: closingCount,
      });
    } else if (openingCount > 0) {
      stateLabel =
        openingCount === totalCount
          ? t("cover.group.all_opening", "Opening ({count})", { count: totalCount })
          : t("cover.group.some_opening", "{count} of {total} opening", {
              count: openingCount,
              total: totalCount,
            });
    } else if (closingCount > 0) {
      stateLabel =
        closingCount === totalCount
          ? t("cover.group.all_closing", "Closing ({count})", { count: totalCount })
          : t("cover.group.some_closing", "{count} of {total} closing", {
              count: closingCount,
              total: totalCount,
            });
    } else if (openCount === totalCount) {
      stateLabel = t("cover.group.all_open", "All {total} open", { total: totalCount });
    } else if (openCount === 0 && unavailableCount === 0) {
      stateLabel = t("cover.group.all_closed", "All {total} closed", { total: totalCount });
    } else {
      stateLabel = t("cover.group.some_open", "{open} of {total} open", {
        open: openCount,
        total: totalCount,
      });
    }

    stateText =
      capabilities.available && avgPosition !== null
        ? `${stateLabel} · ${avgPosition}%`
        : stateLabel;
  } else {
    primaryEntityId =
      (typeof safeCard.entity === "string" && safeCard.entity.trim()) ||
      (typeof stateObj?.entity_id === "string" && stateObj.entity_id.trim()) ||
      "";
    entityIds = primaryEntityId ? [primaryEntityId] : [];
    primaryStateObj =
      stateObj || (primaryEntityId && hass?.states?.[primaryEntityId]) || null;

    capabilities = getCoverCapabilities(primaryStateObj);
    if (typeof opts.device_class === "string" && opts.device_class.trim()) {
      capabilities = {
        ...capabilities,
        deviceClass: normalizeDeviceClass(opts.device_class),
      };
    }

    const rawState =
      typeof primaryStateObj?.state === "string"
        ? primaryStateObj.state.toLowerCase()
        : "unavailable";
    state = VALID_STATES.has(rawState) ? rawState : "unknown";

    const dcDef = COVER_DEVICE_CLASSES[capabilities.deviceClass] || COVER_DEVICE_CLASSES.default;
    name =
      (typeof safeCard.name === "string" && safeCard.name.trim()) ||
      (typeof primaryStateObj?.attributes?.friendly_name === "string" &&
        primaryStateObj.attributes.friendly_name.trim()) ||
      formatEntityFallbackName(primaryEntityId) ||
      dcDef.label;

    stateLabel = localizedStateWord(state);
    stateText =
      capabilities.available && capabilities.position !== null
        ? `${stateLabel} · ${capabilities.position}%`
        : stateLabel;

    groupStats = {
      total: entityIds.length,
      available: capabilities.available ? 1 : 0,
      unavailable: capabilities.available ? 0 : entityIds.length,
      open: state === "open" ? 1 : 0,
      closed: state === "closed" ? 1 : 0,
      opening: state === "opening" ? 1 : 0,
      closing: state === "closing" ? 1 : 0,
    };
  }

  const deviceClass = capabilities.deviceClass;
  const deviceClassMeta = COVER_DEVICE_CLASSES[deviceClass] || COVER_DEVICE_CLASSES.default;
  const icon = resolveCoverIcon(safeCard, deviceClass, state, primaryStateObj);

  const position = capabilities.position;
  const tiltPosition = capabilities.tiltPosition;
  const positionText = capabilities.available && position !== null ? `${position}%` : "";
  const showTilt =
    showTiltOpt &&
    (capabilities.canSetTilt ||
      capabilities.canOpenTilt ||
      capabilities.canCloseTilt ||
      capabilities.canStopTilt ||
      tiltPosition !== null);
  const tiltText =
    showTilt && capabilities.available && tiltPosition !== null
      ? t("cover.tilt_percent", "Tilt {value}%", { value: tiltPosition })
      : "";

  const showSlider = showSliderOpt && capabilities.canSetPosition;
  const isMoving = state === "opening" || state === "closing";
  const isOpen = state === "open";
  const isClosed = state === "closed";

  const openLabel = t("cover.action.open", "Open");
  const stopLabel = t("cover.action.stop", "Stop");
  const closeLabel = t("cover.action.close", "Close");

  const buttons = {
    open: {
      action: "open",
      label: openLabel,
      ariaLabel: t("cover.aria.open", "Open {name}", { name }),
      icon: "mdi:chevron-up",
      enabled: capabilities.available && capabilities.canOpen,
      active: state === "opening",
      requiresConfirm: confirmOpen,
    },
    stop: {
      action: "stop",
      label: stopLabel,
      ariaLabel: t("cover.aria.stop", "Stop {name}", { name }),
      icon: "mdi:stop",
      enabled: capabilities.available && capabilities.canStop,
      active: false,
      requiresConfirm: false,
    },
    close: {
      action: "close",
      label: closeLabel,
      ariaLabel: t("cover.aria.close", "Close {name}", { name }),
      icon: "mdi:chevron-down",
      enabled: capabilities.available && capabilities.canClose,
      active: state === "closing",
      requiresConfirm: false,
    },
  };

  return {
    cardId: safeCard.id || primaryEntityId || "cover",
    entityId: primaryEntityId,
    entityIds,
    isGroup,
    name,
    state,
    stateLabel,
    stateText,
    position,
    positionText,
    tiltPosition,
    tiltText,
    icon,
    deviceClass,
    deviceClassLabel: deviceClassMeta.label,
    securitySensitive: Boolean(deviceClassMeta.securitySensitive),
    confirmOpen,
    suggestConfirmOpen: Boolean(deviceClassMeta.securitySensitive),
    variant,
    available: capabilities.available,
    isOpen,
    isClosed,
    isMoving,
    showSlider,
    showTilt,
    capabilities,
    buttons,
    groupStats,
  };
}

// ---------------------------------------------------------------------------
// 6. Real Home Assistant Service Execution
// ---------------------------------------------------------------------------

/**
 * Execute a cover service call against Home Assistant with strict capability,
 * availability, clamping, cover-group filtering, and optional open-confirmation guards.
 *
 * Never mutates `hass.states` or fabricates physical device state.
 */
export async function executeCoverAction(
  hass,
  entityId,
  action,
  params = {},
  options = {}
) {
  if (!hass || typeof hass.callService !== "function") {
    return { ok: false, reason: "missing_hass" };
  }

  const actionMeta = ACTION_CONFIG[action];
  if (!actionMeta) {
    return { ok: false, reason: "invalid_action", action };
  }

  const isGroupInput = Array.isArray(entityId);
  const rawList = isGroupInput ? entityId : typeof entityId === "string" ? [entityId] : [];
  const targetIds = [];
  const seen = new Set();
  for (const id of rawList) {
    if (typeof id === "string") {
      const trimmed = id.trim();
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        targetIds.push(trimmed);
      }
    }
  }

  if (targetIds.length === 0) {
    return { ok: false, reason: "missing_entity" };
  }

  // Validate numeric position / tilt_position parameters before checking/calling HA
  let clampedParamValue = null;
  if (actionMeta.paramKey) {
    const rawVal =
      action === "set_tilt_position"
        ? params?.tilt_position ?? params?.position
        : params?.position;
    if (rawVal === null || rawVal === undefined || rawVal === "") {
      return { ok: false, reason: "invalid_position" };
    }
    clampedParamValue = clampPercent(rawVal);
    if (clampedParamValue === null) {
      return { ok: false, reason: "invalid_position" };
    }
  }

  // Inspect every target entity against real HA state & supported_features
  const statesMap = hass.states || {};
  const capableIds = [];
  const unavailableIds = [];
  const unsupportedIds = [];

  for (const eid of targetIds) {
    const st = statesMap[eid];
    const cap = getCoverCapabilities(st);
    if (!cap.available) {
      unavailableIds.push(eid);
      continue;
    }
    if (!cap[actionMeta.capKey]) {
      unsupportedIds.push(eid);
      continue;
    }
    capableIds.push(eid);
  }

  if (capableIds.length === 0) {
    const reason =
      unavailableIds.length === targetIds.length
        ? "unavailable"
        : "unsupported_feature";
    return {
      ok: false,
      reason,
      action,
      entity_ids: targetIds,
      unavailable_ids: unavailableIds,
      unsupported_ids: unsupportedIds,
    };
  }

  // Optional confirmation guard for opening security-sensitive covers
  const confirmOpen = Boolean(
    options?.confirmOpen ??
      options?.confirm_open ??
      options?.card?.options?.confirm_open
  );

  if (action === "open" && confirmOpen) {
    const label =
      (typeof options?.name === "string" && options.name.trim()) ||
      (typeof options?.card?.name === "string" && options.card.name.trim()) ||
      (capableIds.length === 1
        ? statesMap[capableIds[0]]?.attributes?.friendly_name ||
          formatEntityFallbackName(capableIds[0])
        : `${capableIds.length} covers`);

    const message =
      (typeof options?.confirmMessage === "string" && options.confirmMessage.trim()) ||
      t("cover.confirm.open", "Are you sure you want to open {name}?", {
        name: label,
      });

    const confirmFn =
      typeof options?.confirmFn === "function"
        ? options.confirmFn
        : typeof globalThis !== "undefined" && typeof globalThis.confirm === "function"
          ? (msg) => globalThis.confirm(msg)
          : null;

    if (!confirmFn) {
      return {
        ok: false,
        cancelled: true,
        reason: "confirmation_unavailable",
        action,
      };
    }

    const approved = await confirmFn(message, {
      action,
      entityIds: capableIds,
      name: label,
    });

    if (!approved) {
      return {
        ok: false,
        cancelled: true,
        reason: "cancelled",
        action,
      };
    }
  }

  const serviceData = {
    entity_id: isGroupInput ? capableIds : capableIds[0],
  };

  if (actionMeta.paramKey) {
    serviceData[actionMeta.paramKey] = clampedParamValue;
  }

  try {
    await hass.callService("cover", actionMeta.service, serviceData);
    return {
      ok: true,
      service: actionMeta.service,
      data: serviceData,
      entity_ids: capableIds,
      skipped_ids: [...unavailableIds, ...unsupportedIds],
    };
  } catch (err) {
    return {
      ok: false,
      reason: "service_error",
      error: err?.message || String(err),
      service: actionMeta.service,
      data: serviceData,
    };
  }
}

// ---------------------------------------------------------------------------
// 7. HTML Rendering
// ---------------------------------------------------------------------------

function renderButtonHtml(btn, variant) {
  const disabledAttr = btn.enabled ? "" : ' disabled aria-disabled="true"';
  const enabledAria = btn.enabled ? ' aria-disabled="false"' : "";
  const activeClass = btn.active ? " hcover__btn--active" : "";
  const confirmAttr = btn.requiresConfirm ? ' data-confirm-open="1"' : "";
  const confirmBadge = btn.requiresConfirm
    ? `<ha-icon class="hcover__confirm-icon" icon="mdi:shield-check-outline" aria-hidden="true"></ha-icon>`
    : "";

  return `<button type="button" class="hcover__btn hcover__btn--${btn.action}${activeClass}" data-cover-btn="${btn.action}"${confirmAttr} aria-label="${escapeHtml(btn.ariaLabel)}"${disabledAttr}${enabledAria}>
    <ha-icon class="hcover__btn-icon" icon="${escapeHtml(btn.icon)}" aria-hidden="true"></ha-icon>
    <span class="hcover__btn-label">${escapeHtml(btn.label)}</span>${variant === "compact" ? "" : confirmBadge}
  </button>`;
}

function renderPositionSectionHtml(vs) {
  const showBar =
    (vs.variant === "expanded" || vs.variant === "full-width") &&
    vs.position !== null;
  const showSlider = vs.showSlider;

  if (!showBar && !showSlider) return "";

  const posVal = vs.position !== null ? vs.position : 0;
  const sliderDisabled = !vs.available || !vs.capabilities.canSetPosition;
  const barHtml = showBar
    ? `<div class="hcover__progress" role="progressbar" aria-label="${escapeHtml(
        t("cover.aria.position", "{name} position", { name: vs.name })
      )}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${posVal}"${
        vs.position === null ? " hidden" : ""
      }>
        <div class="hcover__progress-track">
          <div class="hcover__progress-fill" style="width:${posVal}%"></div>
        </div>
      </div>`
    : "";

  const sliderHtml = showSlider
    ? `<div class="hcover__slider-wrap">
        <div class="hcover__slider-header">
          <span class="hcover__slider-title">${escapeHtml(
            t("cover.position_label", "Position")
          )}</span>
          <span class="hcover__slider-val" data-cover-slider-val="position">${posVal}%</span>
        </div>
        <input
          type="range"
          class="hcover__slider"
          data-cover-slider="position"
          min="0"
          max="100"
          step="1"
          value="${posVal}"
          aria-label="${escapeHtml(
            t("cover.aria.position", "{name} position", { name: vs.name })
          )}"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow="${posVal}"
          ${sliderDisabled ? 'disabled aria-disabled="true"' : 'aria-disabled="false"'}
        />
      </div>`
    : "";

  return `<div class="hcover__position">${barHtml}${sliderHtml}</div>`;
}

function renderTiltSectionHtml(vs) {
  if (!vs.showTilt) return "";

  const tiltVal = vs.tiltPosition !== null ? vs.tiltPosition : 0;
  const canSlider = vs.capabilities.canSetTilt;
  const hasTiltBtns =
    vs.capabilities.canOpenTilt ||
    vs.capabilities.canStopTilt ||
    vs.capabilities.canCloseTilt;

  const sliderDisabled = !vs.available || !canSlider;
  const sliderHtml = canSlider
    ? `<div class="hcover__slider-wrap hcover__slider-wrap--tilt">
        <div class="hcover__slider-header">
          <span class="hcover__slider-title">${escapeHtml(
            t("cover.tilt_label", "Tilt")
          )}</span>
          <span class="hcover__slider-val" data-cover-slider-val="tilt">${tiltVal}%</span>
        </div>
        <input
          type="range"
          class="hcover__slider hcover__slider--tilt"
          data-cover-slider="tilt"
          min="0"
          max="100"
          step="1"
          value="${tiltVal}"
          aria-label="${escapeHtml(
            t("cover.aria.tilt", "{name} tilt", { name: vs.name })
          )}"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow="${tiltVal}"
          ${sliderDisabled ? 'disabled aria-disabled="true"' : 'aria-disabled="false"'}
        />
      </div>`
    : "";

  const tiltBtnSpec = [
    {
      action: "open_tilt",
      icon: "mdi:angle-acute",
      label: t("cover.action.open_tilt", "Tilt Open"),
      ariaLabel: t("cover.aria.open_tilt", "Open tilt for {name}", { name: vs.name }),
      enabled: vs.available && vs.capabilities.canOpenTilt,
    },
    {
      action: "stop_tilt",
      icon: "mdi:stop",
      label: t("cover.action.stop_tilt", "Stop Tilt"),
      ariaLabel: t("cover.aria.stop_tilt", "Stop tilt for {name}", { name: vs.name }),
      enabled: vs.available && vs.capabilities.canStopTilt,
    },
    {
      action: "close_tilt",
      icon: "mdi:angle-obtuse",
      label: t("cover.action.close_tilt", "Tilt Close"),
      ariaLabel: t("cover.aria.close_tilt", "Close tilt for {name}", { name: vs.name }),
      enabled: vs.available && vs.capabilities.canCloseTilt,
    },
  ];

  const btnsHtml = hasTiltBtns
    ? `<div class="hcover__tilt-controls" role="group" aria-label="${escapeHtml(
        t("cover.aria.tilt_controls", "{name} tilt controls", { name: vs.name })
      )}">
        ${tiltBtnSpec
          .map(
            (b) =>
              `<button type="button" class="hcover__btn hcover__btn--tilt hcover__btn--${b.action}" data-cover-btn="${b.action}" aria-label="${escapeHtml(
                b.ariaLabel
              )}"${b.enabled ? ' aria-disabled="false"' : ' disabled aria-disabled="true"'}>
                <ha-icon class="hcover__btn-icon" icon="${b.icon}" aria-hidden="true"></ha-icon>
                <span class="hcover__btn-label">${escapeHtml(b.label)}</span>
              </button>`
          )
          .join("")}
      </div>`
    : "";

  return `<div class="hcover__tilt">${sliderHtml}${btnsHtml}</div>`;
}

/**
 * Render complete accessible HTML for a native three-button cover card.
 */
export function renderCoverCardHtml(card, stateObj, hass, opts = {}) {
  const vs = getCoverVisualState(card, stateObj, hass);
  const extraClass = typeof opts.className === "string" && opts.className.trim()
    ? ` ${escapeHtml(opts.className.trim())}`
    : "";

  const classes = [
    "hcover",
    `hcover--${vs.variant}`,
    `hcover--state-${vs.state}`,
    vs.available ? "hcover--available" : "hcover--unavailable",
    vs.isMoving ? "hcover--moving" : "",
    vs.isGroup ? "hcover--group" : "",
    vs.securitySensitive ? "hcover--security" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const posHidden = vs.position === null || !vs.available ? " hidden" : "";
  const tiltHidden = !vs.showTilt || vs.tiltPosition === null || !vs.available ? " hidden" : "";

  const headerHtml = `<div class="hcover__head">
    <button type="button" class="hcover__info" data-cover-action="more-info" aria-label="${escapeHtml(
      `${vs.name}: ${vs.stateText}`
    )}">
      <span class="hcover__icon-wrap">
        <ha-icon class="hcover__icon" icon="${escapeHtml(vs.icon)}" aria-hidden="true"></ha-icon>
      </span>
      <span class="hcover__meta">
        <span class="hcover__name">${escapeHtml(vs.name)}</span>
        <span class="hcover__status">
          <span class="hcover__state-label">${escapeHtml(vs.stateLabel)}</span>
          <span class="hcover__pos-pill"${posHidden}>${escapeHtml(vs.positionText)}</span>
          <span class="hcover__tilt-pill"${tiltHidden}>${escapeHtml(vs.tiltText)}</span>
        </span>
      </span>
    </button>
    <span class="hcover__sending-indicator" aria-hidden="true"></span>
  </div>`;

  const positionHtml = renderPositionSectionHtml(vs);
  const tiltHtml = renderTiltSectionHtml(vs);

  const controlsHtml = `<div class="hcover__controls" role="group" aria-label="${escapeHtml(
    t("cover.aria.controls", "{name} controls", { name: vs.name })
  )}">
    ${renderButtonHtml(vs.buttons.open, vs.variant)}
    ${renderButtonHtml(vs.buttons.stop, vs.variant)}
    ${renderButtonHtml(vs.buttons.close, vs.variant)}
  </div>`;

  return `<div class="${classes}${extraClass}" data-cover-card="1" data-card-id="${escapeHtml(
    vs.cardId
  )}" data-entity-id="${escapeHtml(vs.entityId)}" data-variant="${escapeHtml(
    vs.variant
  )}" data-state="${escapeHtml(vs.state)}" role="group" aria-label="${escapeHtml(
    vs.name
  )}">
  ${headerHtml}
  ${positionHtml}
  ${tiltHtml}
  ${controlsHtml}
</div>`;
}

// ---------------------------------------------------------------------------
// 8. Targeted In-Place DOM Updates
// ---------------------------------------------------------------------------

function setButtonState(btn, enabled, active, ariaLabel) {
  if (!btn) return;
  btn.disabled = !enabled;
  if (enabled) {
    btn.removeAttribute?.("disabled");
    btn.setAttribute?.("aria-disabled", "false");
  } else {
    btn.setAttribute?.("disabled", "");
    btn.setAttribute?.("aria-disabled", "true");
  }
  if (ariaLabel && btn.getAttribute?.("aria-label") !== ariaLabel) {
    btn.setAttribute?.("aria-label", ariaLabel);
  }
  btn.classList?.toggle("hcover__btn--active", Boolean(active));
}

/**
 * Perform targeted in-place DOM updates on an existing cover card element
 * when `hass` state updates arrive — preserving element identity, focus,
 * transient `.sending` feedback, and active range slider drags.
 */
export function updateCoverCardDom(el, card, stateObj, hass, opts = {}) {
  if (!el) return false;

  const root =
    el.dataset?.coverCard === "1" || el.getAttribute?.("data-cover-card") === "1"
      ? el
      : el.querySelector?.("[data-cover-card='1']") || null;

  if (!root) return false;

  const vs = getCoverVisualState(card, stateObj, hass);

  // Update root data attributes & state classes while preserving transient classes (e.g. .sending)
  if (root.dataset) {
    root.dataset.state = vs.state;
    root.dataset.variant = vs.variant;
    root.dataset.entityId = vs.entityId;
  } else {
    root.setAttribute?.("data-state", vs.state);
    root.setAttribute?.("data-variant", vs.variant);
    root.setAttribute?.("data-entity-id", vs.entityId);
  }
  root.setAttribute?.("aria-label", vs.name);

  if (root.classList) {
    for (const s of VALID_STATES) {
      root.classList.toggle(`hcover--state-${s}`, vs.state === s);
    }
    for (const v of COVER_VARIANTS) {
      root.classList.toggle(`hcover--${v}`, vs.variant === v);
    }
    root.classList.toggle("hcover--available", vs.available);
    root.classList.toggle("hcover--unavailable", !vs.available);
    root.classList.toggle("hcover--moving", vs.isMoving);
    root.classList.toggle("hcover--group", vs.isGroup);
    root.classList.toggle("hcover--security", vs.securitySensitive);
  }

  // Header info button & icon
  const infoBtn = root.querySelector?.(".hcover__info");
  if (infoBtn) {
    infoBtn.setAttribute?.("aria-label", `${vs.name}: ${vs.stateText}`);
  }

  const iconEl = root.querySelector?.(".hcover__icon");
  if (iconEl) {
    if ("icon" in iconEl) iconEl.icon = vs.icon;
    iconEl.setAttribute?.("icon", vs.icon);
  }

  const nameEl = root.querySelector?.(".hcover__name");
  if (nameEl && nameEl.textContent !== vs.name) {
    nameEl.textContent = vs.name;
  }

  const stateEl = root.querySelector?.(".hcover__state-label");
  if (stateEl && stateEl.textContent !== vs.stateLabel) {
    stateEl.textContent = vs.stateLabel;
  }

  const posPill = root.querySelector?.(".hcover__pos-pill");
  if (posPill) {
    const showPos = vs.available && vs.position !== null;
    posPill.hidden = !showPos;
    if (showPos) posPill.removeAttribute?.("hidden");
    else posPill.setAttribute?.("hidden", "");
    if (posPill.textContent !== vs.positionText) {
      posPill.textContent = vs.positionText;
    }
  }

  const tiltPill = root.querySelector?.(".hcover__tilt-pill");
  if (tiltPill) {
    const showTiltPill = vs.available && vs.showTilt && vs.tiltPosition !== null;
    tiltPill.hidden = !showTiltPill;
    if (showTiltPill) tiltPill.removeAttribute?.("hidden");
    else tiltPill.setAttribute?.("hidden", "");
    if (tiltPill.textContent !== vs.tiltText) {
      tiltPill.textContent = vs.tiltText;
    }
  }

  // Position progress bar
  const progress = root.querySelector?.(".hcover__progress");
  if (progress) {
    const hasPos = vs.available && vs.position !== null;
    progress.hidden = !hasPos;
    if (hasPos) {
      progress.removeAttribute?.("hidden");
      progress.setAttribute?.("aria-valuenow", String(vs.position));
    } else {
      progress.setAttribute?.("hidden", "");
    }
    const fill = progress.querySelector?.(".hcover__progress-fill");
    if (fill && fill.style) {
      fill.style.width = `${vs.position ?? 0}%`;
    }
  }

  // Position range slider — skip value update while user is actively dragging
  const posSlider = root.querySelector?.("[data-cover-slider='position']");
  if (posSlider) {
    const disabled = !vs.available || !vs.capabilities.canSetPosition;
    posSlider.disabled = disabled;
    if (disabled) {
      posSlider.setAttribute?.("disabled", "");
      posSlider.setAttribute?.("aria-disabled", "true");
    } else {
      posSlider.removeAttribute?.("disabled");
      posSlider.setAttribute?.("aria-disabled", "false");
    }

    const isDragging = posSlider.dataset?.dragging === "1";
    if (!isDragging && vs.position !== null) {
      const nextVal = String(vs.position);
      if (String(posSlider.value) !== nextVal) {
        posSlider.value = nextVal;
      }
      posSlider.setAttribute?.("aria-valuenow", nextVal);
      const valEl = root.querySelector?.("[data-cover-slider-val='position']");
      if (valEl) valEl.textContent = `${vs.position}%`;
    }
  }

  // Tilt range slider — skip value update while user is actively dragging
  const tiltSlider = root.querySelector?.("[data-cover-slider='tilt']");
  if (tiltSlider) {
    const disabled = !vs.available || !vs.capabilities.canSetTilt;
    tiltSlider.disabled = disabled;
    if (disabled) {
      tiltSlider.setAttribute?.("disabled", "");
      tiltSlider.setAttribute?.("aria-disabled", "true");
    } else {
      tiltSlider.removeAttribute?.("disabled");
      tiltSlider.setAttribute?.("aria-disabled", "false");
    }

    const isDragging = tiltSlider.dataset?.dragging === "1";
    if (!isDragging && vs.tiltPosition !== null) {
      const nextVal = String(vs.tiltPosition);
      if (String(tiltSlider.value) !== nextVal) {
        tiltSlider.value = nextVal;
      }
      tiltSlider.setAttribute?.("aria-valuenow", nextVal);
      const valEl = root.querySelector?.("[data-cover-slider-val='tilt']");
      if (valEl) valEl.textContent = `${vs.tiltPosition}%`;
    }
  }

  // Primary Open / Stop / Close buttons
  setButtonState(
    root.querySelector?.("[data-cover-btn='open']"),
    vs.buttons.open.enabled,
    vs.buttons.open.active,
    vs.buttons.open.ariaLabel
  );
  setButtonState(
    root.querySelector?.("[data-cover-btn='stop']"),
    vs.buttons.stop.enabled,
    vs.buttons.stop.active,
    vs.buttons.stop.ariaLabel
  );
  setButtonState(
    root.querySelector?.("[data-cover-btn='close']"),
    vs.buttons.close.enabled,
    vs.buttons.close.active,
    vs.buttons.close.ariaLabel
  );

  // Optional Tilt buttons
  setButtonState(
    root.querySelector?.("[data-cover-btn='open_tilt']"),
    vs.available && vs.capabilities.canOpenTilt,
    false,
    t("cover.aria.open_tilt", "Open tilt for {name}", { name: vs.name })
  );
  setButtonState(
    root.querySelector?.("[data-cover-btn='stop_tilt']"),
    vs.available && vs.capabilities.canStopTilt,
    false,
    t("cover.aria.stop_tilt", "Stop tilt for {name}", { name: vs.name })
  );
  setButtonState(
    root.querySelector?.("[data-cover-btn='close_tilt']"),
    vs.available && vs.capabilities.canCloseTilt,
    false,
    t("cover.aria.close_tilt", "Close tilt for {name}", { name: vs.name })
  );

  return true;
}

// ---------------------------------------------------------------------------
// 9. Event Delegation, Debouncing & Transient Feedback
// ---------------------------------------------------------------------------

/**
 * Attach delegated click, keyboard, and debounced range-slider event listeners
 * to `container`. Returns a `detach()` cleanup function that removes all listeners
 * and clears all pending timers.
 */
export function attachCoverCardEvents(
  container,
  getCardFn,
  getHassFn,
  confirmFn,
  options = {}
) {
  if (!container || typeof container.addEventListener !== "function") {
    return () => {};
  }

  const debounceMs =
    typeof options.debounceMs === "number" && options.debounceMs >= 0
      ? options.debounceMs
      : 220;
  const feedbackMs =
    typeof options.feedbackMs === "number" && options.feedbackMs >= 0
      ? options.feedbackMs
      : 600;

  const sliderTimers = new Map();
  const lastDispatchedSliderVal = new WeakMap();
  const feedbackTimers = new Map();

  function triggerSendingFeedback(cardEl, btnEl) {
    if (!cardEl) return;
    cardEl.classList?.add("sending");
    btnEl?.classList?.add("sending");

    const existing = feedbackTimers.get(cardEl);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
      cardEl.classList?.remove("sending");
      btnEl?.classList?.remove("sending");
      feedbackTimers.delete(cardEl);
    }, feedbackMs);
    feedbackTimers.set(cardEl, timer);
  }

  function resolveContext(cardEl) {
    const cardId = cardEl?.dataset?.cardId || cardEl?.getAttribute?.("data-card-id") || "";
    const entityIdAttr =
      cardEl?.dataset?.entityId || cardEl?.getAttribute?.("data-entity-id") || "";
    const card =
      typeof getCardFn === "function"
        ? getCardFn(cardId, entityIdAttr, cardEl)
        : { id: cardId, entity: entityIdAttr, options: {} };
    const hass = typeof getHassFn === "function" ? getHassFn() : null;
    const groupIds = getGroupEntityIds(card);
    const targetEntity = groupIds || card?.entity || entityIdAttr;
    return { card, hass, targetEntity };
  }

  async function dispatchButtonAction(cardEl, btnEl) {
    if (!cardEl || !btnEl) return;
    if (btnEl.disabled || btnEl.getAttribute?.("aria-disabled") === "true") {
      return;
    }

    const action = btnEl.dataset?.coverBtn || btnEl.getAttribute?.("data-cover-btn");
    if (!action) return;

    const { card, hass, targetEntity } = resolveContext(cardEl);
    const confirmOpen = Boolean(card?.options?.confirm_open);

    // If confirmation is NOT required, show transient feedback immediately.
    // If confirmation IS required, only show feedback after user approves.
    let wrappedConfirmFn = confirmFn;
    if (action === "open" && confirmOpen) {
      wrappedConfirmFn = async (msg, ctx) => {
        const fn =
          typeof confirmFn === "function"
            ? confirmFn
            : typeof globalThis !== "undefined" && typeof globalThis.confirm === "function"
              ? (m) => globalThis.confirm(m)
              : null;
        if (!fn) return false;
        const ok = await fn(msg, ctx);
        if (ok) triggerSendingFeedback(cardEl, btnEl);
        return ok;
      };
    } else {
      triggerSendingFeedback(cardEl, btnEl);
    }

    const result = await executeCoverAction(
      hass,
      targetEntity,
      action,
      {},
      {
        card,
        confirmOpen,
        confirmFn: wrappedConfirmFn,
        name: card?.name,
      }
    );

    if (typeof options.onActionResult === "function") {
      options.onActionResult(result, { card, action, cardEl, buttonEl: btnEl });
    }
  }

  async function dispatchSliderAction(cardEl, sliderEl, { force = false } = {}) {
    if (!cardEl || !sliderEl) return;
    if (sliderEl.disabled || sliderEl.getAttribute?.("aria-disabled") === "true") {
      return;
    }

    const kind =
      sliderEl.dataset?.coverSlider || sliderEl.getAttribute?.("data-cover-slider");
    const action = kind === "tilt" ? "set_tilt_position" : "set_position";
    const value = clampPercent(sliderEl.value);
    if (value === null) return;

    if (!force && lastDispatchedSliderVal.get(sliderEl) === value) {
      return;
    }
    lastDispatchedSliderVal.set(sliderEl, value);

    const { card, hass, targetEntity } = resolveContext(cardEl);
    triggerSendingFeedback(cardEl, null);

    const params =
      action === "set_tilt_position" ? { tilt_position: value } : { position: value };
    const result = await executeCoverAction(hass, targetEntity, action, params, {
      card,
      name: card?.name,
    });

    if (typeof options.onActionResult === "function") {
      options.onActionResult(result, { card, action, value, cardEl, sliderEl });
    }
  }

  function handleClick(event) {
    const target = event.target;
    if (!target || typeof target.closest !== "function") return;

    const btn = target.closest("[data-cover-btn]");
    if (btn && container.contains(btn)) {
      const cardEl = btn.closest("[data-cover-card='1']");
      if (cardEl) {
        event.stopPropagation?.();
        dispatchButtonAction(cardEl, btn);
      }
      return;
    }

    const infoBtn = target.closest("[data-cover-action='more-info']");
    if (infoBtn && container.contains(infoBtn)) {
      const cardEl = infoBtn.closest("[data-cover-card='1']");
      if (cardEl && typeof options.onMoreInfo === "function") {
        event.stopPropagation?.();
        const { card, targetEntity } = resolveContext(cardEl);
        const primaryId = Array.isArray(targetEntity) ? targetEntity[0] : targetEntity;
        options.onMoreInfo(primaryId, card, cardEl);
      }
    }
  }

  function handleKeyDown(event) {
    const target = event.target;
    if (!target || typeof target.closest !== "function") return;

    const btn = target.closest("[data-cover-btn]");
    if (!btn || !container.contains(btn)) return;

    if (event.key === "Enter" || event.key === " ") {
      if (btn.disabled || btn.getAttribute?.("aria-disabled") === "true") return;
      event.preventDefault?.();
      event.stopPropagation?.();
      const cardEl = btn.closest("[data-cover-card='1']");
      if (cardEl) {
        dispatchButtonAction(cardEl, btn);
      }
      return;
    }

    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      const group = btn.closest(".hcover__controls, .hcover__tilt-controls");
      if (!group) return;
      const buttons = Array.from(group.querySelectorAll("[data-cover-btn]")).filter(
        (b) => !b.disabled && b.getAttribute?.("aria-disabled") !== "true"
      );
      const idx = buttons.indexOf(btn);
      if (idx === -1 || buttons.length < 2) return;
      const delta = event.key === "ArrowRight" ? 1 : -1;
      const next = buttons[(idx + delta + buttons.length) % buttons.length];
      event.preventDefault?.();
      next?.focus?.();
    }
  }

  function handleDragStart(event) {
    const slider = event.target?.closest?.("[data-cover-slider]");
    if (!slider || !container.contains(slider)) return;
    if (slider.dataset) slider.dataset.dragging = "1";
    else slider.setAttribute?.("data-dragging", "1");
    lastDispatchedSliderVal.delete(slider);
  }

  function handleDragEnd(event) {
    const slider = event.target?.closest?.("[data-cover-slider]");
    if (!slider || !container.contains(slider)) return;
    if (slider.dataset) slider.dataset.dragging = "0";
    else slider.setAttribute?.("data-dragging", "0");
  }

  function handleSliderInput(event) {
    const slider = event.target?.closest?.("[data-cover-slider]");
    if (!slider || !container.contains(slider)) return;
    const cardEl = slider.closest("[data-cover-card='1']");
    if (!cardEl) return;

    if (slider.dataset) slider.dataset.dragging = "1";
    else slider.setAttribute?.("data-dragging", "1");

    const kind =
      slider.dataset?.coverSlider || slider.getAttribute?.("data-cover-slider");
    const val = clampPercent(slider.value);
    if (val !== null) {
      slider.setAttribute?.("aria-valuenow", String(val));
      const valEl = cardEl.querySelector?.(`[data-cover-slider-val='${kind}']`);
      if (valEl) valEl.textContent = `${val}%`;
      if (kind === "position") {
        const fill = cardEl.querySelector?.(".hcover__progress-fill");
        if (fill && fill.style) fill.style.width = `${val}%`;
      }
    }

    // Debounce service dispatch so continuous dragging never spams HA
    const existing = sliderTimers.get(slider);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
      sliderTimers.delete(slider);
      dispatchSliderAction(cardEl, slider);
    }, debounceMs);
    sliderTimers.set(slider, timer);
  }

  function handleSliderChange(event) {
    const slider = event.target?.closest?.("[data-cover-slider]");
    if (!slider || !container.contains(slider)) return;
    const cardEl = slider.closest("[data-cover-card='1']");
    if (!cardEl) return;

    if (slider.dataset) slider.dataset.dragging = "0";
    else slider.setAttribute?.("data-dragging", "0");

    const existing = sliderTimers.get(slider);
    if (existing) {
      clearTimeout(existing);
      sliderTimers.delete(slider);
    }

    dispatchSliderAction(cardEl, slider);
  }

  container.addEventListener("click", handleClick);
  container.addEventListener("keydown", handleKeyDown);
  container.addEventListener("pointerdown", handleDragStart);
  container.addEventListener("pointerup", handleDragEnd);
  container.addEventListener("pointercancel", handleDragEnd);
  container.addEventListener("input", handleSliderInput);
  container.addEventListener("change", handleSliderChange);

  return function detach() {
    container.removeEventListener("click", handleClick);
    container.removeEventListener("keydown", handleKeyDown);
    container.removeEventListener("pointerdown", handleDragStart);
    container.removeEventListener("pointerup", handleDragEnd);
    container.removeEventListener("pointercancel", handleDragEnd);
    container.removeEventListener("input", handleSliderInput);
    container.removeEventListener("change", handleSliderChange);

    for (const timer of sliderTimers.values()) clearTimeout(timer);
    sliderTimers.clear();

    for (const timer of feedbackTimers.values()) clearTimeout(timer);
    feedbackTimers.clear();
  };
}

// ---------------------------------------------------------------------------
// 10. Stylesheet (Hemma Glass & Minimal Design Tokens)
// ---------------------------------------------------------------------------

export const COVER_CARD_CSS = `
.hcover {
  --hcover-bg: var(--hemma-card-bg, rgba(255, 255, 255, 0.12));
  --hcover-border: rgba(255, 255, 255, 0.14);
  --hcover-ink: var(--ink, #ffffff);
  --hcover-ink-2: var(--ink-2, rgba(255, 255, 255, 0.72));
  --hcover-accent: var(--acc, #0a84ff);
  --hcover-radius: var(--hemma-radius, 20px);
  --hcover-btn-bg: rgba(255, 255, 255, 0.12);
  --hcover-btn-bg-hover: rgba(255, 255, 255, 0.2);
  --hcover-btn-bg-active: rgba(255, 255, 255, 0.28);
  --hcover-track: rgba(255, 255, 255, 0.16);
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 14px;
  border-radius: var(--hcover-radius);
  background: var(--hcover-bg);
  border: 1px solid var(--hcover-border);
  color: var(--hcover-ink);
  font-family: var(--hemma-font, inherit);
  -webkit-backdrop-filter: blur(22px) saturate(1.4);
  backdrop-filter: blur(22px) saturate(1.4);
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  min-width: 0;
  container-type: inline-size;
  transition: background-color 0.25s ease, border-color 0.25s ease, opacity 0.25s ease;
}

.hcover--unavailable {
  opacity: 0.72;
}

.hcover--moving {
  border-color: color-mix(in srgb, var(--hcover-accent) 55%, transparent);
}

.hcover.sending {
  border-color: color-mix(in srgb, var(--hcover-accent) 75%, transparent);
}

/* Header */
.hcover__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
}

.hcover__info {
  appearance: none;
  background: none;
  border: 0;
  padding: 0;
  margin: 0;
  color: inherit;
  font: inherit;
  text-align: left;
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1 1 auto;
  cursor: pointer;
  border-radius: 12px;
}

.hcover__info:focus-visible {
  outline: 2px solid var(--hcover-accent);
  outline-offset: 3px;
}

.hcover__icon-wrap {
  flex: 0 0 auto;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: rgba(255, 255, 255, 0.14);
  color: var(--hemma-icon-color, var(--hcover-ink));
  transition: background-color 0.25s ease, color 0.25s ease;
}

.hcover--state-open .hcover__icon-wrap,
.hcover--moving .hcover__icon-wrap {
  background: color-mix(in srgb, var(--hcover-accent) 26%, transparent);
  color: var(--hcover-accent);
}

.hcover--unavailable .hcover__icon-wrap {
  background: rgba(255, 255, 255, 0.08);
  color: var(--hcover-ink-2);
}

.hcover__icon {
  --mdc-icon-size: 20px;
  width: 20px;
  height: 20px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.hcover__meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1 1 auto;
}

.hcover__name {
  font-size: calc(14px * var(--hemma-font-scale, 1));
  font-weight: 600;
  line-height: 1.25;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.hcover__status {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: calc(12px * var(--hemma-font-scale, 1));
  font-weight: 500;
  line-height: 1.2;
  color: var(--hcover-ink-2);
}

.hcover__pos-pill,
.hcover__tilt-pill {
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
  color: var(--hcover-ink);
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.hcover__pos-pill[hidden],
.hcover__tilt-pill[hidden] {
  display: none;
}

/* Transient sending indicator (never fabricates cover state) */
.hcover__sending-indicator {
  flex: 0 0 auto;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 2px solid transparent;
  border-top-color: var(--hcover-accent);
  border-right-color: var(--hcover-accent);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.15s ease;
}

.hcover.sending .hcover__sending-indicator {
  opacity: 1;
  animation: hcover-spin 0.65s linear infinite;
}

@keyframes hcover-spin {
  to {
    transform: rotate(360deg);
  }
}

/* Position progress bar & sliders */
.hcover__position,
.hcover__tilt {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.hcover__progress[hidden] {
  display: none;
}

.hcover__progress-track {
  width: 100%;
  height: 6px;
  border-radius: 999px;
  background: var(--hcover-track);
  overflow: hidden;
}

.hcover__progress-fill {
  height: 100%;
  border-radius: 999px;
  background: var(--hcover-accent);
  transition: width 0.25s ease;
}

.hcover__slider-wrap {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.hcover__slider-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  font-weight: 600;
  color: var(--hcover-ink-2);
}

.hcover__slider-val {
  color: var(--hcover-ink);
  font-variant-numeric: tabular-nums;
}

.hcover__slider {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 28px;
  background: transparent;
  margin: 0;
  cursor: pointer;
  touch-action: pan-y;
}

.hcover__slider:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.hcover__slider::-webkit-slider-runnable-track {
  height: 6px;
  border-radius: 999px;
  background: var(--hcover-track);
}

.hcover__slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 20px;
  height: 20px;
  margin-top: -7px;
  border-radius: 50%;
  background: var(--hcover-ink);
  border: 2px solid var(--hcover-accent);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.28);
}

.hcover__slider::-moz-range-track {
  height: 6px;
  border-radius: 999px;
  background: var(--hcover-track);
}

.hcover__slider::-moz-range-thumb {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--hcover-ink);
  border: 2px solid var(--hcover-accent);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.28);
}

.hcover__slider:focus-visible {
  outline: 2px solid var(--hcover-accent);
  outline-offset: 2px;
  border-radius: 8px;
}

/* Primary Three-Button Controls (Open / Stop / Close) */
.hcover__controls,
.hcover__tilt-controls {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  width: 100%;
}

.hcover__btn {
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: calc(var(--hcover-radius) * 0.62);
  background: var(--hcover-btn-bg);
  color: var(--hcover-ink);
  font-family: inherit;
  font-size: calc(12px * var(--hemma-font-scale, 1));
  font-weight: 600;
  line-height: 1;
  min-width: 44px;
  min-height: 44px;
  padding: 6px 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  cursor: pointer;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
  transition: background-color 0.15s ease, transform 0.1s ease, border-color 0.15s ease, opacity 0.15s ease;
}

.hcover__btn:hover:not(:disabled) {
  background: var(--hcover-btn-bg-hover);
}

.hcover__btn:active:not(:disabled) {
  transform: scale(0.97);
  background: var(--hcover-btn-bg-active);
}

.hcover__btn:focus-visible {
  outline: 2px solid var(--hcover-accent);
  outline-offset: 2px;
}

.hcover__btn:disabled,
.hcover__btn[aria-disabled="true"] {
  opacity: 0.36;
  cursor: not-allowed;
}

.hcover__btn--active {
  background: color-mix(in srgb, var(--hcover-accent) 28%, transparent);
  border-color: color-mix(in srgb, var(--hcover-accent) 60%, transparent);
  color: var(--hcover-ink);
}

.hcover__btn.sending {
  background: color-mix(in srgb, var(--hcover-accent) 34%, transparent);
  border-color: var(--hcover-accent);
}

.hcover__btn-icon {
  --mdc-icon-size: 18px;
  width: 18px;
  height: 18px;
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.hcover__confirm-icon {
  --mdc-icon-size: 13px;
  width: 13px;
  height: 13px;
  opacity: 0.72;
  flex: 0 0 auto;
}

.hcover__btn-label {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Variant 1: Compact */
.hcover--compact {
  flex-direction: row;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
}

.hcover--compact .hcover__head {
  flex: 1 1 42%;
  min-width: 110px;
}

.hcover--compact .hcover__icon-wrap {
  width: 34px;
  height: 34px;
}

.hcover--compact .hcover__controls {
  flex: 0 1 auto;
  width: auto;
  gap: 6px;
}

.hcover--compact .hcover__btn {
  padding: 4px 8px;
  font-size: 11px;
  flex-direction: column;
  gap: 2px;
}

@container (max-width: 320px) {
  .hcover--compact {
    flex-direction: column;
    align-items: stretch;
  }
  .hcover--compact .hcover__controls {
    width: 100%;
  }
}

/* Variant 2: Standard */
.hcover--standard {
  gap: 10px;
  padding: 12px 14px;
}

@container (max-width: 240px) {
  .hcover--standard .hcover__btn {
    flex-direction: column;
    gap: 2px;
    padding: 4px 4px;
    font-size: 11px;
  }
}

/* Variant 3: Expanded */
.hcover--expanded {
  gap: 14px;
  padding: 16px;
}

.hcover--expanded .hcover__icon-wrap {
  width: 46px;
  height: 46px;
}

.hcover--expanded .hcover__icon {
  --mdc-icon-size: 24px;
  width: 24px;
  height: 24px;
}

.hcover--expanded .hcover__name {
  font-size: calc(16px * var(--hemma-font-scale, 1));
}

.hcover--expanded .hcover__status {
  font-size: calc(13px * var(--hemma-font-scale, 1));
}

.hcover--expanded .hcover__btn {
  min-height: 48px;
  font-size: calc(13px * var(--hemma-font-scale, 1));
  gap: 6px;
}

/* Variant 4: Full-Width (Garage / Gate Mobile Control Banner) */
.hcover--full-width {
  gap: 14px;
  padding: 16px 18px;
}

.hcover--full-width .hcover__icon-wrap {
  width: 50px;
  height: 50px;
}

.hcover--full-width .hcover__icon {
  --mdc-icon-size: 26px;
  width: 26px;
  height: 26px;
}

.hcover--full-width .hcover__name {
  font-size: calc(17px * var(--hemma-font-scale, 1));
  font-weight: 700;
}

.hcover--full-width .hcover__status {
  font-size: calc(13px * var(--hemma-font-scale, 1));
}

.hcover--full-width .hcover__controls {
  gap: 12px;
}

.hcover--full-width .hcover__btn {
  min-height: 52px;
  font-size: calc(14px * var(--hemma-font-scale, 1));
  font-weight: 700;
  gap: 8px;
  border-radius: calc(var(--hcover-radius) * 0.72);
}

.hcover--full-width .hcover__btn-icon {
  --mdc-icon-size: 20px;
  width: 20px;
  height: 20px;
}

/* Adaptive Grid Container Density Hints */
.hgrid-compact .hcover:not(.hcover--expanded):not(.hcover--full-width) {
  padding: 8px 10px;
  gap: 8px;
}

.hgrid-compact .hcover .hcover__btn {
  flex-direction: column;
  gap: 2px;
  padding: 4px;
  font-size: 11px;
}

.hgrid-full .hcover .hcover__controls {
  gap: 12px;
}

.hgrid-full .hcover .hcover__btn {
  min-height: 50px;
}

/* Light Theme Adaptation */
:host(.lt) .hcover,
:host(.is-light) .hcover {
  --hcover-bg: var(--hemma-card-bg, rgba(255, 255, 255, 0.78));
  --hcover-border: rgba(15, 23, 42, 0.08);
  --hcover-ink: var(--ink, #111827);
  --hcover-ink-2: var(--ink-2, rgba(17, 24, 39, 0.62));
  --hcover-btn-bg: rgba(15, 23, 42, 0.06);
  --hcover-btn-bg-hover: rgba(15, 23, 42, 0.11);
  --hcover-btn-bg-active: rgba(15, 23, 42, 0.16);
  --hcover-track: rgba(15, 23, 42, 0.12);
}

:host(.lt) .hcover__icon-wrap,
:host(.is-light) .hcover__icon-wrap {
  background: rgba(15, 23, 42, 0.07);
}

:host(.lt) .hcover__pos-pill,
:host(.lt) .hcover__tilt-pill,
:host(.is-light) .hcover__pos-pill,
:host(.is-light) .hcover__tilt-pill {
  background: rgba(15, 23, 42, 0.08);
}

:host(.lt) .hcover__btn,
:host(.is-light) .hcover__btn {
  border-color: rgba(15, 23, 42, 0.08);
}

/* Minimal & Performance Modes */
:host(.mini) .hcover,
:host(.perf) .hcover {
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
}

@media (prefers-reduced-motion: reduce) {
  .hcover,
  .hcover__btn,
  .hcover__icon-wrap,
  .hcover__progress-fill {
    transition: none;
  }
  .hcover.sending .hcover__sending-indicator {
    animation: none;
  }
}
`;
