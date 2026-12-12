"""Backend regression tests for `custom_components.hemma.migration`."""

from __future__ import annotations

import copy
import json
import os
from pathlib import Path
from typing import Any

import pytest

from custom_components.hemma.migration import (
    LEGACY_OBSOLETE_SCRIPTS,
    MIGRATION_STORE_KEY,
    async_run_migration,
    convert_legacy_to_v3,
    is_hemma_managed_dashboard,
)
from custom_components.hemma.store import SCHEMA_VERSION, HemmaConfigStore, validate_config
from tests.backend.conftest import (
    DiskBackedStore,
    FakeHass,
    FakeLovelaceDashboard,
    FakeLovelaceData,
    FakeLovelaceResources,
)


def _build_realistic_legacy_environment(hass: FakeHass) -> dict[str, Any]:
    """Construct realistic legacy Hemma desktop/mobile dashboards, stores, AND unrelated user HA data."""
    desktop_hemma = {
        "hemma_ui_managed": True,
        "hemma_template_fingerprint": {"hemma_room": "abc123"},
        "hemma_cameras": {
            "enabled": True,
            "entities": ["camera.front_door", "camera.driveway"],
            "hidden": ["camera.internal_debug"],
            "names": {"camera.front_door": "Front Porch"},
            "aspect_ratio": "16:9",
            "display_mode": "live",
            "refresh_seconds": 15,
            "motion_minutes": 10,
            "doorbell_front": True,
            "doorbell_sensor": "binary_sensor.doorbell_ring",
            "doorbell_camera": "camera.front_door",
        },
        "views": [
            {
                "path": "home",
                "title": "Maple House",
                "cards": [
                    {
                        "type": "custom:button-card",
                        "template": "hemma_room",
                        "name": "Maple House",
                        "variables": {
                            "hero_title": "greeting",
                            "hero_line": "both",
                            "conditions": True,
                            "date_style": "short",
                            "use_12h": True,
                            "weather_entity": "weather.home",
                            "weather_temp_sensor": "sensor.outdoor_temp",
                            "show_temp_unit": False,
                            "show_climate": False,  # Explicit False MUST survive!
                            "show_lights": True,
                            "show_energy": True,
                            "badge_order": ["energy", "lights", "security", "climate", "people", "media", "covers"],
                            "temp_unit": "F",
                            "light_entity_1": "light.living_1",
                            "light_entity_2": "light.living_2",
                            "light_entity_3": "light.living_3",
                            "light_entity_4": "light.living_4",
                            "light_entity_5": "light.living_5",
                            "security_locks": ["lock.front_door", "lock.back_door"],
                            "security_entity_1": "binary_sensor.front_contact",
                            "security_label_1": "Front Door",
                            "energy_power_entity": "sensor.home_power",
                            "energy_usage_today": "sensor.home_kwh_today",
                            "energy_cost_today": "sensor.home_cost_today",
                            "hemma_style": "minimal",
                            "theme_mode": "dark",
                            "hemma_hv_backdrop": "gradient",
                            "hemma_hv_backdrop_phone": "color",
                            "hemma_hv_palette": "pal:sunset",
                            "hemma_hv_text_phone": "white",
                            "accent_color": "teal",
                            "performance": "reduced",
                            "scenes": ["scene.movie_night", "scene.morning"],
                            "hemma_screensaver_style": "clock",
                            "hemma_screensaver_timeout": 12,
                            "phone_section_order": ["cameras", "favorites", "room_living_room"],
                        },
                    }
                ],
            },
            {
                "path": "living_room",
                "title": "Living Room",
                "icon": "mdi:sofa",
                "cards": [
                    {
                        "type": "custom:button-card",
                        "template": "hemma_room",
                        "name": "Living Room",
                        "variables": {
                            "room_icon": "mdi:sofa",
                            "image": "living-day",
                            "image_night": "living-night",
                            "motion_entity": "binary_sensor.living_motion",
                            "smart_sort": False,
                            "temp_sensor_1": "sensor.living_temp",
                            "media_player_1": "media_player.living_tv",
                        },
                    },
                    {
                        "type": "custom:button-card",
                        "template": ["hemma_light"],
                        "entity": "light.living_ceiling",
                        "name": "Ceiling",
                        "variables": {"size": "large", "enabled": True, "show_when": "always"},
                    },
                    {
                        "type": "custom:button-card",
                        "template": ["hemma_cover"],
                        "entity": "cover.living_blinds",
                        "name": "Blinds",
                        "variables": {"size": "small", "enabled": False, "show_when": "available"},
                    },
                ],
            },
        ],
    }

    mobile_hemma = {
        "hemma_ui_managed": True,
        "views": [
            {
                "path": "mobile",
                "cards": [
                    {
                        "type": "custom:button-card",
                        "template": "hemma_mobile_bg",
                        "variables": {"hemma_screensaver_phone": "clock"},
                    },
                    {
                        "type": "custom:hemma-smart-row",
                        "cards": [
                            {"type": "custom:button-card", "template": "hemma_mobile_header", "name": "Favorites"},
                            {
                                "type": "custom:hemma-smart-row",
                                "cards": [
                                    {"type": "custom:button-card", "template": "hemma_light", "entity": "light.porch", "name": "Porch"}
                                ],
                            },
                            {
                                "type": "custom:button-card",
                                "template": "hemma_mobile_header",
                                "name": "Garage",
                                "variables": {"room_key": "room_garage"},
                            },
                            {
                                "type": "custom:hemma-smart-row",
                                "cards": [
                                    {"type": "custom:button-card", "template": "hemma_garage", "entity": "cover.garage_door", "name": "Garage Door"}
                                ],
                            },
                        ],
                    },
                ],
            }
        ],
    }

    # Unrelated user dashboards (MUST NOT BE TOUCHED)
    user_custom_storage = {
        "title": "My Workshop",
        "views": [
            {
                "path": "default_view",
                "title": "Workshop",
                "cards": [{"type": "entities", "entities": ["switch.soldering_iron"]}],
            }
        ],
    }
    user_yaml_dashboard = {
        "title": "YAML Admin",
        "hemma_ui_managed": True,  # Even if flagged, YAML mode MUST NEVER be deleted!
        "views": [{"path": "home", "cards": []}],
    }

    dashboards = {
        "hemma-desktop": FakeLovelaceDashboard("hemma-desktop", "storage", desktop_hemma),
        "hemma-mobile": FakeLovelaceDashboard("hemma-mobile", "storage", mobile_hemma),
        "my-workshop": FakeLovelaceDashboard("my-workshop", "storage", user_custom_storage),
        "yaml-board": FakeLovelaceDashboard("yaml-board", "yaml", user_yaml_dashboard),
    }

    # Resources: 6 obsolete Hemma scripts + 1 shared native script + 2 unrelated user HACS cards
    resource_items = [
        {"id": f"obs_{i}", "url": f"/hemma_scripts/{name}?v=123"}
        for i, name in enumerate(sorted(LEGACY_OBSOLETE_SCRIPTS))
    ] + [
        {"id": "keep_core", "url": "/hemma_scripts/hemma-core.js?v=123"},
        {"id": "user_card_1", "url": "/hacsfiles/mini-graph-card/mini-graph-card-bundle.js"},
        {"id": "user_card_2", "url": "/local/my-custom-card.js"},
    ]
    resources = FakeLovelaceResources(resource_items)
    hass.data["lovelace"] = FakeLovelaceData(dashboards=dashboards, resources=resources)

    return {
        "dashboards": dashboards,
        "resources": resources,
        "native_store": {
            "layout": {
                "favorites": [
                    {"entity": "switch.espresso", "name": "Espresso", "size": "small"}
                ],
                "rooms": [],
            }
        },
        "home_store": {
            "status_badges": [
                {
                    "id": "isp_speed",
                    "entity": "sensor.isp_download",
                    "name": "Internet",
                    "rooms": ["home"],
                    "states": {"0": {"label": "Offline", "color": "red", "show": True}},
                }
            ],
            "entities": {"cover.garage_door": {"tap": "confirm"}},
            "ai_entity": "ai_task.garden_ai",
        },
        "native_history": {
            "items": [
                {
                    "id": "h1",
                    "at": 1700000000,
                    "dash": "hemma-desktop",
                    "name": "Before upgrade",
                    "pinned": True,
                    "user": "admin",
                    "snap": desktop_hemma,
                }
            ]
        },
    }


def test_is_hemma_managed_dashboard_predicate() -> None:
    """Strictly identifies only Hemma-managed dashboards and rejects user dashboards."""
    assert is_hemma_managed_dashboard({"hemma_ui_managed": True}) is True
    assert is_hemma_managed_dashboard({"hemma_template_fingerprint": {"k": "v"}}) is True
    assert is_hemma_managed_dashboard({"views": [{"cards": [{"template": "hemma_room"}]}]}) is True
    assert is_hemma_managed_dashboard({"views": [{"cards": [{"template": ["hemma_mobile_bg"]}]}]}) is True
    assert is_hemma_managed_dashboard({"views": [{"cards": [{"type": "entities", "entities": ["light.a"]}]}]}) is False
    assert is_hemma_managed_dashboard({}) is False
    assert is_hemma_managed_dashboard(None) is False


@pytest.mark.asyncio
async def test_full_lossless_migration_backup_and_selective_cleanup(tmp_path: Path) -> None:
    """End-to-end migration converts every legacy setting, writes atomic backup, and cleans ONLY Hemma legacy data."""
    hass = FakeHass(str(tmp_path))
    env = _build_realistic_legacy_environment(hass)

    # Seed legacy `.storage/` files + an unrelated user helper file
    await DiskBackedStore(hass, 1, "hemma.native").async_save(env["native_store"])
    await DiskBackedStore(hass, 1, "hemma.home").async_save(env["home_store"])
    await DiskBackedStore(hass, 1, "hemma.native_history").async_save(env["native_history"])
    unrelated_helper_path = tmp_path / ".storage" / "input_boolean"
    unrelated_helper_path.parent.mkdir(parents=True, exist_ok=True)
    unrelated_helper_path.write_text(json.dumps({"data": {"items": [{"id": "user_vacation_mode"}]}}), encoding="utf-8")

    store = HemmaConfigStore(hass)
    await store.async_load()
    ledger = await async_run_migration(hass, store)

    assert ledger["status"] == "cleaned"
    assert ledger["last_error"] == ""

    # 1. Atomic pre-migration backup exists and contains all legacy data
    backup_path = ledger["backup_path"]
    assert backup_path and os.path.isfile(backup_path)
    backup_data = json.loads(Path(backup_path).read_text(encoding="utf-8"))
    assert backup_data["backup_version"] == SCHEMA_VERSION
    assert backup_data["legacy_bundle"]["home_store"]["ai_entity"] == "ai_task.garden_ai"
    assert len(backup_data["legacy_bundle"]["desktop_dashboards"]) == 1
    assert len(backup_data["legacy_bundle"]["mobile_dashboards"]) == 1

    # 2. Lossless conversion of EVERY legacy setting into validated v3 config
    cfg = store.snapshot()
    assert validate_config(cfg) == []
    assert cfg["version"] == SCHEMA_VERSION
    assert cfg["global"]["title"] == "Maple House"
    assert cfg["global"]["use_12h"] is True
    assert cfg["global"]["show_temp_unit"] is False
    assert cfg["global"]["weather_entity"] == "weather.home"
    assert cfg["global"]["weather_temp_sensor"] == "sensor.outdoor_temp"
    assert cfg["global"]["ai_entity"] == "ai_task.garden_ai"
    assert cfg["global"]["screensaver"]["enabled"] is True
    assert cfg["global"]["screensaver"]["timeout_minutes"] == 12
    assert cfg["global"]["phone_screensaver"]["enabled"] is True
    assert cfg["global"]["scenes"]["include"] == ["scene.movie_night", "scene.morning"]

    # Appearance
    assert cfg["appearance"]["style"] == "minimal"
    assert cfg["appearance"]["theme_mode"] == "dark"
    assert cfg["appearance"]["backdrop"] == "palette"
    assert cfg["appearance"]["backdrop_phone"] == "color"
    assert cfg["appearance"]["background_palette"] == "sunset"
    assert cfg["appearance"]["text_color_minimal_phone"] == "light"
    assert cfg["appearance"]["accent_color"] == "teal"
    assert cfg["appearance"]["performance"] == "reduced"

    # Badges (including explicit False, >3 lights, security_locks, energy_*, custom badges)
    assert cfg["badges"]["builtin"]["climate"]["enabled"] is False
    assert cfg["badges"]["builtin"]["climate"]["temp_unit"] == "F"
    assert len(cfg["badges"]["builtin"]["lights"]["entities"]) == 5
    assert cfg["badges"]["builtin"]["security"]["locks"] == ["lock.front_door", "lock.back_door"]
    assert cfg["badges"]["builtin"]["security"]["labels"]["binary_sensor.front_contact"] == "Front Door"
    assert cfg["badges"]["builtin"]["energy"]["power_entity"] == "sensor.home_power"
    assert cfg["badges"]["builtin"]["energy"]["usage_today"] == "sensor.home_kwh_today"
    assert cfg["badges"]["builtin"]["energy"]["cost_today"] == "sensor.home_cost_today"
    assert cfg["badges"]["order"][:3] == ["energy", "lights", "security"]
    assert len(cfg["badges"]["custom"]) == 1
    assert cfg["badges"]["custom"][0]["id"] == "isp_speed"
    assert cfg["entities"]["cover.garage_door"]["tap"] == "confirm"

    # Cameras
    assert cfg["cameras"]["enabled"] is True
    assert cfg["cameras"]["entities"] == ["camera.front_door", "camera.driveway"]
    assert cfg["cameras"]["hidden"] == ["camera.internal_debug"]
    assert cfg["cameras"]["names"]["camera.front_door"] == "Front Porch"
    assert cfg["cameras"]["display_mode"] == "live"
    assert cfg["cameras"]["doorbell_sensor"] == "binary_sensor.doorbell_ring"

    # Rooms & tiles (large/small/enabled/show_when + mobile-only Garage room + Favorites)
    rooms_by_id = {r["id"]: r for r in cfg["rooms"]}
    assert "living_room" in rooms_by_id
    assert "garage" in rooms_by_id
    lr = rooms_by_id["living_room"]
    assert lr["smart_sort"] is False
    assert lr["image"] == "living-day"
    assert lr["image_night"] == "living-night"
    assert lr["motion_entity"] == "binary_sensor.living_motion"
    assert lr["badges"]["builtin"]["media"]["players"] == ["media_player.living_tv"]
    lr_cards = {c["entity"]: c for c in lr["sections"][0]["cards"]}
    assert lr_cards["light.living_ceiling"]["layout"]["desktop"]["col_span"] == 4
    assert lr_cards["light.living_ceiling"]["layout"]["desktop"]["row_span"] == 2
    assert lr_cards["cover.living_blinds"]["enabled"] is False
    assert lr_cards["cover.living_blinds"]["show_when"] == "available"
    assert lr_cards["cover.living_blinds"]["type"] == "cover"

    # Home section ordering from phone_section_order
    home_secs = cfg["views"]["home"]["sections"]
    assert home_secs[0]["type"] == "cameras"
    assert home_secs[1]["type"] == "favorites"
    fav_entities = {c["entity"] for c in home_secs[1]["cards"]}
    assert {"light.porch", "switch.espresso"}.issubset(fav_entities)

    # Legacy history migrated
    hist = await store.async_list_history()
    assert any(h["name"] == "Before upgrade" and h["pinned"] is True for h in hist)

    # 3. Selective cleanup: ONLY Hemma storage dashboards & 6 obsolete scripts removed
    assert env["dashboards"]["hemma-desktop"].deleted is True
    assert env["dashboards"]["hemma-mobile"].deleted is True
    assert env["dashboards"]["my-workshop"].deleted is False
    assert env["dashboards"]["yaml-board"].deleted is False
    assert sorted(ledger["legacy_dashboards_removed"]) == ["hemma-desktop", "hemma-mobile"]

    remaining_urls = {i["url"] for i in env["resources"].async_items()}
    assert "/hemma_scripts/hemma-core.js?v=123" in remaining_urls
    assert "/hacsfiles/mini-graph-card/mini-graph-card-bundle.js" in remaining_urls
    assert "/local/my-custom-card.js" in remaining_urls
    assert len(remaining_urls) == 3
    assert len(ledger["legacy_resources_removed"]) == 6

    # Unrelated helpers file untouched
    assert json.loads(unrelated_helper_path.read_text(encoding="utf-8"))["data"]["items"][0]["id"] == "user_vacation_mode"


@pytest.mark.asyncio
async def test_migration_crash_recovery_and_idempotency(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Tests: (a) crash after backup before v3 write, (b) crash after v3 save before cleanup, (c) idempotent re-run."""
    # (a) Crash after backup BEFORE v3 save -> retries cleanly and succeeds
    hass_a = FakeHass(str(tmp_path / "case_a"))
    env_a = _build_realistic_legacy_environment(hass_a)
    await DiskBackedStore(hass_a, 1, "hemma.home").async_save(env_a["home_store"])
    store_a = HemmaConfigStore(hass_a)
    await store_a.async_load()

    orig_save = store_a.async_save
    call_count = {"n": 0}

    async def _fail_once(*args: Any, **kwargs: Any) -> Any:
        call_count["n"] += 1
        if call_count["n"] == 1:
            raise OSError("Simulated disk crash during v3 write")
        return await orig_save(*args, **kwargs)

    monkeypatch.setattr(store_a, "async_save", _fail_once)
    failed_ledger = await async_run_migration(hass_a, store_a)
    assert failed_ledger["status"] == "failed"
    assert "Simulated disk crash" in failed_ledger["last_error"]
    assert os.path.isfile(failed_ledger["backup_path"])
    # Because v3 failed to save, legacy dashboards MUST NOT have been deleted!
    assert env_a["dashboards"]["hemma-desktop"].deleted is False

    # Retry succeeds using existing backup and cleans up properly
    ok_ledger = await async_run_migration(hass_a, store_a)
    assert ok_ledger["status"] == "cleaned"
    assert ok_ledger["backup_path"] == failed_ledger["backup_path"]
    assert env_a["dashboards"]["hemma-desktop"].deleted is True
    assert store_a.snapshot()["global"]["ai_entity"] == "ai_task.garden_ai"

    # (b) Crash after v3 save BEFORE cleanup (ledger status == "migrated") -> resumes cleanup without losing config
    hass_b = FakeHass(str(tmp_path / "case_b"))
    env_b = _build_realistic_legacy_environment(hass_b)
    store_b = HemmaConfigStore(hass_b)
    await store_b.async_load()
    v3_saved = convert_legacy_to_v3({"home_store": env_b["home_store"]})
    v3_saved["global"]["title"] = "Custom Post-Migration Edit"
    await store_b.async_save(v3_saved, note="Migrated")
    await DiskBackedStore(hass_b, 1, MIGRATION_STORE_KEY).async_save(
        {
            "status": "migrated",
            "version": SCHEMA_VERSION,
            "backup_path": "/tmp/fake-backup.json",
            "migrated_at": "2026-01-01T00:00:00Z",
            "legacy_dashboards_removed": [],
            "legacy_resources_removed": [],
            "last_error": "",
        }
    )

    resumed = await async_run_migration(hass_b, store_b)
    assert resumed["status"] == "cleaned"
    assert env_b["dashboards"]["hemma-desktop"].deleted is True
    assert env_b["dashboards"]["my-workshop"].deleted is False
    # v3 config was NOT overwritten
    assert store_b.snapshot()["global"]["title"] == "Custom Post-Migration Edit"

    # (c) Idempotent re-run does nothing destructive and preserves revision
    rev_before = store_b.revision
    rerun = await async_run_migration(hass_b, store_b)
    assert rerun["status"] == "cleaned"
    assert store_b.revision == rev_before
    assert store_b.snapshot()["global"]["title"] == "Custom Post-Migration Edit"
