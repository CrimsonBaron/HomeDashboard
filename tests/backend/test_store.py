"""Backend regression tests for `custom_components.hemma.store`."""

from __future__ import annotations

import copy
import json
import os
from pathlib import Path

import pytest

from custom_components.hemma.store import (
    HISTORY_KEEP,
    SCHEMA_VERSION,
    ConfigConflictError,
    ConfigValidationError,
    HemmaConfigStore,
    apply_defaults,
    apply_patch,
    default_card,
    default_config,
    default_section,
    validate_config,
)
from tests.backend.conftest import FakeHass


@pytest.mark.asyncio
async def test_save_load_and_simulated_ha_restart(tmp_path: Path) -> None:
    """Config saved to disk reloads losslessly in a brand-new HemmaConfigStore (HA restart)."""
    hass1 = FakeHass(str(tmp_path))
    store1 = HemmaConfigStore(hass1)
    await store1.async_load()
    assert store1.has_persisted_v3 is False

    cfg = default_config()
    cfg["global"]["title"] = "Nordic Loft"
    cfg["appearance"]["accent_color"] = "#FF375F"
    cfg["appearance"]["border_radius"] = 24
    cfg["badges"]["builtin"]["climate"]["enabled"] = False
    cfg["badges"]["custom"].append(
        {
            "id": "net_down",
            "entity": "sensor.wan_download",
            "name": "Download",
            "unit": "Mbps",
            "precision": 1,
            "visibility": "when_above",
            "visibility_value": "0",
            "tap_action": {"action": "more-info"},
            "rooms": ["home"],
        }
    )

    saved, rev, merged = await store1.async_save(cfg, note="Initial save", user_id="admin")
    assert rev == 1
    assert merged is False
    assert store1.has_persisted_v3 is True
    assert os.path.isfile(tmp_path / ".storage" / "hemma.config")
    assert await store1.async_verify_persisted() is True

    # Simulate complete HA restart with fresh hass + fresh store instance
    hass2 = FakeHass(str(tmp_path))
    store2 = HemmaConfigStore(hass2)
    loaded = await store2.async_load()
    assert store2.has_persisted_v3 is True
    assert store2.revision == 1
    assert loaded["global"]["title"] == "Nordic Loft"
    assert loaded["appearance"]["accent_color"] == "#FF375F"
    assert loaded["appearance"]["border_radius"] == 24
    assert loaded["badges"]["builtin"]["climate"]["enabled"] is False
    assert len(loaded["badges"]["custom"]) == 1
    assert loaded["badges"]["custom"][0]["id"] == "net_down"


def test_apply_defaults_preserves_explicit_falsy_values() -> None:
    """apply_defaults MUST NEVER overwrite explicit False, 0, '', or []."""
    partial = {
        "version": SCHEMA_VERSION,
        "global": {
            "conditions": False,
            "show_assist": False,
            "show_notifications": False,
            "idle_home_minutes": 0,
            "title": "",
        },
        "appearance": {
            "card_opacity": 0,
            "border_radius": 0,
            "accent_match_artwork": False,
            "background_image": "",
        },
        "badges": {
            "order": [],
            "builtin": {
                "climate": {"enabled": False, "temp_sensors": []},
                "lights": {"enabled": False},
            },
        },
        "views": {
            "home": {
                "id": "home",
                "title": "",
                "sections": [
                    {
                        "id": "sec_1",
                        "type": "custom",
                        "title": "",
                        "show_heading": False,
                        "visible": False,
                        "cards": [
                            {
                                "id": "c1",
                                "type": "tile",
                                "entity": "light.kitchen",
                                "enabled": False,
                                "name": "",
                            }
                        ],
                    }
                ],
            }
        },
    }

    out = apply_defaults(partial)
    assert out["global"]["conditions"] is False
    assert out["global"]["show_assist"] is False
    assert out["global"]["show_notifications"] is False
    assert out["global"]["idle_home_minutes"] == 0
    assert out["global"]["title"] == ""
    assert out["appearance"]["card_opacity"] == 0
    assert out["appearance"]["border_radius"] == 0
    assert out["appearance"]["accent_match_artwork"] is False
    assert out["appearance"]["background_image"] == ""
    assert out["badges"]["order"] == []
    assert out["badges"]["builtin"]["climate"]["enabled"] is False
    assert out["badges"]["builtin"]["climate"]["temp_sensors"] == []
    assert out["badges"]["builtin"]["lights"]["enabled"] is False
    sec = out["views"]["home"]["sections"][0]
    assert sec["show_heading"] is False
    assert sec["visible"] is False
    assert sec["title"] == ""
    assert sec["cards"][0]["enabled"] is False
    assert sec["cards"][0]["name"] == ""
    # Missing keys were populated
    assert out["grid"]["breakpoints"]["desktop"]["columns"] == 12
    assert out["badges"]["builtin"]["people"]["enabled"] is True


def test_validate_config_accepts_valid_and_rejects_invalid() -> None:
    """Strict schema validation catches bad spans, opacity, radius, font_scale, dup IDs, and badge errors."""
    valid = default_config()
    sec = default_section("sec_garage", "custom", "Entrance & Garage")
    sec["cards"].append(
        default_card(
            "card_garage",
            "cover.garage_door",
            "cover",
            col_span_mobile=4,
            row_span_mobile=2,
            col_span_desktop=4,
            row_span_desktop=2,
            options={"variant": "full-width", "confirm_open": True},
        )
    )
    valid["views"]["home"]["sections"].append(sec)
    valid["badges"]["custom"].append(
        {
            "id": "wan_speed",
            "entity": "sensor.wan_download",
            "precision": 2,
            "visibility": "when_above",
            "tap_action": {"action": "more-info"},
        }
    )
    assert validate_config(valid) == []

    # Invalid col_span / row_span
    bad_span = copy.deepcopy(valid)
    bad_span["views"]["home"]["sections"][-1]["cards"][0]["layout"]["desktop"]["col_span"] = 0
    bad_span["views"]["home"]["sections"][-1]["cards"][0]["layout"]["mobile"]["row_span"] = 99
    errs = validate_config(bad_span)
    assert any("col_span" in e for e in errs)
    assert any("row_span" in e for e in errs)

    # Invalid appearance bounds
    bad_app = copy.deepcopy(valid)
    bad_app["appearance"]["card_opacity"] = 1.5
    bad_app["appearance"]["border_radius"] = -4
    bad_app["appearance"]["font_scale"] = 3.2
    errs = validate_config(bad_app)
    assert any("card_opacity" in e for e in errs)
    assert any("border_radius" in e for e in errs)
    assert any("font_scale" in e for e in errs)

    # Duplicate section ID & duplicate card ID
    bad_dups = copy.deepcopy(valid)
    bad_dups["views"]["home"]["sections"].append(default_section("sec_garage", "custom", "Dup"))
    bad_dups["views"]["home"]["sections"][-2]["cards"].append(default_card("card_garage", "light.a"))
    errs = validate_config(bad_dups)
    assert any("sec_garage" in e and "duplicated" in e for e in errs)
    assert any("card_garage" in e and "duplicated" in e for e in errs)

    # Invalid badge precision, entity, visibility, tap_action
    bad_badge = copy.deepcopy(valid)
    bad_badge["badges"]["custom"] = [
        {
            "id": "bad 1!",
            "entity": "not_an_entity",
            "precision": 9,
            "visibility": "nonsense_mode",
            "tap_action": "hack_everything",
        }
    ]
    errs = validate_config(bad_badge)
    assert any(".id" in e for e in errs)
    assert any(".entity" in e for e in errs)
    assert any(".precision" in e for e in errs)
    assert any(".visibility" in e for e in errs)
    assert any(".tap_action" in e for e in errs)


@pytest.mark.asyncio
async def test_history_lifecycle_pinning_pruning_and_restore(fake_hass: FakeHass) -> None:
    """History supports list/get/pin/rename/delete/restore and prunes unpinned beyond HISTORY_KEEP."""
    store = HemmaConfigStore(fake_hass)
    await store.async_load()

    cfg = default_config()
    cfg["global"]["title"] = "Rev 1"
    await store.async_save(cfg, note="Initial")

    # Save revision 2 -> rev 1 recorded in history
    cfg2 = store.snapshot()
    cfg2["global"]["title"] = "Rev 2"
    await store.async_save(cfg2, note="Second")

    items = await store.async_list_history()
    assert len(items) == 1
    first_id = items[0]["id"]
    assert items[0]["revision"] == 1

    # Pin and rename first snapshot
    brief, found = await store.async_update_history(first_id, name="Baseline", pinned=True)
    assert found is True
    assert brief is not None
    assert brief["name"] == "Baseline"
    assert brief["pinned"] is True

    full = await store.async_get_history(first_id)
    assert full is not None
    assert full["config"]["global"]["title"] == "Rev 1"

    # Push HISTORY_KEEP + 8 more unpinned revisions; pinned snapshot MUST survive pruning
    for i in range(3, HISTORY_KEEP + 11):
        nxt = store.snapshot()
        nxt["global"]["title"] = f"Rev {i}"
        await store.async_save(nxt, note=f"Edit {i}")

    items_after = await store.async_list_history()
    unpinned_count = sum(1 for it in items_after if not it["pinned"])
    pinned_ids = {it["id"] for it in items_after if it["pinned"]}
    assert unpinned_count == HISTORY_KEEP
    assert first_id in pinned_ids

    # Restore pinned Baseline -> title returns to "Rev 1", revision bumps monotonically
    prev_rev = store.revision
    restored, new_rev = await store.async_restore_history(first_id, user_id="admin")
    assert new_rev == prev_rev + 1
    assert restored["global"]["title"] == "Rev 1"

    # Delete a history entry
    _none, deleted = await store.async_update_history(first_id, delete=True)
    assert deleted is True
    assert await store.async_get_history(first_id) is None


@pytest.mark.asyncio
async def test_export_and_import_v3_and_legacy(fake_hass: FakeHass) -> None:
    """Export produces valid v3 envelope; import handles both v3 bundles and legacy bundles."""
    store = HemmaConfigStore(fake_hass)
    await store.async_load()

    cfg = default_config()
    cfg["global"]["title"] = "Exported Home"
    cfg["appearance"]["accent_color"] = "teal"
    await store.async_save(cfg, note="Setup")

    exported = await store.async_export()
    assert exported["hemma_export"] == SCHEMA_VERSION
    assert exported["config"]["global"]["title"] == "Exported Home"

    # Mutate current config, then re-import v3 bundle
    await store.async_patch({"global": {"title": "Changed"}})
    assert store.snapshot()["global"]["title"] == "Changed"

    imported, rev = await store.async_import(exported, note="Restore export")
    assert imported["global"]["title"] == "Exported Home"
    assert imported["appearance"]["accent_color"] == "teal"
    assert rev >= 3

    # Import legacy bundle directly
    legacy_bundle = {
        "home_store": {
            "status_badges": [
                {"id": "washer", "entity": "sensor.washer_state", "name": "Washer", "rooms": ["home"]}
            ],
            "entities": {"lock.front_door": {"tap": "confirm"}},
            "ai_entity": "ai_task.plant_expert",
        },
        "desktop_dashboards": [
            {
                "hemma_ui_managed": True,
                "views": [
                    {
                        "path": "home",
                        "title": "Legacy Villa",
                        "cards": [
                            {
                                "type": "custom:button-card",
                                "template": "hemma_room",
                                "name": "Legacy Villa",
                                "variables": {
                                    "show_climate": False,
                                    "hemma_style": "minimal",
                                },
                            }
                        ],
                    }
                ],
            }
        ],
    }
    migrated_cfg, _ = await store.async_import(legacy_bundle, note="Legacy import")
    assert migrated_cfg["global"]["title"] == "Legacy Villa"
    assert migrated_cfg["global"]["ai_entity"] == "ai_task.plant_expert"
    assert migrated_cfg["appearance"]["style"] == "minimal"
    assert migrated_cfg["badges"]["builtin"]["climate"]["enabled"] is False
    assert migrated_cfg["badges"]["custom"][0]["id"] == "washer"
    assert migrated_cfg["entities"]["lock.front_door"]["tap"] == "confirm"


@pytest.mark.asyncio
async def test_concurrent_edits_disjoint_merge_and_conflict_rejection(fake_hass: FakeHass) -> None:
    """Disjoint concurrent edits 3-way merge cleanly; overlapping same-path edits raise ConfigConflictError."""
    store = HemmaConfigStore(fake_hass)
    await store.async_load()

    base = default_config()
    base["appearance"]["accent_color"] = "blue"
    base["badges"]["builtin"]["climate"]["enabled"] = True
    await store.async_save(base, note="v1")
    rev1 = store.revision
    snap1 = store.snapshot()

    # Client A edits appearance.accent_color -> saves rev 2
    client_a = copy.deepcopy(snap1)
    client_a["appearance"]["accent_color"] = "purple"
    _, rev2, merged_a = await store.async_save(
        client_a, base_revision=rev1, changed_paths=["appearance.accent_color"]
    )
    assert rev2 == rev1 + 1
    assert merged_a is False

    # Client B (based on stale rev 1) edits badges.builtin.climate.enabled -> disjoint! 3-way merges cleanly!
    client_b = copy.deepcopy(snap1)
    client_b["badges"]["builtin"]["climate"]["enabled"] = False
    merged_cfg, rev3, merged_b = await store.async_save(
        client_b, base_revision=rev1, changed_paths=["badges.builtin.climate.enabled"]
    )
    assert rev3 == rev2 + 1
    assert merged_b is True
    assert merged_cfg["appearance"]["accent_color"] == "purple"
    assert merged_cfg["badges"]["builtin"]["climate"]["enabled"] is False

    # Client C (based on stale rev 1) edits appearance.accent_color to "red" -> CONFLICT!
    client_c = copy.deepcopy(snap1)
    client_c["appearance"]["accent_color"] = "red"
    with pytest.raises(ConfigConflictError) as exc_info:
        await store.async_save(
            client_c, base_revision=rev1, changed_paths=["appearance.accent_color"]
        )
    assert exc_info.value.current_revision == rev3
    assert "appearance.accent_color" in exc_info.value.conflicting_paths
    # Authoritative config was NOT silently overwritten
    assert store.snapshot()["appearance"]["accent_color"] == "purple"


@pytest.mark.asyncio
async def test_user_preferences_do_not_clobber_global_or_cause_conflicts(fake_hass: FakeHass) -> None:
    """set_user_pref persists per-user prefs without clobbering global config or causing admin save conflicts."""
    store = HemmaConfigStore(fake_hass)
    await store.async_load()
    await store.async_save(default_config(), note="Init")
    rev1 = store.revision
    admin_draft = store.snapshot()

    # Non-admin user collapses a section & sets theme override
    prefs = await store.async_set_user_pref("user_alice", {"theme_override": "dark", "collapsed_sections": {"sec_cameras": True}})
    assert prefs["theme_override"] == "dark"
    assert store.revision == rev1  # Global revision NOT bumped
    assert store.snapshot()["user_preferences"]["user_alice"]["collapsed_sections"]["sec_cameras"] is True

    # Admin saves global edit based on rev1 -> succeeds cleanly without false conflict
    admin_draft["global"]["title"] = "Updated Home"
    admin_draft["user_preferences"] = store.snapshot()["user_preferences"]
    saved, rev2, _ = await store.async_save(admin_draft, base_revision=rev1)
    assert rev2 == rev1 + 1
    assert saved["global"]["title"] == "Updated Home"
    assert saved["user_preferences"]["user_alice"]["theme_override"] == "dark"


@pytest.mark.asyncio
async def test_realtime_multi_client_subscriber_notifications(fake_hass: FakeHass) -> None:
    """All subscribed clients receive live callbacks on save, patch, restore, and import."""
    store = HemmaConfigStore(fake_hass)
    await store.async_load()

    events_a: list[tuple[int, str]] = []
    events_b: list[tuple[int, str]] = []
    unsub_a = store.subscribe(lambda cfg, rev: events_a.append((rev, cfg["global"]["title"])))
    unsub_b = store.subscribe(lambda cfg, rev: events_b.append((rev, cfg["global"]["title"])))

    cfg = default_config()
    cfg["global"]["title"] = "One"
    await store.async_save(cfg)
    await store.async_patch({"global": {"title": "Two"}})

    hist = await store.async_list_history()
    await store.async_restore_history(hist[0]["id"])

    exp = await store.async_export()
    exp["config"]["global"]["title"] = "Four"
    await store.async_import(exp)

    assert [t for _, t in events_a] == ["One", "Two", "One", "Four"]
    assert events_a == events_b

    # Unsubscribing stops delivery to A while B still receives updates
    unsub_a()
    await store.async_patch({"global": {"title": "Five"}})
    assert len(events_a) == 4
    assert events_b[-1][1] == "Five"
    unsub_b()
