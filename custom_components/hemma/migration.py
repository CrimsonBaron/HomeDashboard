"""Safe, versioned, idempotent migration from legacy Hemma v1/v2 data to v3.

Pure conversion and dashboard-identification functions have zero Home Assistant
runtime dependencies so they can be unit-tested directly in plain Python.
"""

from __future__ import annotations

import copy
import datetime as _dt
import json
import logging
import os
import re
import time
from typing import Any

try:
    from homeassistant.components.frontend import async_remove_panel
    from homeassistant.core import HomeAssistant
    from homeassistant.helpers.storage import Store
except ImportError:  # pragma: no cover - allows pure-Python unit testing without HA
    HomeAssistant = Any  # type: ignore[misc,assignment]
    Store = Any  # type: ignore[misc,assignment]

    def async_remove_panel(*_args: Any, **_kwargs: Any) -> None:  # type: ignore[misc]
        pass


from .store import (
    BUILTIN_BADGE_IDS,
    SCHEMA_VERSION,
    VALID_APPEARANCE_STYLES,
    VALID_BACKDROPS,
    VALID_CAMERA_ASPECT,
    VALID_CAMERA_DISPLAY,
    VALID_CAMERA_LAYOUT,
    VALID_HOME_LAYOUT,
    VALID_NAV_STYLES,
    VALID_PERFORMANCE,
    VALID_SPACING,
    VALID_TEXT_COLORS,
    VALID_THEME_MODES,
    VALID_TILE_WIDTH,
    HemmaConfigStore,
    apply_defaults,
    default_card,
    default_config,
    default_section,
    validate_config,
)

_LOGGER = logging.getLogger(__name__)

MIGRATION_STORE_KEY = "hemma.migration"
MIGRATION_DATA_KEY = "hemma_migration_status"
BACKUPS_DIR = "hemma_backups"

LEGACY_OBSOLETE_SCRIPTS: frozenset[str] = frozenset(
    {
        "filter-overlay.js",
        "smart-row.js",
        "layout-card-modified.js",
        "layout-offsets.js",
        "hemma-redirect.js",
        "swipe-card-patch.js",
    }
)

_TEMPLATE_TO_CARD_TYPE: dict[str, str] = {
    "hemma_light": "light",
    "hemma_cover": "cover",
    "hemma_blind": "cover",
    "hemma_shutter": "cover",
    "hemma_garage": "cover",
    "hemma_camera": "camera",
    "hemma_cameras": "camera",
    "hemma_thermostat": "thermostat",
    "hemma_climate": "thermostat",
    "hemma_lock": "lock",
    "hemma_media": "media",
    "hemma_fan": "fan",
    "hemma_air_purifier": "air_purifier",
    "hemma_humidifier": "humidifier",
    "hemma_vacuum": "vacuum",
    "hemma_plant": "plant",
    "hemma_energy": "energy",
    "hemma_energy_tile": "energy",
    "hemma_battery": "battery",
    "hemma_network": "network",
    "hemma_server": "server",
    "hemma_updates": "updates",
    "hemma_plex": "plex_recently_added",
    "hemma_plex_recently_added": "plex_recently_added",
    "hemma_entity_actions": "entity_actions",
    "hemma_sensor": "sensor",
}

_DOMAIN_TO_CARD_TYPE: dict[str, str] = {
    "light": "light",
    "cover": "cover",
    "camera": "camera",
    "climate": "thermostat",
    "lock": "lock",
    "media_player": "media",
    "fan": "fan",
    "humidifier": "humidifier",
    "vacuum": "vacuum",
    "plant": "plant",
    "update": "updates",
}

_CHROME_TEMPLATES = frozenset(
    {
        "hemma_room",
        "hemma_mobile_bg",
        "hemma_mobile_weather",
        "hemma_mobile_filter_badges",
        "hemma_mobile_sensor_chips",
        "hemma_mobile_now_playing",
        "hemma_mobile_header",
        "hemma_scene_row",
        "hemma_presence",
    }
)


def _utc_now_iso() -> str:
    return _dt.datetime.now(_dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _slug(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "_", str(text or "").strip().lower()).strip("_")
    return s or "item"


def _templates_of(card: dict[str, Any]) -> list[str]:
    tpl = card.get("template")
    if isinstance(tpl, str):
        return [tpl]
    if isinstance(tpl, list):
        return [t for t in tpl if isinstance(t, str)]
    return []


def _walk_cards(node: Any) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    if isinstance(node, list):
        for item in node:
            out.extend(_walk_cards(item))
    elif isinstance(node, dict):
        out.append(node)
        for key in ("cards", "card", "sections", "elements"):
            if key in node:
                out.extend(_walk_cards(node[key]))
    return out


def is_hemma_managed_dashboard(cfg: Any) -> bool:
    """Strictly identify ONLY Hemma-generated Lovelace dashboards.

    Unrelated user dashboards MUST always return False.
    """
    if not isinstance(cfg, dict):
        return False
    fp = cfg.get("hemma_template_fingerprint")
    if isinstance(fp, dict) and len(fp) > 0:
        return True
    if cfg.get("hemma_ui_managed") is True:
        return True
    views = cfg.get("views")
    if not isinstance(views, list):
        return False
    for view in views:
        if not isinstance(view, dict):
            continue
        for card in _walk_cards(view.get("cards") or []):
            tpls = _templates_of(card)
            if "hemma_room" in tpls or "hemma_mobile_bg" in tpls:
                return True
    return False


def _iter_dashboards(raw: Any) -> list[dict[str, Any]]:
    if isinstance(raw, dict):
        if "views" in raw or "hemma_template_fingerprint" in raw or "hemma_cameras" in raw:
            return [raw]
        return [v for v in raw.values() if isinstance(v, dict)]
    if isinstance(raw, list):
        return [v for v in raw if isinstance(v, dict)]
    return []


def _infer_card_type(templates: list[str], entity: str, explicit_type: str = "") -> str:
    if explicit_type and explicit_type in (
        "tile",
        "light",
        "cover",
        "camera",
        "thermostat",
        "lock",
        "media",
        "fan",
        "air_purifier",
        "humidifier",
        "vacuum",
        "plant",
        "energy",
        "battery",
        "network",
        "server",
        "updates",
        "plex_recently_added",
        "entity_actions",
        "sensor",
        "custom",
    ):
        return explicit_type
    for tpl in templates:
        if tpl in _TEMPLATE_TO_CARD_TYPE:
            return _TEMPLATE_TO_CARD_TYPE[tpl]
        for prefix, mapped in _TEMPLATE_TO_CARD_TYPE.items():
            if tpl.startswith(prefix):
                return mapped
    domain = entity.partition(".")[0] if isinstance(entity, str) and "." in entity else ""
    return _DOMAIN_TO_CARD_TYPE.get(domain, "tile")


def _layout_from_size(size: Any) -> dict[str, dict[str, Any]]:
    if str(size or "").strip().lower() == "large":
        return {
            "mobile": {"col_span": 4, "row_span": 2, "full_width": False},
            "tablet": {"col_span": 4, "row_span": 2, "full_width": False},
            "desktop": {"col_span": 4, "row_span": 2, "full_width": False},
        }
    return {
        "mobile": {"col_span": 2, "row_span": 1, "full_width": False},
        "tablet": {"col_span": 2, "row_span": 1, "full_width": False},
        "desktop": {"col_span": 2, "row_span": 1, "full_width": False},
    }


def _clean_name(val: Any) -> str:
    if not isinstance(val, str):
        return ""
    if "[[[" in val:
        return ""
    return val.strip()


def _tile_to_card(raw: dict[str, Any], card_id: str, favorite: bool = False) -> dict[str, Any]:
    """Convert a legacy Lovelace button-card or native tile dict into a v3 Card."""
    entity = str(raw.get("entity") or "")
    tpls = _templates_of(raw)
    if not tpls and isinstance(raw.get("tpl"), list):
        tpls = [t for t in raw["tpl"] if isinstance(t, str)]

    variables: dict[str, Any] = {}
    if isinstance(raw.get("variables"), dict):
        variables.update(copy.deepcopy(raw["variables"]))
    if isinstance(raw.get("V"), dict):
        for k, v in raw["V"].items():
            variables.setdefault(k, copy.deepcopy(v))
    if isinstance(raw.get("options"), dict):
        for k, v in raw["options"].items():
            variables.setdefault(k, copy.deepcopy(v))

    # Extract explicit enabled flag without swallowing False.
    if "enabled" in raw and isinstance(raw["enabled"], bool):
        enabled = raw["enabled"]
    elif "enabled" in variables and isinstance(variables["enabled"], bool):
        enabled = variables["enabled"]
    elif raw.get("hidden") is True:
        enabled = False
    else:
        enabled = True

    show_when_raw = raw.get("show_when") or variables.get("show_when") or "always"
    show_when = show_when_raw if show_when_raw in ("always", "available", "active") else "always"

    size = raw.get("size") or variables.get("size") or variables.get("tile_size") or "small"
    layout = _layout_from_size(size)
    if isinstance(raw.get("layout"), dict):
        for bp in ("mobile", "tablet", "desktop"):
            if isinstance(raw["layout"].get(bp), dict):
                layout[bp].update(raw["layout"][bp])

    name = _clean_name(raw.get("name")) or _clean_name(variables.get("name"))
    icon = str(raw.get("icon") or variables.get("icon") or "")
    category = str(raw.get("category") or variables.get("mobile_filter_category") or "")
    ctype = _infer_card_type(tpls, entity, str(raw.get("card_type") or ""))

    # Clean internal/migrated keys out of options while keeping all tile options intact.
    options = dict(variables)
    for drop_key in ("enabled", "show_when", "size", "tile_size"):
        options.pop(drop_key, None)
    if tpls:
        options.setdefault("legacy_templates", tpls)

    card = default_card(
        card_id,
        entity=entity,
        card_type=ctype,
        name=name,
        icon=icon,
        enabled=enabled,
        show_when=show_when,
        favorite=favorite or bool(raw.get("favorite", False)),
        category=category,
        options=options,
    )
    card["layout"] = layout
    return card


def _extract_numbered(src: dict[str, Any], prefix: str, start: int, end: int, fallback_key: str | None = None) -> list[str]:
    out: list[str] = []
    if fallback_key and src.get(fallback_key):
        val = str(src[fallback_key]).strip()
        if val and val not in out:
            out.append(val)
    for n in range(start, end + 1):
        val = src.get(f"{prefix}{n}")
        if isinstance(val, str) and val.strip() and val.strip() not in out:
            out.append(val.strip())
    return out


def _as_str_list(val: Any) -> list[str]:
    if isinstance(val, list):
        return [str(x).strip() for x in val if isinstance(x, str) and x.strip()]
    if isinstance(val, str) and val.strip():
        return [val.strip()]
    return []


def _extract_badges_from_vars(V: dict[str, Any], target_badges: dict[str, Any], *, is_home: bool = True) -> None:
    """Populate v3 badges dict from a legacy `variables` map, strictly preserving explicit False."""
    if not isinstance(V, dict) or not V:
        return

    builtin = target_badges.setdefault("builtin", {})

    # Visibility toggles (NEVER use `or True`!)
    toggle_map = (
        ("show_climate", "climate"),
        ("show_lights", "lights"),
        ("show_people", "people"),
        ("show_media", "media"),
        ("show_security", "security"),
        ("show_energy", "energy"),
        ("show_covers", "covers"),
    )
    for legacy_key, badge_key in toggle_map:
        if legacy_key in V and isinstance(V[legacy_key], bool):
            builtin.setdefault(badge_key, {})["enabled"] = V[legacy_key]

    if "badge_order" in V and isinstance(V["badge_order"], list):
        order: list[str] = []
        for item in V["badge_order"]:
            if isinstance(item, str) and item.strip() and item.strip() not in order:
                order.append(item.strip())
        if order:
            target_badges["order"] = order

    # Climate
    clim = builtin.setdefault("climate", {})
    if "show_climate_inline" in V and isinstance(V["show_climate_inline"], bool):
        clim["inline"] = V["show_climate_inline"]
    if "temp_unit" in V and isinstance(V["temp_unit"], str):
        clim["temp_unit"] = V["temp_unit"]
    c_ents = _extract_numbered(V, "climate_entity_", 1, 3, fallback_key="climate_entity")
    if c_ents:
        clim["climate_entities"] = c_ents
    t_ents = _extract_numbered(V, "temp_sensor_", 1, 5, fallback_key="temp_sensor")
    if not t_ents and V.get("temp_entity"):
        t_ents = [str(V["temp_entity"]).strip()]
    if t_ents:
        clim["temp_sensors"] = t_ents
    if V.get("humidity_sensor") or V.get("humidity_entity"):
        clim["humidity_sensor"] = str(V.get("humidity_sensor") or V.get("humidity_entity")).strip()
    if V.get("quality_sensor") or V.get("entity_quality"):
        clim["quality_sensor"] = str(V.get("quality_sensor") or V.get("entity_quality")).strip()
    if V.get("aqi_room_name"):
        clim["aqi_room_name"] = str(V["aqi_room_name"]).strip()
    aqi = clim.setdefault("aqi_entities", {})
    for short, legacy_k in (
        ("pm25", "aqi_entity_pm25"),
        ("pm10", "aqi_entity_pm10"),
        ("voc", "aqi_entity_voc"),
        ("co2", "aqi_entity_co2"),
        ("temp", "aqi_entity_temp"),
        ("humidity", "aqi_entity_humidity"),
    ):
        if V.get(legacy_k):
            aqi[short] = str(V[legacy_k]).strip()

    # Lights
    lights = builtin.setdefault("lights", {})
    if V.get("light_group_entity") or V.get("lights_entity"):
        lights["group_entity"] = str(V.get("light_group_entity") or V.get("lights_entity")).strip()
    l_ents = _extract_numbered(V, "light_entity_", 1, 10)
    if l_ents:
        lights["entities"] = l_ents

    # People
    people = builtin.setdefault("people", {})
    p_ents = _extract_numbered(V, "presence_entity_", 1, 4)
    if p_ents:
        people["entities"] = p_ents

    # Media / Now Playing
    media = builtin.setdefault("media", {})
    m_players = _extract_numbered(V, "media_player_", 1, 10)
    if m_players:
        media["players"] = m_players
    plex = _extract_numbered(V, "plex_stream_", 1, 2)
    if plex:
        media["plex_streams"] = plex
    if "plex_hide_users" in V and isinstance(V["plex_hide_users"], str):
        media["plex_hide_users"] = V["plex_hide_users"]
    psn = _extract_numbered(V, "psn_", 1, 2) or _extract_numbered(V, "psn_entity_", 1, 2)
    if psn:
        media["psn_sensors"] = psn
    discord = media.setdefault("discord", {})
    for dst_k, src_keys in (
        ("online", ("discord_online", "discord_online_entity", "discord_user")),
        ("game", ("discord_game", "discord_game_entity")),
        ("image", ("discord_image",)),
        ("details", ("discord_details",)),
        ("label", ("discord_label",)),
    ):
        for sk in src_keys:
            if V.get(sk):
                discord[dst_k] = str(V[sk]).strip()
                break
    steam = media.setdefault("steam", {})
    for dst_k, src_keys in (
        ("online", ("steam_online", "steam_account")),
        ("game", ("steam_game",)),
        ("image", ("steam_image",)),
        ("label", ("steam_label",)),
    ):
        for sk in src_keys:
            if V.get(sk):
                steam[dst_k] = str(V[sk]).strip()
                break
    if V.get("duplicate_game"):
        media["duplicate_game"] = str(V["duplicate_game"]).strip()
    if "show_now_playing" in V and isinstance(V["show_now_playing"], bool):
        media["show_now_playing"] = V["show_now_playing"]
    if "now_playing_panel" in V and V["now_playing_panel"] is not None:
        media["now_playing_panel"] = str(V["now_playing_panel"])

    # Security
    sec = builtin.setdefault("security", {})
    locks: list[str] = []
    for lk in _as_str_list(V.get("security_locks")):
        if lk not in locks:
            locks.append(lk)
    for lk_key in ("security_lock_entity", "security_lock_entity_2"):
        if V.get(lk_key) and str(V[lk_key]).strip() not in locks:
            locks.append(str(V[lk_key]).strip())
    if locks:
        sec["locks"] = locks
    if "security_locks_label" in V and isinstance(V["security_locks_label"], str):
        sec["locks_label"] = V["security_locks_label"]
    sec_ents = _extract_numbered(V, "security_entity_", 1, 8)
    if sec_ents:
        sec["entities"] = sec_ents
    sec_labels = dict(sec.get("labels") or {})
    for n in range(1, 9):
        eid = V.get(f"security_entity_{n}")
        lbl = V.get(f"security_label_{n}")
        if isinstance(eid, str) and eid.strip() and isinstance(lbl, str) and lbl.strip():
            sec_labels[eid.strip()] = lbl.strip()
    if sec_labels:
        sec["labels"] = sec_labels
    sec_cams = _as_str_list(V.get("security_cameras"))
    if sec_cams:
        sec["cameras"] = sec_cams
    if "security_cameras_label" in V and isinstance(V["security_cameras_label"], str):
        sec["cameras_label"] = V["security_cameras_label"]
    if isinstance(V.get("security_door_sensors"), dict):
        sec["door_sensors"] = copy.deepcopy(V["security_door_sensors"])
    if isinstance(V.get("security_lock_batteries"), dict):
        sec["lock_batteries"] = copy.deepcopy(V["security_lock_batteries"])

    # Energy
    en = builtin.setdefault("energy", {})
    if V.get("energy_power_entity") or V.get("power_entity"):
        en["power_entity"] = str(V.get("energy_power_entity") or V.get("power_entity")).strip()
    for dst_k, src_k in (
        ("usage_today", "energy_usage_today"),
        ("usage_month", "energy_usage_month"),
        ("cost_today", "energy_cost_today"),
        ("cost_month", "energy_cost_month"),
    ):
        if V.get(src_k):
            en[dst_k] = str(V[src_k]).strip()
    sub_badges: list[dict[str, Any]] = []
    for n in range(1, 7):
        eid = V.get(f"energy_entity_{n}")
        if not isinstance(eid, str) or not eid.strip():
            continue
        sub_badges.append(
            {
                "entity": eid.strip(),
                "label": str(V.get(f"energy_label_{n}") or ""),
                "unit": str(V.get(f"energy_unit_{n}") or "auto"),
                "cost_entity": str(V.get(f"energy_cost_{n}") or ""),
                "popup_name": str(V.get(f"energy_popup_name_{n}") or ""),
                "popup_power": str(V.get(f"energy_popup_power_{n}") or ""),
                "popup_today": str(V.get(f"energy_popup_today_{n}") or ""),
                "popup_month": str(V.get(f"energy_popup_month_{n}") or ""),
                "popup_cost_today": str(V.get(f"energy_popup_cost_today_{n}") or ""),
                "popup_cost_month": str(V.get(f"energy_popup_cost_month_{n}") or ""),
            }
        )
    if sub_badges:
        en["sub_badges"] = sub_badges


def _normalize_backdrop(val: Any) -> str | None:
    s = str(val or "").strip().lower()
    if s in ("gradient", "palette"):
        return "palette"
    if s in ("solid", "color"):
        return "color"
    if s in VALID_BACKDROPS:
        return s
    return None


def _normalize_text_color(val: Any) -> str | None:
    s = str(val or "").strip().lower()
    if s == "white":
        return "light"
    if s == "black":
        return "dark"
    if s in VALID_TEXT_COLORS:
        return s
    return None


def _normalize_tile_width(val: Any) -> str | None:
    s = str(val or "").strip().lower()
    mapping = {"small": "compact", "medium": "normal", "large": "wide"}
    s = mapping.get(s, s)
    return s if s in VALID_TILE_WIDTH else None


def _apply_home_vars(V: dict[str, Any], cfg: dict[str, Any]) -> None:
    """Apply legacy home-level `variables` dict onto v3 `global`, `appearance`, `cameras`, `badges`."""
    if not isinstance(V, dict) or not V:
        return

    g = cfg["global"]
    app = cfg["appearance"]
    cams = cfg["cameras"]

    # Global general / hero / weather / time
    if "hero_title" in V and isinstance(V["hero_title"], str):
        g["hero_title"] = V["hero_title"]
    if "hero_line" in V and isinstance(V["hero_line"], str):
        g["hero_line"] = V["hero_line"]
    if "conditions" in V and isinstance(V["conditions"], bool):
        g["conditions"] = V["conditions"]
    if "date_style" in V and isinstance(V["date_style"], str):
        g["date_style"] = V["date_style"]
    if "time_entity" in V and isinstance(V["time_entity"], str):
        g["time_entity"] = V["time_entity"]
    if "use_12h" in V and isinstance(V["use_12h"], bool):
        g["use_12h"] = V["use_12h"]
    if "time_suffix" in V and isinstance(V["time_suffix"], bool):
        g["time_suffix"] = V["time_suffix"]
    elif "time_suffix" in V and isinstance(V["time_suffix"], str):
        g["time_suffix"] = V["time_suffix"]
    if V.get("weather_entity"):
        g["weather_entity"] = str(V["weather_entity"]).strip()
    if V.get("weather_temp_sensor"):
        g["weather_temp_sensor"] = str(V["weather_temp_sensor"]).strip()
    if "show_temp_unit" in V and isinstance(V["show_temp_unit"], bool):
        g["show_temp_unit"] = V["show_temp_unit"]
    if "weather_fx" in V and isinstance(V["weather_fx"], bool):
        g["weather_fx"] = V["weather_fx"]
    if "show_assist" in V and isinstance(V["show_assist"], bool):
        g["show_assist"] = V["show_assist"]
    if "show_notifications" in V and isinstance(V["show_notifications"], bool):
        g["show_notifications"] = V["show_notifications"]
    if "smart_sort" in V and isinstance(V["smart_sort"], bool):
        g["smart_sort"] = V["smart_sort"]
    if "hemma_idle_home" in V and isinstance(V["hemma_idle_home"], (int, float)) and not isinstance(V["hemma_idle_home"], bool):
        g["idle_home_minutes"] = int(V["hemma_idle_home"])
    if V.get("status_battery"):
        g["status_battery"] = str(V["status_battery"]).strip()
    if "start_minimized" in V and isinstance(V["start_minimized"], bool):
        g["start_minimized"] = V["start_minimized"]

    # Notifications
    notif = g["notifications"]
    if "notification_appliances" in V:
        notif["appliances"] = _as_str_list(V["notification_appliances"])
    if isinstance(V.get("notification_appliance_timers"), dict):
        notif["appliance_timers"] = copy.deepcopy(V["notification_appliance_timers"])
    for dst_k, src_k in (
        ("battery_threshold", "notification_battery_threshold"),
        ("battery_hold_minutes", "notification_battery_hold_minutes"),
        ("co2_ppm", "notification_co2_ppm"),
        ("open_minutes", "notification_open_minutes"),
    ):
        val = V.get(src_k)
        if isinstance(val, (int, float)) and not isinstance(val, bool):
            notif[dst_k] = int(val)

    # Screensaver (desktop/tablet & phone)
    ss = g["screensaver"]
    if "hemma_screensaver_style" in V:
        style = str(V["hemma_screensaver_style"] or "").strip()
        if style.lower() in ("off", "none", "false", ""):
            ss["enabled"] = False
        else:
            ss["enabled"] = True
            ss["style"] = style
    if "hemma_screensaver_face" in V and isinstance(V["hemma_screensaver_face"], str):
        ss["face"] = V["hemma_screensaver_face"]
    if "hemma_screensaver_timeout" in V and isinstance(V["hemma_screensaver_timeout"], (int, float)):
        ss["timeout_minutes"] = int(V["hemma_screensaver_timeout"])
    if V.get("hemma_screensaver_wake"):
        ss["wake_entity"] = str(V["hemma_screensaver_wake"]).strip()
    if V.get("hemma_screensaver_night_sensor"):
        ss["night_sensor"] = str(V["hemma_screensaver_night_sensor"]).strip()

    pss = g["phone_screensaver"]
    if "hemma_screensaver_phone" in V:
        val = V["hemma_screensaver_phone"]
        if isinstance(val, bool):
            pss["enabled"] = val
        elif isinstance(val, str):
            if val.strip().lower() in ("off", "none", "false", ""):
                pss["enabled"] = False
            else:
                pss["enabled"] = True
                pss["style"] = val.strip()
    if V.get("hemma_phone_night_sensor"):
        pss["night_sensor"] = str(V["hemma_phone_night_sensor"]).strip()

    # Scenes
    scenes = g["scenes"]
    if isinstance(V.get("scenes"), list):
        scenes["include"] = _as_str_list(V["scenes"])
    if isinstance(V.get("scene_exclude"), list):
        scenes["exclude"] = _as_str_list(V["scene_exclude"])
    if isinstance(V.get("scene_order"), list):
        scenes["order"] = _as_str_list(V["scene_order"])
    if isinstance(V.get("scene_colors"), dict):
        scenes["colors"] = copy.deepcopy(V["scene_colors"])

    # Appearance
    if "hemma_style" in V and str(V["hemma_style"]).strip().lower() in VALID_APPEARANCE_STYLES:
        app["style"] = str(V["hemma_style"]).strip().lower()
    if "theme_mode" in V and str(V["theme_mode"]).strip().lower() in VALID_THEME_MODES:
        app["theme_mode"] = str(V["theme_mode"]).strip().lower()
    if "hemma_hv_backdrop" in V:
        bd = _normalize_backdrop(V["hemma_hv_backdrop"])
        if bd:
            app["backdrop"] = bd
    if "hemma_hv_backdrop_phone" in V:
        bdp = _normalize_backdrop(V["hemma_hv_backdrop_phone"])
        if bdp:
            app["backdrop_phone"] = bdp
    if "hemma_hv_color" in V and isinstance(V["hemma_hv_color"], str):
        app["background_color"] = V["hemma_hv_color"]
    if "hemma_hv_rest" in V and isinstance(V["hemma_hv_rest"], str):
        app["background_rest"] = V["hemma_hv_rest"]
    if "hemma_hv_palette" in V and isinstance(V["hemma_hv_palette"], str):
        pal = V["hemma_hv_palette"].removeprefix("pal:")
        app["background_palette"] = pal
    if "image" in V and isinstance(V["image"], str):
        app["background_image"] = V["image"]
    if "image_night" in V and isinstance(V["image_night"], str):
        app["background_image_night"] = V["image_night"]
    if "hemma_glass_text" in V:
        tc = _normalize_text_color(V["hemma_glass_text"])
        if tc:
            app["text_color_glass"] = tc
    if "hemma_hv_text" in V:
        tc = _normalize_text_color(V["hemma_hv_text"])
        if tc:
            app["text_color_minimal"] = tc
    if "hemma_hv_text_phone" in V:
        tc = _normalize_text_color(V["hemma_hv_text_phone"])
        if tc:
            app["text_color_minimal_phone"] = tc
    if "performance" in V and str(V["performance"]).strip().lower() in VALID_PERFORMANCE:
        app["performance"] = str(V["performance"]).strip().lower()
    if "home_layout" in V and str(V["home_layout"]).strip().lower() in VALID_HOME_LAYOUT:
        app["home_layout"] = str(V["home_layout"]).strip().lower()
    if "home_layout_tablet" in V and str(V["home_layout_tablet"]).strip().lower() in VALID_HOME_LAYOUT:
        app["home_layout_tablet"] = str(V["home_layout_tablet"]).strip().lower()
    tw = _normalize_tile_width(V.get("hemma_tile_width") or V.get("tile_width"))
    if tw:
        app["tile_width"] = tw
    if "accent_color" in V and isinstance(V["accent_color"], str):
        app["accent_color"] = V["accent_color"]
    if "accent_match_artwork" in V and isinstance(V["accent_match_artwork"], bool):
        app["accent_match_artwork"] = V["accent_match_artwork"]

    # Cameras
    if "cameras_section" in V and isinstance(V["cameras_section"], bool):
        cams["enabled"] = V["cameras_section"]
    if "cameras_list" in V:
        cams["entities"] = _as_str_list(V["cameras_list"])
    if "cameras_refresh" in V and isinstance(V["cameras_refresh"], (int, float)) and not isinstance(V["cameras_refresh"], bool):
        rs = int(V["cameras_refresh"])
        if 1 <= rs <= 3600:
            cams["refresh_seconds"] = rs
    if "cameras_preview_from" in V and isinstance(V["cameras_preview_from"], str):
        cams["preview_from"] = V["cameras_preview_from"]
    if "cameras_motion_minutes" in V and isinstance(V["cameras_motion_minutes"], (int, float)) and not isinstance(V["cameras_motion_minutes"], bool):
        mm = int(V["cameras_motion_minutes"])
        if 0 <= mm <= 1440:
            cams["motion_minutes"] = mm
    if "cameras_doorbell_front" in V and isinstance(V["cameras_doorbell_front"], bool):
        cams["doorbell_front"] = V["cameras_doorbell_front"]
    if "cameras_doorbell_sensor" in V and isinstance(V["cameras_doorbell_sensor"], str):
        cams["doorbell_sensor"] = V["cameras_doorbell_sensor"]
    if "cameras_doorbell_camera" in V and isinstance(V["cameras_doorbell_camera"], str):
        cams["doorbell_camera"] = V["cameras_doorbell_camera"]
    if "cameras_aspect_ratio" in V and str(V["cameras_aspect_ratio"]) in VALID_CAMERA_ASPECT:
        cams["aspect_ratio"] = str(V["cameras_aspect_ratio"])
    if "cameras_display_mode" in V and str(V["cameras_display_mode"]) in VALID_CAMERA_DISPLAY:
        cams["display_mode"] = str(V["cameras_display_mode"])
    if "cameras_layout" in V and str(V["cameras_layout"]) in VALID_CAMERA_LAYOUT:
        cams["layout"] = str(V["cameras_layout"])

    # Badges
    _extract_badges_from_vars(V, cfg["badges"], is_home=True)


def _extract_cards_from_view(cards: Any, id_prefix: str) -> list[dict[str, Any]]:
    """Extract ordered tile cards from a Lovelace desktop room view."""
    extracted: list[dict[str, Any]] = []
    seen_ids: set[str] = set()

    def _visit(node: Any) -> None:
        if isinstance(node, list):
            for x in node:
                _visit(x)
            return
        if not isinstance(node, dict):
            return
        ctype = node.get("type")
        tpls = _templates_of(node)
        if ctype == "custom:button-card":
            if any(t in _CHROME_TEMPLATES or t.startswith(("hemma_popup_", "hemma_badge_", "hemma_menu_", "hemma_nav")) for t in tpls):
                pass
            elif node.get("entity") or any(t.startswith("hemma_") for t in tpls):
                idx = len(extracted) + 1
                cid = f"{id_prefix}_card_{idx}"
                while cid in seen_ids:
                    idx += 1
                    cid = f"{id_prefix}_card_{idx}"
                seen_ids.add(cid)
                extracted.append(_tile_to_card(node, cid))
                return
        for key in ("cards", "card"):
            if key in node:
                _visit(node[key])

    _visit(cards)
    return extracted


def _apply_mobile_dashboard(mob: dict[str, Any], cfg: dict[str, Any], rooms_by_id: dict[str, dict[str, Any]]) -> None:
    """Merge mobile Lovelace dashboard settings, Favorites, Scenes, and room overrides."""
    if not isinstance(mob, dict):
        return
    if isinstance(mob.get("hemma_cameras"), dict):
        _apply_hemma_cameras_block(mob["hemma_cameras"], cfg["cameras"])

    views = mob.get("views")
    if not isinstance(views, list) or not views:
        return

    # Walk cards in first view looking for mobile chrome blocks and header + smart-row pairs.
    all_cards = _walk_cards(views[0].get("cards") or [])
    for card in all_cards:
        tpls = _templates_of(card)
        v = card.get("variables") if isinstance(card.get("variables"), dict) else {}
        if any(t in ("hemma_mobile_bg", "hemma_mobile_weather", "hemma_mobile_filter_badges", "hemma_mobile_now_playing", "hemma_scene_row") for t in tpls):
            _apply_home_vars(v, cfg)
        if "hemma_mobile_sensor_chips" in tpls:
            _extract_badges_from_vars(v, cfg["badges"], is_home=True)
            room_chips = v.get("room_chips")
            if isinstance(room_chips, dict):
                for rkey, rv in room_chips.items():
                    if not isinstance(rv, dict):
                        continue
                    rid = str(rkey).removeprefix("room_")
                    room = rooms_by_id.get(rid) or rooms_by_id.get(str(rkey))
                    if room is not None:
                        _extract_badges_from_vars(rv, room.setdefault("badges", {}), is_home=False)
                        if rv.get("motion_entity") and not room.get("motion_entity"):
                            room["motion_entity"] = str(rv["motion_entity"]).strip()

    # Extract top-level smart-row children for Favorites & room sections.
    top_cards = views[0].get("cards") or []
    seq: list[dict[str, Any]] = []
    for c in top_cards:
        if isinstance(c, dict) and c.get("type") == "custom:hemma-smart-row" and isinstance(c.get("cards"), list):
            seq = [x for x in c["cards"] if isinstance(x, dict)]
            break
    if not seq:
        seq = [x for x in top_cards if isinstance(x, dict)]

    fav_section = next(
        (s for s in cfg["views"]["home"]["sections"] if s.get("type") == "favorites"),
        None,
    )
    i = 0
    while i < len(seq):
        c = seq[i]
        tpls = _templates_of(c)
        if "hemma_mobile_header" in tpls:
            header_name = _clean_name(c.get("name"))
            nxt = seq[i + 1] if i + 1 < len(seq) else None
            if isinstance(nxt, dict) and nxt.get("type") == "custom:hemma-smart-row" and isinstance(nxt.get("cards"), list):
                row_cards = [x for x in nxt["cards"] if isinstance(x, dict)]
                if header_name.lower() in ("favorites", "favourites") and fav_section is not None:
                    existing_entities = {cd.get("entity") for cd in fav_section["cards"] if cd.get("entity")}
                    for rc in row_cards:
                        ent = str(rc.get("entity") or "")
                        if ent and ent in existing_entities:
                            continue
                        cid = f"fav_card_{len(fav_section['cards']) + 1}"
                        fav_section["cards"].append(_tile_to_card(rc, cid, favorite=True))
                        if ent:
                            existing_entities.add(ent)
                elif header_name and header_name.lower() != "scenes":
                    rid = _slug((c.get("variables") or {}).get("room_key") or header_name).removeprefix("room_")
                    if rid not in rooms_by_id:
                        sec = default_section(f"sec_{rid}_main", "custom", header_name, show_heading=False)
                        for idx, rc in enumerate(row_cards, 1):
                            sec["cards"].append(_tile_to_card(rc, f"{rid}_card_{idx}"))
                        rooms_by_id[rid] = {
                            "id": rid,
                            "name": header_name,
                            "icon": "",
                            "image": "",
                            "image_night": "",
                            "motion_entity": "",
                            "smart_sort": True,
                            "badges": {},
                            "now_playing": {},
                            "sections": [sec],
                        }
                i += 2
                continue
        i += 1


def _apply_hemma_cameras_block(block: dict[str, Any], cams: dict[str, Any]) -> None:
    if not isinstance(block, dict):
        return
    if "hidden" in block:
        cams["hidden"] = _as_str_list(block["hidden"])
    if isinstance(block.get("names"), dict):
        cams["names"] = {str(k): str(v) for k, v in block["names"].items() if isinstance(k, str)}
    if "entities" in block or "order" in block or "list" in block:
        ents = _as_str_list(block.get("entities") or block.get("order") or block.get("list"))
        if ents:
            cams["entities"] = ents
    if "enabled" in block and isinstance(block["enabled"], bool):
        cams["enabled"] = block["enabled"]
    if "aspect_ratio" in block and str(block["aspect_ratio"]) in VALID_CAMERA_ASPECT:
        cams["aspect_ratio"] = str(block["aspect_ratio"])
    if "display_mode" in block and str(block["display_mode"]) in VALID_CAMERA_DISPLAY:
        cams["display_mode"] = str(block["display_mode"])
    if "layout" in block and str(block["layout"]) in VALID_CAMERA_LAYOUT:
        cams["layout"] = str(block["layout"])
    if "refresh_seconds" in block and isinstance(block["refresh_seconds"], (int, float)):
        rs = int(block["refresh_seconds"])
        if 1 <= rs <= 3600:
            cams["refresh_seconds"] = rs
    if "preview_from" in block and isinstance(block["preview_from"], str):
        cams["preview_from"] = block["preview_from"]
    if "motion_minutes" in block and isinstance(block["motion_minutes"], (int, float)):
        mm = int(block["motion_minutes"])
        if 0 <= mm <= 1440:
            cams["motion_minutes"] = mm
    if "doorbell_front" in block and isinstance(block["doorbell_front"], bool):
        cams["doorbell_front"] = block["doorbell_front"]
    if "doorbell_sensor" in block and isinstance(block["doorbell_sensor"], str):
        cams["doorbell_sensor"] = block["doorbell_sensor"]
    if "doorbell_camera" in block and isinstance(block["doorbell_camera"], str):
        cams["doorbell_camera"] = block["doorbell_camera"]


def _apply_section_order(cfg: dict[str, Any], phone_section_order: Any) -> None:
    """Reorder `views.home.sections` according to legacy `phone_section_order`."""
    if not isinstance(phone_section_order, list) or not phone_section_order:
        return
    home_secs: list[dict[str, Any]] = cfg["views"]["home"]["sections"]
    by_type = {s["type"]: s for s in home_secs}
    by_id = {s["id"]: s for s in home_secs}
    by_room = {s.get("room_id"): s for s in home_secs if s.get("room_id")}

    alias_map = {
        "now_playing": "now_playing",
        "nowplaying": "now_playing",
        "cameras": "cameras",
        "scenes": "scenes",
        "favorites": "favorites",
        "favourites": "favorites",
    }

    ordered: list[dict[str, Any]] = []
    used_ids: set[str] = set()
    rooms_by_id = {r["id"]: r for r in cfg["rooms"]}
    rooms_by_slug = {_slug(r["name"]): r for r in cfg["rooms"]}

    for token in phone_section_order:
        if not isinstance(token, str) or not token.strip():
            continue
        t = token.strip()
        tl = t.lower()
        hit: dict[str, Any] | None = None
        if t in by_id:
            hit = by_id[t]
        elif tl in alias_map and alias_map[tl] in by_type:
            hit = by_type[alias_map[tl]]
        else:
            rkey = tl.removeprefix("room_")
            if rkey in by_room:
                hit = by_room[rkey]
            elif rkey in rooms_by_id or rkey in rooms_by_slug:
                rm = rooms_by_id.get(rkey) or rooms_by_slug[rkey]
                sec_id = f"sec_room_{rm['id']}"
                if sec_id not in used_ids:
                    hit = default_section(
                        sec_id,
                        "room",
                        rm.get("name") or rm["id"],
                        icon=rm.get("icon") or "",
                        show_heading=True,
                        room_id=rm["id"],
                    )
        if hit is not None and hit["id"] not in used_ids:
            ordered.append(hit)
            used_ids.add(hit["id"])

    for sec in home_secs:
        if sec["id"] not in used_ids:
            ordered.append(sec)
            used_ids.add(sec["id"])

    cfg["views"]["home"]["sections"] = ordered


def convert_legacy_to_v3(legacy_bundle: dict[str, Any]) -> dict[str, Any]:
    """Losslessly convert a legacy Hemma bundle into a validated v3 configuration.

    `legacy_bundle` may contain any subset of:
    - `native_store`: dict from `.storage/hemma.native`
    - `home_store`: dict from `.storage/hemma.home`
    - `desktop_dashboards`: list or dict of Lovelace desktop dashboard configs
    - `mobile_dashboards`: list or dict of Lovelace mobile dashboard configs
    - `native_history`: list or dict from `.storage/hemma.native_history`
    """
    cfg = default_config()
    if not isinstance(legacy_bundle, dict):
        return cfg

    rooms_by_id: dict[str, dict[str, Any]] = {}
    room_order: list[str] = []
    phone_section_order: list[str] | None = None

    def _register_room(rid: str, room_obj: dict[str, Any]) -> None:
        if rid not in rooms_by_id:
            room_order.append(rid)
            rooms_by_id[rid] = room_obj
        else:
            existing = rooms_by_id[rid]
            for k in ("name", "icon", "image", "image_night", "motion_entity"):
                if not existing.get(k) and room_obj.get(k):
                    existing[k] = room_obj[k]
            if "smart_sort" in room_obj and isinstance(room_obj["smart_sort"], bool):
                existing["smart_sort"] = room_obj["smart_sort"]
            if room_obj.get("badges"):
                existing.setdefault("badges", {}).update(room_obj["badges"])
            if room_obj.get("now_playing"):
                existing.setdefault("now_playing", {}).update(room_obj["now_playing"])
            if not existing.get("sections") and room_obj.get("sections"):
                existing["sections"] = room_obj["sections"]

    # 1. Desktop Lovelace dashboards
    for desk in _iter_dashboards(legacy_bundle.get("desktop_dashboards")):
        if isinstance(desk.get("hemma_cameras"), dict):
            _apply_hemma_cameras_block(desk["hemma_cameras"], cfg["cameras"])

        # Detect nav scenes setting from routes if present
        for card in _walk_cards(desk.get("views") or []):
            if card.get("type") == "custom:hemma-nav":
                for sk in ("scenes", "scene_exclude", "scene_order", "scene_colors"):
                    if sk in card:
                        _apply_home_vars({sk: card[sk]}, cfg)
                if isinstance(card.get("routes"), list):
                    has_scenes_route = any(isinstance(r, dict) and not r.get("url") for r in card["routes"])
                    if not has_scenes_route and card["routes"]:
                        cfg["navigation"]["show_scenes_nav"] = False

        for view in desk.get("views") or []:
            if not isinstance(view, dict):
                continue
            v_cards = view.get("cards") or []
            room_card = next(
                (c for c in v_cards if isinstance(c, dict) and "hemma_room" in _templates_of(c)),
                None,
            )
            v_vars = (room_card.get("variables") if isinstance(room_card, dict) and isinstance(room_card.get("variables"), dict) else {})
            if isinstance(v_vars.get("phone_section_order"), list):
                phone_section_order = list(v_vars["phone_section_order"])

            path = str(view.get("path") or "").strip()
            if path == "home":
                _apply_home_vars(v_vars, cfg)
                home_name = _clean_name((room_card or {}).get("name")) or _clean_name(view.get("title"))
                if home_name and home_name.lower() != "home":
                    cfg["global"]["title"] = home_name
                    cfg["views"]["home"]["title"] = home_name
                continue

            if room_card is None:
                continue

            rid = path or _slug(_clean_name(room_card.get("name")) or str(view.get("title") or "room"))
            rname = (
                _clean_name(room_card.get("name"))
                or _clean_name(view.get("title"))
                or rid.replace("-", " ").replace("_", " ").title()
            )
            room_badges: dict[str, Any] = {}
            _extract_badges_from_vars(v_vars, room_badges, is_home=False)

            tiles = _extract_cards_from_view(v_cards, rid)
            sec = default_section(f"sec_{rid}_main", "custom", rname, show_heading=False)
            sec["cards"] = tiles

            room_obj: dict[str, Any] = {
                "id": rid,
                "name": rname,
                "icon": str(v_vars.get("room_icon") or view.get("icon") or ""),
                "image": str(v_vars.get("image") or ""),
                "image_night": str(v_vars.get("image_night") or ""),
                "motion_entity": str(v_vars.get("motion_entity") or ""),
                "smart_sort": v_vars["smart_sort"] if isinstance(v_vars.get("smart_sort"), bool) else True,
                "badges": room_badges,
                "now_playing": copy.deepcopy(room_badges.get("builtin", {}).get("media") or {}),
                "sections": [sec],
            }
            _register_room(rid, room_obj)

    # 2. Mobile Lovelace dashboards
    for mob in _iter_dashboards(legacy_bundle.get("mobile_dashboards")):
        _apply_mobile_dashboard(mob, cfg, rooms_by_id)
        for rid in list(rooms_by_id):
            if rid not in room_order:
                room_order.append(rid)

    # 3. `.storage/hemma.native` layout (preserves native-only edits/rooms/tiles)
    native_store = legacy_bundle.get("native_store")
    if isinstance(native_store, dict):
        layout = native_store.get("layout") if isinstance(native_store.get("layout"), dict) else native_store
        if isinstance(layout, dict):
            if isinstance(layout.get("variables"), dict):
                _apply_home_vars(layout["variables"], cfg)
            if isinstance(layout.get("phone_section_order"), list):
                phone_section_order = list(layout["phone_section_order"])
            if isinstance(layout.get("hemma_cameras"), dict):
                _apply_hemma_cameras_block(layout["hemma_cameras"], cfg["cameras"])

            # Favorites stored in native layout
            fav_section = next(
                (s for s in cfg["views"]["home"]["sections"] if s.get("type") == "favorites"),
                None,
            )
            if fav_section is not None and isinstance(layout.get("favorites"), list):
                existing_ents = {c.get("entity") for c in fav_section["cards"] if c.get("entity")}
                for fitem in layout["favorites"]:
                    if not isinstance(fitem, dict):
                        continue
                    ent = str(fitem.get("entity") or "")
                    if ent and ent in existing_ents:
                        continue
                    cid = f"fav_card_{len(fav_section['cards']) + 1}"
                    fav_section["cards"].append(_tile_to_card(fitem, cid, favorite=True))
                    if ent:
                        existing_ents.add(ent)

            for r in layout.get("rooms") or []:
                if not isinstance(r, dict):
                    continue
                rid = str(r.get("id") or _slug(str(r.get("name") or "room")))
                r_vars = r.get("V") if isinstance(r.get("V"), dict) else {}
                r_sensors = r.get("sensors") if isinstance(r.get("sensors"), dict) else {}
                r_badges: dict[str, Any] = {}
                _extract_badges_from_vars(r_vars, r_badges, is_home=False)
                if r_sensors:
                    clim = r_badges.setdefault("builtin", {}).setdefault("climate", {})
                    if r_sensors.get("temp") and not clim.get("temp_sensors"):
                        clim["temp_sensors"] = [str(r_sensors["temp"])]
                    if r_sensors.get("humidity") and not clim.get("humidity_sensor"):
                        clim["humidity_sensor"] = str(r_sensors["humidity"])
                    if r_sensors.get("quality") and not clim.get("quality_sensor"):
                        clim["quality_sensor"] = str(r_sensors["quality"])
                    if r_sensors.get("lights"):
                        r_badges.setdefault("builtin", {}).setdefault("lights", {})["group_entity"] = str(
                            r_sensors["lights"]
                        )

                raw_cards = r.get("cards") if isinstance(r.get("cards"), list) and r.get("cards") else r.get("tiles") or []
                cards: list[dict[str, Any]] = []
                for idx, item in enumerate(raw_cards, 1):
                    if isinstance(item, dict):
                        cards.append(_tile_to_card(item, f"{rid}_card_{idx}"))

                sec = default_section(
                    f"sec_{rid}_main",
                    "custom",
                    str(r.get("name") or rid),
                    show_heading=False,
                )
                sec["cards"] = cards

                room_obj = {
                    "id": rid,
                    "name": str(r.get("name") or rid),
                    "icon": str(r.get("icon") or r_vars.get("room_icon") or ""),
                    "image": str(r.get("image") or r_vars.get("image") or ""),
                    "image_night": str(r.get("image_night") or r_vars.get("image_night") or ""),
                    "motion_entity": str(r.get("motion_entity") or r_sensors.get("motion") or r_vars.get("motion_entity") or ""),
                    "smart_sort": r["smart_sort"]
                    if isinstance(r.get("smart_sort"), bool)
                    else (r_vars["smart_sort"] if isinstance(r_vars.get("smart_sort"), bool) else True),
                    "badges": r_badges,
                    "now_playing": copy.deepcopy(r_badges.get("builtin", {}).get("media") or {}),
                    "sections": [sec],
                }
                _register_room(rid, room_obj)

    cfg["rooms"] = [rooms_by_id[rid] for rid in room_order if rid in rooms_by_id]

    # 4. `.storage/hemma.home` (custom status badges, per-entity options, AI entity)
    home_store = legacy_bundle.get("home_store")
    if isinstance(home_store, dict):
        custom_badges: list[dict[str, Any]] = []
        seen_bids: set[str] = set()
        for raw_b in home_store.get("status_badges") or []:
            if not isinstance(raw_b, dict):
                continue
            bid = str(raw_b.get("id") or "").strip()
            ent = str(raw_b.get("entity") or "").strip()
            if not bid or not ent or bid in seen_bids:
                continue
            seen_bids.add(bid)
            custom_badges.append(
                {
                    "id": bid,
                    "entity": ent,
                    "name": str(raw_b.get("name") or ""),
                    "icon": str(raw_b.get("icon") or ""),
                    "color": str(raw_b.get("color") or ""),
                    "unit": str(raw_b.get("unit") or ""),
                    "precision": raw_b.get("precision"),
                    "enabled": raw_b["enabled"] if isinstance(raw_b.get("enabled"), bool) else True,
                    "visibility": raw_b.get("visibility") or "always",
                    "tap_action": raw_b.get("tap_action") or {"action": "more-info"},
                    "time_entity": raw_b.get("time_entity"),
                    "rooms": list(raw_b.get("rooms") or ["home"]),
                    "states": copy.deepcopy(raw_b.get("states") or {}),
                }
            )
        if custom_badges:
            cfg["badges"]["custom"] = custom_badges
            order = list(cfg["badges"].get("order") or BUILTIN_BADGE_IDS)
            for b in custom_badges:
                if b["id"] not in order:
                    order.append(b["id"])
            cfg["badges"]["order"] = order

        entities = home_store.get("entities")
        if isinstance(entities, dict):
            cfg["entities"] = copy.deepcopy(entities)

        ai_ent = home_store.get("ai_entity")
        if isinstance(ai_ent, str) and ai_ent.strip():
            cfg["global"]["ai_entity"] = ai_ent.strip()

    # 5. Apply phone_section_order to home sections
    if phone_section_order:
        _apply_section_order(cfg, phone_section_order)

    result = apply_defaults(cfg)
    result["version"] = SCHEMA_VERSION
    return result


def _convert_legacy_history(raw_history: Any) -> list[dict[str, Any]]:
    items = raw_history.get("items") if isinstance(raw_history, dict) else raw_history
    if not isinstance(items, list):
        return []
    out: list[dict[str, Any]] = []
    for idx, item in enumerate(items):
        if not isinstance(item, dict):
            continue
        snap = item.get("snap")
        if not isinstance(snap, dict):
            continue
        try:
            if "views" in snap:
                converted = convert_legacy_to_v3({"desktop_dashboards": [snap]})
            else:
                converted = convert_legacy_to_v3({"native_store": {"layout": snap}})
            if validate_config(converted):
                continue
        except Exception:  # noqa: BLE001
            continue
        at_raw = item.get("at")
        if isinstance(at_raw, (int, float)):
            at_str = _dt.datetime.fromtimestamp(at_raw, _dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
        else:
            at_str = str(at_raw or _utc_now_iso())
        out.append(
            {
                "id": f"legacy_{item.get('id') or idx}",
                "revision": 0,
                "at": at_str,
                "note": f"Migrated from {item.get('dash') or 'legacy'}",
                "name": str(item.get("name") or "")[:80],
                "pinned": bool(item.get("pinned", False)),
                "user": str(item.get("user") or ""),
                "config": converted,
            }
        )
    return out


def write_atomic_backup(config_dir: str, payload: dict[str, Any], timestamp: str | None = None) -> str:
    """Atomically write the pre-migration backup JSON (`tmp` + `os.replace`)."""
    folder = os.path.join(config_dir, BACKUPS_DIR)
    os.makedirs(folder, exist_ok=True)
    ts = timestamp or _dt.datetime.now(_dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    path = os.path.join(folder, f"pre-migration-v3-{ts}.json")
    tmp = f"{path}.tmp.{os.getpid()}"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, indent=2)
        fh.flush()
        os.fsync(fh.fileno())
    os.replace(tmp, path)
    return path


def _default_ledger() -> dict[str, Any]:
    return {
        "status": "pending",
        "version": SCHEMA_VERSION,
        "backup_path": "",
        "migrated_at": "",
        "legacy_dashboards_removed": [],
        "legacy_resources_removed": [],
        "last_error": "",
    }


def _get_lovelace_dashboards(hass: HomeAssistant) -> dict[Any, Any]:
    data = hass.data.get("lovelace")
    if data is None:
        return {}
    boards = getattr(data, "dashboards", None)
    if boards is None and isinstance(data, dict):
        boards = data.get("dashboards")
    return dict(boards) if isinstance(boards, dict) else {}


def _get_lovelace_resources(hass: HomeAssistant) -> Any:
    data = hass.data.get("lovelace")
    if data is None:
        return None
    res = getattr(data, "resources", None)
    if res is None and isinstance(data, dict):
        res = data.get("resources")
    return res if hasattr(res, "async_items") else None


def _is_mobile_dashboard(cfg: dict[str, Any]) -> bool:
    for view in cfg.get("views") or []:
        if not isinstance(view, dict):
            continue
        for card in _walk_cards(view.get("cards") or []):
            if "hemma_mobile_bg" in _templates_of(card):
                return True
    return False


async def _collect_legacy_bundle(hass: HomeAssistant) -> tuple[dict[str, Any], list[tuple[Any, Any]]]:
    """Read legacy stores and Hemma-managed storage Lovelace dashboards.

    NEVER touches YAML dashboards or non-Hemma dashboards.
    Returns `(legacy_bundle, hemma_storage_dashboards)`.
    """
    native_store = await Store(hass, 1, "hemma.native").async_load()
    home_store = await Store(hass, 1, "hemma.home").async_load()
    native_history = await Store(hass, 1, "hemma.native_history").async_load()

    desktop_dashboards: list[dict[str, Any]] = []
    mobile_dashboards: list[dict[str, Any]] = []
    hemma_storage_boards: list[tuple[Any, Any]] = []

    for url_path, board in _get_lovelace_dashboards(hass).items():
        if getattr(board, "mode", None) != "storage":
            continue
        try:
            cfg = await board.async_load(False)
        except Exception:  # noqa: BLE001
            continue
        if not is_hemma_managed_dashboard(cfg):
            continue
        hemma_storage_boards.append((url_path, board))
        if _is_mobile_dashboard(cfg):
            mobile_dashboards.append(cfg)
        else:
            desktop_dashboards.append(cfg)

    bundle = {
        "native_store": native_store if isinstance(native_store, dict) else None,
        "home_store": home_store if isinstance(home_store, dict) else None,
        "desktop_dashboards": desktop_dashboards,
        "mobile_dashboards": mobile_dashboards,
        "native_history": native_history if isinstance(native_history, (dict, list)) else None,
    }
    return bundle, hemma_storage_boards


async def _cleanup_legacy_dashboards_and_resources(
    hass: HomeAssistant,
    hemma_storage_boards: list[tuple[Any, Any]],
) -> tuple[list[str], list[str]]:
    """Remove ONLY Hemma-managed storage dashboards and the 6 obsolete script resources."""
    removed_boards: list[str] = []
    removed_resources: list[str] = []

    # 1. Remove ONLY Hemma-managed storage dashboards (never YAML, never unrelated, never helpers).
    for url_path, board in hemma_storage_boards:
        if getattr(board, "mode", None) != "storage":
            continue
        # Re-verify strict predicate right before deletion.
        try:
            cfg = await board.async_load(False)
        except Exception:  # noqa: BLE001
            continue
        if not is_hemma_managed_dashboard(cfg):
            continue

        # Only delete named storage dashboards (url_path non-empty); never delete HA's default overview store.
        if not url_path:
            continue

        deleted = False
        try:
            if hasattr(board, "async_delete"):
                await board.async_delete()
                deleted = True
            else:
                # Fallback via Lovelace dashboards storage collection if available
                data = hass.data.get("lovelace")
                boards = getattr(data, "dashboards", None)
                if isinstance(boards, dict):
                    boards.pop(url_path, None)
                    deleted = True
            async_remove_panel(hass, str(url_path), warn_if_unknown=False)
        except Exception:  # noqa: BLE001
            _LOGGER.exception("Hemma: could not remove legacy storage dashboard %s", url_path)
            continue

        if deleted:
            removed_boards.append(str(url_path))

    # 2. Remove ONLY the 6 obsolete legacy Hemma script URLs from Lovelace resources.
    res = _get_lovelace_resources(hass)
    if res is not None and hasattr(res, "async_delete_item"):
        try:
            if not getattr(res, "loaded", False) and hasattr(res, "async_load"):
                await res.async_load()
                res.loaded = True
            for item in list(res.async_items()):
                url = str(item.get("url") or "")
                base_url = url.partition("?")[0]
                filename = base_url.rsplit("/", 1)[-1]
                if filename in LEGACY_OBSOLETE_SCRIPTS and (
                    "/hemma_scripts/" in base_url or "/local/hemma/" in base_url
                ):
                    await res.async_delete_item(item["id"])
                    removed_resources.append(url)
        except Exception:  # noqa: BLE001
            _LOGGER.exception("Hemma: could not clean up obsolete legacy script resources")

    return removed_boards, removed_resources


async def async_run_migration(
    hass: HomeAssistant,
    config_store: HemmaConfigStore,
) -> dict[str, Any]:
    """Run the idempotent, crash-recoverable v3 migration state machine."""
    ledger_store: Store[dict[str, Any]] = Store(hass, 1, MIGRATION_STORE_KEY)
    raw_ledger = await ledger_store.async_load()
    ledger: dict[str, Any] = {**_default_ledger(), **(raw_ledger if isinstance(raw_ledger, dict) else {})}

    # Fast-path idempotent return when already cleaned and v3 config exists on disk.
    if ledger.get("status") == "cleaned" and config_store.has_persisted_v3:
        if await config_store.async_verify_persisted():
            hass.data[MIGRATION_DATA_KEY] = ledger
            return copy.deepcopy(ledger)

    try:
        # Crash recovery: v3 was saved before crash, only cleanup remains.
        if ledger.get("status") == "migrated" and await config_store.async_verify_persisted():
            _bundle, hemma_boards = await _collect_legacy_bundle(hass)
            removed_boards, removed_res = await _cleanup_legacy_dashboards_and_resources(hass, hemma_boards)
            ledger["legacy_dashboards_removed"] = sorted(
                set(ledger.get("legacy_dashboards_removed") or []) | set(removed_boards)
            )
            ledger["legacy_resources_removed"] = sorted(
                set(ledger.get("legacy_resources_removed") or []) | set(removed_res)
            )
            ledger["status"] = "cleaned"
            ledger["last_error"] = ""
            await ledger_store.async_save(ledger)
            hass.data[MIGRATION_DATA_KEY] = ledger
            return copy.deepcopy(ledger)

        # Collect legacy data (or load from backup if recovering from crash after backup).
        bundle, hemma_boards = await _collect_legacy_bundle(hass)
        has_legacy = any(
            (
                bundle.get("native_store"),
                bundle.get("home_store"),
                bundle.get("desktop_dashboards"),
                bundle.get("mobile_dashboards"),
            )
        )

        # Fresh install with no legacy data and no v3 config yet -> initialize default v3 cleanly.
        if not has_legacy and not config_store.has_persisted_v3:
            await config_store.async_save(
                default_config(),
                note="Initial v3 configuration",
                user_id="system",
                force=True,
            )
            _removed_boards, removed_res = await _cleanup_legacy_dashboards_and_resources(hass, [])
            ledger["status"] = "cleaned"
            ledger["migrated_at"] = _utc_now_iso()
            ledger["legacy_resources_removed"] = removed_res
            ledger["last_error"] = ""
            await ledger_store.async_save(ledger)
            hass.data[MIGRATION_DATA_KEY] = ledger
            return copy.deepcopy(ledger)

        # If v3 config already persisted and no legacy dashboards/stores remain, mark cleaned.
        if not has_legacy and config_store.has_persisted_v3 and await config_store.async_verify_persisted():
            ledger["status"] = "cleaned"
            ledger["last_error"] = ""
            await ledger_store.async_save(ledger)
            hass.data[MIGRATION_DATA_KEY] = ledger
            return copy.deepcopy(ledger)

        # Step 1: Atomic pre-migration backup BEFORE writing v3 or removing anything.
        backup_path = ledger.get("backup_path") or ""
        if not backup_path or not os.path.isfile(backup_path):
            backup_payload = {
                "backup_version": SCHEMA_VERSION,
                "created_at": _utc_now_iso(),
                "legacy_bundle": bundle,
            }
            config_dir = hass.config.config_dir
            backup_path = await hass.async_add_executor_job(write_atomic_backup, config_dir, backup_payload)
            ledger["backup_path"] = backup_path
            ledger["status"] = "backed_up"
            ledger["last_error"] = ""
            await ledger_store.async_save(ledger)

        # Step 2: Convert & save v3 config + legacy history.
        if not config_store.has_persisted_v3:
            v3_cfg = convert_legacy_to_v3(bundle)
            await config_store.async_save(
                v3_cfg,
                note="Migrated from legacy Hemma configuration",
                user_id="migration",
                force=True,
            )
            legacy_hist = _convert_legacy_history(bundle.get("native_history"))
            if legacy_hist:
                await config_store.async_seed_history(legacy_hist)

        # Step 3: Verify `.storage/hemma.config` is readable and valid v3 on disk.
        if not await config_store.async_verify_persisted():
            raise RuntimeError("Post-migration verification failed: .storage/hemma.config is unreadable or invalid")

        ledger["status"] = "migrated"
        ledger["migrated_at"] = _utc_now_iso()
        ledger["last_error"] = ""
        await ledger_store.async_save(ledger)

        # Step 4: ONLY AFTER verified save, clean up legacy Hemma dashboards & obsolete resources.
        removed_boards, removed_res = await _cleanup_legacy_dashboards_and_resources(hass, hemma_boards)
        ledger["legacy_dashboards_removed"] = sorted(
            set(ledger.get("legacy_dashboards_removed") or []) | set(removed_boards)
        )
        ledger["legacy_resources_removed"] = sorted(
            set(ledger.get("legacy_resources_removed") or []) | set(removed_res)
        )
        ledger["status"] = "cleaned"
        ledger["last_error"] = ""
        await ledger_store.async_save(ledger)

        _LOGGER.info(
            "Hemma: v3 migration complete (backup=%s, removed_dashboards=%s, removed_resources=%d)",
            ledger["backup_path"],
            ledger["legacy_dashboards_removed"],
            len(ledger["legacy_resources_removed"]),
        )
    except Exception as err:  # noqa: BLE001
        _LOGGER.exception("Hemma: v3 migration failed")
        ledger["status"] = "failed"
        ledger["last_error"] = str(err)
        try:
            await ledger_store.async_save(ledger)
        except Exception:  # noqa: BLE001
            pass

    hass.data[MIGRATION_DATA_KEY] = ledger
    return copy.deepcopy(ledger)
