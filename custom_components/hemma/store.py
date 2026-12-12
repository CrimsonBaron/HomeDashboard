"""Unified authoritative v3 configuration store for Hemma.

Pure schema, default-filling, validation, patching, and 3-way concurrent-edit
merge functions live at module level with zero Home Assistant runtime
dependencies so they can be unit-tested directly in plain Python.
"""

from __future__ import annotations

import asyncio
import copy
import datetime as _dt
import logging
import re
import time
import uuid
from typing import Any, Callable

try:
    from homeassistant.core import HomeAssistant, callback
    from homeassistant.helpers.storage import Store
except ImportError:  # pragma: no cover - allows pure-Python unit testing without HA
    HomeAssistant = Any  # type: ignore[misc,assignment]
    Store = Any  # type: ignore[misc,assignment]

    def callback(func: Callable[..., Any]) -> Callable[..., Any]:  # type: ignore[misc]
        return func


_LOGGER = logging.getLogger(__name__)

SCHEMA_VERSION = 3
STORE_KEY = "hemma.config"
HISTORY_KEY = "hemma.history"
HISTORY_KEEP = 40
DATA_KEY = "hemma_config_store"

BUILTIN_BADGE_IDS: tuple[str, ...] = (
    "climate",
    "lights",
    "people",
    "media",
    "security",
    "energy",
    "covers",
)

VALID_SECTION_TYPES = frozenset({"now_playing", "cameras", "scenes", "favorites", "room", "custom"})
VALID_HEADING_ALIGN = frozenset({"left", "center", "right"})
VALID_CARD_TYPES = frozenset(
    {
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
    }
)
VALID_SHOW_WHEN = frozenset({"always", "available", "active"})
VALID_COVER_VARIANTS = frozenset({"compact", "standard", "expanded", "full-width"})
VALID_APPEARANCE_STYLES = frozenset({"glass", "minimal"})
VALID_THEME_MODES = frozenset({"auto", "light", "dark"})
VALID_BACKDROPS = frozenset({"photo", "palette", "color", "gradient", "solid", "none"})
VALID_TEXT_COLORS = frozenset({"auto", "light", "dark", "white", "black"})
VALID_SPACING = frozenset({"compact", "normal", "relaxed"})
VALID_PERFORMANCE = frozenset({"auto", "full", "reduced"})
VALID_HOME_LAYOUT = frozenset({"rooms", "favorites", "combined", "overview", "focus"})
VALID_TILE_WIDTH = frozenset({"auto", "compact", "normal", "standard", "wide", "xwide"})
VALID_NAV_STYLES = frozenset({"sidebar", "tabs", "minimal", "auto"})
VALID_CAMERA_ASPECT = frozenset({"16:9", "4:3", "1:1", "auto", "16/9", "4/3"})
VALID_CAMERA_DISPLAY = frozenset({"live", "auto", "snapshot", "stream"})
VALID_CAMERA_LAYOUT = frozenset({"grid", "row", "featured", "auto"})
VALID_BADGE_VISIBILITY = frozenset(
    {
        "always",
        "when_available",
        "when_state",
        "when_not_state",
        "when_above",
        "when_below",
        "when_active",
        "when_on",
        "when_off",
        "above",
        "below",
        "equals",
        "not_equals",
        "never",
        "custom",
    }
)
VALID_TAP_ACTIONS = frozenset(
    {
        "more-info",
        "more_info",
        "toggle",
        "navigate",
        "call-service",
        "call_service",
        "popup",
        "url",
        "none",
    }
)

ENTITY_ID_RE = re.compile(r"^[a-z0-9_]+\.[a-z0-9_]+$")
SAFE_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{1,64}$")

_META_KEYS = frozenset({"revision", "updated_at", "updated_by"})
_SENTINEL = object()
_DELETED = object()


class ConfigValidationError(ValueError):
    """Raised when a v3 configuration fails schema validation."""

    def __init__(self, errors: list[str]) -> None:
        self.errors = list(errors)
        super().__init__("; ".join(self.errors))


class ConfigConflictError(RuntimeError):
    """Raised when optimistic concurrency detects overlapping concurrent edits."""

    def __init__(
        self,
        current_revision: int,
        current_config: dict[str, Any],
        conflicting_paths: list[str],
    ) -> None:
        self.current_revision = current_revision
        self.current_config = current_config
        self.conflicting_paths = list(conflicting_paths)
        super().__init__(
            f"Config conflict at revision {current_revision}: {', '.join(self.conflicting_paths)}"
        )


def _utc_now_iso() -> str:
    return _dt.datetime.now(_dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _is_int(val: Any) -> bool:
    return isinstance(val, int) and not isinstance(val, bool)


def _is_num(val: Any) -> bool:
    return isinstance(val, (int, float)) and not isinstance(val, bool)


def default_section(
    section_id: str,
    section_type: str = "custom",
    title: str = "",
    *,
    icon: str = "",
    show_heading: bool = True,
    full_width: bool = False,
    collapsible: bool = False,
    room_id: str | None = None,
) -> dict[str, Any]:
    sec: dict[str, Any] = {
        "id": section_id,
        "type": section_type,
        "title": title,
        "description": "",
        "icon": icon,
        "show_heading": show_heading,
        "heading_align": "left",
        "visible": True,
        "collapsible": collapsible,
        "collapsed_default": False,
        "full_width": full_width,
        "grid_columns": {"mobile": None, "tablet": None, "desktop": None},
        "layout_overrides": {},
        "cards": [],
    }
    if room_id is not None:
        sec["room_id"] = room_id
    return sec


def default_card(
    card_id: str,
    entity: str = "",
    card_type: str = "tile",
    *,
    name: str = "",
    icon: str = "",
    enabled: bool = True,
    show_when: str = "always",
    favorite: bool = False,
    category: str = "",
    col_span_mobile: int = 2,
    row_span_mobile: int = 1,
    col_span_tablet: int = 2,
    row_span_tablet: int = 1,
    col_span_desktop: int = 2,
    row_span_desktop: int = 1,
    options: dict[str, Any] | None = None,
) -> dict[str, Any]:
    return {
        "id": card_id,
        "type": card_type,
        "entity": entity,
        "name": name,
        "icon": icon,
        "enabled": enabled,
        "show_when": show_when,
        "favorite": favorite,
        "category": category,
        "layout": {
            "mobile": {"col_span": col_span_mobile, "row_span": row_span_mobile, "full_width": False},
            "tablet": {"col_span": col_span_tablet, "row_span": row_span_tablet, "full_width": False},
            "desktop": {"col_span": col_span_desktop, "row_span": row_span_desktop, "full_width": False},
        },
        "options": copy.deepcopy(options) if isinstance(options, dict) else {},
    }


def default_config() -> dict[str, Any]:
    """Return a fresh, complete v3 configuration matching the shared contract."""
    return {
        "version": SCHEMA_VERSION,
        "revision": 1,
        "updated_at": "",
        "updated_by": "",
        "global": {
            "title": "Home",
            "hero_title": "greeting",
            "hero_line": "weather",
            "conditions": True,
            "date_style": "full",
            "time_entity": "",
            "use_12h": False,
            "time_suffix": True,
            "weather_entity": "",
            "weather_temp_sensor": "",
            "show_temp_unit": True,
            "weather_fx": True,
            "show_assist": True,
            "show_notifications": True,
            "smart_sort": True,
            "idle_home_minutes": 0,
            "status_battery": "",
            "ai_entity": "",
            "start_minimized": False,
            "notifications": {
                "appliances": [],
                "appliance_timers": {},
                "battery_threshold": 20,
                "battery_hold_minutes": 15,
                "co2_ppm": 1200,
                "open_minutes": 10,
            },
            "screensaver": {
                "enabled": False,
                "style": "clock",
                "face": "classic",
                "timeout_minutes": 5,
                "wake_entity": "",
                "night_sensor": "",
                "dim": 0.4,
            },
            "phone_screensaver": {
                "enabled": False,
                "style": "clock",
                "timeout_minutes": 5,
                "night_sensor": "",
            },
            "scenes": {
                "enabled": True,
                "include": [],
                "exclude": [],
                "order": [],
                "colors": {},
            },
        },
        "appearance": {
            "style": "glass",
            "theme_mode": "auto",
            "backdrop": "photo",
            "backdrop_phone": "photo",
            "background_color": "",
            "background_rest": "",
            "background_palette": "dynamic",
            "background_image": "home",
            "background_image_night": "",
            "text_color_glass": "auto",
            "text_color_minimal": "auto",
            "text_color_minimal_phone": "auto",
            "accent_color": "blue",
            "accent_match_artwork": True,
            "sidebar_color": "",
            "sidebar_icon_color": "",
            "icon_color": "",
            "card_background": "",
            "card_opacity": 0.85,
            "border_radius": 18,
            "font": "hanken-grotesk",
            "font_scale": 1.0,
            "spacing": "normal",
            "performance": "auto",
            "home_layout": "rooms",
            "home_layout_tablet": "rooms",
            "tile_width": "auto",
            "mobile_overrides": {},
        },
        "navigation": {
            "sidebar_open": True,
            "phone_tab_bar": True,
            "nav_style": "auto",
            "show_scenes_nav": True,
            "hidden_views": [],
        },
        "grid": {
            "breakpoints": {
                "mobile": {"columns": 4, "row_height": 68, "gap": 8},
                "tablet": {"columns": 8, "row_height": 76, "gap": 10},
                "desktop": {"columns": 12, "row_height": 72, "gap": 12},
            }
        },
        "badges": {
            "order": list(BUILTIN_BADGE_IDS),
            "builtin": {
                "climate": {
                    "enabled": True,
                    "inline": False,
                    "temp_unit": "",
                    "climate_entities": [],
                    "temp_sensors": [],
                    "humidity_sensor": "",
                    "quality_sensor": "",
                    "aqi_room_name": "",
                    "aqi_entities": {
                        "pm25": "",
                        "pm10": "",
                        "voc": "",
                        "co2": "",
                        "temp": "",
                        "humidity": "",
                    },
                },
                "lights": {
                    "enabled": True,
                    "group_entity": "",
                    "entities": [],
                },
                "people": {
                    "enabled": True,
                    "entities": [],
                },
                "media": {
                    "enabled": True,
                    "players": [],
                    "plex_streams": [],
                    "plex_hide_users": "",
                    "psn_sensors": [],
                    "discord": {
                        "online": "",
                        "game": "",
                        "image": "",
                        "details": "",
                        "label": "PC",
                    },
                    "steam": {
                        "online": "",
                        "game": "",
                        "image": "",
                        "label": "Steam",
                    },
                    "duplicate_game": "discord",
                    "show_now_playing": False,
                    "now_playing_panel": "0",
                },
                "security": {
                    "enabled": True,
                    "locks": [],
                    "locks_label": "",
                    "entities": [],
                    "labels": {},
                    "cameras": [],
                    "cameras_label": "",
                    "door_sensors": {},
                    "lock_batteries": {},
                },
                "energy": {
                    "enabled": True,
                    "power_entity": "",
                    "usage_today": "",
                    "usage_month": "",
                    "cost_today": "",
                    "cost_month": "",
                    "sub_badges": [],
                },
                "covers": {
                    "enabled": True,
                    "entities": [],
                },
            },
            "custom": [],
        },
        "cameras": {
            "enabled": False,
            "entities": [],
            "hidden": [],
            "names": {},
            "layout": "grid",
            "aspect_ratio": "16:9",
            "display_mode": "auto",
            "refresh_seconds": 10,
            "preview_from": "",
            "motion_minutes": 5,
            "doorbell_front": True,
            "doorbell_sensor": "",
            "doorbell_camera": "",
        },
        "views": {
            "home": {
                "id": "home",
                "title": "Home",
                "icon": "mdi:home",
                "sections": [
                    default_section(
                        "sec_now_playing",
                        "now_playing",
                        "Now Playing",
                        icon="mdi:play-circle",
                        show_heading=False,
                        full_width=True,
                    ),
                    default_section(
                        "sec_cameras",
                        "cameras",
                        "Cameras",
                        icon="mdi:cctv",
                        show_heading=True,
                        full_width=True,
                        collapsible=True,
                    ),
                    default_section(
                        "sec_scenes",
                        "scenes",
                        "Scenes",
                        icon="mdi:palette",
                        show_heading=True,
                        full_width=True,
                    ),
                    default_section(
                        "sec_favorites",
                        "favorites",
                        "Favorites",
                        icon="mdi:star",
                        show_heading=True,
                        full_width=False,
                    ),
                ],
            }
        },
        "rooms": [],
        "entities": {},
        "user_preferences": {},
    }


def _fill_missing(target: dict[str, Any], defaults: dict[str, Any]) -> None:
    """Recursively fill ONLY missing keys (`k not in target`).

    NEVER overwrites explicit False, 0, "", [], or None values.
    """
    for k, dv in defaults.items():
        if k not in target:
            target[k] = copy.deepcopy(dv)
        elif isinstance(target[k], dict) and isinstance(dv, dict):
            _fill_missing(target[k], dv)


def _fill_section_defaults(section: dict[str, Any]) -> None:
    base = default_section(
        section.get("id") or "sec_custom",
        section.get("type") or "custom",
        section.get("title") or "",
    )
    _fill_missing(section, base)
    if isinstance(section.get("cards"), list):
        for card in section["cards"]:
            if isinstance(card, dict):
                _fill_card_defaults(card)


def _fill_card_defaults(card: dict[str, Any]) -> None:
    base = default_card(
        card.get("id") or "card_item",
        card.get("entity") or "",
        card.get("type") or "tile",
    )
    _fill_missing(card, base)


def _fill_room_defaults(room: dict[str, Any]) -> None:
    room_base: dict[str, Any] = {
        "id": "",
        "name": "",
        "icon": "",
        "image": "",
        "image_night": "",
        "motion_entity": "",
        "smart_sort": True,
        "badges": {},
        "now_playing": {},
        "sections": [],
    }
    _fill_missing(room, room_base)
    if isinstance(room.get("sections"), list):
        for sec in room["sections"]:
            if isinstance(sec, dict):
                _fill_section_defaults(sec)


def apply_defaults(config: dict[str, Any]) -> dict[str, Any]:
    """Return a deep copy of config with ONLY missing keys populated from v3 defaults.

    Explicit False, 0, "", [], and None values are strictly preserved.
    """
    if not isinstance(config, dict):
        return default_config()
    out = copy.deepcopy(config)
    defaults = default_config()
    _fill_missing(out, defaults)

    # Ensure nested sections/cards inside views and rooms also have missing fields filled.
    views = out.get("views")
    if isinstance(views, dict):
        for view in views.values():
            if isinstance(view, dict) and isinstance(view.get("sections"), list):
                for sec in view["sections"]:
                    if isinstance(sec, dict):
                        _fill_section_defaults(sec)

    rooms = out.get("rooms")
    if isinstance(rooms, list):
        for room in rooms:
            if isinstance(room, dict):
                _fill_room_defaults(room)

    return out


def _validate_sections(sections: Any, ctx: str, errors: list[str]) -> None:
    if not isinstance(sections, list):
        errors.append(f"{ctx}.sections must be a list")
        return
    seen_sec_ids: set[str] = set()
    seen_card_ids: set[str] = set()
    for idx, sec in enumerate(sections):
        s_ctx = f"{ctx}.sections[{idx}]"
        if not isinstance(sec, dict):
            errors.append(f"{s_ctx} must be an object")
            continue
        sid = sec.get("id")
        if not isinstance(sid, str) or not sid.strip():
            errors.append(f"{s_ctx}.id must be a non-empty string")
        elif sid in seen_sec_ids:
            errors.append(f"{s_ctx}.id '{sid}' is duplicated in {ctx}")
        else:
            seen_sec_ids.add(sid)

        stype = sec.get("type")
        if stype not in VALID_SECTION_TYPES:
            errors.append(f"{s_ctx}.type '{stype}' is invalid")

        align = sec.get("heading_align", "left")
        if align not in VALID_HEADING_ALIGN:
            errors.append(f"{s_ctx}.heading_align '{align}' is invalid")

        gcols = sec.get("grid_columns")
        if gcols is not None:
            if not isinstance(gcols, dict):
                errors.append(f"{s_ctx}.grid_columns must be an object")
            else:
                for bp in ("mobile", "tablet", "desktop"):
                    v = gcols.get(bp)
                    if v is not None and (not _is_int(v) or not (1 <= v <= 24)):
                        errors.append(f"{s_ctx}.grid_columns.{bp} must be an integer between 1 and 24 or null")

        cards = sec.get("cards", [])
        if not isinstance(cards, list):
            errors.append(f"{s_ctx}.cards must be a list")
            continue
        for cidx, card in enumerate(cards):
            c_ctx = f"{s_ctx}.cards[{cidx}]"
            if not isinstance(card, dict):
                errors.append(f"{c_ctx} must be an object")
                continue
            cid = card.get("id")
            if not isinstance(cid, str) or not cid.strip():
                errors.append(f"{c_ctx}.id must be a non-empty string")
            elif cid in seen_card_ids:
                errors.append(f"{c_ctx}.id '{cid}' is duplicated in {ctx}")
            else:
                seen_card_ids.add(cid)

            ctype = card.get("type", "tile")
            if ctype not in VALID_CARD_TYPES:
                errors.append(f"{c_ctx}.type '{ctype}' is invalid")

            sw = card.get("show_when", "always")
            if sw not in VALID_SHOW_WHEN:
                errors.append(f"{c_ctx}.show_when '{sw}' is invalid")

            layout = card.get("layout")
            if layout is not None:
                if not isinstance(layout, dict):
                    errors.append(f"{c_ctx}.layout must be an object")
                else:
                    for bp, spec in layout.items():
                        if bp not in ("mobile", "tablet", "desktop"):
                            continue
                        if not isinstance(spec, dict):
                            errors.append(f"{c_ctx}.layout.{bp} must be an object")
                            continue
                        cs = spec.get("col_span", 1)
                        rs = spec.get("row_span", 1)
                        if not _is_int(cs) or not (1 <= cs <= 24):
                            errors.append(f"{c_ctx}.layout.{bp}.col_span must be an integer >= 1 (<= 24)")
                        if not _is_int(rs) or not (1 <= rs <= 24):
                            errors.append(f"{c_ctx}.layout.{bp}.row_span must be an integer >= 1 (<= 24)")

            opts = card.get("options")
            if opts is not None and not isinstance(opts, dict):
                errors.append(f"{c_ctx}.options must be an object")
            elif ctype == "cover" and isinstance(opts, dict):
                variant = opts.get("variant")
                if variant is not None and variant != "" and variant not in VALID_COVER_VARIANTS:
                    errors.append(
                        f"{c_ctx}.options.variant '{variant}' is invalid (expected one of {sorted(VALID_COVER_VARIANTS)})"
                    )


def validate_config(config: Any) -> list[str]:
    """Validate a v3 Hemma config and return a list of human-readable error strings."""
    errors: list[str] = []
    if not isinstance(config, dict):
        return ["config must be a JSON object"]

    if config.get("version") != SCHEMA_VERSION:
        errors.append(f"version must be {SCHEMA_VERSION}, got {config.get('version')!r}")

    rev = config.get("revision")
    if rev is not None and (not _is_int(rev) or rev < 1):
        errors.append("revision must be an integer >= 1")

    # Grid breakpoints
    grid = config.get("grid")
    if not isinstance(grid, dict):
        errors.append("grid must be an object")
    else:
        bps = grid.get("breakpoints")
        if not isinstance(bps, dict):
            errors.append("grid.breakpoints must be an object")
        else:
            for bp in ("mobile", "tablet", "desktop"):
                spec = bps.get(bp)
                if not isinstance(spec, dict):
                    errors.append(f"grid.breakpoints.{bp} must be an object")
                    continue
                cols = spec.get("columns")
                if not _is_int(cols) or not (1 <= cols <= 24):
                    errors.append(f"grid.breakpoints.{bp}.columns must be an integer between 1 and 24")
                rh = spec.get("row_height")
                if not _is_num(rh) or not (32 <= rh <= 300):
                    errors.append(f"grid.breakpoints.{bp}.row_height must be between 32 and 300")
                gap = spec.get("gap")
                if not _is_num(gap) or not (0 <= gap <= 48):
                    errors.append(f"grid.breakpoints.{bp}.gap must be between 0 and 48")

    # Badges
    badges = config.get("badges")
    if not isinstance(badges, dict):
        errors.append("badges must be an object")
    else:
        order = badges.get("order")
        if not isinstance(order, list):
            errors.append("badges.order must be a list")
        else:
            seen_order: set[str] = set()
            for idx, bid in enumerate(order):
                if not isinstance(bid, str) or not bid.strip():
                    errors.append(f"badges.order[{idx}] must be a non-empty string")
                elif bid in seen_order:
                    errors.append(f"badges.order contains duplicate '{bid}'")
                else:
                    seen_order.add(bid)

        custom = badges.get("custom", [])
        if not isinstance(custom, list):
            errors.append("badges.custom must be a list")
        else:
            seen_custom_ids: set[str] = set()
            for idx, b in enumerate(custom):
                b_ctx = f"badges.custom[{idx}]"
                if not isinstance(b, dict):
                    errors.append(f"{b_ctx} must be an object")
                    continue
                bid = b.get("id")
                if not isinstance(bid, str) or not SAFE_ID_RE.match(bid):
                    errors.append(f"{b_ctx}.id must match [a-zA-Z0-9_-]{{1,64}}")
                elif bid in seen_custom_ids:
                    errors.append(f"{b_ctx}.id '{bid}' is duplicated")
                else:
                    seen_custom_ids.add(bid)

                ent = b.get("entity")
                if not isinstance(ent, str) or not ENTITY_ID_RE.match(ent):
                    errors.append(f"{b_ctx}.entity '{ent}' must be a valid entity_id (domain.object_id)")

                prec = b.get("precision")
                if prec is not None and (not _is_int(prec) or not (0 <= prec <= 6)):
                    errors.append(f"{b_ctx}.precision must be an integer between 0 and 6 or null")

                vis = b.get("visibility")
                if vis is not None:
                    if isinstance(vis, str):
                        if vis not in VALID_BADGE_VISIBILITY:
                            errors.append(f"{b_ctx}.visibility '{vis}' is invalid")
                    elif isinstance(vis, dict):
                        mode = vis.get("mode", "always")
                        if mode not in VALID_BADGE_VISIBILITY:
                            errors.append(f"{b_ctx}.visibility.mode '{mode}' is invalid")
                    else:
                        errors.append(f"{b_ctx}.visibility must be a string or object")

                ta = b.get("tap_action")
                if ta is not None:
                    if isinstance(ta, str):
                        if ta not in VALID_TAP_ACTIONS:
                            errors.append(f"{b_ctx}.tap_action '{ta}' is invalid")
                    elif isinstance(ta, dict):
                        act = ta.get("action", "more-info")
                        if act not in VALID_TAP_ACTIONS:
                            errors.append(f"{b_ctx}.tap_action.action '{act}' is invalid")
                    else:
                        errors.append(f"{b_ctx}.tap_action must be a string or object")

    # Appearance
    app = config.get("appearance")
    if not isinstance(app, dict):
        errors.append("appearance must be an object")
    else:
        enum_checks = (
            ("style", VALID_APPEARANCE_STYLES),
            ("theme_mode", VALID_THEME_MODES),
            ("backdrop", VALID_BACKDROPS),
            ("backdrop_phone", VALID_BACKDROPS),
            ("text_color_glass", VALID_TEXT_COLORS),
            ("text_color_minimal", VALID_TEXT_COLORS),
            ("text_color_minimal_phone", VALID_TEXT_COLORS),
            ("spacing", VALID_SPACING),
            ("performance", VALID_PERFORMANCE),
            ("home_layout", VALID_HOME_LAYOUT),
            ("home_layout_tablet", VALID_HOME_LAYOUT),
            ("tile_width", VALID_TILE_WIDTH),
        )
        for key, allowed in enum_checks:
            val = app.get(key)
            if val is not None and val != "" and val not in allowed:
                errors.append(f"appearance.{key} '{val}' is invalid")

        opacity = app.get("card_opacity")
        if opacity is not None and (not _is_num(opacity) or not (0.0 <= float(opacity) <= 1.0)):
            errors.append("appearance.card_opacity must be between 0 and 1")

        radius = app.get("border_radius")
        if radius is not None and (not _is_num(radius) or not (0 <= float(radius) <= 64)):
            errors.append("appearance.border_radius must be between 0 and 64")

        fscale = app.get("font_scale")
        if fscale is not None and (not _is_num(fscale) or not (0.5 <= float(fscale) <= 2.0)):
            errors.append("appearance.font_scale must be between 0.5 and 2.0")

    # Navigation
    nav = config.get("navigation")
    if isinstance(nav, dict):
        ns = nav.get("nav_style")
        if ns is not None and ns != "" and ns not in VALID_NAV_STYLES:
            errors.append(f"navigation.nav_style '{ns}' is invalid")
    elif nav is not None:
        errors.append("navigation must be an object")

    # Cameras
    cams = config.get("cameras")
    if not isinstance(cams, dict):
        errors.append("cameras must be an object")
    else:
        ar = cams.get("aspect_ratio")
        if ar is not None and ar != "" and ar not in VALID_CAMERA_ASPECT:
            errors.append(f"cameras.aspect_ratio '{ar}' is invalid")
        dm = cams.get("display_mode")
        if dm is not None and dm != "" and dm not in VALID_CAMERA_DISPLAY:
            errors.append(f"cameras.display_mode '{dm}' is invalid")
        lay = cams.get("layout")
        if lay is not None and lay != "" and lay not in VALID_CAMERA_LAYOUT:
            errors.append(f"cameras.layout '{lay}' is invalid")
        rs = cams.get("refresh_seconds")
        if rs is not None and (not _is_num(rs) or not (1 <= float(rs) <= 3600)):
            errors.append("cameras.refresh_seconds must be between 1 and 3600")
        mm = cams.get("motion_minutes")
        if mm is not None and (not _is_num(mm) or not (0 <= float(mm) <= 1440)):
            errors.append("cameras.motion_minutes must be between 0 and 1440")

    # Views
    views = config.get("views")
    if not isinstance(views, dict):
        errors.append("views must be an object")
    else:
        for vkey, view in views.items():
            if not isinstance(view, dict):
                errors.append(f"views.{vkey} must be an object")
                continue
            _validate_sections(view.get("sections", []), f"views.{vkey}", errors)

    # Rooms
    rooms = config.get("rooms")
    if not isinstance(rooms, list):
        errors.append("rooms must be a list")
    else:
        seen_room_ids: set[str] = set()
        for idx, room in enumerate(rooms):
            r_ctx = f"rooms[{idx}]"
            if not isinstance(room, dict):
                errors.append(f"{r_ctx} must be an object")
                continue
            rid = room.get("id")
            if not isinstance(rid, str) or not rid.strip():
                errors.append(f"{r_ctx}.id must be a non-empty string")
            elif rid in seen_room_ids:
                errors.append(f"{r_ctx}.id '{rid}' is duplicated")
            else:
                seen_room_ids.add(rid)
            _validate_sections(room.get("sections", []), r_ctx, errors)

    return errors


def apply_patch(current: dict[str, Any], patch: dict[str, Any]) -> dict[str, Any]:
    """Deep-merge `patch` into a copy of `current`.

    Explicit False, 0, "", [], and None values replace existing values.
    Lists are replaced as atomic values.
    """
    result = copy.deepcopy(current)

    def _merge(dst: dict[str, Any], src: dict[str, Any]) -> None:
        for k, v in src.items():
            if k in dst and isinstance(dst[k], dict) and isinstance(v, dict):
                _merge(dst[k], v)
            else:
                dst[k] = copy.deepcopy(v)

    if isinstance(patch, dict):
        _merge(result, patch)
    return result


def _diff_leaf_paths(
    old: Any,
    new: Any,
    prefix: str = "",
    ignore_top: frozenset[str] = _META_KEYS,
) -> dict[str, Any]:
    """Compute a map of dot-separated leaf paths that changed from `old` to `new`."""
    changes: dict[str, Any] = {}
    if isinstance(old, dict) and isinstance(new, dict):
        keys = set(old.keys()) | set(new.keys())
        for k in keys:
            if not prefix and k in ignore_top:
                continue
            path = f"{prefix}.{k}" if prefix else str(k)
            if k not in new:
                changes[path] = _DELETED
            elif k not in old:
                changes[path] = copy.deepcopy(new[k])
            else:
                ov, nv = old[k], new[k]
                if isinstance(ov, dict) and isinstance(nv, dict):
                    changes.update(_diff_leaf_paths(ov, nv, path, frozenset()))
                elif ov != nv or type(ov) is not type(nv):
                    changes[path] = copy.deepcopy(nv)
        return changes

    if old != new or type(old) is not type(new):
        changes[prefix or "*"] = copy.deepcopy(new)
    return changes


def _get_path(obj: dict[str, Any], path: str) -> Any:
    cur: Any = obj
    for part in path.split("."):
        if isinstance(cur, dict) and part in cur:
            cur = cur[part]
        else:
            return _SENTINEL
    return cur


def _set_path(obj: dict[str, Any], path: str, value: Any) -> None:
    parts = path.split(".")
    cur: Any = obj
    for part in parts[:-1]:
        nxt = cur.get(part)
        if not isinstance(nxt, dict):
            nxt = {}
            cur[part] = nxt
        cur = nxt
    last = parts[-1]
    if value is _DELETED:
        cur.pop(last, None)
    else:
        cur[last] = copy.deepcopy(value)


def _paths_overlap(p1: str, p2: str) -> bool:
    return p1 == p2 or p1.startswith(p2 + ".") or p2.startswith(p1 + ".")


def merge_concurrent_edit(
    base: dict[str, Any] | None,
    current: dict[str, Any],
    incoming: dict[str, Any],
    changed_paths: list[str] | None = None,
) -> tuple[dict[str, Any] | None, list[str]]:
    """Perform a 3-way conflict-free merge of non-overlapping concurrent edits.

    Returns `(merged_dict, [])` when `current` and `incoming` modified disjoint
    paths relative to `base`, or `(None, conflicting_paths)` when both modified
    the same (or overlapping) path to different values.
    """
    if base is None:
        return None, sorted(set(changed_paths or ["*"]))

    server_changes = _diff_leaf_paths(base, current)
    client_changes = _diff_leaf_paths(base, incoming)

    # If the client explicitly declared changed_paths and base==incoming missed
    # nothing, honor client_changes; if client_changes is empty, nothing to merge.
    if not client_changes and changed_paths:
        for p in changed_paths:
            val = _get_path(incoming, p)
            bval = _get_path(base, p)
            if val is _SENTINEL and bval is not _SENTINEL:
                client_changes[p] = _DELETED
            elif val is not _SENTINEL and (val != bval or type(val) is not type(bval)):
                client_changes[p] = copy.deepcopy(val)

    conflicts: set[str] = set()
    for cp, cval in client_changes.items():
        for sp, sval in server_changes.items():
            if _paths_overlap(cp, sp):
                if cp == sp and cval == sval and type(cval) is type(sval):
                    continue
                conflicts.add(cp)
                if sp != cp:
                    conflicts.add(sp)

    if conflicts:
        return None, sorted(conflicts)

    merged = copy.deepcopy(current)
    for cp, cval in client_changes.items():
        if cp == "*":
            return None, ["*"]
        _set_path(merged, cp, cval)
    return merged, []


def _custom_badge_to_home(badge: dict[str, Any]) -> dict[str, Any]:
    """Project a v3 custom badge into the legacy hemma/home/subscribe shape."""
    return {
        "id": badge.get("id", ""),
        "entity": badge.get("entity", ""),
        "name": badge.get("name", ""),
        "time_entity": badge.get("time_entity"),
        "rooms": list(badge.get("rooms") or ["home"]),
        "states": copy.deepcopy(badge.get("states") or {}),
    }


def _home_badge_to_custom(badge: dict[str, Any], existing: dict[str, Any] | None = None) -> dict[str, Any]:
    """Merge a legacy hemma/home/set_status_badge payload into a v3 CustomBadge."""
    base: dict[str, Any] = copy.deepcopy(existing) if isinstance(existing, dict) else {
        "id": badge["id"],
        "entity": badge["entity"],
        "name": "",
        "icon": "",
        "color": "",
        "unit": "",
        "precision": None,
        "enabled": True,
        "visibility": "always",
        "tap_action": {"action": "more-info"},
        "time_entity": None,
        "rooms": ["home"],
        "states": {},
    }
    base["id"] = badge["id"]
    base["entity"] = badge["entity"]
    base["name"] = badge.get("name", "")
    base["time_entity"] = badge.get("time_entity")
    base["rooms"] = list(badge.get("rooms") or ["home"])
    base["states"] = copy.deepcopy(badge.get("states") or {})
    return base


def _prune_history(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    unpinned = [i for i in items if not i.get("pinned")]
    drop_ids = {id(i) for i in unpinned[:-HISTORY_KEEP]} if len(unpinned) > HISTORY_KEEP else set()
    return [i for i in items if id(i) not in drop_ids]


def _history_brief(item: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": item.get("id", ""),
        "revision": item.get("revision", 0),
        "at": item.get("at", ""),
        "note": item.get("note", ""),
        "name": item.get("name", ""),
        "pinned": bool(item.get("pinned", False)),
        "user": item.get("user", ""),
    }


class HemmaConfigStore:
    """Single authoritative v3 configuration store backed by HA Store."""

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self._store: Store[dict[str, Any]] = Store(hass, SCHEMA_VERSION, STORE_KEY)
        self._history_store: Store[dict[str, Any]] = Store(hass, 1, HISTORY_KEY)
        self._config: dict[str, Any] = default_config()
        self._history: list[dict[str, Any]] = []
        self._persisted: bool = False
        self._loaded: bool = False
        self._subs: set[Callable[[dict[str, Any], int], None]] = set()
        self._home_subs: set[Callable[[], None]] = set()
        self._lock = asyncio.Lock()

    @property
    def config(self) -> dict[str, Any]:
        return copy.deepcopy(self._config)

    @property
    def revision(self) -> int:
        return int(self._config.get("revision") or 1)

    @property
    def has_persisted_v3(self) -> bool:
        return self._persisted

    def snapshot(self) -> dict[str, Any]:
        return copy.deepcopy(self._config)

    def home_snapshot(self) -> dict[str, Any]:
        """Return `{status_badges, entities, ai_entity}` derived directly from the v3 store."""
        custom = ((self._config.get("badges") or {}).get("custom")) or []
        status_badges = [_custom_badge_to_home(b) for b in custom if isinstance(b, dict)]
        entities = copy.deepcopy(self._config.get("entities") or {})
        ai_entity = str((self._config.get("global") or {}).get("ai_entity") or "")
        return {
            "status_badges": status_badges,
            "entities": entities,
            "ai_entity": ai_entity,
        }

    def get_ai_entity(self) -> str:
        return str((self._config.get("global") or {}).get("ai_entity") or "")

    async def async_load(self) -> dict[str, Any]:
        """Load `.storage/hemma.config` and `.storage/hemma.history`."""
        async with self._lock:
            raw = await self._store.async_load()
            if isinstance(raw, dict) and raw.get("version") == SCHEMA_VERSION:
                self._config = apply_defaults(raw)
                self._persisted = True
            else:
                self._config = default_config()
                self._persisted = False

            hraw = await self._history_store.async_load()
            items = hraw.get("items") if isinstance(hraw, dict) else None
            self._history = [i for i in items if isinstance(i, dict)] if isinstance(items, list) else []
            self._loaded = True
            return self.snapshot()

    async def async_verify_persisted(self) -> bool:
        """Re-read `.storage/hemma.config` from disk and verify it is valid v3."""
        raw = await self._store.async_load()
        if not isinstance(raw, dict) or raw.get("version") != SCHEMA_VERSION:
            return False
        return len(validate_config(apply_defaults(raw))) == 0

    def _find_history_by_revision(self, revision: int) -> dict[str, Any] | None:
        for item in reversed(self._history):
            if item.get("revision") == revision and isinstance(item.get("config"), dict):
                return item["config"]
        return None

    def _record_history_locked(self, note: str, user_id: str, name: str = "") -> None:
        if not self._persisted:
            return
        entry = {
            "id": f"{int(time.time() * 1000)}_{uuid.uuid4().hex[:6]}",
            "revision": self.revision,
            "at": _utc_now_iso(),
            "note": str(note or "")[:200],
            "name": str(name or "")[:80],
            "pinned": False,
            "user": str(user_id or ""),
            "config": copy.deepcopy(self._config),
        }
        self._history = _prune_history(self._history + [entry])

    def _notify(self) -> None:
        snap = self.snapshot()
        rev = self.revision
        for cb in list(self._subs):
            try:
                cb(snap, rev)
            except Exception:  # noqa: BLE001
                _LOGGER.exception("Hemma: config subscriber callback failed")
        for cb in list(self._home_subs):
            try:
                cb()
            except Exception:  # noqa: BLE001
                _LOGGER.exception("Hemma: home subscriber callback failed")

    @callback
    def subscribe(self, cb: Callable[[dict[str, Any], int], None]) -> Callable[[], None]:
        self._subs.add(cb)

        @callback
        def _unsub() -> None:
            self._subs.discard(cb)

        return _unsub

    @callback
    def subscribe_home(self, cb: Callable[[], None]) -> Callable[[], None]:
        self._home_subs.add(cb)

        @callback
        def _unsub() -> None:
            self._home_subs.discard(cb)

        return _unsub

    async def _commit_locked(
        self,
        candidate: dict[str, Any],
        *,
        note: str = "",
        user_id: str = "",
        record_history: bool = True,
    ) -> dict[str, Any]:
        normalized = apply_defaults(candidate)
        normalized["version"] = SCHEMA_VERSION
        next_rev = (self.revision + 1) if self._persisted else max(1, int(normalized.get("revision") or 1))
        normalized["revision"] = next_rev
        normalized["updated_at"] = _utc_now_iso()
        normalized["updated_by"] = str(user_id or "")

        errors = validate_config(normalized)
        if errors:
            raise ConfigValidationError(errors)

        if record_history:
            self._record_history_locked(note=note, user_id=user_id)

        self._config = normalized
        self._persisted = True
        await self._store.async_save(self._config)
        await self._history_store.async_save({"items": self._history})
        self._notify()
        return self.snapshot()

    async def async_save(
        self,
        new_config: dict[str, Any],
        *,
        base_revision: int | None = None,
        note: str = "",
        user_id: str = "",
        force: bool = False,
        changed_paths: list[str] | None = None,
    ) -> tuple[dict[str, Any], int, bool]:
        """Validate, conflict-check/3-way-merge, snapshot history, persist, and notify."""
        async with self._lock:
            merged_flag = False
            candidate = copy.deepcopy(new_config)
            if (
                base_revision is not None
                and not force
                and self._persisted
                and base_revision != self.revision
            ):
                base_cfg = self._find_history_by_revision(base_revision)
                merged, conflicts = merge_concurrent_edit(
                    base_cfg,
                    self._config,
                    apply_defaults(candidate),
                    changed_paths,
                )
                if merged is None:
                    raise ConfigConflictError(self.revision, self.snapshot(), conflicts)
                candidate = merged
                merged_flag = True

            saved = await self._commit_locked(candidate, note=note, user_id=user_id)
            return saved, int(saved["revision"]), merged_flag

    async def async_patch(
        self,
        patch: dict[str, Any],
        *,
        base_revision: int | None = None,
        note: str = "",
        user_id: str = "",
        force: bool = False,
    ) -> tuple[dict[str, Any], int]:
        """Deep-merge `patch` into the authoritative config, validating and persisting."""
        async with self._lock:
            if (
                base_revision is not None
                and not force
                and self._persisted
                and base_revision != self.revision
            ):
                base_cfg = self._find_history_by_revision(base_revision)
                incoming = apply_patch(base_cfg if base_cfg is not None else self._config, patch)
                merged, conflicts = merge_concurrent_edit(base_cfg, self._config, incoming)
                if merged is None:
                    raise ConfigConflictError(self.revision, self.snapshot(), conflicts)
                candidate = merged
            else:
                candidate = apply_patch(self._config, patch)

            saved = await self._commit_locked(candidate, note=note, user_id=user_id)
            return saved, int(saved["revision"])

    async def async_set_user_pref(self, user_id: str, prefs: dict[str, Any]) -> dict[str, Any]:
        """Update per-user preferences without requiring admin, bumping global revision, or polluting history."""
        if not user_id:
            raise ConfigValidationError(["user_id is required"])
        async with self._lock:
            nxt = copy.deepcopy(self._config)
            up = dict(nxt.get("user_preferences") or {})
            cur = dict(up.get(user_id) or {})
            cur.update(copy.deepcopy(prefs))
            up[user_id] = cur
            nxt["user_preferences"] = up
            normalized = apply_defaults(nxt)
            normalized["version"] = SCHEMA_VERSION
            normalized["revision"] = self.revision
            errors = validate_config(normalized)
            if errors:
                raise ConfigValidationError(errors)
            self._config = normalized
            self._persisted = True
            await self._store.async_save(self._config)
            self._notify()
            return copy.deepcopy(self._config["user_preferences"][user_id])

    async def async_set_status_badge(self, badge: dict[str, Any], user_id: str = "") -> dict[str, Any]:
        """Upsert a custom status badge into `badges.custom`."""
        async with self._lock:
            nxt = copy.deepcopy(self._config)
            badges = nxt.setdefault("badges", {})
            custom = list(badges.get("custom") or [])
            idx = next((i for i, b in enumerate(custom) if isinstance(b, dict) and b.get("id") == badge["id"]), None)
            existing = custom[idx] if idx is not None else None
            converted = _home_badge_to_custom(badge, existing)
            if idx is not None:
                custom[idx] = converted
            else:
                custom.append(converted)
            badges["custom"] = custom[:40]
            order = list(badges.get("order") or BUILTIN_BADGE_IDS)
            if converted["id"] not in order:
                order.append(converted["id"])
            badges["order"] = order
            return await self._commit_locked(nxt, note=f"Update status badge {converted['id']}", user_id=user_id)

    async def async_remove_status_badge(self, badge_id: str, user_id: str = "") -> dict[str, Any]:
        """Remove a custom status badge by ID."""
        async with self._lock:
            nxt = copy.deepcopy(self._config)
            badges = nxt.setdefault("badges", {})
            badges["custom"] = [b for b in (badges.get("custom") or []) if not (isinstance(b, dict) and b.get("id") == badge_id)]
            badges["order"] = [bid for bid in (badges.get("order") or []) if bid != badge_id]
            return await self._commit_locked(nxt, note=f"Remove status badge {badge_id}", user_id=user_id)

    async def async_set_entity(self, entity_id: str, options: dict[str, Any], user_id: str = "") -> dict[str, Any]:
        """Update per-entity options in `config.entities`."""
        async with self._lock:
            nxt = copy.deepcopy(self._config)
            entities = dict(nxt.get("entities") or {})
            merged = {**entities.get(entity_id, {}), **options}
            merged = {k: v for k, v in merged.items() if not (k == "tap" and v == "normal")}
            if merged:
                entities[entity_id] = merged
            else:
                entities.pop(entity_id, None)
            nxt["entities"] = entities
            return await self._commit_locked(nxt, note=f"Update entity {entity_id}", user_id=user_id)

    async def async_set_ai_entity(self, entity_id: str, user_id: str = "") -> dict[str, Any]:
        """Update `config.global.ai_entity`."""
        async with self._lock:
            nxt = copy.deepcopy(self._config)
            nxt.setdefault("global", {})["ai_entity"] = entity_id
            return await self._commit_locked(nxt, note="Update AI entity", user_id=user_id)

    async def async_seed_history(self, items: list[dict[str, Any]]) -> None:
        """Append migrated legacy history entries without clobbering existing history."""
        if not items:
            return
        async with self._lock:
            existing_ids = {i.get("id") for i in self._history}
            add = [i for i in items if isinstance(i, dict) and i.get("id") not in existing_ids]
            if not add:
                return
            self._history = _prune_history(add + self._history)
            await self._history_store.async_save({"items": self._history})

    async def async_list_history(self) -> list[dict[str, Any]]:
        async with self._lock:
            return [_history_brief(i) for i in reversed(self._history)]

    async def async_get_history(self, item_id: str) -> dict[str, Any] | None:
        async with self._lock:
            for item in self._history:
                if item.get("id") == item_id:
                    return copy.deepcopy(item)
            return None

    async def async_restore_history(self, item_id: str, user_id: str = "") -> tuple[dict[str, Any], int] | None:
        async with self._lock:
            hit = next((i for i in self._history if i.get("id") == item_id), None)
            if hit is None or not isinstance(hit.get("config"), dict):
                return None
            saved = await self._commit_locked(
                copy.deepcopy(hit["config"]),
                note=f"Restored from revision {hit.get('revision', '?')}",
                user_id=user_id,
                record_history=True,
            )
            return saved, int(saved["revision"])

    async def async_update_history(
        self,
        item_id: str,
        *,
        name: str | None = None,
        pinned: bool | None = None,
        delete: bool = False,
    ) -> tuple[dict[str, Any] | None, bool]:
        """Update or delete a history entry. Returns `(brief_or_None, found)`."""
        async with self._lock:
            hit = next((i for i in self._history if i.get("id") == item_id), None)
            if hit is None:
                return None, False
            if delete:
                self._history = [i for i in self._history if i is not hit]
                await self._history_store.async_save({"items": self._history})
                return None, True
            if name is not None:
                hit["name"] = str(name)[:80]
            if pinned is not None:
                hit["pinned"] = bool(pinned)
            self._history = _prune_history(self._history)
            await self._history_store.async_save({"items": self._history})
            return _history_brief(hit), True

    async def async_export(self) -> dict[str, Any]:
        async with self._lock:
            return {
                "hemma_export": SCHEMA_VERSION,
                "exported_at": _utc_now_iso(),
                "config": self.snapshot(),
            }

    async def async_import(
        self,
        data: dict[str, Any],
        *,
        note: str = "",
        user_id: str = "",
    ) -> tuple[dict[str, Any], int]:
        """Import a v3 export bundle, raw v3 config, or legacy v1/v2 bundle."""
        if not isinstance(data, dict):
            raise ConfigValidationError(["import data must be an object"])

        if isinstance(data.get("config"), dict) and data.get("config", {}).get("version") == SCHEMA_VERSION:
            candidate = data["config"]
        elif data.get("version") == SCHEMA_VERSION:
            candidate = data
        else:
            # Support importing legacy v1/v2 exports via the lossless migration converter.
            from .migration import convert_legacy_to_v3

            if any(k in data for k in ("native_store", "home_store", "desktop_dashboards", "mobile_dashboards")):
                candidate = convert_legacy_to_v3(data)
            elif "views" in data:
                candidate = convert_legacy_to_v3({"desktop_dashboards": [data]})
            elif "rooms" in data or "layout" in data:
                native = data if "layout" in data else {"layout": data}
                candidate = convert_legacy_to_v3({"native_store": native})
            else:
                raise ConfigValidationError(["Unrecognized export format"])

        async with self._lock:
            saved = await self._commit_locked(
                candidate,
                note=note or "Imported configuration",
                user_id=user_id,
                record_history=True,
            )
            return saved, int(saved["revision"])
