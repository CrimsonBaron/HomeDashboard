"""Diagnostics for the Hemma v3 integration, with personal data redacted."""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
from collections import Counter
from typing import Any

from homeassistant.components.diagnostics import async_redact_data
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import __version__ as HA_VERSION
from homeassistant.core import HomeAssistant
from homeassistant.helpers import issue_registry as ir

from .const import (
    ASSETS_DIR,
    DOMAIN,
    FONT_CSS,
    LEGACY_NATIVE_URL,
    LEGACY_STUDIO_URL,
    NATIVE_URL,
    PHOTOS_DIR,
    SCRIPTS_DIR,
    SHARED_SCRIPTS,
    VERSION,
)
from .helpers import _ensure
from .migration import MIGRATION_DATA_KEY
from .store import DATA_KEY as CONFIG_STORE_KEY, SCHEMA_VERSION, HemmaConfigStore
from .theme import THEME_NAME, theme_offered

_LOGGER = logging.getLogger(__name__)

REDACTED = "**REDACTED**"
TIMEOUT = 10
MAX_LIST = 25

TO_REDACT = {
    "access_token",
    "token",
    "api_key",
    "apikey",
    "password",
    "secret",
    "username",
    "user",
    "users",
    "email",
    "latitude",
    "longitude",
    "lat",
    "lon",
    "lng",
    "location",
    "address",
    "name",
    "friendly_name",
    "title",
    "greeting",
    "message",
    "note",
    "stream_source",
    "stream_url",
    "webhook_id",
    "target",
    "targets",
    "backup_path",
}

PRIVATE_KEY = re.compile(
    r"(name|greeting|title|label|message|caption|note|address|location|latitude|longitude|^lat$|^lon$|"
    r"url|link|href|token|secret|password|api_?key|user|email|phone|stream|webhook|target|image|photo|"
    r"picture|wallpaper|text_custom|custom_text)",
    re.I,
)
SAFE_VALUE = re.compile(
    r"^(#[0-9a-fA-F]{3,8}|rgba?\([\d.,\s%]+\)|hsla?\([\d.,\s%deg]+\)|-?\d+(\.\d+)?(px|%|s|ms|em|rem|vh|vw|dvh|svh)?"
    r"|[a-z0-9_-]{1,40}|[A-Z]|\d{1,2}:\d{2}(:\d{2})?)$"
)
ENTITY_ID = re.compile(r"^[a-z0-9_]+\.[a-z0-9_]+$")

REQUIRED = ("http", "frontend", "websocket_api")
OPTIONAL = (
    "recorder",
    "lovelace",
    "hacs",
    "ai_task",
    "conversation",
    "assist_pipeline",
    "energy",
    "plant",
    "weather",
    "calendar",
    "camera",
    "plex",
    "spotify",
    "cast",
    "unraid",
    "playstation_network",
)


def _masked_entity(value: str) -> str:
    return f"{value.partition('.')[0]}.{REDACTED}"


def _scrub(value: Any, key: str = "") -> Any:
    if value is None or isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return REDACTED if key and PRIVATE_KEY.search(key) else value
    if isinstance(value, str):
        if not value:
            return value
        if ENTITY_ID.match(value):
            return _masked_entity(value)
        if key and PRIVATE_KEY.search(key):
            return REDACTED
        return value if SAFE_VALUE.match(value) else REDACTED
    if isinstance(value, dict):
        return {str(k): _scrub(v, str(k)) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        out = [_scrub(v, key) for v in list(value)[:MAX_LIST]]
        if len(value) > MAX_LIST:
            out.append(f"... {len(value) - MAX_LIST} more")
        return out
    return REDACTED


def _file_stamps(config_dir: str) -> dict[str, Any]:
    scripts = os.path.join(config_dir, SCRIPTS_DIR)
    panel = os.path.join(config_dir, f"custom_components/{DOMAIN}/panel")

    def stamp(path: str) -> int | None:
        try:
            return int(os.path.getmtime(path))
        except OSError:
            return None

    def count(path: str, limit: int = 5000) -> int:
        n = 0
        for _root, _dirs, files in os.walk(path):
            n += len(files)
            if n >= limit:
                break
        return n

    manifest = None
    try:
        with open(os.path.join(config_dir, f"custom_components/{DOMAIN}/manifest.json"), encoding="utf-8") as f:
            manifest = json.load(f).get("version")
    except (OSError, ValueError):
        pass

    panel_files: dict[str, int | None] = {"hemma-native.js": stamp(os.path.join(panel, "hemma-native.js"))}
    try:
        for fname in sorted(os.listdir(panel)):
            if fname.startswith("native-") and fname.endswith(".js"):
                panel_files[fname] = stamp(os.path.join(panel, fname))
    except OSError:
        pass

    return {
        "manifest_version_on_disk": manifest,
        "scripts": {n: stamp(os.path.join(scripts, n)) for n in (*SHARED_SCRIPTS, "hemma-theme.js")},
        "panel": panel_files,
        "font_css": stamp(os.path.join(config_dir, ASSETS_DIR, FONT_CSS)),
        "photo_files": count(os.path.join(config_dir, PHOTOS_DIR)),
        "user_asset_files": count(os.path.join(config_dir, "www", "hemma")),
        "backup_files": count(os.path.join(config_dir, "hemma_backups")),
    }


def _panels(hass: HomeAssistant) -> dict[str, Any]:
    panels = hass.data.get("frontend_panels") or {}
    out: dict[str, Any] = {}
    for url in (NATIVE_URL, LEGACY_NATIVE_URL, LEGACY_STUDIO_URL):
        p = panels.get(url)
        if p is None:
            out[url] = None
            continue
        cfg = getattr(p, "config", None) or {}
        custom = cfg.get("_panel_custom") or {}
        out[url] = {
            "module_url": custom.get("module_url"),
            "in_sidebar": bool(getattr(p, "sidebar_title", None)),
            "require_admin": getattr(p, "require_admin", None),
            "hemma": cfg.get("hemma"),
        }
    return out


async def _config_summary(hass: HomeAssistant) -> dict[str, Any]:
    store: HemmaConfigStore | None = hass.data.get(CONFIG_STORE_KEY)
    if store is None:
        return {"loaded": False}
    cfg = store.snapshot()
    rooms = cfg.get("rooms") or []
    card_types: Counter[str] = Counter()
    total_cards = 0
    disabled_cards = 0
    rooms_detail = []
    for r in rooms:
        if not isinstance(r, dict):
            continue
        r_cards = [
            c
            for s in (r.get("sections") or [])
            if isinstance(s, dict)
            for c in (s.get("cards") or [])
            if isinstance(c, dict)
        ]
        r_types = Counter(str(c.get("type") or "tile") for c in r_cards)
        card_types.update(r_types)
        total_cards += len(r_cards)
        disabled_cards += sum(1 for c in r_cards if c.get("enabled") is False)
        rooms_detail.append(
            {
                "sections": len(r.get("sections") or []),
                "cards": len(r_cards),
                "cards_by_type": dict(sorted(r_types.items())),
                "has_image": bool(r.get("image")),
                "has_motion": bool(r.get("motion_entity")),
            }
        )

    home_sections = ((cfg.get("views") or {}).get("home") or {}).get("sections") or []
    badges = cfg.get("badges") or {}
    builtin_enabled = {
        k: bool((v or {}).get("enabled", True))
        for k, v in (badges.get("builtin") or {}).items()
        if isinstance(v, dict)
    }
    custom_badges = badges.get("custom") or []
    history = await store.async_list_history()

    return {
        "loaded": True,
        "schema_version": cfg.get("version", SCHEMA_VERSION),
        "revision": store.revision,
        "persisted": store.has_persisted_v3,
        "appearance": _scrub(cfg.get("appearance") or {}),
        "grid": cfg.get("grid") or {},
        "navigation": cfg.get("navigation") or {},
        "home_sections": [
            {"type": s.get("type"), "visible": bool(s.get("visible", True)), "cards": len(s.get("cards") or [])}
            for s in home_sections
            if isinstance(s, dict)
        ],
        "rooms": len(rooms_detail),
        "rooms_detail": rooms_detail,
        "total_cards": total_cards,
        "disabled_cards": disabled_cards,
        "cards_by_type": dict(sorted(card_types.items())),
        "badges": {
            "order": list(badges.get("order") or []),
            "builtin_enabled": builtin_enabled,
            "custom_count": len(custom_badges),
            "custom_domains": dict(
                Counter(str(b.get("entity", "")).partition(".")[0] for b in custom_badges if isinstance(b, dict))
            ),
        },
        "cameras": {
            "enabled": bool((cfg.get("cameras") or {}).get("enabled", False)),
            "count": len((cfg.get("cameras") or {}).get("entities") or []),
            "aspect_ratio": (cfg.get("cameras") or {}).get("aspect_ratio"),
            "display_mode": (cfg.get("cameras") or {}).get("display_mode"),
            "refresh_seconds": (cfg.get("cameras") or {}).get("refresh_seconds"),
        },
        "entity_options": len(cfg.get("entities") or {}),
        "user_preferences_count": len(cfg.get("user_preferences") or {}),
        "history_items": len(history),
        "history_pinned": sum(1 for i in history if i.get("pinned")),
    }


def _migration(hass: HomeAssistant) -> dict[str, Any]:
    raw = hass.data.get(MIGRATION_DATA_KEY) or {}
    return {
        "status": raw.get("status", "unknown"),
        "version": raw.get("version", SCHEMA_VERSION),
        "has_backup": bool(raw.get("backup_path")),
        "migrated_at": raw.get("migrated_at", ""),
        "legacy_dashboards_removed": list(raw.get("legacy_dashboards_removed") or []),
        "legacy_resources_removed_count": len(raw.get("legacy_resources_removed") or []),
        "last_error": raw.get("last_error", ""),
    }


def _stores(hass: HomeAssistant) -> dict[str, Any]:
    out: dict[str, Any] = {}
    notify = hass.data.get(f"{DOMAIN}_notify")
    if notify is not None:
        out["notifications"] = {
            "cleared_ids": len(getattr(notify, "ids", {}) or {}),
            "cleared_all_at": getattr(notify, "cleared_at", None) or None,
        }
    plant = hass.data.get(f"{DOMAIN}_plant_ai")
    if plant is not None:
        plants = getattr(plant, "plants", {}) or {}
        out["plant_ai"] = {
            "plants": len(plants),
            "by_status": dict(Counter(str(p.get("status")) for p in plants.values() if isinstance(p, dict))),
        }
    return out


def _runtime(hass: HomeAssistant) -> dict[str, Any]:
    keys = ("files_view", "views", "native_ws", "helpers_ws", "theme_ws", "home", "notify", "plant_ai", "config_store")
    flags = {k: f"{DOMAIN}_{k}" in hass.data for k in keys}
    return {
        "registered": flags,
        "native_stamp": hass.data.get(f"{DOMAIN}_native_stamp"),
        "theme_js": hass.data.get(f"{DOMAIN}_theme_js"),
        "theme_offered": theme_offered(hass),
        "theme_default": hass.data.get("frontend_default_theme") == THEME_NAME,
        "theme_default_dark": hass.data.get("frontend_default_dark_theme") == THEME_NAME,
        "services": sorted(hass.services.async_services().get(DOMAIN, {})),
    }


def _integrations(hass: HomeAssistant) -> dict[str, Any]:
    loaded = hass.config.components
    return {
        "required": {d: d in loaded for d in REQUIRED},
        "optional": {d: d in loaded for d in OPTIONAL},
    }


def _helpers(hass: HomeAssistant) -> dict[str, Any]:
    ids = [
        e
        for d in ("input_boolean", "input_text", "input_select", "input_datetime")
        for e in hass.states.async_entity_ids(d)
        if e.partition(".")[2].startswith("hemma_")
    ]
    return {"count": len(ids), "by_domain": dict(Counter(e.partition(".")[0] for e in ids))}


def _issues(hass: HomeAssistant) -> list[str]:
    return sorted(issue_id for (domain, issue_id) in ir.async_get(hass).issues if domain == DOMAIN)


async def _part(name: str, coro: Any) -> Any:
    try:
        return await asyncio.wait_for(coro, TIMEOUT)
    except Exception as err:  # noqa: BLE001
        _LOGGER.debug("Hemma diagnostics: %s failed", name, exc_info=True)
        return {"error": type(err).__name__}


def _sync_part(name: str, fn: Any, *args: Any) -> Any:
    try:
        return fn(*args)
    except Exception as err:  # noqa: BLE001
        _LOGGER.debug("Hemma diagnostics: %s failed", name, exc_info=True)
        return {"error": type(err).__name__}


async def _helper_check(hass: HomeAssistant) -> dict[str, Any]:
    res = await _ensure(hass, dry_run=True)
    return {"missing": res.get("missing") or [], "outdated": res.get("outdated") or []}


async def async_get_config_entry_diagnostics(hass: HomeAssistant, entry: ConfigEntry) -> dict[str, Any]:
    """Return Hemma v3 diagnostics with personal data redacted."""
    config_dir = hass.config.config_dir
    files = await _part("files", hass.async_add_executor_job(_file_stamps, config_dir))

    result = {
        "hemma_version": VERSION,
        "ha_version": HA_VERSION,
        "language": str(hass.config.language or "")[:10],
        "units": getattr(hass.config.units, "_name", None),
        "entry": {
            "version": entry.version,
            "minor_version": getattr(entry, "minor_version", None),
            "state": str(entry.state),
            "source": entry.source,
            "disabled_by": str(entry.disabled_by) if entry.disabled_by else None,
            "data": _scrub(dict(entry.data)),
            "options": _scrub(dict(entry.options)),
        },
        "integrations": _sync_part("integrations", _integrations, hass),
        "runtime": _sync_part("runtime", _runtime, hass),
        "panels": _sync_part("panels", _panels, hass),
        "files": files,
        "config_v3": await _part("config_v3", _config_summary(hass)),
        "migration": _sync_part("migration", _migration, hass),
        "stores": _sync_part("stores", _stores, hass),
        "helpers": _sync_part("helpers", _helpers, hass),
        "helper_check": await _part("helper_check", _helper_check(hass)),
        "repair_issues": _sync_part("issues", _issues, hass),
    }
    return async_redact_data(result, TO_REDACT)
