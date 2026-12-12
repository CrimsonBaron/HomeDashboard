/**
 * Hemma Native Dashboard — v3 Store <-> Original Hemma View-Model Bridge
 *
 * Maps our authoritative v3 configuration (from store.py / native-store.js)
 * into the exact data structures expected by Hemma's original visual engine,
 * provides fresh-install area/entity auto-discovery (zero Lovelace calls),
 * and supplies purely additive CSS for dynamic grid spans, cover cards,
 * camera cards, custom status badges, editable sections, and optional overrides.
 *
 * Pure ES module (browser + Node.js v26 compatible, zero build dependencies).
 */

import { deepClone } from "./native-store.js";

const CARD_TYPE_TO_TEMPLATE = Object.freeze({
  light: "hemma_light",
  cover: "hemma_cover",
  thermostat: "hemma_thermostat",
  lock: "hemma_lock",
  fan: "hemma_fan",
  air_purifier: "hemma_air_purifier",
  humidifier: "hemma_humidifier",
  vacuum: "hemma_vacuum",
  plant: "hemma_plant",
  energy: "hemma_energy",
  battery: "hemma_battery",
  network: "hemma_network",
  server: "hemma_server",
  updates: "hemma_updates",
  plex_recently_added: "hemma_plex_recently_added",
  entity_actions: "hemma_entity_actions",
  camera: "hemma_cameras",
  media: "hemma_media",
  sensor: "hemma_sensor",
  custom: "hemma_custom",
});

const CONTROLLABLE_DOMAINS = new Set([
  "light",
  "switch",
  "fan",
  "climate",
  "cover",
  "lock",
  "media_player",
  "humidifier",
  "vacuum",
  "plant",
  "water_heater",
]);

function domainOf(entityId) {
  return String(entityId || "").split(".")[0];
}

function asStrArray(val) {
  if (Array.isArray(val)) return val.filter((v) => typeof v === "string" && v.trim().length > 0);
  if (typeof val === "string" && val.trim().length > 0) return [val.trim()];
  return [];
}

function mapHomeLayout(val) {
  const s = String(val || "rooms").trim().toLowerCase();
  if (s === "overview" || s === "favorites" || s === "combined") return "overview";
  return "focus";
}

function slugId(input, fallback = "room") {
  const s = String(input || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  return s || fallback;
}

function inferRoomIcon(nameOrId) {
  const s = String(nameOrId || "").toLowerCase();
  if (/living|lounge|family/.test(s)) return "living-room";
  if (/kitchen/.test(s)) return "kitchen";
  if (/bed|master|guest/.test(s)) return "bedroom";
  if (/bath|shower|toilet/.test(s)) return "bathroom";
  if (/dining/.test(s)) return "dining";
  if (/office|study|desk|work/.test(s)) return "office";
  if (/garage/.test(s)) return "garage";
  if (/garden|yard|patio|balcony|outdoor|terrace/.test(s)) return "outdoor";
  if (/hall|entry|foyer|corridor/.test(s)) return "hallway";
  if (/laundry|utility/.test(s)) return "laundry";
  return "home";
}

function inferV3CardType(entityId) {
  const dom = domainOf(entityId);
  if (dom === "light") return "light";
  if (dom === "cover") return "cover";
  if (dom === "climate") return "thermostat";
  if (dom === "lock") return "lock";
  if (dom === "fan") return "fan";
  if (dom === "humidifier") return "humidifier";
  if (dom === "vacuum") return "vacuum";
  if (dom === "plant") return "plant";
  if (dom === "media_player") return "media";
  if (dom === "camera") return "camera";
  if (dom === "sensor" || dom === "binary_sensor") return "sensor";
  return "tile";
}

/**
 * Convert a v3 card object into the shape expected by Hemma's native tile renderer,
 * while attaching `_v3Card` so span, type, and options remain directly accessible.
 */
export function v3CardToNativeCard(card) {
  if (!card || typeof card !== "object") return null;
  const entity = String(card.entity || "").trim();
  const type = String(card.type || "tile").trim();
  const opts = card.options && typeof card.options === "object" ? card.options : {};
  const tpl = [];
  if (CARD_TYPE_TO_TEMPLATE[type]) {
    tpl.push(CARD_TYPE_TO_TEMPLATE[type]);
  } else if (entity) {
    const inferred = inferV3CardType(entity);
    if (CARD_TYPE_TO_TEMPLATE[inferred]) tpl.push(CARD_TYPE_TO_TEMPLATE[inferred]);
  }
  const V = {
    ...opts,
    enabled: card.enabled !== false,
  };
  if (card.icon && !V.icon) V.icon = card.icon;
  if (card.show_when && !V.show_when) V.show_when = card.show_when;
  if (card.category && !V.mobile_filter_category) V.mobile_filter_category = card.category;

  const isCustomCard = type === "custom" && opts.card && typeof opts.card === "object";
  return {
    id: card.id || "",
    entity: isCustomCard && !entity ? `hemma_custom.${card.id || "card"}` : entity,
    name: card.name || "",
    tpl,
    cat: card.category || "",
    V,
    cc: isCustomCard ? opts.card : null,
    _v3Card: card,
  };
}

function buildChipVFromBuiltin(builtin = {}, order = []) {
  const cli = builtin.climate || {};
  const lgt = builtin.lights || {};
  const ppl = builtin.people || {};
  const med = builtin.media || {};
  const sec = builtin.security || {};
  const eng = builtin.energy || {};
  const cov = builtin.covers || {};

  const chipV = {
    found: true,
    show_climate: cli.enabled !== false,
    show_lights: lgt.enabled !== false,
    show_people: ppl.enabled !== false,
    show_media: med.enabled !== false,
    show_security: sec.enabled !== false,
    show_energy: eng.enabled !== false,
    show_covers: cov.enabled !== false,
    badge_order: Array.isArray(order) && order.length ? order.slice() : undefined,
    temp_unit: cli.temp_unit || "",
    humidity_sensor: cli.humidity_sensor || "",
    quality_sensor: cli.quality_sensor || "",
    aqi_room_name: cli.aqi_room_name || "",
    aqi_entity_pm25: (cli.aqi_entities && cli.aqi_entities.pm25) || "",
    aqi_entity_pm10: (cli.aqi_entities && cli.aqi_entities.pm10) || "",
    aqi_entity_voc: (cli.aqi_entities && cli.aqi_entities.voc) || "",
    aqi_entity_co2: (cli.aqi_entities && cli.aqi_entities.co2) || "",
    aqi_entity_temp: (cli.aqi_entities && cli.aqi_entities.temp) || "",
    aqi_entity_humidity: (cli.aqi_entities && cli.aqi_entities.humidity) || "",
    light_group_entity: lgt.group_entity || "",
    security_locks: asStrArray(sec.locks),
    security_lock_entity: asStrArray(sec.locks)[0] || "",
    security_lock_entity_2: asStrArray(sec.locks)[1] || "",
    lock_entity: asStrArray(sec.locks)[0] || "",
    lock_entity_2: asStrArray(sec.locks)[1] || "",
    security_locks_label: sec.locks_label || "",
    security_cameras: asStrArray(sec.cameras),
    security_cameras_label: sec.cameras_label || "",
    energy_power_entity: eng.power_entity || "",
    power_entity: eng.power_entity || "",
    energy_usage_today: eng.usage_today || "",
    energy_usage_month: eng.usage_month || "",
    energy_cost_today: eng.cost_today || "",
    energy_cost_month: eng.cost_month || "",
    cover_entities: asStrArray(cov.entities),
    plex_hide_users: med.plex_hide_users || "",
    duplicate_game: med.duplicate_game || "discord",
    show_now_playing: !!med.show_now_playing,
    now_playing_panel: med.now_playing_panel || "0",
  };

  asStrArray(cli.temp_sensors).slice(0, 5).forEach((id, i) => {
    chipV[`temp_sensor_${i + 1}`] = id;
    if (i === 0) chipV.temp_sensor = id;
  });
  asStrArray(cli.climate_entities).slice(0, 3).forEach((id, i) => {
    chipV[`climate_entity_${i + 1}`] = id;
    if (i === 0) chipV.climate_entity = id;
  });
  asStrArray(lgt.entities).slice(0, 10).forEach((id, i) => {
    chipV[`light_entity_${i + 1}`] = id;
  });
  asStrArray(ppl.entities).slice(0, 4).forEach((id, i) => {
    chipV[`presence_entity_${i + 1}`] = id;
  });
  asStrArray(med.players).slice(0, 10).forEach((id, i) => {
    chipV[`media_player_${i + 1}`] = id;
  });
  asStrArray(med.plex_streams).slice(0, 4).forEach((id, i) => {
    chipV[`plex_stream_${i + 1}`] = id;
  });
  asStrArray(med.psn_sensors).slice(0, 4).forEach((id, i) => {
    chipV[`psn_${i + 1}`] = id;
  });
  asStrArray(sec.entities).slice(0, 8).forEach((id, i) => {
    chipV[`security_entity_${i + 1}`] = id;
  });

  if (med.discord && typeof med.discord === "object") {
    chipV.discord_online = med.discord.online || "";
    chipV.discord_game = med.discord.game || "";
    chipV.discord_image = med.discord.image || "";
    chipV.discord_details = med.discord.details || "";
    chipV.discord_label = med.discord.label || "PC";
  }
  if (med.steam && typeof med.steam === "object") {
    chipV.steam_online = med.steam.online || "";
    chipV.steam_game = med.steam.game || "";
    chipV.steam_image = med.steam.image || "";
    chipV.steam_label = med.steam.label || "Steam";
  }

  return chipV;
}

function buildRoomSensors(room) {
  const rb = (room && room.badges && room.badges.builtin) || {};
  const cli = rb.climate || {};
  const lgt = rb.lights || {};
  const sec = rb.security || {};
  const aqiMap = cli.aqi_entities || {};
  const aqi = [aqiMap.pm25, aqiMap.pm10, aqiMap.voc, aqiMap.co2].filter(Boolean);
  return {
    temp: asStrArray(cli.temp_sensors)[0] || "",
    humidity: cli.humidity_sensor || "",
    quality: cli.quality_sensor || "",
    aqi,
    lights: lgt.group_entity || asStrArray(lgt.entities)[0] || "",
    motion: (room && room.motion_entity) || "",
    cameras: asStrArray(sec.cameras),
  };
}

function buildNpV(config) {
  const med = (config && config.badges && config.badges.builtin && config.badges.builtin.media) || {};
  const players = new Set(asStrArray(med.players));
  for (const r of (config && config.rooms) || []) {
    const rPlayers = asStrArray(r && r.now_playing && r.now_playing.players);
    for (const p of rPlayers) players.add(p);
    const rbPlayers = asStrArray(r && r.badges && r.badges.builtin && r.badges.builtin.media && r.badges.builtin.media.players);
    for (const p of rbPlayers) players.add(p);
  }
  const np = {
    players: [...players],
    plex_streams: asStrArray(med.plex_streams),
    plex_hide_users: med.plex_hide_users || "",
    psn_sensors: asStrArray(med.psn_sensors),
    discord: med.discord || {},
    steam: med.steam || {},
    duplicate_game: med.duplicate_game || "discord",
    show_now_playing: !!med.show_now_playing,
    now_playing_panel: med.now_playing_panel || "0",
  };
  let idx = 1;
  for (const p of players) {
    np[`media_player_${idx++}`] = p;
  }
  return np;
}

/**
 * Convert authoritative v3 `config` into Hemma's native view model.
 */
export function v3ToNativeViewModel(config, hass = null) {
  const cfg = config && typeof config === "object" ? config : {};
  const g = cfg.global || {};
  const a = cfg.appearance || {};
  const nav = cfg.navigation || {};
  const cam = cfg.cameras || {};
  const badges = cfg.badges || {};
  const builtin = badges.builtin || {};
  const bMedia = builtin.media || {};
  const sc = g.scenes || {};
  const notif = g.notifications || {};
  const ss = g.screensaver || {};
  const pss = g.phone_screensaver || {};

  const styleLower = String(a.style || "glass").toLowerCase();
  const isMinimal = styleLower === "minimal" || styleLower === "homeview";

  const dashV = {
    // Style & Appearance
    hemma_style: isMinimal ? "homeview" : "",
    hemma_hv_color: a.background_color || "",
    hemma_hv_rest: a.background_rest || "",
    hemma_hv_palette: a.background_palette || "dynamic",
    hemma_hv_backdrop: a.backdrop || "photo",
    hemma_hv_backdrop_phone: a.backdrop_phone || a.backdrop || "photo",
    hemma_hv_text: a.text_color_minimal || "auto",
    hemma_hv_text_phone: a.text_color_minimal_phone || a.text_color_minimal || "auto",
    hemma_glass_text: a.text_color_glass || "auto",
    hemma_accent_color: a.accent_color || "blue",
    hemma_accent_artwork: a.accent_match_artwork !== false,
    sidebar_icon_color: a.sidebar_icon_color || "",
    image: a.background_image || "home",
    image_night: a.background_image_night || "",
    home_layout: mapHomeLayout(a.home_layout),
    home_layout_tablet: a.home_layout_tablet ? mapHomeLayout(a.home_layout_tablet) : "",
    hemma_tile_width: a.tile_width || "auto",
    font: a.font || "hanken-grotesk",
    performance: a.performance || "auto",

    // Navigation
    phone_tab_bar: nav.phone_tab_bar !== false,
    sidebar_open: nav.sidebar_open === true,
    show_scenes_nav: nav.show_scenes_nav !== false,

    // Global & Hero
    title: g.title || "Home",
    hero_title: g.hero_title || "greeting",
    hero_line: g.hero_line || "weather",
    conditions: g.conditions !== false,
    date_style: g.date_style || "full",
    use_12h: !!g.use_12h,
    time_entity: g.time_entity || "",
    time_suffix: g.time_suffix !== false,
    weather_entity: g.weather_entity || "",
    weather_temp_sensor: g.weather_temp_sensor || "",
    show_temp_unit: g.show_temp_unit !== false,
    hemma_weather_fx: g.weather_fx !== false,
    show_assist: g.show_assist !== false,
    show_notifications: g.show_notifications !== false,
    hemma_smart_sort: g.smart_sort !== false,
    hemma_idle_home: Number(g.idle_home_minutes || 0),
    status_battery: g.status_battery || "",

    // Media / Now Playing
    show_media: bMedia.enabled !== false,
    show_now_playing: !!bMedia.show_now_playing,
    now_playing_panel: bMedia.now_playing_panel || "0",

    // Cameras
    cameras_section: cam.enabled === true,
    cameras_list: asStrArray(cam.entities),
    cameras_refresh: Number(cam.refresh_seconds || 10),
    cameras_preview_from: cam.preview_from || "",
    cameras_motion_minutes: Number(cam.motion_minutes || 5),
    cameras_doorbell_front: cam.doorbell_front !== false,
    cameras_doorbell_sensor: cam.doorbell_sensor || "",
    cameras_doorbell_camera: cam.doorbell_camera || "",

    // Scenes
    scene_order: asStrArray(sc.order),
    scene_exclude: asStrArray(sc.exclude),
    scene_colors: sc.colors && typeof sc.colors === "object" ? { ...sc.colors } : {},

    // Notifications
    notify_appliances: Array.isArray(notif.appliances) ? notif.appliances.slice() : [],
    notify_appliance_timers: notif.appliance_timers && typeof notif.appliance_timers === "object" ? { ...notif.appliance_timers } : {},
    notify_battery_threshold: notif.battery_threshold ?? 20,
    notify_battery_hold_minutes: notif.battery_hold_minutes ?? 15,
    notify_co2_ppm: notif.co2_ppm ?? 1200,
    notify_open_minutes: notif.open_minutes ?? 10,

    // Screensavers
    hemma_screensaver: !!ss.enabled,
    hemma_screensaver_style: ss.style || "clock",
    hemma_screensaver_face: ss.face || "classic",
    hemma_screensaver_timeout: Number(ss.timeout_minutes ?? 5),
    hemma_screensaver_wake_entity: ss.wake_entity || "",
    hemma_screensaver_night_sensor: ss.night_sensor || "",
    hemma_screensaver_dim: ss.dim ?? 0.4,
    hemma_phone_saver: !!pss.enabled,
    hemma_phone_saver_style: pss.style || "clock",
    hemma_phone_saver_timeout: Number(pss.timeout_minutes ?? 5),
    hemma_phone_saver_night_sensor: pss.night_sensor || "",
  };

  const chipV = buildChipVFromBuiltin(builtin, badges.order);

  // Build native room entries (ONLY actual rooms — Home is rendered via page === "home")
  const v3Rooms = Array.isArray(cfg.rooms) ? cfg.rooms : [];
  const rooms = v3Rooms.map((room) => {
    const rSections = Array.isArray(room.sections) ? room.sections : [];
    const allV3Cards = [];
    for (const sec of rSections) {
      if (!sec || !Array.isArray(sec.cards)) continue;
      for (const card of sec.cards) {
        if (card) allV3Cards.push(card);
      }
    }
    const nativeCards = allV3Cards.map(v3CardToNativeCard).filter(Boolean);
    const roomChipV = buildChipVFromBuiltin(
      (room.badges && room.badges.builtin) || {},
      (room.badges && room.badges.order) || badges.order
    );
    const rV = {
      ...dashV,
      ...roomChipV,
      image: room.image || dashV.image,
      image_night: room.image_night || dashV.image_night,
      show_now_playing: !!(room.now_playing && room.now_playing.enabled),
      hemma_smart_sort: room.smart_sort !== false && dashV.hemma_smart_sort,
    };
    return {
      id: room.id,
      name: room.name || room.id,
      icon: room.icon || "",
      area: room.area_id || room.id,
      img: room.image || dashV.image || "home",
      V: rV,
      sensors: buildRoomSensors(room),
      cards: nativeCards,
      tiles: allV3Cards.map((c) => ({
        id: c.id,
        entity: c.entity || "",
        name: c.name || "",
        hidden: c.enabled === false,
        _v3Card: c,
      })),
      _v3Room: room,
    };
  });

  // Build Home rows from config.views.home.sections
  const homeSections =
    cfg.views && cfg.views.home && Array.isArray(cfg.views.home.sections)
      ? cfg.views.home.sections
      : [];

  const rows = [];
  const seenRoomNames = new Set();

  for (const sec of homeSections) {
    if (!sec || typeof sec !== "object") continue;
    if (["now_playing", "cameras", "scenes"].includes(sec.type)) continue;

    let secV3Cards = Array.isArray(sec.cards) ? sec.cards : [];
    let linkedRoom = null;
    if (sec.type === "room") {
      linkedRoom = rooms.find(
        (r) =>
          (sec.room_id && r.id === sec.room_id) ||
          String(r.name).trim().toLowerCase() === String(sec.title || "").trim().toLowerCase()
      ) || null;
      if (linkedRoom) {
        seenRoomNames.add(String(linkedRoom.name).trim().toLowerCase());
        if (!secV3Cards.length && linkedRoom._v3Room) {
          secV3Cards = linkedRoom.cards.map((c) => c._v3Card).filter(Boolean);
        }
      }
    }

    const nativeCards = secV3Cards.map(v3CardToNativeCard).filter(Boolean);
    rows.push({
      key: sec.id,
      id: sec.id,
      type: sec.type || "custom",
      name: sec.title || (sec.type === "favorites" ? "Favorites" : ""),
      fav: sec.type === "favorites",
      roomId: (linkedRoom && linkedRoom.id) || sec.room_id || null,
      cards: nativeCards,
      tiles: nativeCards,
      _v3Section: sec,
    });
  }

  // Also include rooms not yet represented in rows so Category views & Focus mode see all room cards
  for (const r of rooms) {
    const lower = String(r.name).trim().toLowerCase();
    if (!seenRoomNames.has(lower) && r.cards.length) {
      rows.push({
        key: `room_ref_${r.id}`,
        id: `room_ref_${r.id}`,
        type: "room",
        name: r.name,
        fav: false,
        roomId: r.id,
        cards: r.cards,
        tiles: r.cards,
        _roomOnly: true,
        _v3Section: null,
      });
    }
  }

  const sceneV = {
    scenes: asStrArray(sc.include),
    scene_exclude: asStrArray(sc.exclude),
    scene_order: asStrArray(sc.order),
    scene_colors: sc.colors && typeof sc.colors === "object" ? { ...sc.colors } : {},
    scene_transition: Number(sc.transition ?? 4),
  };

  return {
    layout: { version: 3, rooms },
    dashV,
    chipV,
    rows,
    sceneV,
    npV: buildNpV(cfg),
    scenesOff: sc.enabled === false,
  };
}

/**
 * Auto-discover rooms, devices, sensors, weather, cameras, and default Home cards
 * from Home Assistant's area/device/entity registries (or `hass.states` fallback).
 *
 * Used ONLY on a brand-new installation with zero rooms and zero cards.
 * Uses only Home Assistant area/device/entity registries and live states.
 */
export async function autoDiscoverV3Config(hass, baseConfig) {
  const cfg = deepClone(baseConfig || {});
  if (!hass || !hass.states) return cfg;

  const states = hass.states || {};
  let areas = [];
  let devices = [];
  let entities = [];

  if (typeof hass.callWS === "function") {
    try {
      const [aRes, dRes, eRes] = await Promise.all([
        hass.callWS({ type: "config/area_registry/list" }).catch(() => []),
        hass.callWS({ type: "config/device_registry/list" }).catch(() => []),
        hass.callWS({ type: "config/entity_registry/list" }).catch(() => []),
      ]);
      if (Array.isArray(aRes)) areas = aRes;
      if (Array.isArray(dRes)) devices = dRes;
      if (Array.isArray(eRes)) entities = eRes;
    } catch (_) {
      // Fallback to hass.states below
    }
  }

  // Fallback to hass.areas / hass.devices / hass.entities if WS unavailable
  if (!areas.length && hass.areas && typeof hass.areas === "object") {
    areas = Object.values(hass.areas);
  }
  if (!devices.length && hass.devices && typeof hass.devices === "object") {
    devices = Object.values(hass.devices);
  }
  if (!entities.length && hass.entities && typeof hass.entities === "object") {
    entities = Object.entries(hass.entities).map(([entity_id, e]) => ({ entity_id, ...e }));
  }

  const deviceAreaMap = new Map();
  for (const d of devices) {
    if (d && d.id && d.area_id) deviceAreaMap.set(d.id, d.area_id);
  }

  const entityAreaMap = new Map();
  const hiddenEntities = new Set();
  for (const e of entities) {
    if (!e || !e.entity_id) continue;
    if (e.hidden_by || e.disabled_by) {
      hiddenEntities.add(e.entity_id);
      continue;
    }
    const aid = e.area_id || (e.device_id && deviceAreaMap.get(e.device_id)) || null;
    if (aid) entityAreaMap.set(e.entity_id, aid);
  }

  const allIds = Object.keys(states).filter((id) => !hiddenEntities.has(id));

  // Weather
  cfg.global = cfg.global || {};
  if (!cfg.global.weather_entity) {
    const wx = allIds.find((id) => id.startsWith("weather."));
    if (wx) cfg.global.weather_entity = wx;
  }

  // Built-in badge auto-discovery
  cfg.badges = cfg.badges || { order: [], builtin: {}, custom: [] };
  cfg.badges.builtin = cfg.badges.builtin || {};

  const tempSensors = allIds
    .filter((id) => {
      const st = states[id];
      return id.startsWith("sensor.") && st && st.attributes && st.attributes.device_class === "temperature";
    })
    .slice(0, 5);
  const climateEnts = allIds.filter((id) => id.startsWith("climate.")).slice(0, 3);
  const lightEnts = allIds.filter((id) => id.startsWith("light."));
  const personEnts = allIds.filter((id) => id.startsWith("person.")).slice(0, 4);
  const mediaEnts = allIds.filter((id) => id.startsWith("media_player.")).slice(0, 8);
  const lockEnts = allIds.filter((id) => id.startsWith("lock."));
  const coverEnts = allIds.filter((id) => id.startsWith("cover."));
  const powerSensor = allIds.find((id) => {
    const st = states[id];
    return id.startsWith("sensor.") && st && st.attributes && st.attributes.device_class === "power";
  });
  const cameraEnts = allIds.filter((id) => id.startsWith("camera.") && !/record|snapshot/i.test(id));

  cfg.badges.builtin.climate = {
    ...(cfg.badges.builtin.climate || {}),
    enabled: cfg.badges.builtin.climate?.enabled !== false,
    temp_sensors: cfg.badges.builtin.climate?.temp_sensors?.length ? cfg.badges.builtin.climate.temp_sensors : tempSensors,
    climate_entities: cfg.badges.builtin.climate?.climate_entities?.length ? cfg.badges.builtin.climate.climate_entities : climateEnts,
  };
  cfg.badges.builtin.lights = {
    ...(cfg.badges.builtin.lights || {}),
    enabled: cfg.badges.builtin.lights?.enabled !== false,
    entities: cfg.badges.builtin.lights?.entities?.length ? cfg.badges.builtin.lights.entities : lightEnts,
  };
  cfg.badges.builtin.people = {
    ...(cfg.badges.builtin.people || {}),
    enabled: cfg.badges.builtin.people?.enabled !== false,
    entities: cfg.badges.builtin.people?.entities?.length ? cfg.badges.builtin.people.entities : personEnts,
  };
  cfg.badges.builtin.media = {
    ...(cfg.badges.builtin.media || {}),
    enabled: cfg.badges.builtin.media?.enabled !== false,
    players: cfg.badges.builtin.media?.players?.length ? cfg.badges.builtin.media.players : mediaEnts,
  };
  cfg.badges.builtin.security = {
    ...(cfg.badges.builtin.security || {}),
    enabled: cfg.badges.builtin.security?.enabled !== false,
    locks: cfg.badges.builtin.security?.locks?.length ? cfg.badges.builtin.security.locks : lockEnts,
  };
  cfg.badges.builtin.covers = {
    ...(cfg.badges.builtin.covers || {}),
    enabled: cfg.badges.builtin.covers?.enabled !== false,
    entities: cfg.badges.builtin.covers?.entities?.length ? cfg.badges.builtin.covers.entities : coverEnts,
  };
  if (powerSensor && !cfg.badges.builtin.energy?.power_entity) {
    cfg.badges.builtin.energy = {
      ...(cfg.badges.builtin.energy || {}),
      enabled: cfg.badges.builtin.energy?.enabled !== false,
      power_entity: powerSensor,
    };
  }

  if (cameraEnts.length && (!cfg.cameras || !cfg.cameras.entities?.length)) {
    cfg.cameras = {
      ...(cfg.cameras || {}),
      enabled: true,
      entities: cameraEnts.slice(0, 6),
    };
  }

  // Group controllable entities by area
  const byArea = new Map();
  for (const id of allIds) {
    if (!CONTROLLABLE_DOMAINS.has(domainOf(id))) continue;
    const aid = entityAreaMap.get(id);
    if (!aid) continue;
    if (!byArea.has(aid)) byArea.set(aid, []);
    byArea.get(aid).push(id);
  }

  let cardSeq = 1;
  const makeCard = (entityId) => {
    const st = states[entityId];
    const type = inferV3CardType(entityId);
    const isCover = type === "cover";
    return {
      id: `card_${cardSeq++}_${slugId(entityId, "item").slice(0, 18)}`,
      type,
      entity: entityId,
      name: (st && st.attributes && st.attributes.friendly_name) || "",
      icon: "",
      enabled: true,
      show_when: "always",
      favorite: false,
      category: "",
      layout: {
        mobile: { col_span: isCover ? 4 : 2, row_span: 1, full_width: isCover },
        tablet: { col_span: isCover ? 4 : 2, row_span: 1, full_width: false },
        desktop: { col_span: isCover ? 3 : 2, row_span: 1, full_width: false },
      },
      options: isCover ? { show_position: true, variant: "standard" } : {},
    };
  };

  const rooms = [];
  const homeRoomSections = [];

  for (const area of areas) {
    if (!area || !area.area_id) continue;
    const areaEnts = (byArea.get(area.area_id) || []).slice(0, 16);
    if (!areaEnts.length) continue;

    const rid = slugId(area.area_id || area.name, "room");
    const rName = area.name || area.area_id;
    const areaTemp = allIds.find(
      (id) => entityAreaMap.get(id) === area.area_id && id.startsWith("sensor.") && states[id]?.attributes?.device_class === "temperature"
    );
    const areaHum = allIds.find(
      (id) => entityAreaMap.get(id) === area.area_id && id.startsWith("sensor.") && states[id]?.attributes?.device_class === "humidity"
    );
    const areaLights = areaEnts.filter((id) => id.startsWith("light."));
    const roomCards = areaEnts.map(makeCard);

    rooms.push({
      id: rid,
      name: rName,
      area_id: area.area_id,
      icon: inferRoomIcon(rName),
      image: "home",
      image_night: "",
      motion_entity: "",
      smart_sort: true,
      badges: {
        builtin: {
          climate: { enabled: !!areaTemp, temp_sensors: areaTemp ? [areaTemp] : [], humidity_sensor: areaHum || "" },
          lights: { enabled: areaLights.length > 0, entities: areaLights },
        },
      },
      now_playing: { enabled: false, players: [] },
      sections: [
        {
          id: `sec_${rid}_main`,
          type: "custom",
          title: rName,
          description: "",
          icon: "",
          show_heading: false,
          heading_align: "left",
          visible: true,
          collapsible: false,
          collapsed_default: false,
          full_width: false,
          grid_columns: { mobile: null, tablet: null, desktop: null },
          layout_overrides: {},
          cards: roomCards,
        },
      ],
    });

    homeRoomSections.push({
      id: `sec_room_${rid}`,
      type: "room",
      room_id: rid,
      title: rName,
      description: "",
      icon: "",
      show_heading: true,
      heading_align: "left",
      visible: true,
      collapsible: false,
      collapsed_default: false,
      full_width: false,
      grid_columns: { mobile: null, tablet: null, desktop: null },
      layout_overrides: {},
      cards: roomCards.slice(0, 8).map((c) => deepClone(c)),
    });
  }

  cfg.rooms = rooms;
  cfg.views = cfg.views || { home: { id: "home", title: "Home", icon: "mdi:home", sections: [] } };
  cfg.views.home = cfg.views.home || { id: "home", title: "Home", icon: "mdi:home", sections: [] };
  const homeSecs = Array.isArray(cfg.views.home.sections) ? cfg.views.home.sections : [];

  // Populate favorites if no rooms were discovered
  const favSec = homeSecs.find((s) => s && s.type === "favorites");
  if (!rooms.length && favSec && (!favSec.cards || !favSec.cards.length)) {
    const fallbackEnts = allIds.filter((id) => CONTROLLABLE_DOMAINS.has(domainOf(id))).slice(0, 8);
    favSec.cards = fallbackEnts.map(makeCard);
  }

  // Append discovered room sections to home view
  for (const rs of homeRoomSections) {
    if (!homeSecs.some((s) => s && s.id === rs.id)) {
      homeSecs.push(rs);
    }
  }
  cfg.views.home.sections = homeSecs;

  return cfg;
}

/**
 * Purely additive CSS appended AFTER Hemma's original `CSS`.
 *
 * Preserves 100% of Hemma's Glass & Minimal surfaces, Focus & Overview layouts,
 * Sidebar, Pill Nav, Phone Tab Bar, Now Playing, Scenes, Weather FX, and Popups,
 * while styling dynamic grid spans, three-button cover cards, camera cards,
 * custom status badges, editable section headers, edit-mode guides/handles,
 * and optional user appearance overrides.
 */
export const HEMMA_NATIVE_ADDON_CSS = `
  /* =========================================================================
   * Hemma Native v3 Additive Styles (Non-Destructive)
   * ========================================================================= */

  /* ---- 1. Dynamic Responsive Grid (Overview / Room / Mobile; Focus rail stays untouched) ---- */
  .main:not(.fx) .grid.hgrid-on {
    display: grid;
    grid-template-columns: repeat(var(--hgrid-cols, 12), minmax(0, 1fr));
    grid-auto-rows: var(--hgrid-row-h, 72px);
    gap: var(--hgrid-gap, 12px);
    grid-auto-flow: row dense;
    position: relative;
    max-width: 100%;
    box-sizing: border-box;
  }
  :host(.tab) .main:not(.fx) .grid.hgrid-on {
    grid-template-columns: repeat(var(--hgrid-cols, 8), minmax(0, 1fr));
    grid-auto-rows: var(--hgrid-row-h, 76px);
    gap: var(--hgrid-gap, 10px);
  }
  :host(.ph) .main:not(.fx) .grid.hgrid-on,
  :host(.ph.phl) .main:not(.fx) .grid.hgrid-on.hgrid-on {
    grid-template-columns: repeat(var(--hgrid-cols, 4), minmax(0, 1fr));
    grid-auto-rows: var(--hgrid-row-h, 68px);
    gap: var(--hgrid-gap, 8px);
    grid-auto-flow: row dense;
  }

  /* Arbitrary col/row span tiles keep Hemma's exact .t frosted/minimal styling */
  .grid.hgrid-on > .t[data-hspan],
  .grid.hgrid-on > .hgrid-item {
    position: relative;
    height: 100%;
    min-height: 0;
    min-width: 0;
    max-width: 100%;
    box-sizing: border-box;
  }

  /* Tall tiles (row_span >= 2) adapt cleanly like Hemma's native .t.big vertical card */
  .grid.hgrid-on > .t.hgrid-tall {
    flex-direction: column;
    align-items: flex-start;
    justify-content: space-between;
    padding: 14px;
    gap: 10px;
  }
  .grid.hgrid-on > .t.hgrid-tall .tx {
    align-self: stretch;
  }

  /* Compact 1x1 tiles adapt without horizontal overflow */
  .grid.hgrid-on > .t.hgrid-compact {
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    padding: 6px;
    gap: 4px;
  }
  .grid.hgrid-on > .t.hgrid-compact .ic {
    width: 34px;
    height: 34px;
  }
  .grid.hgrid-on > .t.hgrid-compact .tx {
    width: 100%;
  }
  .grid.hgrid-on > .t.hgrid-compact b {
    font-size: 12px;
    line-height: 14px;
  }
  .grid.hgrid-on > .t.hgrid-compact .tx > span {
    font-size: 11px;
    line-height: 13px;
  }

  /* ---- 2. Editable Section Headers (Description, Align, Collapsible, Edit Toolbar) ---- */
  .hsec-wrap {
    position: relative;
  }
  .hsec-wrap.sec-collapsed > .grid,
  .hsec-wrap.sec-collapsed > .ocam,
  .hsec-wrap.sec-collapsed > .scs,
  .hsec-wrap.sec-collapsed > .onp {
    display: none;
  }
  .hsec-hd {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 10px;
    margin: 22px 0 10px;
  }
  .hsec-hd.sec-hd-center {
    justify-content: center;
    text-align: center;
  }
  .hsec-hd.sec-hd-right {
    justify-content: flex-end;
    text-align: right;
  }
  .hsec-hd.sec-hd-hidden {
    opacity: 0.65;
    border: 1px dashed rgba(255, 255, 255, 0.28);
    border-radius: 12px;
    padding: 6px 10px;
    margin-bottom: 8px;
  }
  .hsec-hd-main {
    min-width: 0;
    flex: 1 1 auto;
  }
  .hsec-hd.sec-hd-center .hsec-hd-main {
    flex: 0 1 auto;
  }
  .hsec-hd h3 {
    margin: 0 !important;
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .hsec-collapse {
    all: unset;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    cursor: pointer;
    color: inherit;
    opacity: 0.8;
    transition: transform 0.2s ease, background 0.15s ease;
  }
  .hsec-collapse:hover {
    background: rgba(255, 255, 255, 0.14);
    opacity: 1;
  }
  .sec-collapsed .hsec-collapse {
    transform: rotate(-90deg);
  }
  .sec-desc {
    margin: 3px 0 0;
    font-size: 13px;
    line-height: 1.35;
    opacity: 0.72;
  }
  .hsec-ico {
    display: inline-flex;
    align-items: center;
    --mdc-icon-size: 18px;
    opacity: 0.88;
  }
  .hsec-pill {
    display: inline-block;
    margin-left: 8px;
    padding: 2px 7px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 600;
    background: rgba(255, 255, 255, 0.16);
    vertical-align: middle;
  }
  .hsec-ed-bar {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex: none;
  }
  .hsec-ed-btn {
    all: unset;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 28px;
    min-width: 28px;
    padding: 0 8px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 600;
    color: inherit;
    background: rgba(255, 255, 255, 0.16);
    -webkit-backdrop-filter: blur(12px);
    backdrop-filter: blur(12px);
    cursor: pointer;
    transition: background 0.15s ease;
  }
  .hsec-ed-btn:hover {
    background: rgba(255, 255, 255, 0.28);
  }
  .hsec-ed-btn.danger {
    color: #ff6961;
  }
  .hsec-add-row {
    margin: 22px 0 12px;
    display: flex;
    justify-content: center;
  }
  .hsec-add-btn {
    all: unset;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    height: 40px;
    padding: 0 18px;
    border-radius: 999px;
    font-size: 14px;
    font-weight: 600;
    color: inherit;
    background: rgba(255, 255, 255, 0.16);
    border: 1px dashed rgba(255, 255, 255, 0.35);
    -webkit-backdrop-filter: blur(14px);
    backdrop-filter: blur(14px);
    cursor: pointer;
  }
  .hsec-add-btn:hover {
    background: rgba(255, 255, 255, 0.25);
  }

  /* ---- 3. Three-Button Cover Card Harmonized with Hemma Glass / Minimal Surfaces ---- */
  .hgrid-cover-wrap,
  .hgrid-cam-wrap {
    border-radius: var(--hemma-radius-ovr, 20px);
  }
  .hgrid-cover-wrap > .hcover {
    height: 100%;
    width: 100%;
    box-sizing: border-box;
    border-radius: var(--hemma-radius-ovr, 20px);
    background: var(--hv-off, oklab(0.387047 -0.0151885 -0.00824521 / 0.52));
    -webkit-backdrop-filter: blur(22px) saturate(1.2);
    backdrop-filter: blur(22px) saturate(1.2);
    box-shadow: inset 0 0 0 0.5px rgba(255, 255, 255, 0.08);
    color: rgba(255, 255, 255, 0.96);
    padding: 10px 12px;
  }
  :host(.lt) .hgrid-cover-wrap > .hcover {
    background: rgba(255, 255, 255, 0.62);
    color: rgba(0, 0, 0, 0.88);
    box-shadow: inset 0 0 0 0.5px rgba(0, 0, 0, 0.06);
  }
  .hgrid-cover-wrap > .hcover.hcover--state-open,
  .hgrid-cover-wrap > .hcover.hcover--state-opening {
    background: rgba(255, 255, 255, 0.94);
    color: rgba(0, 0, 0, 0.88);
  }
  .hgrid-cover-wrap > .hcover.hcover--state-open .hcover__status,
  .hgrid-cover-wrap > .hcover.hcover--state-opening .hcover__status {
    color: rgba(0, 0, 0, 0.58);
  }
  .hgrid-cover-wrap > .hcover .hcover__btn {
    background: rgba(255, 255, 255, 0.14);
    color: inherit;
    border: 0;
  }
  .hgrid-cover-wrap > .hcover.hcover--state-open .hcover__btn,
  .hgrid-cover-wrap > .hcover.hcover--state-opening .hcover__btn,
  :host(.lt) .hgrid-cover-wrap > .hcover .hcover__btn {
    background: rgba(0, 0, 0, 0.07);
    color: rgba(0, 0, 0, 0.85);
  }
  .hgrid-cover-wrap > .hcover .hcover__btn--active {
    background: var(--hemma-color-teal, #00C3D0) !important;
    color: #fff !important;
  }

  /* ---- 4. Camera Card Harmonized with Hemma Surfaces ---- */
  .hgrid-cam-wrap > .hemma-cam-card {
    height: 100%;
    width: 100%;
    border-radius: var(--hemma-radius-ovr, 20px);
    overflow: hidden;
    background: rgba(0, 0, 0, 0.32);
    box-shadow: inset 0 0 0 0.5px rgba(255, 255, 255, 0.12);
  }
  .hgrid-cam-wrap > .hemma-cam-card .hemma-cam-viewport {
    height: 100%;
  }
  .hcam-sec-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 12px;
  }
  :host(.ph) .hcam-sec-grid {
    grid-template-columns: 1fr;
  }

  /* ---- 5. Custom Status Badges Inherit Hemma's Exact .chip Styling ---- */
  .chip.hbadge-custom .hbadge-mdi {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    --mdc-icon-size: 20px;
    color: var(--c, #fff);
    margin-left: 2.5px;
  }
  .chip.hbadge-custom.is-alert {
    box-shadow: inset 0 0 0 1px rgba(255, 69, 58, 0.65);
  }
  .chip.hbadge-custom.is-unavailable {
    opacity: 0.55;
  }
  .chip[data-cat="covers"] > i {
    --ib: 21px;
  }

  /* ---- 6. Edit-Mode Resize Handles, Guides & Card Settings Button ---- */
  :host(:not(.edit)) .hgrid-rh,
  :host(:not(.edit)) .hgrid-quick-controls,
  :host(:not(.edit)) .hgrid-guides,
  :host(:not(.edit)) .hgrid-card-cfg-btn,
  :host(:not(.edit)) .hsec-ed-bar,
  :host(:not(.edit)) .hsec-add-row {
    display: none !important;
  }
  :host(.edit) .grid.hgrid-on > .hgrid-item {
    outline: 1.5px dashed rgba(255, 255, 255, 0.28);
    outline-offset: -1.5px;
  }
  :host(.edit) .grid.hgrid-on > .t[data-e] {
    animation: none;
  }
  .hgrid-card-cfg-btn {
    position: absolute;
    top: 6px;
    right: 6px;
    z-index: 6;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    border: 0;
    background: rgba(20, 22, 28, 0.78);
    color: #fff;
    font-size: 13px;
    line-height: 1;
    display: grid;
    place-items: center;
    cursor: pointer;
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.3);
  }
  .hgrid-card-cfg-btn:hover {
    background: var(--acc, #0A84FF);
  }

  /* Editor Toolbar & Modal Overlay Mounts */
  .hemma-editor-toolbar-mount {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    z-index: 210;
    pointer-events: none;
  }
  .hemma-editor-toolbar-mount > * {
    pointer-events: auto;
  }
  .hemma-editor-overlay-mount {
    position: fixed;
    inset: 0;
    z-index: 220;
    pointer-events: none;
  }
  .hemma-editor-overlay-mount:not(:empty) {
    pointer-events: auto;
  }
  :host(.edit-toolbar-on) .page {
    padding-top: 56px;
    box-sizing: border-box;
  }

  /* ---- 7. Hero Subtitle (optional hero_line when configured) ---- */
  .hero-sub {
    margin: 2px 0 0;
    font-size: 15px;
    font-weight: 500;
    opacity: 0.78;
    line-height: 1.3;
  }

  /* ---- 8. Optional User Appearance Overrides (ONLY active when explicitly set) ---- */
  :host(.perf) *,
  :host(.perf) *::before,
  :host(.perf) *::after {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
  }
  :host([data-ovr-sidebar]) .side {
    background: var(--hemma-sidebar-bg) !important;
  }
  :host([data-ovr-sidebar-icon]) .side button i {
    background: var(--hemma-sidebar-icon) !important;
  }
  :host([data-ovr-icon]) .t:not(.on) .ic {
    color: var(--hemma-icon-color) !important;
  }
  :host([data-ovr-card-bg]) .t:not(.on),
  :host([data-ovr-card-bg]) .hgrid-cover-wrap > .hcover:not(.hcover--state-open):not(.hcover--state-opening) {
    background: var(--hemma-card-bg) !important;
  }
  :host([data-ovr-radius]) .t,
  :host([data-ovr-radius]) .hgrid-cover-wrap,
  :host([data-ovr-radius]) .hgrid-cover-wrap > .hcover,
  :host([data-ovr-radius]) .hgrid-cam-wrap,
  :host([data-ovr-radius]) .hgrid-cam-wrap > .hemma-cam-card {
    border-radius: var(--hemma-radius) !important;
  }
  :host([data-ovr-font-scale]) {
    font-size: calc(15px * var(--hemma-font-scale, 1));
  }
  :host([data-hide-notify]) .pill .nb,
  :host([data-hide-notify]) .pill .nb + s {
    display: none !important;
  }
`;
