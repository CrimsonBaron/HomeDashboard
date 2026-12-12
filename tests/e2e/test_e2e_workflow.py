"""End-to-End 15-Step Workflow Test (Backend + Disk Persistence + Simulated Browser Refresh & HA Restart)."""

from __future__ import annotations

import copy
import os
from pathlib import Path

import pytest

from custom_components.hemma.migration import async_run_migration
from custom_components.hemma.native import _ws_config_get, _ws_config_save
from custom_components.hemma.store import (
    DATA_KEY as CONFIG_STORE_KEY,
    SCHEMA_VERSION,
    HemmaConfigStore,
    default_card,
    default_section,
    validate_config,
)
from tests.backend.conftest import FakeHass, FakeLovelaceData, FakeWSConnection


@pytest.mark.asyncio
async def test_15_step_e2e_dashboard_workflow(tmp_path: Path) -> None:
    """Executes all 15 end-to-end steps from fresh v3 install through HA restart & Lovelace non-generation."""
    # Step 1: Install Hemma (fresh v3 init, zero legacy Lovelace dashboards generated)
    hass = FakeHass(str(tmp_path))
    hass.data["lovelace"] = FakeLovelaceData(dashboards={})
    store = HemmaConfigStore(hass)
    await store.async_load()
    hass.data[CONFIG_STORE_KEY] = store
    ledger = await async_run_migration(hass, store)

    assert ledger["status"] == "cleaned"
    assert store.has_persisted_v3 is True
    assert hass.data["lovelace"].dashboards == {}  # Zero legacy Lovelace dashboards generated

    # Step 2: Open native dashboard (single WS config/get fetch)
    conn = FakeWSConnection()
    _ws_config_get(hass, conn, {"id": 1, "type": "hemma/config/get"})
    draft = copy.deepcopy(conn.results[1]["config"])
    base_rev = conn.results[1]["revision"]
    assert draft["version"] == SCHEMA_VERSION

    # Step 3: Disable Climate badge
    draft["badges"]["builtin"]["climate"]["enabled"] = False

    # Step 4: Add custom network & energy badges
    draft["badges"]["custom"].extend(
        [
            {
                "id": "badge_net_down",
                "entity": "sensor.wan_download",
                "name": "Internet",
                "icon": "mdi:download-network",
                "color": "cyan",
                "unit": "Mbps",
                "precision": 1,
                "enabled": True,
                "visibility": "when_available",
                "tap_action": {"action": "more-info"},
                "rooms": ["home"],
                "order": 1,
            },
            {
                "id": "badge_energy_today",
                "entity": "sensor.home_energy_today",
                "name": "Daily Energy",
                "icon": "mdi:lightning-bolt",
                "color": "amber",
                "unit": "kWh",
                "precision": 2,
                "enabled": True,
                "visibility": "when_above",
                "visibility_value": "0",
                "tap_action": {"action": "navigate", "navigation_path": "energy"},
                "rooms": ["home"],
                "order": 2,
            },
        ]
    )

    # Step 5: Rename Favorites section (preserving stable ID)
    fav_sec = next(s for s in draft["views"]["home"]["sections"] if s["type"] == "favorites")
    fav_id_before = fav_sec["id"]
    fav_sec["title"] = "Quick Access"
    assert fav_sec["id"] == fav_id_before

    # Step 6: Create custom section ("Entrance & Garage")
    garage_sec = default_section("sec_entrance_garage", "custom", "Entrance & Garage", icon="mdi:garage")
    draft["views"]["home"]["sections"].append(garage_sec)

    # Step 7 & 8: Add three-button cover card (garage door) & resize to full mobile width (4 cols desktop)
    cover_card = default_card(
        "card_garage_door",
        "cover.garage_door",
        "cover",
        name="Garage Door",
        col_span_mobile=4,
        row_span_mobile=2,
        col_span_tablet=4,
        row_span_tablet=2,
        col_span_desktop=4,
        row_span_desktop=2,
        options={"variant": "full-width", "show_slider": True, "confirm_open": True},
    )
    cover_card["layout"]["mobile"]["full_width"] = True
    garage_sec["cards"].append(cover_card)

    # Step 9: Add and resize a camera inside the custom section
    cam_card = default_card(
        "card_driveway_cam",
        "camera.driveway",
        "camera",
        name="Driveway",
        col_span_mobile=4,
        row_span_mobile=3,
        col_span_tablet=4,
        row_span_tablet=3,
        col_span_desktop=6,
        row_span_desktop=3,
        options={"aspect_ratio": "16:9", "display_mode": "live", "refresh_seconds": 10},
    )
    cam_card["layout"]["mobile"]["full_width"] = True
    garage_sec["cards"].append(cam_card)

    # Step 10: Change appearance settings (accent color, sidebar color, background, border radius, dark theme)
    draft["appearance"]["accent_color"] = "#FF375F"
    draft["appearance"]["sidebar_color"] = "#101318"
    draft["appearance"]["backdrop"] = "gradient"
    draft["appearance"]["background_palette"] = "sunset"
    draft["appearance"]["border_radius"] = 24
    draft["appearance"]["theme_mode"] = "dark"

    # Step 11: Save dashboard (persisted atomically to disk via store.py)
    assert validate_config(draft) == []
    await _ws_config_save(
        hass,
        conn,
        {"id": 2, "type": "hemma/config/save", "config": draft, "base_revision": base_rev, "note": "15-step workflow"},
    )
    assert conn.results[2]["revision"] == base_rev + 1
    assert os.path.isfile(tmp_path / ".storage" / "hemma.config")

    # Step 12: Refresh browser (fresh WS client fetches from backend)
    conn_refreshed = FakeWSConnection()
    _ws_config_get(hass, conn_refreshed, {"id": 1, "type": "hemma/config/get"})
    refreshed_cfg = conn_refreshed.results[1]["config"]
    assert refreshed_cfg["badges"]["builtin"]["climate"]["enabled"] is False
    assert len(refreshed_cfg["badges"]["custom"]) == 2

    # Step 13: Restart Home Assistant (brand-new FakeHass + fresh HemmaConfigStore reading from disk)
    hass_restarted = FakeHass(str(tmp_path))
    hass_restarted.data["lovelace"] = FakeLovelaceData(dashboards={})
    store_restarted = HemmaConfigStore(hass_restarted)
    loaded = await store_restarted.async_load()
    hass_restarted.data[CONFIG_STORE_KEY] = store_restarted
    ledger2 = await async_run_migration(hass_restarted, store_restarted)
    assert ledger2["status"] == "cleaned"

    # Step 14: Verify EVERY single change persists accurately after restart
    assert loaded["badges"]["builtin"]["climate"]["enabled"] is False
    custom_ids = [b["id"] for b in loaded["badges"]["custom"]]
    assert custom_ids == ["badge_net_down", "badge_energy_today"]

    fav_after = next(s for s in loaded["views"]["home"]["sections"] if s["id"] == fav_id_before)
    assert fav_after["title"] == "Quick Access"

    garage_after = next(s for s in loaded["views"]["home"]["sections"] if s["id"] == "sec_entrance_garage")
    assert garage_after["title"] == "Entrance & Garage"
    assert len(garage_after["cards"]) == 2

    cov_after = garage_after["cards"][0]
    assert cov_after["type"] == "cover"
    assert cov_after["entity"] == "cover.garage_door"
    assert cov_after["layout"]["mobile"]["full_width"] is True
    assert cov_after["layout"]["desktop"]["col_span"] == 4
    assert cov_after["options"]["confirm_open"] is True

    cam_after = garage_after["cards"][1]
    assert cam_after["type"] == "camera"
    assert cam_after["entity"] == "camera.driveway"
    assert cam_after["layout"]["desktop"]["col_span"] == 6
    assert cam_after["options"]["display_mode"] == "live"

    assert loaded["appearance"]["accent_color"] == "#FF375F"
    assert loaded["appearance"]["sidebar_color"] == "#101318"
    assert loaded["appearance"]["backdrop"] == "gradient"
    assert loaded["appearance"]["background_palette"] == "sunset"
    assert loaded["appearance"]["border_radius"] == 24
    assert loaded["appearance"]["theme_mode"] == "dark"

    # Step 15: Verify ZERO legacy Lovelace dashboards were generated!
    assert hass_restarted.data["lovelace"].dashboards == {}
    storage_files = set(os.listdir(tmp_path / ".storage"))
    assert not any(f.startswith("lovelace") for f in storage_files)
