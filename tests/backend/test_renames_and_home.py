"""Backend regression tests for `renames.py` and `home.py` single-source-of-truth bridge."""

from __future__ import annotations

from collections import Counter

import pytest

from custom_components.hemma.home import (
    DATA_KEY as HOME_DATA_KEY,
    async_setup_home,
    ws_remove_badge,
    ws_set_ai_entity,
    ws_set_badge,
    ws_set_entity,
    ws_subscribe,
)
from custom_components.hemma.renames import compose, follow_renames, replace
from custom_components.hemma.store import (
    DATA_KEY as CONFIG_STORE_KEY,
    HemmaConfigStore,
    default_card,
    default_config,
    default_section,
)
from tests.backend.conftest import FakeHass, FakeWSConnection


def test_compose_chained_renames() -> None:
    m = compose({}, "light.a", "light.b")
    m = compose(m, "light.b", "light.c")
    assert m == {"light.a": "light.c"}
    # Renaming back cancels out
    m = compose(m, "light.c", "light.a")
    assert m == {}


@pytest.mark.asyncio
async def test_follow_renames_updates_every_v3_reference(fake_hass: FakeHass) -> None:
    """Entity rename propagation updates cards, built-in & custom badges, cameras, rooms, entities, and globals."""
    store = HemmaConfigStore(fake_hass)
    await store.async_load()
    fake_hass.data[CONFIG_STORE_KEY] = store

    cfg = default_config()
    # Global references
    cfg["global"]["weather_entity"] = "weather.old_wx"
    cfg["global"]["time_entity"] = "sensor.old_clock"
    cfg["global"]["screensaver"]["wake_entity"] = "binary_sensor.old_wake"
    cfg["global"]["screensaver"]["night_sensor"] = "binary_sensor.old_night"
    cfg["global"]["scenes"]["include"] = ["scene.old_scene"]
    # Built-in & custom badges
    cfg["badges"]["builtin"]["climate"]["temp_sensors"] = ["sensor.old_temp"]
    cfg["badges"]["builtin"]["lights"]["entities"] = ["light.old_lamp"]
    cfg["badges"]["builtin"]["security"]["locks"] = ["lock.old_lock"]
    cfg["badges"]["builtin"]["security"]["door_sensors"] = {"lock.old_lock": "binary_sensor.old_door"}
    cfg["badges"]["builtin"]["energy"]["power_entity"] = "sensor.old_power"
    cfg["badges"]["custom"].append(
        {
            "id": "custom_1",
            "entity": "sensor.old_power",
            "time_entity": "sensor.old_timer",
            "name": "Power",
            "rooms": ["home"],
        }
    )
    # Cameras
    cfg["cameras"]["entities"] = ["camera.old_cam"]
    cfg["cameras"]["names"] = {"camera.old_cam": "Porch"}
    cfg["cameras"]["doorbell_camera"] = "camera.old_cam"
    # Entities map
    cfg["entities"] = {"lock.old_lock": {"tap": "confirm"}}
    # Home card & Room card
    sec = default_section("sec_custom", "custom", "Main")
    sec["cards"].append(default_card("c_cover", "cover.old_garage", "cover", options={"covers": ["cover.old_garage"]}))
    cfg["views"]["home"]["sections"].append(sec)
    room_sec = default_section("sec_r1", "custom", "Devices")
    room_sec["cards"].append(default_card("c_lamp", "light.old_lamp", "light"))
    cfg["rooms"].append(
        {
            "id": "living",
            "name": "Living",
            "motion_entity": "binary_sensor.old_motion",
            "badges": {"builtin": {"climate": {"temp_sensors": ["sensor.old_temp"]}}},
            "now_playing": {"players": ["media_player.old_tv"]},
            "sections": [room_sec],
        }
    )

    await store.async_save(cfg, note="Before rename")

    mapping = {
        "weather.old_wx": "weather.new_wx",
        "sensor.old_clock": "sensor.new_clock",
        "binary_sensor.old_wake": "binary_sensor.new_wake",
        "binary_sensor.old_night": "binary_sensor.new_night",
        "scene.old_scene": "scene.new_scene",
        "sensor.old_temp": "sensor.new_temp",
        "light.old_lamp": "light.new_lamp",
        "lock.old_lock": "lock.new_lock",
        "binary_sensor.old_door": "binary_sensor.new_door",
        "sensor.old_power": "sensor.new_power",
        "sensor.old_timer": "sensor.new_timer",
        "camera.old_cam": "camera.new_cam",
        "cover.old_garage": "cover.new_garage",
        "binary_sensor.old_motion": "binary_sensor.new_motion",
        "media_player.old_tv": "media_player.new_tv",
    }

    await follow_renames(fake_hass, mapping)
    updated = store.snapshot()

    assert updated["global"]["weather_entity"] == "weather.new_wx"
    assert updated["global"]["time_entity"] == "sensor.new_clock"
    assert updated["global"]["screensaver"]["wake_entity"] == "binary_sensor.new_wake"
    assert updated["global"]["screensaver"]["night_sensor"] == "binary_sensor.new_night"
    assert updated["global"]["scenes"]["include"] == ["scene.new_scene"]
    assert updated["badges"]["builtin"]["climate"]["temp_sensors"] == ["sensor.new_temp"]
    assert updated["badges"]["builtin"]["lights"]["entities"] == ["light.new_lamp"]
    assert updated["badges"]["builtin"]["security"]["locks"] == ["lock.new_lock"]
    assert updated["badges"]["builtin"]["security"]["door_sensors"] == {"lock.new_lock": "binary_sensor.new_door"}
    assert updated["badges"]["builtin"]["energy"]["power_entity"] == "sensor.new_power"
    assert updated["badges"]["custom"][0]["entity"] == "sensor.new_power"
    assert updated["badges"]["custom"][0]["time_entity"] == "sensor.new_timer"
    assert updated["cameras"]["entities"] == ["camera.new_cam"]
    assert updated["cameras"]["names"] == {"camera.new_cam": "Porch"}
    assert updated["cameras"]["doorbell_camera"] == "camera.new_cam"
    assert "lock.new_lock" in updated["entities"] and "lock.old_lock" not in updated["entities"]
    assert updated["views"]["home"]["sections"][-1]["cards"][0]["entity"] == "cover.new_garage"
    assert updated["views"]["home"]["sections"][-1]["cards"][0]["options"]["covers"] == ["cover.new_garage"]
    assert updated["rooms"][0]["motion_entity"] == "binary_sensor.new_motion"
    assert updated["rooms"][0]["badges"]["builtin"]["climate"]["temp_sensors"] == ["sensor.new_temp"]
    assert updated["rooms"][0]["now_playing"]["players"] == ["media_player.new_tv"]
    assert updated["rooms"][0]["sections"][0]["cards"][0]["entity"] == "light.new_lamp"


@pytest.mark.asyncio
async def test_home_bridge_single_source_of_truth(fake_hass: FakeHass) -> None:
    """`home.py` WS handlers read/write directly against `HemmaConfigStore` with live pushes."""
    store = HemmaConfigStore(fake_hass)
    await store.async_load()
    await store.async_save(default_config(), note="Init")
    fake_hass.data[CONFIG_STORE_KEY] = store
    await async_setup_home(fake_hass, store)

    conn = FakeWSConnection()
    ws_subscribe(fake_hass, conn, {"id": 1, "type": "hemma/home/subscribe"})
    assert 1 in conn.subscriptions
    # Initial push
    assert conn.messages[-1]["type"] == "event"
    assert conn.messages[-1]["event"]["status_badges"] == []

    # Set custom status badge through home.py bridge
    await ws_set_badge(
        fake_hass,
        conn,
        {
            "id": 2,
            "type": "hemma/home/set_status_badge",
            "badge": {
                "id": "dryer",
                "entity": "sensor.dryer_state",
                "name": "Dryer",
                "rooms": ["home"],
                "states": {"running": {"label": "Running", "color": "orange", "show": True}},
            },
        },
    )
    assert store.snapshot()["badges"]["custom"][0]["id"] == "dryer"
    assert fake_hass.data[HOME_DATA_KEY].snapshot()["status_badges"][0]["id"] == "dryer"
    assert conn.messages[-2]["event"]["status_badges"][0]["id"] == "dryer"

    # Set entity tap option & AI entity
    await ws_set_entity(
        fake_hass,
        conn,
        {"id": 3, "type": "hemma/home/set_entity", "entity_id": "lock.front", "options": {"tap": "confirm"}},
    )
    await ws_set_ai_entity(
        fake_hass,
        conn,
        {"id": 4, "type": "hemma/home/set_ai_entity", "entity_id": "ai_task.home_ai"},
    )
    snap = store.snapshot()
    assert snap["entities"]["lock.front"]["tap"] == "confirm"
    assert snap["global"]["ai_entity"] == "ai_task.home_ai"

    # Remove custom badge via home.py bridge
    await ws_remove_badge(
        fake_hass,
        conn,
        {"id": 5, "type": "hemma/home/remove_status_badge", "badge_id": "dryer"},
    )
    assert store.snapshot()["badges"]["custom"] == []
    conn.subscriptions[1]()
