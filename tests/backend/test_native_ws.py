"""Backend WebSocket API contract tests for `custom_components.hemma.native`."""

from __future__ import annotations

import copy
from pathlib import Path
from typing import Any

import pytest

from custom_components.hemma.const import DOMAIN, LEGACY_STUDIO_URL
from custom_components.hemma.native import (
    _ws_config_export,
    _ws_config_get,
    _ws_config_import,
    _ws_config_patch,
    _ws_config_save,
    _ws_config_subscribe,
    _ws_history_get,
    _ws_history_list,
    _ws_history_restore,
    _ws_history_update,
    _ws_migration_status,
    _ws_set_user_pref,
    async_setup_native,
)
from custom_components.hemma.store import (
    DATA_KEY as CONFIG_STORE_KEY,
    SCHEMA_VERSION,
    HemmaConfigStore,
    default_config,
)
from tests.backend.conftest import FakeHass, FakeWSConnection


@pytest.mark.asyncio
async def test_all_12_native_ws_commands_and_panel_registration(tmp_path: Path) -> None:
    """Verifies every `hemma/config/*` & `hemma/migration/status` WS command contract and panel setup."""
    hass = FakeHass(str(tmp_path))
    store = HemmaConfigStore(hass)
    await store.async_load()
    await store.async_save(default_config(), note="Initial")
    hass.data[CONFIG_STORE_KEY] = store

    panel_dir = str(Path(__file__).resolve().parents[2] / "custom_components" / "hemma" / "panel")
    await async_setup_native(hass, panel_dir)

    expected_cmds = {
        "hemma/config/get",
        "hemma/config/subscribe",
        "hemma/config/save",
        "hemma/config/patch",
        "hemma/config/set_user_pref",
        "hemma/config/history/list",
        "hemma/config/history/get",
        "hemma/config/history/restore",
        "hemma/config/history/update",
        "hemma/config/export",
        "hemma/config/import",
        "hemma/migration/status",
    }
    assert expected_cmds.issubset(set(hass.ws_commands.keys()))
    assert LEGACY_STUDIO_URL in hass.removed_panels
    assert hass.data[f"{DOMAIN}_asset_stamps"]["hemma-native.js"] > 0

    conn = FakeWSConnection()

    # 1. get
    _ws_config_get(hass, conn, {"id": 1, "type": "hemma/config/get"})
    assert conn.results[1]["schema_version"] == SCHEMA_VERSION
    assert conn.results[1]["revision"] == 1

    # 2. subscribe
    _ws_config_subscribe(hass, conn, {"id": 2, "type": "hemma/config/subscribe"})
    assert 2 in conn.subscriptions
    assert conn.messages[-1]["event"]["revision"] == 1

    # 3. save (valid)
    cfg = copy.deepcopy(conn.results[1]["config"])
    cfg["appearance"]["accent_color"] = "teal"
    await _ws_config_save(
        hass,
        conn,
        {
            "id": 3,
            "type": "hemma/config/save",
            "config": cfg,
            "base_revision": 1,
            "changed_paths": ["appearance.accent_color"],
            "note": "Teal accent",
        },
    )
    assert conn.results[3]["revision"] == 2
    assert conn.results[3]["config"]["appearance"]["accent_color"] == "teal"

    # 3b. save (conflict error shape)
    bad_concurrent = copy.deepcopy(conn.results[1]["config"])
    bad_concurrent["appearance"]["accent_color"] = "red"
    await _ws_config_save(
        hass,
        conn,
        {
            "id": 4,
            "type": "hemma/config/save",
            "config": bad_concurrent,
            "base_revision": 1,
            "changed_paths": ["appearance.accent_color"],
        },
    )
    conflict_msg = conn.messages[-1]
    assert conflict_msg["success"] is False
    assert conflict_msg["error"]["code"] == "conflict"
    assert conflict_msg["error"]["current_revision"] == 2
    assert "appearance.accent_color" in conflict_msg["error"]["conflicting_paths"]

    # 4. patch
    await _ws_config_patch(
        hass,
        conn,
        {"id": 5, "type": "hemma/config/patch", "patch": {"badges": {"builtin": {"climate": {"enabled": False}}}}},
    )
    assert conn.results[5]["revision"] == 3
    assert conn.results[5]["config"]["badges"]["builtin"]["climate"]["enabled"] is False

    # 5. set_user_pref
    await _ws_set_user_pref(
        hass,
        conn,
        {"id": 6, "type": "hemma/config/set_user_pref", "prefs": {"theme_override": "dark"}},
    )
    assert conn.results[6]["prefs"]["theme_override"] == "dark"

    # 6-9. history list, get, update, restore
    await _ws_history_list(hass, conn, {"id": 7, "type": "hemma/config/history/list"})
    items = conn.results[7]["items"]
    assert len(items) == 2
    hid = items[-1]["id"]

    await _ws_history_get(hass, conn, {"id": 8, "type": "hemma/config/history/get", "entry_id": hid})
    assert conn.results[8]["item"]["id"] == hid

    await _ws_history_update(hass, conn, {"id": 9, "type": "hemma/config/history/update", "entry_id": hid, "name": "V1", "pinned": True})
    assert conn.results[9]["item"]["name"] == "V1"
    assert conn.results[9]["item"]["pinned"] is True

    await _ws_history_restore(hass, conn, {"id": 10, "type": "hemma/config/history/restore", "entry_id": hid})
    assert conn.results[10]["revision"] == 4
    assert conn.results[10]["config"]["appearance"]["accent_color"] == "blue"

    # 10-11. export & import
    await _ws_config_export(hass, conn, {"id": 11, "type": "hemma/config/export"})
    exp = conn.results[11]["export"]
    assert exp["hemma_export"] == SCHEMA_VERSION

    exp["config"]["global"]["title"] = "Imported Via WS"
    await _ws_config_import(hass, conn, {"id": 12, "type": "hemma/config/import", "data": exp, "note": "WS import"})
    assert conn.results[12]["config"]["global"]["title"] == "Imported Via WS"

    # 12. migration status
    _ws_migration_status(hass, conn, {"id": 13, "type": "hemma/migration/status"})
    assert "status" in conn.results[13]

    conn.subscriptions[2]()
