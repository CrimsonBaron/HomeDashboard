import test from "node:test";
import assert from "node:assert/strict";

import {
  BUILTIN_BADGE_IDS,
  resolveBadgeOrder,
  evaluateBuiltinBadges,
  evaluateCustomBadges,
  evaluateAllBadges,
  formatCustomBadgeValue,
  checkBadgeCondition,
  renderBadgesHtml,
  updateBadgesDom,
  executeBadgeTapAction,
} from "../../custom_components/hemma/panel/native-badges.js";
import { createStubDom } from "./dom_stub.mjs";

function makeConfig(overrides = {}) {
  return {
    version: 3,
    badges: {
      order: [...BUILTIN_BADGE_IDS],
      builtin: {
        climate: {
          enabled: true,
          inline: false,
          temp_unit: "C",
          climate_entities: ["climate.living_room"],
          temp_sensors: ["sensor.indoor_temp"],
          humidity_sensor: "sensor.indoor_humidity",
          quality_sensor: "sensor.indoor_aqi",
        },
        lights: {
          enabled: true,
          group_entity: "",
          entities: [
            "light.l1",
            "light.l2",
            "light.l3",
            "light.l4",
            "light.l5",
          ],
        },
        people: {
          enabled: true,
          entities: ["person.alex", "person.sam"],
        },
        media: {
          enabled: true,
          players: ["media_player.living_tv", "media_player.kitchen_speaker"],
        },
        security: {
          enabled: true,
          locks: ["lock.front_door"],
          entities: ["binary_sensor.front_door_contact"],
          door_sensors: { "lock.front_door": "binary_sensor.side_gate" },
        },
        energy: {
          enabled: true,
          power_entity: "sensor.home_power",
          usage_today: "sensor.home_kwh",
          cost_today: "sensor.home_cost",
        },
        covers: {
          enabled: true,
          entities: ["cover.garage_door", "cover.living_blinds"],
        },
      },
      custom: [],
    },
    rooms: [
      {
        id: "bedroom",
        name: "Bedroom",
        badges: {
          builtin: {
            people: { enabled: false },
            media: { enabled: true, players: ["media_player.bedroom_speaker"] },
          },
        },
        now_playing: { players: ["media_player.bedroom_speaker"] },
        sections: [
          {
            id: "sec_bed",
            visible: true,
            cards: [
              { id: "c1", entity: "light.bedroom_lamp", enabled: true },
              { id: "c2", entity: "cover.bedroom_shade", enabled: true },
            ],
          },
        ],
      },
    ],
    ...overrides,
  };
}

function makeHass(extraStates = {}) {
  const calls = [];
  return {
    calls,
    config: { unit_system: { temperature: "°C" } },
    async callService(domain, service, data, target) {
      calls.push({ domain, service, data, target });
    },
    states: {
      "climate.living_room": {
        entity_id: "climate.living_room",
        state: "heat",
        attributes: { current_temperature: 21.5, hvac_action: "heating" },
      },
      "sensor.indoor_temp": {
        entity_id: "sensor.indoor_temp",
        state: "22.0",
        attributes: { unit_of_measurement: "°C", device_class: "temperature" },
      },
      "sensor.indoor_humidity": {
        entity_id: "sensor.indoor_humidity",
        state: "48",
        attributes: { unit_of_measurement: "%" },
      },
      "sensor.indoor_aqi": {
        entity_id: "sensor.indoor_aqi",
        state: "32",
        attributes: { unit_of_measurement: "AQI" },
      },
      "light.l1": { entity_id: "light.l1", state: "on", attributes: {} },
      "light.l2": { entity_id: "light.l2", state: "on", attributes: {} },
      "light.l3": { entity_id: "light.l3", state: "on", attributes: {} },
      "light.l4": { entity_id: "light.l4", state: "on", attributes: {} },
      "light.l5": { entity_id: "light.l5", state: "off", attributes: {} },
      "light.bedroom_lamp": { entity_id: "light.bedroom_lamp", state: "off", attributes: {} },
      "person.alex": { entity_id: "person.alex", state: "home", attributes: { friendly_name: "Alex Smith" } },
      "person.sam": { entity_id: "person.sam", state: "not_home", attributes: { friendly_name: "Sam Jones" } },
      "media_player.living_tv": {
        entity_id: "media_player.living_tv",
        state: "playing",
        attributes: { friendly_name: "Living TV", media_title: "Planet Earth" },
      },
      "media_player.kitchen_speaker": { entity_id: "media_player.kitchen_speaker", state: "idle", attributes: {} },
      "media_player.bedroom_speaker": { entity_id: "media_player.bedroom_speaker", state: "idle", attributes: {} },
      "lock.front_door": { entity_id: "lock.front_door", state: "unlocked", attributes: { friendly_name: "Front Door" } },
      "binary_sensor.front_door_contact": {
        entity_id: "binary_sensor.front_door_contact",
        state: "off",
        attributes: { device_class: "door", friendly_name: "Front Contact" },
      },
      "binary_sensor.side_gate": {
        entity_id: "binary_sensor.side_gate",
        state: "on",
        attributes: { device_class: "door", friendly_name: "Side Gate" },
      },
      "sensor.home_power": { entity_id: "sensor.home_power", state: "3400", attributes: { unit_of_measurement: "W" } },
      "sensor.home_kwh": { entity_id: "sensor.home_kwh", state: "14.2", attributes: { unit_of_measurement: "kWh" } },
      "sensor.home_cost": { entity_id: "sensor.home_cost", state: "4.15", attributes: { unit_of_measurement: "$" } },
      "cover.garage_door": { entity_id: "cover.garage_door", state: "open", attributes: {} },
      "cover.living_blinds": { entity_id: "cover.living_blinds", state: "closed", attributes: {} },
      "cover.bedroom_shade": { entity_id: "cover.bedroom_shade", state: "closed", attributes: {} },
      ...extraStates,
    },
  };
}

test("disabling Climate removes it immediately; enabling Energy displays it when configured", () => {
  const cfg = makeConfig();
  const hass = makeHass();

  // Disable Climate
  cfg.badges.builtin.climate.enabled = false;
  cfg.badges.builtin.energy.enabled = true;

  const badges = evaluateBuiltinBadges(cfg, hass);
  const keys = badges.map((b) => b.key);
  assert.equal(keys.includes("climate"), false);
  assert.equal(keys.includes("energy"), true);

  const energy = badges.find((b) => b.key === "energy");
  assert.equal(energy.value, "3.4 kW");
  assert.equal(energy.sub, "$4.15");
  assert.equal(energy.active, true);
});

test("all 7 built-in badges evaluate accurately (>3 lights, temp_unit, room media isolation, badge_order)", () => {
  const cfg = makeConfig();
  cfg.badges.order = ["energy", "security", "lights", "climate", "people", "media", "covers"];
  cfg.badges.builtin.climate.temp_unit = "F";
  const hass = makeHass();

  const order = resolveBadgeOrder(cfg);
  assert.deepEqual(order.slice(0, 3), ["energy", "security", "lights"]);

  const homeBadges = evaluateBuiltinBadges(cfg, hass);
  assert.deepEqual(homeBadges.map((b) => b.key), order);

  const climate = homeBadges.find((b) => b.key === "climate");
  assert.equal(climate.value, "71.6°F"); // 22°C -> 71.6°F
  assert.equal(climate.active, true);

  const lights = homeBadges.find((b) => b.key === "lights");
  assert.equal(lights.count, 4); // tracks >3 lights (5 configured, 4 on)
  assert.equal(lights.value, "4 On");

  const people = homeBadges.find((b) => b.key === "people");
  assert.equal(people.value, "Alex Home"); // single person home

  const media = homeBadges.find((b) => b.key === "media");
  assert.equal(media.count, 1);
  assert.equal(media.value, "1 Playing");
  assert.equal(media.sub, "Planet Earth");

  const security = homeBadges.find((b) => b.key === "security");
  assert.equal(security.alert, true);
  assert.equal(security.alertCount, 2); // unlocked lock + open side gate from door_sensors dict

  const covers = homeBadges.find((b) => b.key === "covers");
  assert.equal(covers.count, 1);
  assert.equal(covers.value, "1 Open");

  // Room view isolates media & lights from global home NP
  const roomBadges = evaluateBuiltinBadges(cfg, hass, "bedroom");
  const roomMedia = roomBadges.find((b) => b.key === "media");
  assert.equal(roomMedia.count, 0);
  assert.equal(roomMedia.value, "None Playing");
  assert.equal(roomBadges.some((b) => b.key === "people"), false); // disabled in bedroom
});

test("energy badge falls back to usage_today (kWh) when power & cost are absent", () => {
  const cfg = makeConfig();
  cfg.badges.builtin.energy = { enabled: true, power_entity: "", cost_today: "", usage_today: "sensor.home_kwh" };
  const hass = makeHass();
  const energy = evaluateBuiltinBadges(cfg, hass).find((b) => b.key === "energy");
  assert.equal(energy.value, "14.2 kWh");
});

test("custom status badges: numeric, text, binary, unavailable, conditional visibility, overrides, room scope, ordering", () => {
  const hass = makeHass({
    "sensor.wan_down": { entity_id: "sensor.wan_down", state: "942.345", attributes: { unit_of_measurement: "Mbps", friendly_name: "WAN Down" } },
    "sensor.solar_kwh": { entity_id: "sensor.solar_kwh", state: "18.67", attributes: { unit_of_measurement: "kWh" } },
    "sensor.grid_w": { entity_id: "sensor.grid_w", state: "850", attributes: { unit_of_measurement: "W" } },
    "sensor.phone_batt": { entity_id: "sensor.phone_batt", state: "15", attributes: { unit_of_measurement: "%" } },
    "sensor.washer": { entity_id: "sensor.washer", state: "spinning", attributes: { friendly_name: "Washer" } },
    "binary_sensor.leak": { entity_id: "binary_sensor.leak", state: "on", attributes: { device_class: "moisture" } },
    "sensor.offline": { entity_id: "sensor.offline", state: "unavailable", attributes: {} },
    "sensor.unknown_val": { entity_id: "sensor.unknown_val", state: "unknown", attributes: {} },
  });

  // Visibility conditions
  assert.equal(checkBadgeCondition({ enabled: true, visibility: "always" }, hass.states["sensor.offline"]), true);
  assert.equal(checkBadgeCondition({ enabled: true, visibility: "when_available" }, hass.states["sensor.offline"]), false);
  assert.equal(checkBadgeCondition({ enabled: true, visibility: "when_available" }, hass.states["sensor.wan_down"]), true);
  assert.equal(checkBadgeCondition({ enabled: true, visibility: "when_state", visibility_value: "spinning" }, hass.states["sensor.washer"]), true);
  assert.equal(checkBadgeCondition({ enabled: true, visibility: "when_not_state", visibility_value: "idle, off" }, hass.states["sensor.washer"]), true);
  assert.equal(checkBadgeCondition({ enabled: true, visibility: "when_not_state", visibility_value: "spinning" }, hass.states["sensor.washer"]), false);
  assert.equal(checkBadgeCondition({ enabled: true, visibility: "when_above", visibility_value: "500" }, hass.states["sensor.grid_w"]), true);
  assert.equal(checkBadgeCondition({ enabled: true, visibility: "when_above", visibility_value: "1000" }, hass.states["sensor.grid_w"]), false);
  assert.equal(checkBadgeCondition({ enabled: true, visibility: "when_below", visibility_value: "20" }, hass.states["sensor.phone_batt"]), true);

  // Formatting
  assert.equal(formatCustomBadgeValue({ entity: "sensor.wan_down", precision: 1 }, hass.states["sensor.wan_down"]).value, "942.3 Mbps");
  assert.equal(formatCustomBadgeValue({ entity: "sensor.solar_kwh", precision: 2, unit: "kWh" }, hass.states["sensor.solar_kwh"]).value, "18.67 kWh");
  assert.equal(formatCustomBadgeValue({ entity: "sensor.phone_batt", precision: 0 }, hass.states["sensor.phone_batt"]).value, "15%");
  const binFmt = formatCustomBadgeValue({ entity: "binary_sensor.leak" }, hass.states["binary_sensor.leak"]);
  assert.equal(binFmt.value, "Wet");
  assert.equal(binFmt.alert, true);

  const unavailFmt = formatCustomBadgeValue({ entity: "sensor.offline" }, hass.states["sensor.offline"]);
  assert.equal(unavailFmt.unavailable, true);
  assert.equal(unavailFmt.value, "Unavailable");
  assert.equal(formatCustomBadgeValue({ entity: "sensor.unknown_val" }, hass.states["sensor.unknown_val"]).value, "Unknown");

  // Per-state override
  const stateOvr = formatCustomBadgeValue(
    { entity: "sensor.washer", states: { spinning: { label: "Spin Cycle", color: "orange", icon: "mdi:washing-machine" } } },
    hass.states["sensor.washer"]
  );
  assert.equal(stateOvr.value, "Spin Cycle");
  assert.equal(stateOvr.icon, "mdi:washing-machine");

  // Ordering & room scoping
  const cfg = makeConfig();
  cfg.badges.custom = [
    { id: "b_second", entity: "sensor.solar_kwh", name: "Solar", order: 20, rooms: ["home"] },
    { id: "b_first", entity: "sensor.wan_down", name: "Internet", order: 10, precision: 0, rooms: ["home", "bedroom"] },
    { id: "b_room_only", entity: "sensor.phone_batt", name: "Battery", order: 5, rooms: ["bedroom"] },
  ];

  const homeCustom = evaluateCustomBadges(cfg, hass, null);
  assert.deepEqual(homeCustom.map((b) => b.key), ["b_first", "b_second"]);
  const bedCustom = evaluateCustomBadges(cfg, hass, "bedroom");
  assert.deepEqual(bedCustom.map((b) => b.key), ["b_room_only", "b_first"]);
});

test("custom badge tap actions execute none, more-info, toggle, navigate, and call-service", async () => {
  const hass = makeHass();
  let navigatedTo = null;
  let moreInfoFor = null;

  assert.equal(await executeBadgeTapAction({ tap_action: { action: "none" } }, hass), false);
  assert.equal(
    await executeBadgeTapAction(
      { entity: "sensor.home_power", tap_action: { action: "more-info" } },
      hass,
      (p) => { navigatedTo = p; },
      (e) => { moreInfoFor = e; }
    ),
    true
  );
  assert.equal(moreInfoFor, "sensor.home_power");

  assert.equal(
    await executeBadgeTapAction(
      { key: "energy", tap_action: { action: "navigate", navigation_path: "energy" } },
      hass,
      (p) => { navigatedTo = p; }
    ),
    true
  );
  assert.equal(navigatedTo, "energy");

  assert.equal(
    await executeBadgeTapAction({ entity: "light.l1", tap_action: { action: "toggle" } }, hass),
    true
  );
  assert.deepEqual(hass.calls[0], { domain: "homeassistant", service: "toggle", data: { entity_id: "light.l1" }, target: undefined });

  assert.equal(
    await executeBadgeTapAction(
      { entity: "sensor.home_power", tap_action: { action: "call-service", service: "script.reset_energy", service_data: { force: true } } },
      hass
    ),
    true
  );
  assert.equal(hass.calls[1].domain, "script");
  assert.equal(hass.calls[1].service, "reset_energy");
  assert.equal(hass.calls[1].data.force, true);
});

test("updateBadgesDom patches values in-place without replacing unaffected DOM nodes", () => {
  const { doc, root } = createStubDom();
  const cfg = makeConfig();
  const hass = makeHass();

  const initial = evaluateAllBadges(cfg, hass);
  root.innerHTML = renderBadgesHtml(initial);
  const container = root.querySelector(".hemma-badges");
  const lightsNodeBefore = container.querySelector('[data-badge-id="builtin:lights"]');
  const energyNodeBefore = container.querySelector('[data-badge-id="builtin:energy"]');
  assert.ok(lightsNodeBefore);
  assert.ok(energyNodeBefore);

  // Change ONLY home power and disable Climate
  hass.states["sensor.home_power"].state = "5200";
  cfg.badges.builtin.climate.enabled = false;
  const next = evaluateAllBadges(cfg, hass);
  updateBadgesDom(container, next);

  // Climate badge removed immediately
  assert.equal(container.querySelector('[data-badge-id="builtin:climate"]'), null);
  // Existing DOM node references preserved in-place (zero node destruction!)
  assert.strictEqual(container.querySelector('[data-badge-id="builtin:lights"]'), lightsNodeBefore);
  assert.strictEqual(container.querySelector('[data-badge-id="builtin:energy"]'), energyNodeBefore);
  assert.equal(energyNodeBefore.querySelector(".hemma-badge-val").textContent, "5.2 kW");
  assert.equal(energyNodeBefore.classList.contains("is-alert"), true);
});
