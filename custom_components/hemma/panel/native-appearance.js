/**
 * Hemma Native Dashboard — Appearance, Theme Engine & Hero Header Formatting
 * Pure ES module (browser + Node.js v26 compatible, zero build dependencies).
 */

export const ACCENT_PRESETS = Object.freeze({
  orange: "#FF9230",
  teal: "#00C3D0",
  blue: "#0A84FF",
  indigo: "#5E5CE6",
  purple: "#BF5AF2",
  pink: "#FF375F",
  red: "#FF453A",
  yellow: "#FFCC00",
  amber: "#FFB340",
  green: "#30D158",
  mint: "#63E6E2",
  coral: "#FF6F61",
  white: "#FFFFFF",
  background: "background",
});

export const PALETTE_PRESETS = Object.freeze({
  lagoon: Object.freeze(["#9fdcd6", "#3f9aa6", "#7fc8e8", "#1d4f6e"]),
  sunset: Object.freeze(["#f5cf8e", "#d98a74", "#e9a3a8", "#6b3b5a"]),
  orchard: Object.freeze(["#d3e3a1", "#86ab7c", "#eed98a", "#3e5f4a"]),
  mist: Object.freeze(["#c9d4e2", "#8696ab", "#b8b2d6", "#3e4a5e"]),
  ember: Object.freeze(["#eebf94", "#c07b5c", "#e5b65f", "#4f3027"]),
  slate: Object.freeze(["#c4c8cf", "#7c838e", "#cdbfae", "#30343c"]),
  dune: Object.freeze(["#ecd5b8", "#bf9a7e", "#e9bcb0", "#5a4334"]),
  harbor: Object.freeze(["#c3d3df", "#6a8ca3", "#9fc6c8", "#1f3a4f"]),
  dynamic: Object.freeze(["#c2e3e3", "#5f9fb2", "#a3d3df", "#214c64"]),
});

const DYNAMIC_TIME_STOPS = Object.freeze([
  { hour: 4.5, cols: ["#8a90bd", "#4d5688", "#a88bb2", "#1c2240"] },
  { hour: 6.5, cols: ["#f1c6b5", "#b28d9f", "#efcfae", "#3e3b5f"] },
  { hour: 9.0, cols: ["#d3e4e9", "#84abc0", "#eadcc6", "#30495f"] },
  { hour: 12.5, cols: ["#c2e3e3", "#5f9fb2", "#a3d3df", "#214c64"] },
  { hour: 16.5, cols: ["#e6e0c4", "#a0ae9c", "#efd5a2", "#3f5049"] },
  { hour: 18.5, cols: ["#f2b291", "#bf6c70", "#e8959d", "#4a2d48"] },
  { hour: 20.5, cols: ["#707ba9", "#404b79", "#8b709f", "#182039"] },
  { hour: 22.5, cols: ["#4a587c", "#2b3657", "#4e4a72", "#10162a"] },
]);

export const BG_COLORS = Object.freeze({
  gray: Object.freeze({ light: "#97a9ae", dark: "#49575c", deep: "#5d6a6e" }),
  sand: Object.freeze({ light: "#c8b9a2", dark: "#5b564e", deep: "#6f6656" }),
  sage: Object.freeze({ light: "#a3b29a", dark: "#4c5944", deep: "#606b59" }),
  blue: Object.freeze({ light: "#93a7c2", dark: "#44556d", deep: "#59697c" }),
  rose: Object.freeze({ light: "#c6a9ad", dark: "#654d51", deep: "#776366" }),
  lavender: Object.freeze({ light: "#afa9c9", dark: "#56506a", deep: "#6a657c" }),
  sea: Object.freeze({ light: "#90b7b6", dark: "#395c5b", deep: "#506d6d" }),
  clay: Object.freeze({ light: "#cea796", dark: "#684e42", deep: "#7e6255" }),
  plum: Object.freeze({ light: "#c0a0b4", dark: "#664b5c", deep: "#78616f" }),
  honey: Object.freeze({ light: "#cab992", dark: "#5c543f", deep: "#72674a" }),
});

export const FONT_STACKS = Object.freeze({
  default: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, system-ui, sans-serif',
  hanken: '"Hanken Grotesk", -apple-system, BlinkMacSystemFont, system-ui, sans-serif',
  "hanken-grotesk": '"Hanken Grotesk", -apple-system, BlinkMacSystemFont, system-ui, sans-serif',
  inter: '"Inter", -apple-system, BlinkMacSystemFont, system-ui, sans-serif',
  system: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
});

export const SPACING_PRESETS = Object.freeze({
  compact: Object.freeze({ gap: 8, pad: 12, section_gap: 18 }),
  normal: Object.freeze({ gap: 12, pad: 16, section_gap: 26 }),
  relaxed: Object.freeze({ gap: 16, pad: 22, section_gap: 34 }),
});

const WEATHER_ICON_MAP = Object.freeze({
  "clear-night": "clear-night",
  sunny: "clear-day",
  cloudy: "cloudy",
  partlycloudy: "partly-cloudy-day",
  fog: "fog",
  hail: "weather-mixed",
  lightning: "thunder",
  "lightning-rainy": "lightning-rainy",
  pouring: "rain-heavy",
  rainy: "rain",
  snowy: "snow",
  "snowy-rainy": "weather-mixed",
  windy: "wind",
  "windy-variant": "wind",
  exceptional: "cloudy",
});

const WEATHER_LABELS = Object.freeze({
  "clear-night": "Clear",
  sunny: "Sunny",
  cloudy: "Cloudy",
  partlycloudy: "Partly Cloudy",
  fog: "Fog",
  hail: "Hail",
  lightning: "Lightning",
  "lightning-rainy": "Thunderstorm",
  pouring: "Heavy Rain",
  rainy: "Rain",
  snowy: "Snow",
  "snowy-rainy": "Sleet",
  windy: "Windy",
  "windy-variant": "Windy",
  exceptional: "Exceptional",
});

function t(key, fallback, vars) {
  if (typeof globalThis !== "undefined" && typeof globalThis._hemmaT === "function") {
    return globalThis._hemmaT(key, fallback, vars);
  }
  return String(fallback).replace(/\{(\w+)\}/g, (m, p) => (vars && p in vars ? String(vars[p]) : m));
}

function clamp(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function hexToRgb(hex) {
  const clean = String(hex || "").replace(/^#/, "").trim();
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (clean.length === 6) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return null;
}

function mixRgb(a, b, ratio) {
  const r = Math.max(0, Math.min(1, ratio));
  return [
    Math.round(a[0] * r + b[0] * (1 - r)),
    Math.round(a[1] * r + b[1] * (1 - r)),
    Math.round(a[2] * r + b[2] * (1 - r)),
  ];
}

function rgbCss(rgb) {
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
}

function normalizeViewport(viewport) {
  const v = String(viewport || "desktop").toLowerCase();
  if (v === "mobile" || v === "phone") return "mobile";
  if (v === "tablet") return "tablet";
  return "desktop";
}

function resolveDarkMode(themeMode, explicitIsDark, hass) {
  const mode = String(themeMode || "auto").toLowerCase();
  if (mode === "dark") return true;
  if (mode === "light") return false;
  if (typeof explicitIsDark === "boolean") return explicitIsDark;
  if (hass && hass.themes && typeof hass.themes.darkMode === "boolean") {
    return hass.themes.darkMode;
  }
  if (
    typeof globalThis !== "undefined" &&
    globalThis.window &&
    typeof globalThis.window.matchMedia === "function"
  ) {
    try {
      return !!globalThis.window.matchMedia("(prefers-color-scheme: dark)").matches;
    } catch (_) {}
  }
  return true;
}

function resolvePerformanceMode(perfSetting) {
  const mode = String(perfSetting || "auto").toLowerCase();
  if (mode === "on" || mode === "true" || mode === "reduced" || perfSetting === true) return true;
  if (mode === "off" || mode === "false" || mode === "full" || perfSetting === false) return false;
  // "auto": enable performance mode on reduced-motion preference or low-core hardware
  if (typeof globalThis !== "undefined") {
    try {
      if (
        globalThis.window &&
        typeof globalThis.window.matchMedia === "function" &&
        globalThis.window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        return true;
      }
      if (
        globalThis.navigator &&
        typeof globalThis.navigator.hardwareConcurrency === "number" &&
        globalThis.navigator.hardwareConcurrency > 0 &&
        globalThis.navigator.hardwareConcurrency <= 2
      ) {
        return true;
      }
    } catch (_) {}
  }
  return false;
}

function resolveDynamicPaletteCols(now = new Date()) {
  const h = now.getHours() + now.getMinutes() / 60;
  let idx = DYNAMIC_TIME_STOPS.length - 1;
  for (let i = 0; i < DYNAMIC_TIME_STOPS.length; i++) {
    if (h >= DYNAMIC_TIME_STOPS[i].hour) idx = i;
  }
  return DYNAMIC_TIME_STOPS[idx].cols;
}

function buildGradientCss(paletteName, baseHex, dark, now = new Date()) {
  const name = String(paletteName || "").toLowerCase();
  let stops = null;
  if (name === "dynamic") {
    stops = resolveDynamicPaletteCols(now);
  } else if (PALETTE_PRESETS[name]) {
    stops = PALETTE_PRESETS[name];
  }

  if (stops) {
    const parsed = stops.map((h) => hexToRgb(h) || [95, 130, 145]);
    const target = dark ? [14, 16, 20] : [250, 247, 242];
    const keep = dark ? 0.52 : 0.65;
    const [a, b, c, d] = parsed.map((rgb) => rgbCss(mixRgb(rgb, target, keep)));
    return (
      `radial-gradient(90% 60% at 8% 0%, ${a} 0%, transparent 72%), ` +
      `radial-gradient(70% 55% at 100% 38%, ${c} 0%, transparent 70%), ` +
      `radial-gradient(110% 70% at 50% 100%, ${d} 0%, transparent 75%), ` +
      `linear-gradient(180deg, ${b}, ${d})`
    );
  }

  const rgb = hexToRgb(baseHex) || (dark ? [73, 87, 92] : [151, 169, 174]);
  const hi = rgbCss(mixRgb(rgb, [255, 255, 255], dark ? 0.72 : 0.45));
  const lo = rgbCss(mixRgb(rgb, [0, 0, 0], dark ? 0.65 : 0.85));
  const mid = rgbCss(rgb);
  return (
    `radial-gradient(90% 60% at 8% 0%, ${hi} 0%, transparent 72%), ` +
    `radial-gradient(110% 70% at 50% 100%, ${lo} 0%, transparent 75%), ` +
    `linear-gradient(180deg, ${mid}, ${lo})`
  );
}

function resolveBgColorHex(colorKey, restKey, dark, inkWhite) {
  const raw = String(colorKey || "gray").trim();
  const effectiveKey = raw.toLowerCase() === "album" ? String(restKey || "gray").trim() : raw;
  const lower = effectiveKey.toLowerCase();
  if (BG_COLORS[lower]) {
    const entry = BG_COLORS[lower];
    if (dark) return entry.dark;
    return inkWhite ? entry.deep : entry.light;
  }
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(effectiveKey)) {
    return effectiveKey;
  }
  return dark ? BG_COLORS.gray.dark : inkWhite ? BG_COLORS.gray.deep : BG_COLORS.gray.light;
}

function resolveAccentColor(accentVal, bgHex, dark) {
  const raw = String(accentVal || "orange").trim();
  const lower = raw.toLowerCase();
  if (!raw || lower === "default") return ACCENT_PRESETS.orange;
  if (lower === "background") {
    return dark
      ? `oklch(from ${bgHex} 0.82 0.12 h)`
      : `oklch(from ${bgHex} 0.48 0.14 h)`;
  }
  if (ACCENT_PRESETS[lower]) return ACCENT_PRESETS[lower];
  return raw;
}

function resolvePhotoUrl(appearance, room, dark) {
  const roomNight = room && typeof room.image_night === "string" && room.image_night.trim();
  const roomDay = room && typeof room.image === "string" && room.image.trim();
  const globalNight = typeof appearance.background_image_night === "string" && appearance.background_image_night.trim();
  const globalDay = typeof appearance.background_image === "string" && appearance.background_image.trim();

  if (dark) {
    return roomNight || roomDay || globalNight || globalDay || "";
  }
  return roomDay || globalDay || "";
}

function computeCardBackground(cardBgRaw, style, dark, opacity) {
  const op = clamp(opacity, 0, 1, style === "glass" ? (dark ? 0.18 : 0.56) : (dark ? 0.72 : 0.68));
  if (cardBgRaw && typeof cardBgRaw === "string" && cardBgRaw.trim() && cardBgRaw !== "auto" && cardBgRaw !== "default") {
    const trimmed = cardBgRaw.trim();
    const rgb = hexToRgb(trimmed);
    if (rgb) return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${op})`;
    return trimmed;
  }
  if (dark) {
    return style === "glass"
      ? `rgba(255, 255, 255, ${Math.min(0.45, op)})`
      : `rgba(28, 30, 34, ${op})`;
  }
  return `rgba(255, 255, 255, ${op})`;
}

/**
 * Resolve all appearance tokens, classes, and CSS custom properties from config.
 * Honors style, theme_mode, backdrop & backdrop_phone (in BOTH Glass & Minimal),
 * mobile_overrides, text_color_minimal_phone, performance mode, font/scale, spacing, etc.
 */
export function resolveAppearance(config, viewport = "desktop", isDark = null, hass = null, room = null) {
  const a = (config && config.appearance) || {};
  const vp = normalizeViewport(viewport);
  const isMobile = vp === "mobile";
  const isTablet = vp === "tablet";

  const rawStyle = String(a.style || "glass").toLowerCase();
  const style = rawStyle === "minimal" || rawStyle === "homeview" ? "minimal" : "glass";
  const dark = resolveDarkMode(a.theme_mode, isDark, hass);

  // Mobile overrides
  const mob = isMobile && a.mobile_overrides && typeof a.mobile_overrides === "object" ? a.mobile_overrides : {};
  const cardOpacity = clamp(
    mob.card_opacity ?? a.card_opacity,
    0,
    1,
    style === "glass" ? (dark ? 0.18 : 0.56) : (dark ? 0.68 : 0.64)
  );
  const borderRadius = clamp(mob.border_radius ?? a.border_radius, 0, 64, 18);
  const spacingKey = String(mob.spacing ?? a.spacing ?? "normal").toLowerCase();
  const spacing = SPACING_PRESETS[spacingKey] || SPACING_PRESETS.normal;

  // Backdrop (works in BOTH glass and minimal modes, with phone override!)
  const rawBackdrop = isMobile && a.backdrop_phone ? a.backdrop_phone : (a.backdrop || "photo");
  const rawBdLower = String(rawBackdrop).toLowerCase();
  const backdrop =
    rawBdLower === "palette" || rawBdLower === "gradient"
      ? "gradient"
      : rawBdLower === "solid" || rawBdLower === "color"
        ? "color"
        : rawBdLower === "none"
          ? "none"
          : rawBdLower === "photo"
            ? "photo"
            : "photo";

  // Ink / text color (honors text_color_glass, text_color_minimal, AND text_color_minimal_phone!)
  let inkWhite;
  if (style === "glass") {
    const gText = String(a.text_color_glass || "auto").toLowerCase();
    if (gText === "white" || gText === "light") inkWhite = true;
    else if (gText === "dark" || gText === "black") inkWhite = false;
    else inkWhite = true; // Glass defaults to light ink over dark photo/scrim, unless explicit dark
    if (gText === "auto" && !dark && backdrop !== "photo") inkWhite = false;
  } else {
    const mText = String((isMobile && a.text_color_minimal_phone) || a.text_color_minimal || "auto").toLowerCase();
    if (mText === "white" || mText === "light") inkWhite = true;
    else if (mText === "dark" || mText === "black") inkWhite = false;
    else inkWhite = dark;
  }

  const bgColor = resolveBgColorHex(a.background_color, a.background_rest, dark, inkWhite);
  const bgGradient = buildGradientCss(a.background_palette, bgColor, dark);
  const bgImage = resolvePhotoUrl(a, room, dark);

  const accentBase = resolveAccentColor(a.accent_color, bgColor, dark);
  const accentMatchArtwork = a.accent_match_artwork === true;

  const fontKey = String(a.font || "default").toLowerCase();
  const fontStack = FONT_STACKS[fontKey] || FONT_STACKS.default;
  const fontScale = clamp(a.font_scale, 0.5, 2.0, 1);

  const perfMode = resolvePerformanceMode(a.performance);
  const cardBg = computeCardBackground(a.card_background, style, dark, cardOpacity);

  const sidebarColor =
    typeof a.sidebar_color === "string" && a.sidebar_color.trim() && a.sidebar_color !== "default"
      ? a.sidebar_color.trim()
      : dark
        ? "rgba(18, 20, 24, 0.72)"
        : "rgba(255, 255, 255, 0.56)";
  const sidebarIconColor =
    typeof a.sidebar_icon_color === "string" && a.sidebar_icon_color.trim() && a.sidebar_icon_color !== "default"
      ? a.sidebar_icon_color.trim()
      : accentBase;
  const iconColor =
    typeof a.icon_color === "string" && a.icon_color.trim() && a.icon_color !== "default"
      ? a.icon_color.trim()
      : inkWhite
        ? "rgba(255, 255, 255, 0.92)"
        : "rgba(28, 28, 30, 0.88)";

  const homeLayoutRaw = isTablet && a.home_layout_tablet ? a.home_layout_tablet : (a.home_layout || "overview");
  const homeLayoutLower = String(homeLayoutRaw).toLowerCase();
  const homeLayout = homeLayoutLower === "focus" || homeLayoutLower === "rooms" ? "focus" : "overview";
  const tileWidthRaw = String(a.tile_width || "standard").toLowerCase();
  const tileWidth = ["wide", "xwide"].includes(tileWidthRaw) ? tileWidthRaw : "standard";

  const inkColor = inkWhite ? "#FFFFFF" : "#1C1C1E";
  const inkSub = inkWhite ? "rgba(235, 235, 245, 0.68)" : "rgba(60, 60, 67, 0.66)";

  const blurVal = perfMode ? "none" : style === "glass" ? "blur(22px) saturate(1.25)" : "blur(12px)";

  const classes = {
    glass: style === "glass",
    mini: style === "minimal",
    dk: dark,
    lt: !dark,
    inkw: inkWhite,
    perf: perfMode,
    "bd-photo": backdrop === "photo",
    "bd-gradient": backdrop === "gradient",
    "bd-color": backdrop === "color",
    ph: isMobile,
    tab: isTablet,
    focus: homeLayout === "focus",
    overview: homeLayout === "overview",
    "tw-wide": tileWidth === "wide",
    "tw-xwide": tileWidth === "xwide",
  };

  const cssVars = {
    "--acc": accentBase,
    "--acc0": accentBase,
    "--hv-bg": bgColor,
    "--hemma-bg-color": bgColor,
    "--hemma-bg-gradient": bgGradient,
    "--hemma-bg-image": bgImage ? `url("${bgImage.replace(/"/g, "%22")}")` : "none",
    "--hemma-ink": inkColor,
    "--hemma-ink-sub": inkSub,
    "--hemma-sidebar-bg": sidebarColor,
    "--hemma-sidebar-icon": sidebarIconColor,
    "--hemma-icon-color": iconColor,
    "--hemma-card-bg": cardBg,
    "--hemma-card-opacity": String(cardOpacity),
    "--hemma-radius": `${borderRadius}px`,
    "--hemma-font": fontStack,
    "--hemma-font-scale": String(fontScale),
    "--hemma-gap": `${spacing.gap}px`,
    "--hemma-pad": `${spacing.pad}px`,
    "--hemma-section-gap": `${spacing.section_gap}px`,
    "--hemma-blur": blurVal,
  };

  return {
    style,
    dark,
    inkWhite,
    backdrop,
    viewport: vp,
    bgColor,
    bgGradient,
    bgImage,
    accentColor: accentBase,
    accentMatchArtwork,
    font: fontKey,
    fontScale,
    spacing: spacingKey,
    cardOpacity,
    borderRadius,
    perfMode,
    homeLayout,
    tileWidth,
    classes,
    cssVars,
  };
}

/**
 * Apply resolved appearance classes and CSS custom properties to the panel host element.
 */
export function applyAppearanceToHost(hostEl, rootEl, config, viewport = "desktop", hass = null, room = null) {
  const resolved = resolveAppearance(config, viewport, null, hass, room);

  if (hostEl) {
    if (hostEl.classList) {
      for (const [cls, active] of Object.entries(resolved.classes)) {
        hostEl.classList.toggle(cls, !!active);
      }
    }
    if (hostEl.style && typeof hostEl.style.setProperty === "function") {
      for (const [prop, val] of Object.entries(resolved.cssVars)) {
        hostEl.style.setProperty(prop, val);
      }
    }
    if (hostEl.dataset) {
      hostEl.dataset.style = resolved.style;
      hostEl.dataset.backdrop = resolved.backdrop;
      hostEl.dataset.theme = resolved.dark ? "dark" : "light";
      hostEl.dataset.perf = resolved.perfMode ? "1" : "0";
    }
  }

  if (rootEl && rootEl.querySelector) {
    const bdEl = rootEl.querySelector(".hemma-backdrop, .bdl");
    if (bdEl && bdEl.style) {
      bdEl.style.backgroundColor = resolved.bgColor;
      if (resolved.backdrop === "photo" && resolved.bgImage) {
        bdEl.style.backgroundImage = resolved.cssVars["--hemma-bg-image"];
        bdEl.style.backgroundSize = "cover";
        bdEl.style.backgroundPosition = "center";
      } else if (resolved.backdrop === "gradient") {
        bdEl.style.backgroundImage = resolved.bgGradient;
        bdEl.style.backgroundSize = "100% 100%";
      } else {
        bdEl.style.backgroundImage = "none";
      }
    }
  }

  return resolved;
}

function getGreeting(hass, now) {
  const states = (hass && hass.states) || {};
  const uid = hass && hass.user && hass.user.id;
  let person = null;
  if (uid) {
    for (const [id, st] of Object.entries(states)) {
      if (id.startsWith("person.") && st && st.attributes && st.attributes.user_id === uid) {
        person = st;
        break;
      }
    }
  }
  const rawName =
    (person && person.attributes && person.attributes.friendly_name) ||
    (hass && hass.user && hass.user.name) ||
    "";
  const firstName = String(rawName).trim().split(/\s+/)[0] || "";

  if (person && person.state === "home" && person.last_changed) {
    const changedMs = Date.parse(person.last_changed);
    if (Number.isFinite(changedMs) && now.getTime() - changedMs >= 0 && now.getTime() - changedMs < 10 * 60 * 1000) {
      return firstName
        ? t("greeting.welcome_name", "Welcome home, {name}", { name: firstName })
        : t("greeting.welcome", "Welcome home");
    }
  }

  const hour = now.getHours();
  let key;
  let fallback;
  if (hour >= 5 && hour < 12) {
    key = "greeting.morning";
    fallback = firstName ? `Good morning, ${firstName}` : "Good morning";
  } else if (hour >= 12 && hour < 17) {
    key = "greeting.afternoon";
    fallback = firstName ? `Good afternoon, ${firstName}` : "Good afternoon";
  } else if (hour >= 17 && hour < 22) {
    key = "greeting.evening";
    fallback = firstName ? `Good evening, ${firstName}` : "Good evening";
  } else {
    key = "greeting.night";
    fallback = firstName ? `Good night, ${firstName}` : "Good night";
  }
  return t(firstName ? `${key}_name` : key, fallback, firstName ? { name: firstName } : undefined);
}

function formatTimeFromConfig(globalCfg, states, now) {
  const use12h = globalCfg.use_12h === true;
  const showSuffix = globalCfg.time_suffix !== false;
  const timeEntityId = typeof globalCfg.time_entity === "string" && globalCfg.time_entity.trim()
    ? globalCfg.time_entity.trim()
    : null;

  let hours = now.getHours();
  let minutes = now.getMinutes();

  if (timeEntityId && states[timeEntityId] && states[timeEntityId].state) {
    const raw = String(states[timeEntityId].state).trim();
    const hm = /^(\d{1,2}):(\d{2})/.exec(raw);
    if (hm) {
      hours = Number(hm[1]) % 24;
      minutes = Number(hm[2]) % 60;
    } else {
      const parsed = new Date(raw);
      if (!Number.isNaN(parsed.getTime())) {
        hours = parsed.getHours();
        minutes = parsed.getMinutes();
      }
    }
  }

  const mm = String(minutes).padStart(2, "0");
  if (use12h) {
    const suffix = hours >= 12 ? "PM" : "AM";
    const h12 = hours % 12 || 12;
    return showSuffix ? `${h12}:${mm} ${suffix}` : `${h12}:${mm}`;
  }
  return `${String(hours).padStart(2, "0")}:${mm}`;
}

function formatDateFromConfig(dateStyle, locale, now) {
  const style = String(dateStyle || "auto").toLowerCase();
  const lang = locale || "en-US";
  let opts;
  if (style === "short") {
    opts = { weekday: "short", month: "short", day: "numeric" };
  } else if (style === "long" || style === "full") {
    opts = { weekday: "long", month: "long", day: "numeric" };
  } else {
    opts = { weekday: "long", month: "short", day: "numeric" };
  }
  try {
    return new Intl.DateTimeFormat(lang, opts).format(now);
  } catch (_) {
    return now.toDateString();
  }
}

/**
 * Format hero title, time, date, weather, and subtitle line strictly honoring
 * `hero_title`, `hero_line`, `conditions`, `date_style`, `time_entity`,
 * `use_12h`, `time_suffix`, `weather_entity`, `weather_temp_sensor`, `show_temp_unit`.
 */
export function formatHeroHeader(config, hass, room = null, now = new Date()) {
  const g = (config && config.global) || {};
  const states = (hass && hass.states) || {};
  const locale = (hass && hass.locale && hass.locale.language) || "en-US";
  const entities = [];

  // Title
  let title;
  if (room && room.name) {
    title = String(room.name);
  } else {
    const rawHeroTitle = g.hero_title != null ? String(g.hero_title).trim() : "greeting";
    const lower = rawHeroTitle.toLowerCase();
    if (!rawHeroTitle || lower === "greeting") {
      title = getGreeting(hass, now);
    } else if (lower === "home") {
      title = String(g.title || t("nav.home", "Home"));
    } else {
      title = rawHeroTitle;
    }
  }

  // Time
  if (g.time_entity) entities.push(g.time_entity);
  const time = formatTimeFromConfig(g, states, now);

  // Date
  const date = formatDateFromConfig(g.date_style, locale, now);

  // Weather
  const weatherId =
    (typeof g.weather_entity === "string" && g.weather_entity.trim()) ||
    Object.keys(states).find((k) => k.startsWith("weather.")) ||
    "";
  const tempSensorId =
    typeof g.weather_temp_sensor === "string" && g.weather_temp_sensor.trim()
      ? g.weather_temp_sensor.trim()
      : "";

  if (weatherId) entities.push(weatherId);
  if (tempSensorId) entities.push(tempSensorId);

  const wxState = weatherId ? states[weatherId] : null;
  const tempSt = tempSensorId ? states[tempSensorId] : null;

  let tempNum = tempSt ? Number(tempSt.state) : NaN;
  if (!Number.isFinite(tempNum) && wxState && wxState.attributes) {
    tempNum = Number(wxState.attributes.temperature);
  }

  const showTempUnit = g.show_temp_unit !== false;
  const rawUnit =
    (tempSt && tempSt.attributes && tempSt.attributes.unit_of_measurement) ||
    (wxState && wxState.attributes && wxState.attributes.temperature_unit) ||
    (hass && hass.config && hass.config.unit_system && hass.config.unit_system.temperature) ||
    "°C";
  const unitClean = String(rawUnit).replace(/^°*/, "");
  const tempText = Number.isFinite(tempNum)
    ? `${Math.round(tempNum)}°${showTempUnit ? unitClean : ""}`
    : "";

  const condRaw = wxState ? String(wxState.state || "") : "";
  let condLabel = WEATHER_LABELS[condRaw] || condRaw;
  if (wxState && hass && typeof hass.formatEntityState === "function") {
    try {
      const f = hass.formatEntityState(wxState);
      if (f) condLabel = f;
    } catch (_) {}
  }

  const condSetting =
    g.conditions === true
      ? "icon"
      : g.conditions === false
        ? "none"
        : String(g.conditions || "icon").toLowerCase();
  const showConditionIcon = condSetting === "icon" || condSetting === "both";
  const showConditionText = condSetting === "text" || condSetting === "both";

  const weather =
    tempText || condRaw
      ? {
          entity_id: weatherId || null,
          temperature: Number.isFinite(tempNum) ? Math.round(tempNum) : null,
          tempText,
          condition: condRaw,
          conditionText: showConditionText ? condLabel : "",
          conditionLabel: condLabel,
          iconFile: showConditionIcon ? WEATHER_ICON_MAP[condRaw] || "" : "",
          showIcon: showConditionIcon,
          showText: showConditionText,
        }
      : null;

  // Hero line ("weather" | "date" | "both")
  const heroLine = String(g.hero_line || "both").toLowerCase();
  const showWeather = (heroLine === "weather" || heroLine === "both") && weather !== null;
  const showDate = heroLine === "date" || heroLine === "both";

  const weatherSummary = weather
    ? [weather.tempText, weather.showText ? weather.conditionLabel : ""].filter(Boolean).join(" ")
    : "";

  const lineParts = [];
  if (showDate && date) lineParts.push(date);
  if (showWeather && weatherSummary) lineParts.push(weatherSummary);

  return {
    title,
    time,
    date,
    weather,
    heroLine,
    showWeather,
    showDate,
    showConditionIcon,
    showConditionText,
    subtitle: lineParts.join(" · "),
    entities: [...new Set(entities)],
  };
}

export const APPEARANCE_CSS = `
:host {
  color: var(--hemma-ink, #fff);
  font-family: var(--hemma-font, -apple-system, BlinkMacSystemFont, system-ui, sans-serif);
  font-size: calc(15px * var(--hemma-font-scale, 1));
  color-scheme: dark;
}
:host(.lt) {
  color-scheme: light;
}
.hemma-backdrop {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background-color: var(--hemma-bg-color, #49575c);
  transition: background-color 0.35s ease;
}
:host(.bd-photo) .hemma-backdrop {
  background-image: var(--hemma-bg-image, none);
  background-size: cover;
  background-position: center;
  background-repeat: no-repeat;
}
:host(.bd-photo.glass) .hemma-backdrop::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(
    to bottom,
    rgba(20, 22, 26, 0.36) 0%,
    rgba(20, 22, 26, 0.24) 45%,
    rgba(20, 22, 26, 0.52) 100%
  );
}
:host(.bd-photo.mini.lt:not(.inkw)) .hemma-backdrop::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(
    to bottom,
    rgba(251, 248, 242, 0.58) 0%,
    rgba(251, 248, 242, 0.48) 50%,
    rgba(251, 248, 242, 0.78) 100%
  );
}
:host(.bd-photo.mini.dk) .hemma-backdrop::after,
:host(.bd-photo.mini.inkw) .hemma-backdrop::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(
    to bottom,
    rgba(16, 18, 22, 0.42) 0%,
    rgba(16, 18, 22, 0.28) 50%,
    rgba(16, 18, 22, 0.54) 100%
  );
}
:host(.bd-gradient) .hemma-backdrop {
  background-image: var(--hemma-bg-gradient, none);
  background-size: 100% 100%;
}
:host(.bd-color) .hemma-backdrop {
  background-image: none;
}
.hemma-surface {
  background: var(--hemma-card-bg, rgba(255, 255, 255, 0.16));
  border-radius: var(--hemma-radius, 20px);
  -webkit-backdrop-filter: var(--hemma-blur, blur(20px));
  backdrop-filter: var(--hemma-blur, blur(20px));
}
.hemma-sidebar {
  background: var(--hemma-sidebar-bg, rgba(18, 20, 24, 0.72));
  color: var(--hemma-ink, #fff);
}
.hemma-sidebar-icon {
  color: var(--hemma-sidebar-icon, var(--acc, #FF9230));
}
:host(.perf) *,
:host(.perf) *::before,
:host(.perf) *::after {
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
}
`;
