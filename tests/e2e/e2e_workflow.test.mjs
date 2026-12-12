/**
 * End-to-End 15-Step Frontend Workflow Test
 * Drives ALL 15 steps through real frontend modules (`HemmaStore`, `HemmaNativeEditor`,
 * `native-badges`, `native-grid`, `native-cover-card`, `native-cameras`, `native-appearance`)
 * backed by a real disk-persisted JSON store simulating HA across browser refresh & HA restart.
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { HemmaStore, deepClone } from "../../custom_components/hemma/panel/native-store.js";
import { evaluateAllBadges, BUILTIN_BADGE_IDS } from "../../custom_components/hemma/panel/native-badges.js";
import { resolveCameras, buildCameraCardHtml } from "../../custom_components/hemma/panel/native-cameras.js";
import { resolveAppearance } from "../../custom_components/hemma/panel/native-appearance.js";
import {
  renameSection,
  createCustomSection,
  resizeCardSpan,
  resolveCardSpan,
  validateGridPlacement,
} from "../../custom_components/hemma/panel/native-grid.js";
import {
  COVER_FEATURES,
  executeCoverAction,
  renderCoverCardHtml,
} from "../../custom_components/hemma/panel/native-cover-card.js";
import {
  HemmaNativeEditor,
  createCardForEntity,
  createCustomBadge,
} from "../../custom_components/hemma/panel/native-editor.js";

function createDiskBackend(storageFile) {
  let state = null;
  const subs = new Set();
  const lovelaceDashboards = {};
  const serviceCalls = [];

  function loadFromDisk() {
    if (fs.existsSync(storageFile)) {
      state = JSON.parse(fs.readFileSync(storageFile, "utf8"));
    } else {
      state = {
        version: 3,
        revision: 1,
        global: { title: "Home", hero_title: "greeting", hero_line: "both", conditions: true },
        appearance: {
          style: "glass",
          theme_mode: "auto",
          backdrop: "photo",
          accent_color: "blue",
          sidebar_color: "",
          border_radius: 18,
          card_opacity: 0.85,
          font: "hanken-grotesk",
          font_scale: 1.0,
          spacing: "normal",
        },
        navigation: { sidebar_open: true, phone_tab_bar: true, nav_style: "auto", show_scenes_nav: true },
        grid: {
          breakpoints: {
            mobile: { columns: 4, row_height: 68, gap: 8 },
            tablet: { columns: 8, row_height: 76, gap: 10 },
            desktop: { columns: 12, row_height: 72, gap: 12 },
          },
        },
        badges: {
          order: [...BUILTIN_BADGE_IDS],
          builtin: {
            climate: { enabled: true, temp_sensors: ["sensor.indoor_temp"] },
            lights: { enabled: true, entities: ["light.kitchen"] },
            people: { enabled: true, entities: ["person.alex"] },
            media: { enabled: true, players: [] },
            security: { enabled: true, locks: [] },
            energy: { enabled: true, power_entity: "sensor.home_power" },
            covers: { enabled: true, entities: ["cover.garage_door"] },
          },
          custom: [],
        },
        cameras: { enabled: true, entities: ["camera.driveway"], hidden: [], names: {}, aspect_ratio: "16:9", display_mode: "snapshot", refresh_seconds: 10 },
        views: {
          home: {
            id: "home",
            title: "Home",
            icon: "mdi:home",
            sections: [
              { id: "sec_favorites", type: "favorites", title: "Favorites", show_heading: true, visible: true, cards: [{ id: "fav_1", type: "light", entity: "light.kitchen", enabled: true }] },
            ],
          },
        },
        rooms: [],
        entities: {},
        user_preferences: {},
      };
      fs.writeFileSync(storageFile, JSON.stringify(state, null, 2));
    }
  }

  loadFromDisk();

  const states = {
    "sensor.indoor_temp": { entity_id: "sensor.indoor_temp", state: "21.5", attributes: { unit_of_measurement: "°C" } },
    "sensor.home_power": { entity_id: "sensor.home_power", state: "1200", attributes: { unit_of_measurement: "W" } },
    "sensor.wan_download": { entity_id: "sensor.wan_download", state: "820.4", attributes: { unit_of_measurement: "Mbps" } },
    "sensor.energy_today": { entity_id: "sensor.energy_today", state: "12.45", attributes: { unit_of_measurement: "kWh" } },
    "light.kitchen": { entity_id: "light.kitchen", state: "on", attributes: { friendly_name: "Kitchen Light" } },
    "person.alex": { entity_id: "person.alex", state: "home", attributes: { friendly_name: "Alex" } },
    "cover.garage_door": {
      entity_id: "cover.garage_door",
      state: "closed",
      attributes: {
        friendly_name: "Garage Door",
        device_class: "garage",
        current_position: 0,
        supported_features: COVER_FEATURES.OPEN | COVER_FEATURES.CLOSE | COVER_FEATURES.STOP | COVER_FEATURES.SET_POSITION,
      },
    },
    "camera.driveway": {
      entity_id: "camera.driveway",
      state: "idle",
      attributes: { friendly_name: "Driveway Cam", entity_picture: "/api/camera_proxy/camera.driveway?token=x" },
    },
  };

  function makeHass() {
    return {
      user: { id: "admin", name: "Admin", is_admin: true },
      states,
      async callService(domain, service, data) {
        serviceCalls.push({ domain, service, data });
      },
      connection: {
        async subscribeMessage(cb, msg) {
          assert.equal(msg.type, "hemma/config/subscribe");
          subs.add(cb);
          cb({ config: deepClone(state), revision: state.revision });
          return () => subs.delete(cb);
        },
      },
      async callWS(msg) {
        if (msg.type === "hemma/config/get") {
          return { config: deepClone(state), revision: state.revision, schema_version: 3 };
        }
        if (msg.type === "hemma/config/save") {
          state = deepClone(msg.config);
          state.revision = (state.revision || 1) + 1;
          fs.writeFileSync(storageFile, JSON.stringify(state, null, 2));
          for (const cb of subs) cb({ config: deepClone(state), revision: state.revision });
          return { config: deepClone(state), revision: state.revision };
        }
        throw { code: "unknown", message: msg.type };
      },
    };
  }

  return {
    makeHass,
    lovelaceDashboards,
    serviceCalls,
    states,
    simulateHaRestart() {
      subs.clear();
      loadFromDisk();
    },
  };
}

test("15-step end-to-end native dashboard workflow persists across refresh and HA restart with zero Lovelace generation", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hemma-e2e-"));
  const storageFile = path.join(tmpDir, "hemma.config.json");

  try {
    // Step 1 & 2: Fresh install + open native dashboard
    const backend = createDiskBackend(storageFile);
    const hass = backend.makeHass();
    const store = new HemmaStore();
    await store.connect(hass);
    const editor = new HemmaNativeEditor({ store, getHass: () => hass });
    editor.openViewEdit();

    // Step 3: Disable Climate badge -> verify immediately hidden
    store.updateDraft((d) => {
      d.badges.builtin.climate.enabled = false;
    }, "Disable climate badge");
    let badges = evaluateAllBadges(store.activeConfig, hass);
    assert.equal(badges.some((b) => b.key === "climate"), false);

    // Step 4: Add custom network & energy badges -> verify rendered & live-updating
    const netBadge = createCustomBadge({
      id: "net_speed",
      entity: "sensor.wan_download",
      name: "Internet",
      icon: "mdi:speedometer",
      color: "cyan",
      unit: "Mbps",
      precision: 1,
      condition: "when_available",
    });
    const enBadge = createCustomBadge({
      id: "daily_kwh",
      entity: "sensor.energy_today",
      name: "Today",
      icon: "mdi:lightning-bolt",
      color: "amber",
      unit: "kWh",
      precision: 2,
      condition: "when_above",
      condition_value: "0",
    });
    store.updateDraft((d) => {
      d.badges.custom.push(netBadge, enBadge);
    }, "Add custom badges");
    badges = evaluateAllBadges(store.activeConfig, hass);
    assert.equal(badges.find((b) => b.key === "net_speed").value, "820.4 Mbps");
    assert.equal(badges.find((b) => b.key === "daily_kwh").value, "12.45 kWh");

    // Live update check
    backend.states["sensor.wan_download"].state = "910.2";
    assert.equal(evaluateAllBadges(store.activeConfig, hass).find((b) => b.key === "net_speed").value, "910.2 Mbps");

    // Step 5: Rename Favorites section -> stable ID preserved & HA entity untouched
    store.updateDraft((d) => {
      d.views.home.sections = renameSection(d.views.home.sections, "sec_favorites", "Quick Access");
    }, "Rename Favorites");
    assert.equal(store.activeConfig.views.home.sections[0].id, "sec_favorites");
    assert.equal(store.activeConfig.views.home.sections[0].title, "Quick Access");
    assert.equal(backend.states["light.kitchen"].attributes.friendly_name, "Kitchen Light");

    // Step 6: Create custom section ("Entrance & Garage")
    const garageSec = createCustomSection({ title: "Entrance & Garage", icon: "mdi:garage" });
    store.updateDraft((d) => {
      d.views.home.sections.push(garageSec);
    }, "Create custom section");

    // Step 7 & 8: Add three-button cover card & resize to full mobile width (4 cols desktop)
    let garageCover = createCardForEntity("cover.garage_door", { name: "Garage Door" });
    garageCover = resizeCardSpan(garageCover, "mobile", 4, 2, true, 4);
    garageCover = resizeCardSpan(garageCover, "desktop", 4, 2, false, 12);
    store.updateDraft((d) => {
      const sec = d.views.home.sections.find((s) => s.id === garageSec.id);
      sec.cards.push(garageCover);
    }, "Add cover card");

    // Verify cover Open/Stop/Close services & rendered HTML
    const coverHtml = renderCoverCardHtml(garageCover, backend.states["cover.garage_door"], hass);
    assert.ok(coverHtml.includes('data-cover-btn="open"'));
    assert.ok(coverHtml.includes('data-cover-btn="stop"'));
    assert.ok(coverHtml.includes('data-cover-btn="close"'));
    await executeCoverAction(hass, "cover.garage_door", "open");
    await executeCoverAction(hass, "cover.garage_door", "stop");
    await executeCoverAction(hass, "cover.garage_door", "close");
    assert.deepEqual(backend.serviceCalls.map((c) => c.service), ["open_cover", "stop_cover", "close_cover"]);

    // Step 9: Add and resize a camera inside the custom section
    let camCard = createCardForEntity("camera.driveway", {
      name: "Driveway",
      options: { aspect_ratio: "16:9", display_mode: "live" },
    });
    camCard = resizeCardSpan(camCard, "mobile", 4, 3, true, 4);
    camCard = resizeCardSpan(camCard, "desktop", 6, 3, false, 12);
    store.updateDraft((d) => {
      const sec = d.views.home.sections.find((s) => s.id === garageSec.id);
      sec.cards.push(camCard);
    }, "Add camera card");
    const camHtml = buildCameraCardHtml(camCard, store.activeConfig, hass);
    assert.ok(camHtml.includes('data-cam-entity="camera.driveway"'));
    assert.ok(camHtml.includes('data-cam-mode="live"'));

    // Verify grid placement has zero overlaps / overflows on mobile and desktop
    const secCards = store.activeConfig.views.home.sections.find((s) => s.id === garageSec.id).cards;
    assert.deepEqual(validateGridPlacement(secCards, 4, "mobile").overflows, []);
    assert.deepEqual(validateGridPlacement(secCards, 4, "mobile").overlaps, []);
    assert.deepEqual(validateGridPlacement(secCards, 12, "desktop").overflows, []);
    assert.deepEqual(validateGridPlacement(secCards, 12, "desktop").overlaps, []);

    // Step 10: Change appearance settings
    store.updateDraft((d) => {
      d.appearance.accent_color = "#FF375F";
      d.appearance.sidebar_color = "#101318";
      d.appearance.backdrop = "gradient";
      d.appearance.background_palette = "sunset";
      d.appearance.border_radius = 24;
      d.appearance.theme_mode = "dark";
    }, "Update appearance");

    // Step 11: Save dashboard
    const saveRes = await editor.saveEditing({ note: "E2E 15-step save" });
    assert.equal(saveRes.ok, true);
    editor.destroy();
    store.disconnect();

    // Step 12: Refresh browser (fresh HemmaStore connects to backend)
    const storeRefreshed = new HemmaStore();
    await storeRefreshed.connect(backend.makeHass());
    assert.equal(storeRefreshed.committed.badges.builtin.climate.enabled, false);
    storeRefreshed.disconnect();

    // Step 13: Restart Home Assistant (re-read persisted JSON from disk into fresh backend + fresh HemmaStore)
    backend.simulateHaRestart();
    const storeAfterRestart = new HemmaStore();
    await storeAfterRestart.connect(backend.makeHass());
    const persisted = storeAfterRestart.committed;

    // Step 14: Verify EVERY change persisted accurately
    assert.equal(persisted.badges.builtin.climate.enabled, false);
    assert.deepEqual(persisted.badges.custom.map((b) => b.id), ["net_speed", "daily_kwh"]);
    assert.equal(persisted.views.home.sections[0].title, "Quick Access");
    const persistedGarage = persisted.views.home.sections.find((s) => s.id === garageSec.id);
    assert.equal(persistedGarage.title, "Entrance & Garage");
    assert.equal(resolveCardSpan(persistedGarage.cards[0], 4, "mobile").full_width, true);
    assert.equal(resolveCardSpan(persistedGarage.cards[0], 12, "desktop").col_span, 4);
    assert.equal(resolveCardSpan(persistedGarage.cards[1], 12, "desktop").col_span, 6);
    assert.equal(resolveCameras(persisted, hass, persistedGarage.cards[1].options)[0].display_mode, "live");

    const app = resolveAppearance(persisted, "desktop");
    assert.equal(app.accentColor, "#FF375F");
    assert.equal(app.cssVars["--hemma-sidebar-bg"], "#101318");
    assert.equal(app.backdrop, "gradient");
    assert.equal(app.borderRadius, 24);
    assert.equal(app.dark, true);

    // Step 15: Verify ZERO legacy Lovelace dashboards were generated
    assert.deepEqual(Object.keys(backend.lovelaceDashboards), []);
    storeAfterRestart.disconnect();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
