"""Shared fixtures and lightweight Home Assistant shims for Hemma backend tests.

Installs minimal `homeassistant.*` stub modules backed by real files on disk in
`tmp_path` so `store.py`, `migration.py`, `renames.py`, and `home.py` run
against genuine atomic JSON `.storage/` persistence without requiring the full
Home Assistant package.
"""

from __future__ import annotations

import asyncio
import copy
import json
import os
import sys
import types
from pathlib import Path
from typing import Any, Callable

import pytest

# Ensure repository root is importable
REPO_ROOT = str(Path(__file__).resolve().parents[2])
if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)


class DiskBackedStore:
    """Minimal HA `Store` backed by real `<config_dir>/.storage/<key>` JSON files."""

    def __init__(self, hass: Any, version: int, key: str) -> None:
        self.hass = hass
        self.version = version
        self.key = key
        self._path = os.path.join(hass.config.config_dir, ".storage", key)

    async def async_load(self) -> Any:
        if not os.path.isfile(self._path):
            return None
        with open(self._path, "r", encoding="utf-8") as fh:
            envelope = json.load(fh)
        if isinstance(envelope, dict) and "data" in envelope:
            return copy.deepcopy(envelope["data"])
        return copy.deepcopy(envelope)

    async def async_save(self, data: Any) -> None:
        os.makedirs(os.path.dirname(self._path), exist_ok=True)
        tmp = f"{self._path}.tmp.{os.getpid()}"
        payload = {"version": self.version, "key": self.key, "data": data}
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(payload, fh, ensure_ascii=False, indent=2)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp, self._path)

    def async_delay_save(self, data_func: Callable[[], Any], delay: float = 0) -> None:
        data = data_func()
        os.makedirs(os.path.dirname(self._path), exist_ok=True)
        payload = {"version": self.version, "key": self.key, "data": data}
        with open(self._path, "w", encoding="utf-8") as fh:
            json.dump(payload, fh, ensure_ascii=False, indent=2)


class FakeLovelaceDashboard:
    """Simulated HA Lovelace dashboard (storage or yaml mode)."""

    def __init__(self, url_path: str, mode: str, config: dict[str, Any]) -> None:
        self.url_path = url_path
        self.mode = mode
        self._config = copy.deepcopy(config)
        self.deleted = False

    async def async_load(self, _force: bool = False) -> dict[str, Any]:
        if self.deleted:
            raise FileNotFoundError(self.url_path)
        return copy.deepcopy(self._config)

    async def async_delete(self) -> None:
        self.deleted = True


class FakeLovelaceResources:
    """Simulated HA Lovelace storage resource collection."""

    def __init__(self, items: list[dict[str, Any]]) -> None:
        self._items = [copy.deepcopy(i) for i in items]
        self.loaded = True

    async def async_load(self) -> None:
        self.loaded = True

    def async_items(self) -> list[dict[str, Any]]:
        return [copy.deepcopy(i) for i in self._items]

    async def async_delete_item(self, item_id: str) -> None:
        self._items = [i for i in self._items if i.get("id") != item_id]


class FakeLovelaceData:
    def __init__(
        self,
        dashboards: dict[str, FakeLovelaceDashboard] | None = None,
        resources: FakeLovelaceResources | None = None,
    ) -> None:
        self.dashboards = dashboards or {}
        self.resources = resources


class FakeConfig:
    def __init__(self, config_dir: str) -> None:
        self.config_dir = config_dir
        self.language = "en"
        self.latitude = 40.7
        self.components: set[str] = {"http", "frontend", "websocket_api"}

    def path(self, *parts: str) -> str:
        return os.path.join(self.config_dir, *parts)


class FakeHass:
    """Lightweight Home Assistant stand-in for deterministic backend tests."""

    def __init__(self, config_dir: str) -> None:
        self.config = FakeConfig(config_dir)
        self.data: dict[str, Any] = {}
        self.removed_panels: list[str] = []
        self.ws_commands: dict[str, Any] = {}

    async def async_add_executor_job(self, func: Callable[..., Any], *args: Any) -> Any:
        return func(*args)

    def async_create_task(self, coro: Any) -> asyncio.Task[Any]:
        return asyncio.create_task(coro)


class FakeWSConnection:
    """Captures HA WebSocket command responses and event pushes."""

    def __init__(self, user_id: str = "admin_1", user_name: str = "Admin", is_admin: bool = True) -> None:
        self.user = types.SimpleNamespace(id=user_id, name=user_name, is_admin=is_admin)
        self.subscriptions: dict[int, Callable[[], None]] = {}
        self.messages: list[dict[str, Any]] = []
        self.results: dict[int, Any] = {}
        self.errors: dict[int, tuple[str, str]] = {}

    def send_result(self, msg_id: int, result: Any = None) -> None:
        self.results[msg_id] = result
        self.messages.append({"id": msg_id, "type": "result", "success": True, "result": result})

    def send_error(self, msg_id: int, code: str, message: str) -> None:
        self.errors[msg_id] = (code, message)
        self.messages.append(
            {"id": msg_id, "type": "result", "success": False, "error": {"code": code, "message": message}}
        )

    def send_message(self, msg: dict[str, Any]) -> None:
        self.messages.append(copy.deepcopy(msg))


def _install_ha_stubs() -> None:
    """Install minimal `homeassistant` stub modules before importing Hemma backend code."""
    # Register `custom_components` and `custom_components.hemma` package namespaces
    # without executing `custom_components/hemma/__init__.py` (which imports aiohttp/PIL views).
    cc_dir = os.path.join(REPO_ROOT, "custom_components")
    hemma_dir = os.path.join(cc_dir, "hemma")
    if "custom_components" not in sys.modules:
        cc_pkg = types.ModuleType("custom_components")
        cc_pkg.__path__ = [cc_dir]  # type: ignore[attr-defined]
        sys.modules["custom_components"] = cc_pkg
    if "custom_components.hemma" not in sys.modules:
        hemma_pkg = types.ModuleType("custom_components.hemma")
        hemma_pkg.__path__ = [hemma_dir]  # type: ignore[attr-defined]
        sys.modules["custom_components.hemma"] = hemma_pkg

    if "homeassistant" in sys.modules:
        return

    ha = types.ModuleType("homeassistant")
    core = types.ModuleType("homeassistant.core")
    config_entries = types.ModuleType("homeassistant.config_entries")
    exceptions = types.ModuleType("homeassistant.exceptions")
    const = types.ModuleType("homeassistant.const")
    components = types.ModuleType("homeassistant.components")
    frontend = types.ModuleType("homeassistant.components.frontend")
    ws_api = types.ModuleType("homeassistant.components.websocket_api")
    helpers = types.ModuleType("homeassistant.helpers")
    storage = types.ModuleType("homeassistant.helpers.storage")
    er_mod = types.ModuleType("homeassistant.helpers.entity_registry")
    dr_mod = types.ModuleType("homeassistant.helpers.device_registry")
    ar_mod = types.ModuleType("homeassistant.helpers.area_registry")
    event_mod = types.ModuleType("homeassistant.helpers.event")
    util = types.ModuleType("homeassistant.util")
    dt_mod = types.ModuleType("homeassistant.util.dt")

    def callback(fn: Callable[..., Any]) -> Callable[..., Any]:
        return fn

    core.HomeAssistant = Any
    core.Event = Any
    core.callback = callback
    config_entries.ConfigEntry = Any
    exceptions.HomeAssistantError = RuntimeError
    exceptions.ServiceValidationError = ValueError
    const.__version__ = "2026.9.0"

    def async_remove_panel(hass: Any, frontend_url_path: str, warn_if_unknown: bool = True) -> None:
        if hasattr(hass, "removed_panels"):
            hass.removed_panels.append(frontend_url_path)

    def async_register_built_in_panel(*_args: Any, **_kwargs: Any) -> None:
        pass

    frontend.async_remove_panel = async_remove_panel
    frontend.async_register_built_in_panel = async_register_built_in_panel

    def websocket_command(schema: Any) -> Callable[[Callable[..., Any]], Callable[..., Any]]:
        def _dec(fn: Callable[..., Any]) -> Callable[..., Any]:
            fn._ws_schema = schema
            return fn
        return _dec

    def require_admin(fn: Callable[..., Any]) -> Callable[..., Any]:
        fn._require_admin = True
        return fn

    def async_response(fn: Callable[..., Any]) -> Callable[..., Any]:
        return fn

    def async_register_command(hass: Any, cmd: Any) -> None:
        schema = getattr(cmd, "_ws_schema", {})
        if isinstance(schema, dict):
            for k, v in schema.items():
                if getattr(k, "schema", None) == "type" or k == "type":
                    hass.ws_commands[str(v)] = cmd
                    return

    def event_message(msg_id: int, event: Any) -> dict[str, Any]:
        return {"id": msg_id, "type": "event", "event": event}

    ws_api.websocket_command = websocket_command
    ws_api.require_admin = require_admin
    ws_api.async_response = async_response
    ws_api.async_register_command = async_register_command
    ws_api.event_message = event_message

    storage.Store = DiskBackedStore
    er_mod.EVENT_ENTITY_REGISTRY_UPDATED = "entity_registry_updated"
    er_mod.RegistryEntry = Any
    dr_mod.DeviceRegistry = Any
    event_mod.async_call_later = lambda _hass, _delay, _cb: (lambda: None)

    import datetime as _dt
    dt_mod.UTC = _dt.timezone.utc
    dt_mod.now = lambda: _dt.datetime.now(_dt.timezone.utc)
    dt_mod.as_local = lambda d: d
    dt_mod.parse_datetime = lambda s: _dt.datetime.fromisoformat(s)
    dt_mod.start_of_local_day = lambda: _dt.datetime.now(_dt.timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)

    components.frontend = frontend
    components.websocket_api = ws_api
    helpers.storage = storage
    helpers.entity_registry = er_mod
    helpers.device_registry = dr_mod
    helpers.area_registry = ar_mod
    helpers.event = event_mod
    util.dt = dt_mod

    for name, mod in {
        "homeassistant": ha,
        "homeassistant.core": core,
        "homeassistant.config_entries": config_entries,
        "homeassistant.exceptions": exceptions,
        "homeassistant.const": const,
        "homeassistant.components": components,
        "homeassistant.components.frontend": frontend,
        "homeassistant.components.websocket_api": ws_api,
        "homeassistant.helpers": helpers,
        "homeassistant.helpers.storage": storage,
        "homeassistant.helpers.entity_registry": er_mod,
        "homeassistant.helpers.device_registry": dr_mod,
        "homeassistant.helpers.area_registry": ar_mod,
        "homeassistant.helpers.event": event_mod,
        "homeassistant.util": util,
        "homeassistant.util.dt": dt_mod,
    }.items():
        sys.modules[name] = mod


_install_ha_stubs()


@pytest.fixture
def fake_hass(tmp_path: Path) -> FakeHass:
    """Return a fresh FakeHass rooted at a temporary config directory."""
    return FakeHass(str(tmp_path))
