"""Regression tests verifying all backend module imports, config flow, and entry setup."""

from __future__ import annotations

import ast
import importlib.util
import sys
import types
from pathlib import Path
from typing import Any

import pytest

HEMMA_DIR = Path(__file__).resolve().parents[2] / "custom_components" / "hemma"


def test_all_relative_imports_resolve() -> None:
    """Every `from .module import symbol` across custom_components/hemma/*.py must resolve."""
    exports: dict[str, set[str]] = {}
    for p in sorted(HEMMA_DIR.glob("*.py")):
        tree = ast.parse(p.read_text(encoding="utf-8"), str(p))
        names: set[str] = set()
        for node in tree.body:
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                names.add(node.name)
            elif isinstance(node, ast.Assign):
                for t in node.targets:
                    if isinstance(t, ast.Name):
                        names.add(t.id)
            elif isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name):
                names.add(node.target.id)
            elif isinstance(node, ast.ImportFrom):
                for a in node.names:
                    names.add(a.asname or a.name)
        exports[p.stem] = names

    errors: list[str] = []
    for p in sorted(HEMMA_DIR.glob("*.py")):
        tree = ast.parse(p.read_text(encoding="utf-8"), str(p))
        for node in ast.walk(tree):
            if isinstance(node, ast.ImportFrom) and node.level == 1 and node.module:
                mod = node.module
                if mod not in exports:
                    errors.append(f"{p.name}:{node.lineno}: missing module .{mod}")
                    continue
                for a in node.names:
                    if a.name not in exports[mod]:
                        errors.append(
                            f"{p.name}:{node.lineno}: cannot import {a.name!r} from .{mod}"
                        )

    assert not errors, "Broken relative imports:\n" + "\n".join(errors)


@pytest.mark.asyncio
async def test_config_flow_loads_and_creates_entry() -> None:
    """Importing config_flow.py and running HemmaConfigFlow must succeed."""
    ce_mod = sys.modules["homeassistant.config_entries"]

    class _FakeConfigFlow:
        def __init_subclass__(cls, domain: str | None = None, **kwargs: Any) -> None:
            cls.DOMAIN = domain

        def __init__(self) -> None:
            self._unique_id: str | None = None
            self._configured: set[str] = set()

        async def async_set_unique_id(self, unique_id: str) -> None:
            self._unique_id = unique_id

        def _abort_if_unique_id_configured(self) -> None:
            if self._unique_id in self._configured:
                raise RuntimeError("already_configured")

        def async_show_form(self, *, step_id: str) -> dict[str, Any]:
            return {"type": "form", "step_id": step_id}

        def async_create_entry(self, *, title: str, data: dict[str, Any]) -> dict[str, Any]:
            return {"type": "create_entry", "title": title, "data": data}

    ce_mod.ConfigFlow = _FakeConfigFlow
    ce_mod.ConfigFlowResult = dict

    sys.modules.pop("custom_components.hemma.config_flow", None)
    import custom_components.hemma.config_flow as cf

    assert cf.HemmaConfigFlow.DOMAIN == "hemma"
    flow = cf.HemmaConfigFlow()
    form = await flow.async_step_user(None)
    assert form == {"type": "form", "step_id": "user"}

    entry = await flow.async_step_user({})
    assert entry == {"type": "create_entry", "title": "Hemma", "data": {}}


def test_init_module_imports_cleanly() -> None:
    """Executing custom_components/hemma/__init__.py must import every submodule cleanly."""
    # Provide minimal aiohttp/http/issue_registry/yaml shims if absent.
    def _ensure_mod(name: str) -> types.ModuleType:
        if name not in sys.modules:
            sys.modules[name] = types.ModuleType(name)
        return sys.modules[name]

    aiohttp = _ensure_mod("aiohttp")
    aiohttp_web = _ensure_mod("aiohttp.web")
    aiohttp.web = aiohttp_web
    aiohttp_web.Request = Any
    aiohttp_web.Response = Any
    aiohttp_web.StreamResponse = Any
    aiohttp_web.FileResponse = Any

    http_mod = _ensure_mod("homeassistant.components.http")
    http_auth = _ensure_mod("homeassistant.components.http.auth")
    helpers_http = _ensure_mod("homeassistant.helpers.http")
    ir_mod = _ensure_mod("homeassistant.helpers.issue_registry")
    yaml_mod = _ensure_mod("homeassistant.util.yaml")
    diag_mod = _ensure_mod("homeassistant.components.diagnostics")

    class _HAView:
        pass

    http_mod.HomeAssistantView = _HAView
    http_auth.async_sign_path = lambda *a, **kw: ""
    helpers_http.KEY_AUTHENTICATED = "ha_authenticated"
    ir_mod.IssueSeverity = types.SimpleNamespace(WARNING="warning", ERROR="error")
    ir_mod.async_create_issue = lambda *a, **kw: None
    ir_mod.async_delete_issue = lambda *a, **kw: None
    yaml_mod.load_yaml = lambda *a, **kw: {}
    diag_mod.async_redact_data = lambda data, _to_redact: data

    ha_core = sys.modules["homeassistant.core"]
    ha_core.CoreState = types.SimpleNamespace(running="RUNNING")
    ha_core.ServiceCall = Any
    ha_const = sys.modules["homeassistant.const"]
    ha_const.EVENT_HOMEASSISTANT_STARTED = "homeassistant_started"
    ha_ev = sys.modules["homeassistant.helpers.event"]
    ha_ev.async_track_state_change_event = lambda *a, **kw: (lambda: None)
    ha_fe = sys.modules["homeassistant.components.frontend"]
    ha_fe.add_extra_js_url = lambda *a, **kw: None
    ha_fe.remove_extra_js_url = lambda *a, **kw: None

    spec = importlib.util.spec_from_file_location(
        "custom_components.hemma",
        str(HEMMA_DIR / "__init__.py"),
        submodule_search_locations=[str(HEMMA_DIR)],
    )
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)

    assert callable(mod.async_setup_entry)
    assert callable(mod.async_unload_entry)
    assert callable(mod.async_remove_entry)

    import custom_components.hemma.diagnostics as diag

    assert callable(diag.async_get_config_entry_diagnostics)
