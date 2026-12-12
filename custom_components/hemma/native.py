"""Hemma's unified native dashboard panel and `hemma/config/*` WebSocket API."""

from __future__ import annotations

import logging
import os
from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.components.frontend import (
    async_register_built_in_panel,
    async_remove_panel,
)
from homeassistant.core import HomeAssistant, callback

from .const import (
    ASSETS_DIR,
    DOMAIN,
    FONT_CSS,
    LEGACY_NATIVE_URL,
    LEGACY_STUDIO_URL,
    NATIVE_URL,
    PANEL_ICON,
    SCRIPTS_DIR,
    SHARED_SCRIPTS,
    SIDEBAR_TITLE,
    URL_BASE,
    VERSION,
)
from .migration import MIGRATION_DATA_KEY
from .store import (
    DATA_KEY as CONFIG_STORE_KEY,
    SCHEMA_VERSION,
    ConfigConflictError,
    ConfigValidationError,
    HemmaConfigStore,
)

_LOGGER = logging.getLogger(__name__)


def _config_store(hass: HomeAssistant) -> HemmaConfigStore:
    return hass.data[CONFIG_STORE_KEY]


def _user_label(connection: Any) -> str:
    user = getattr(connection, "user", None)
    if user is None:
        return ""
    return str(getattr(user, "name", None) or getattr(user, "id", None) or "")


def _user_id(connection: Any) -> str:
    user = getattr(connection, "user", None)
    if user is None:
        return ""
    return str(getattr(user, "id", None) or getattr(user, "name", None) or "")


def _send_conflict(connection: Any, msg_id: int, err: ConfigConflictError) -> None:
    connection.send_message(
        {
            "id": msg_id,
            "type": "result",
            "success": False,
            "error": {
                "code": "conflict",
                "message": str(err),
                "current_revision": err.current_revision,
                "current_config": err.current_config,
                "conflicting_paths": err.conflicting_paths,
            },
        }
    )


def _send_validation_error(connection: Any, msg_id: int, err: ConfigValidationError) -> None:
    connection.send_message(
        {
            "id": msg_id,
            "type": "result",
            "success": False,
            "error": {
                "code": "validation_error",
                "message": str(err),
                "errors": err.errors,
            },
        }
    )


def _migration_payload(hass: HomeAssistant) -> dict[str, Any]:
    raw = hass.data.get(MIGRATION_DATA_KEY) or {}
    return {
        "status": raw.get("status", "pending"),
        "backup_path": raw.get("backup_path", ""),
        "migrated_at": raw.get("migrated_at", ""),
        "legacy_dashboards_removed": list(raw.get("legacy_dashboards_removed") or []),
        "last_error": raw.get("last_error", ""),
    }


@websocket_api.websocket_command({vol.Required("type"): "hemma/config/get"})
@callback
def _ws_config_get(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    store = _config_store(hass)
    connection.send_result(
        msg["id"],
        {
            "config": store.snapshot(),
            "revision": store.revision,
            "schema_version": SCHEMA_VERSION,
            "migration": _migration_payload(hass),
        },
    )


@websocket_api.websocket_command({vol.Required("type"): "hemma/config/subscribe"})
@callback
def _ws_config_subscribe(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    store = _config_store(hass)
    msg_id = msg["id"]

    @callback
    def _push(cfg: dict[str, Any], rev: int) -> None:
        connection.send_message(
            websocket_api.event_message(msg_id, {"config": cfg, "revision": rev})
        )

    connection.subscriptions[msg_id] = store.subscribe(_push)
    connection.send_result(msg_id)
    _push(store.snapshot(), store.revision)


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hemma/config/save",
        vol.Required("config"): dict,
        vol.Optional("base_revision"): vol.Any(None, int),
        vol.Optional("note"): str,
        vol.Optional("force"): bool,
        vol.Optional("changed_paths"): [str],
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def _ws_config_save(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    store = _config_store(hass)
    try:
        cfg, rev, merged = await store.async_save(
            msg["config"],
            base_revision=msg.get("base_revision"),
            note=msg.get("note") or "",
            user_id=_user_label(connection),
            force=bool(msg.get("force", False)),
            changed_paths=msg.get("changed_paths"),
        )
    except ConfigConflictError as err:
        _send_conflict(connection, msg["id"], err)
        return
    except ConfigValidationError as err:
        _send_validation_error(connection, msg["id"], err)
        return
    result: dict[str, Any] = {"config": cfg, "revision": rev}
    if merged:
        result["merged"] = True
    connection.send_result(msg["id"], result)


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hemma/config/patch",
        vol.Required("patch"): dict,
        vol.Optional("base_revision"): vol.Any(None, int),
        vol.Optional("note"): str,
        vol.Optional("force"): bool,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def _ws_config_patch(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    store = _config_store(hass)
    try:
        cfg, rev = await store.async_patch(
            msg["patch"],
            base_revision=msg.get("base_revision"),
            note=msg.get("note") or "",
            user_id=_user_label(connection),
            force=bool(msg.get("force", False)),
        )
    except ConfigConflictError as err:
        _send_conflict(connection, msg["id"], err)
        return
    except ConfigValidationError as err:
        _send_validation_error(connection, msg["id"], err)
        return
    connection.send_result(msg["id"], {"config": cfg, "revision": rev})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hemma/config/set_user_pref",
        vol.Required("prefs"): dict,
    }
)
@websocket_api.async_response
async def _ws_set_user_pref(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    uid = _user_id(connection)
    if not uid:
        connection.send_error(msg["id"], "unauthorized", "User context required")
        return
    store = _config_store(hass)
    try:
        prefs = await store.async_set_user_pref(uid, msg["prefs"])
    except ConfigValidationError as err:
        _send_validation_error(connection, msg["id"], err)
        return
    connection.send_result(msg["id"], {"prefs": prefs})


@websocket_api.websocket_command({vol.Required("type"): "hemma/config/history/list"})
@websocket_api.require_admin
@websocket_api.async_response
async def _ws_history_list(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    items = await _config_store(hass).async_list_history()
    connection.send_result(msg["id"], {"items": items})


@websocket_api.websocket_command(
    {vol.Required("type"): "hemma/config/history/get", vol.Required("entry_id"): str}
)
@websocket_api.require_admin
@websocket_api.async_response
async def _ws_history_get(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    item = await _config_store(hass).async_get_history(msg["entry_id"])
    if item is None:
        connection.send_error(msg["id"], "not_found", "No such history entry")
        return
    connection.send_result(msg["id"], {"item": item})


@websocket_api.websocket_command(
    {vol.Required("type"): "hemma/config/history/restore", vol.Required("entry_id"): str}
)
@websocket_api.require_admin
@websocket_api.async_response
async def _ws_history_restore(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    try:
        res = await _config_store(hass).async_restore_history(
            msg["entry_id"], user_id=_user_label(connection)
        )
    except ConfigValidationError as err:
        _send_validation_error(connection, msg["id"], err)
        return
    if res is None:
        connection.send_error(msg["id"], "not_found", "No such history entry")
        return
    cfg, rev = res
    connection.send_result(msg["id"], {"config": cfg, "revision": rev})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hemma/config/history/update",
        vol.Required("entry_id"): str,
        vol.Optional("name"): str,
        vol.Optional("pinned"): bool,
        vol.Optional("delete"): bool,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def _ws_history_update(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    delete = bool(msg.get("delete", False))
    brief, found = await _config_store(hass).async_update_history(
        msg["entry_id"],
        name=msg.get("name") if "name" in msg else None,
        pinned=msg.get("pinned") if "pinned" in msg else None,
        delete=delete,
    )
    if not found:
        connection.send_error(msg["id"], "not_found", "No such history entry")
        return
    if delete:
        connection.send_result(msg["id"], {"deleted": True})
    else:
        connection.send_result(msg["id"], {"item": brief})


@websocket_api.websocket_command({vol.Required("type"): "hemma/config/export"})
@websocket_api.require_admin
@websocket_api.async_response
async def _ws_config_export(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    payload = await _config_store(hass).async_export()
    connection.send_result(msg["id"], {"export": payload})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "hemma/config/import",
        vol.Required("data"): dict,
        vol.Optional("note"): str,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def _ws_config_import(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    try:
        cfg, rev = await _config_store(hass).async_import(
            msg["data"],
            note=msg.get("note") or "",
            user_id=_user_label(connection),
        )
    except ConfigValidationError as err:
        _send_validation_error(connection, msg["id"], err)
        return
    connection.send_result(msg["id"], {"config": cfg, "revision": rev})


@websocket_api.websocket_command({vol.Required("type"): "hemma/migration/status"})
@callback
def _ws_migration_status(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    connection.send_result(msg["id"], _migration_payload(hass))


def _asset_stamps(panel_dir: str, scripts_dir: str, assets_dir: str) -> dict[str, int]:
    """Compute mtimes for native panel modules, shared scripts, and font CSS."""
    stamps: dict[str, int] = {}

    def _mtime(path: str) -> int:
        try:
            return int(os.path.getmtime(path))
        except OSError:
            return 0

    stamps["hemma-native.js"] = _mtime(os.path.join(panel_dir, "hemma-native.js"))
    try:
        for fname in sorted(os.listdir(panel_dir)):
            if fname.startswith("native-") and fname.endswith(".js"):
                stamps[fname] = _mtime(os.path.join(panel_dir, fname))
    except OSError:
        pass

    for script in SHARED_SCRIPTS:
        stamps[script] = _mtime(os.path.join(scripts_dir, script))

    font_name = os.path.basename(FONT_CSS)
    stamps[font_name] = _mtime(os.path.join(assets_dir, FONT_CSS))
    return stamps


async def async_setup_native(hass: HomeAssistant, panel_dir: str) -> None:
    """Register `hemma/config/*` WS commands and the single native `/hemma` panel."""
    if not hass.data.get(f"{DOMAIN}_native_ws"):
        for cmd in (
            _ws_config_get,
            _ws_config_subscribe,
            _ws_config_save,
            _ws_config_patch,
            _ws_set_user_pref,
            _ws_history_list,
            _ws_history_get,
            _ws_history_restore,
            _ws_history_update,
            _ws_config_export,
            _ws_config_import,
            _ws_migration_status,
        ):
            websocket_api.async_register_command(hass, cmd)
        hass.data[f"{DOMAIN}_native_ws"] = True

    scripts_dir = hass.config.path(SCRIPTS_DIR)
    assets_dir = hass.config.path(ASSETS_DIR)
    stamps = await hass.async_add_executor_job(_asset_stamps, panel_dir, scripts_dir, assets_dir)
    stamp = stamps.get("hemma-native.js", 0)
    hass.data[f"{DOMAIN}_native_stamp"] = stamp
    hass.data[f"{DOMAIN}_asset_stamps"] = stamps

    # Remove stale legacy Studio panel if present.
    async_remove_panel(hass, LEGACY_STUDIO_URL, warn_if_unknown=False)

    module = f"{URL_BASE}/hemma-native.js?v={VERSION}.{stamp}"
    hemma_cfg = {"version": VERSION, "stamps": stamps}

    # Register ONE visible sidebar entry at /hemma, plus hidden /hemma-native alias for old bookmarks.
    for url, shown in ((NATIVE_URL, True), (LEGACY_NATIVE_URL, False)):
        async_register_built_in_panel(
            update=True,
            hass=hass,
            component_name="custom",
            frontend_url_path=url,
            sidebar_title=SIDEBAR_TITLE if shown else None,
            sidebar_icon=PANEL_ICON if shown else None,
            require_admin=False,
            config={
                "_panel_custom": {
                    "name": "hemma-native-panel",
                    "embed_iframe": False,
                    "trust_external": False,
                    "module_url": module,
                },
                "hemma": hemma_cfg,
            },
        )
    _LOGGER.debug("Registered Hemma native panel at /%s (v%s)", NATIVE_URL, VERSION)


@callback
def async_unload_native(hass: HomeAssistant) -> None:
    async_remove_panel(hass, NATIVE_URL, warn_if_unknown=False)
    async_remove_panel(hass, LEGACY_NATIVE_URL, warn_if_unknown=False)
    async_remove_panel(hass, LEGACY_STUDIO_URL, warn_if_unknown=False)
