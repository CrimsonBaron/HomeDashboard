import test from "node:test";
import assert from "node:assert/strict";

import {
  HemmaStore,
  EntityWatcher,
  computeChangedPaths,
  deepClone,
} from "../../custom_components/hemma/panel/native-store.js";
import {
  createCardForEntity,
  createCustomBadge,
  validateCustomBadgeDraft,
  createRoomConfig,
  getPreviewWidthForBreakpoint,
  HemmaNativeEditor,
} from "../../custom_components/hemma/panel/native-editor.js";

function createMockBackend(initialConfig) {
  let current = deepClone(initialConfig);
  let revision = current.revision || 1;
  const subs = new Set();
  let failNextSave = null;

  const hass = {
    user: { id: "u1", name: "Admin", is_admin: true },
    states: {
      "light.kitchen": { entity_id: "light.kitchen", state: "on", attributes: { friendly_name: "Kitchen Light" } },
      "cover.garage_door": { entity_id: "cover.garage_door", state: "closed", attributes: { friendly_name: "Garage Door" } },
      "sensor.power": { entity_id: "sensor.power", state: "1200", attributes: { friendly_name: "Home Power" } },
    },
    connection: {
      async subscribeMessage(cb, msg) {
        assert.equal(msg.type, "hemma/config/subscribe");
        subs.add(cb);
        cb({ config: deepClone(current), revision });
        return () => subs.delete(cb);
      },
    },
    async callWS(msg) {
      if (msg.type === "hemma/config/get") {
        return { config: deepClone(current), revision, schema_version: 3 };
      }
      if (msg.type === "hemma/config/save") {
        if (failNextSave) {
          const err = failNextSave;
          failNextSave = null;
          throw err;
        }
        current = deepClone(msg.config);
        revision += 1;
        current.revision = revision;
        for (const cb of subs) cb({ config: deepClone(current), revision });
        return { config: deepClone(current), revision };
      }
      throw { code: "unknown_command", message: msg.type };
    },
  };

  return {
    hass,
    pushRemote(mutator) {
      mutator(current);
      revision += 1;
      current.revision = revision;
      for (const cb of subs) cb({ config: deepClone(current), revision });
    },
    setNextSaveError(err) {
      failNextSave = err;
    },
  };
}

test("HemmaStore separates draft from committed, supports undo/redo/cancel, and surfaces conflict errors explicitly", async () => {
  const backend = createMockBackend({
    version: 3,
    revision: 1,
    global: { title: "Home" },
    appearance: { accent_color: "blue" },
    badges: { order: ["climate"], builtin: { climate: { enabled: true } }, custom: [] },
    views: { home: { id: "home", sections: [] } },
    rooms: [],
  });

  const store = new HemmaStore();
  await store.connect(backend.hass);
  assert.equal(store.revision, 1);
  assert.equal(store.isEditing, false);

  // Begin edit & mutate draft
  store.beginEdit();
  store.updateDraft((d) => { d.appearance.accent_color = "teal"; }, "Set teal");
  store.updateDraft((d) => { d.appearance.accent_color = "purple"; }, "Set purple");

  assert.equal(store.isDirty, true);
  assert.equal(store.committed.appearance.accent_color, "blue");
  assert.equal(store.activeConfig.appearance.accent_color, "purple");
  assert.deepEqual(store.changedPaths, ["appearance.accent_color"]);

  // Undo & redo
  assert.equal(store.undo(), true);
  assert.equal(store.activeConfig.appearance.accent_color, "teal");
  assert.equal(store.redo(), true);
  assert.equal(store.activeConfig.appearance.accent_color, "purple");

  // Remote update while editing MUST NOT clobber draft
  backend.pushRemote((c) => { c.global.title = "Remote Title"; });
  assert.equal(store.hasRemoteUpdate, true);
  assert.equal(store.activeConfig.appearance.accent_color, "purple");

  // Explicit conflict error surfaced on save
  backend.setNextSaveError({
    code: "conflict",
    message: "Conflict at revision 2",
    current_revision: 2,
    current_config: { ...store.committed, revision: 2 },
    conflicting_paths: ["appearance.accent_color"],
  });
  await assert.rejects(
    () => store.saveDraft("Attempt"),
    (err) => err.isConflict === true && err.details.conflicting_paths.includes("appearance.accent_color")
  );
  // Draft stays intact for conflict resolution
  assert.equal(store.isEditing, true);
  assert.equal(store.activeConfig.appearance.accent_color, "purple");

  // Cancel discards unsaved draft and restores committed
  store.cancelDraft();
  assert.equal(store.isEditing, false);
  assert.equal(store.activeConfig.appearance.accent_color, "blue");
  assert.equal(store.activeConfig.global.title, "Remote Title");

  store.disconnect();
});

test("EntityWatcher tracks exact targets and performs targeted O(changed) diffing", () => {
  const watcher = new EntityWatcher();
  const cfg = {
    global: { weather_entity: "weather.home" },
    badges: {
      builtin: {
        climate: { enabled: true, temp_sensors: ["sensor.temp_1"] },
        media: { enabled: true, players: ["media_player.tv"] },
        energy: { enabled: true, usage_today: "sensor.kwh_today" },
      },
      custom: [{ id: "wan", entity: "sensor.wan_down", enabled: true }],
    },
    views: {
      home: {
        sections: [
          { id: "s1", visible: true, cards: [{ id: "c1", entity: "cover.garage", enabled: true }] },
        ],
      },
    },
    rooms: [],
  };

  watcher.collectFromConfig(cfg);
  assert.equal(watcher.has("sensor.temp_1"), true);
  assert.equal(watcher.has("media_player.tv"), true);
  assert.equal(watcher.has("sensor.kwh_today"), true);
  assert.equal(watcher.has("sensor.wan_down"), true);
  assert.equal(watcher.has("cover.garage"), true);

  const prevHass = {
    states: {
      "weather.home": { state: "sunny", attributes: {} },
      "sensor.temp_1": { state: "21.0", attributes: {} },
      "cover.garage": { state: "closed", attributes: { current_position: 0 } },
      "sensor.unrelated_999": { state: "1", attributes: {} },
    },
  };
  const nextHass = {
    states: {
      ...prevHass.states,
      "cover.garage": { state: "opening", attributes: { current_position: 10 } },
      "sensor.unrelated_999": { state: "2", attributes: {} },
    },
  };

  const changed = watcher.diffHass(prevHass, nextHass);
  assert.deepEqual([...changed], ["cover.garage"]);
  assert.deepEqual([...watcher.getTargetsFor(changed)], ["card:c1"]);
});

test("native-editor pure helpers create cards, custom badges, rooms, validate drafts, and preview breakpoints", async () => {
  const coverCard = createCardForEntity("cover.garage_door");
  assert.equal(coverCard.type, "cover");
  assert.equal(coverCard.layout.mobile.full_width, true);
  assert.equal(coverCard.options.variant, "standard");

  const camCard = createCardForEntity("camera.driveway");
  assert.equal(camCard.type, "camera");
  assert.equal(camCard.options.aspect_ratio, "16:9");

  const badge = createCustomBadge({ entity: "sensor.wan_down", name: "Internet", unit: "Mbps", precision: 1, condition: "when_above", condition_value: "0" });
  assert.equal(badge.visibility, "when_above");
  assert.deepEqual(validateCustomBadgeDraft(badge), []);
  assert.ok(validateCustomBadgeDraft({ id: "bad id!", entity: "invalid", precision: 9 }).length === 3);

  const room = createRoomConfig({ name: "Office", icon: "mdi:desk" });
  assert.equal(room.id, "office");
  assert.equal(room.sections.length, 1);

  assert.equal(getPreviewWidthForBreakpoint("mobile"), 390);
  assert.equal(getPreviewWidthForBreakpoint("tablet"), 834);
  assert.equal(getPreviewWidthForBreakpoint("desktop"), null);

  // Editor lifecycle: add section + add card + save
  const backend = createMockBackend({
    version: 3,
    revision: 1,
    global: { title: "Home" },
    appearance: { accent_color: "blue" },
    badges: { order: ["climate"], builtin: { climate: { enabled: true } }, custom: [] },
    views: { home: { id: "home", sections: [{ id: "sec_favorites", type: "favorites", title: "Favorites", cards: [] }] } },
    rooms: [],
  });
  const store = new HemmaStore();
  await store.connect(backend.hass);
  const editor = new HemmaNativeEditor({ store, getHass: () => backend.hass });
  editor.openViewEdit();
  editor.addSection("Garage");
  const addedSec = store.activeConfig.views.home.sections[1];
  assert.equal(addedSec.title, "Garage");
  editor.addCardToSection(addedSec.id, "cover.garage_door");
  assert.equal(store.activeConfig.views.home.sections[1].cards.length, 1);
  const res = await editor.saveEditing({ note: "E2E" });
  assert.equal(res.ok, true);
  assert.equal(store.committed.views.home.sections[1].cards[0].entity, "cover.garage_door");
  editor.destroy();
  store.disconnect();
});
