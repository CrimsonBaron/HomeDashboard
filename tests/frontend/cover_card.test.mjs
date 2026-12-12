import test from "node:test";
import assert from "node:assert/strict";

import {
  COVER_FEATURES,
  COVER_VARIANTS,
  getCoverCapabilities,
  getCoverVisualState,
  executeCoverAction,
  renderCoverCardHtml,
  updateCoverCardDom,
  attachCoverCardEvents,
} from "../../custom_components/hemma/panel/native-cover-card.js";
import { createStubDom } from "./dom_stub.mjs";

const FULL_FEATURES =
  COVER_FEATURES.OPEN |
  COVER_FEATURES.CLOSE |
  COVER_FEATURES.STOP |
  COVER_FEATURES.SET_POSITION |
  COVER_FEATURES.SET_TILT_POSITION;

function makeHass(states) {
  const calls = [];
  return {
    calls,
    states,
    async callService(domain, service, data) {
      calls.push({ domain, service, data });
    },
  };
}

test("Open, Stop, Close call exact HA services and never fabricate physical state", async () => {
  const states = {
    "cover.garage_door": {
      entity_id: "cover.garage_door",
      state: "closed",
      attributes: { friendly_name: "Garage Door", device_class: "garage", supported_features: FULL_FEATURES, current_position: 0 },
    },
  };
  const hass = makeHass(states);

  const r1 = await executeCoverAction(hass, "cover.garage_door", "open");
  assert.equal(r1.ok, true);
  assert.deepEqual(hass.calls[0], { domain: "cover", service: "open_cover", data: { entity_id: "cover.garage_door" } });
  // Physical state MUST NOT be mutated optimistically
  assert.equal(hass.states["cover.garage_door"].state, "closed");

  const r2 = await executeCoverAction(hass, "cover.garage_door", "stop");
  assert.equal(r2.ok, true);
  assert.deepEqual(hass.calls[1], { domain: "cover", service: "stop_cover", data: { entity_id: "cover.garage_door" } });

  const r3 = await executeCoverAction(hass, "cover.garage_door", "close");
  assert.equal(r3.ok, true);
  assert.deepEqual(hass.calls[2], { domain: "cover", service: "close_cover", data: { entity_id: "cover.garage_door" } });
});

test("unsupported operations render disabled buttons and refuse service dispatch", async () => {
  const stateObj = {
    entity_id: "cover.basic_gate",
    state: "closed",
    attributes: {
      friendly_name: "Gate",
      device_class: "gate",
      supported_features: COVER_FEATURES.OPEN | COVER_FEATURES.CLOSE, // NO STOP, NO SET_POSITION
    },
  };
  const hass = makeHass({ "cover.basic_gate": stateObj });
  const caps = getCoverCapabilities(stateObj);
  assert.equal(caps.canOpen, true);
  assert.equal(caps.canClose, true);
  assert.equal(caps.canStop, false);
  assert.equal(caps.canSetPosition, false);

  const html = renderCoverCardHtml({ id: "c_gate", entity: "cover.basic_gate" }, stateObj, hass);
  const { root } = createStubDom();
  root.innerHTML = html;
  const stopBtn = root.querySelector('[data-cover-btn="stop"]');
  assert.equal(stopBtn.disabled, true);
  assert.equal(stopBtn.getAttribute("aria-disabled"), "true");

  const res = await executeCoverAction(hass, "cover.basic_gate", "stop");
  assert.equal(res.ok, false);
  assert.equal(res.reason, "unsupported_feature");
  assert.equal(hass.calls.length, 0);
});

test("position slider clamps 0..100 and tilt dispatches set_cover_tilt_position", async () => {
  const hass = makeHass({
    "cover.blinds": {
      entity_id: "cover.blinds",
      state: "open",
      attributes: { supported_features: FULL_FEATURES, current_position: 50, current_tilt_position: 20 },
    },
  });

  const posRes = await executeCoverAction(hass, "cover.blinds", "set_position", { position: 140 });
  assert.equal(posRes.ok, true);
  assert.deepEqual(hass.calls[0], { domain: "cover", service: "set_cover_position", data: { entity_id: "cover.blinds", position: 100 } });

  const negRes = await executeCoverAction(hass, "cover.blinds", "set_position", { position: -15 });
  assert.equal(negRes.ok, true);
  assert.equal(hass.calls[1].data.position, 0);

  const tiltRes = await executeCoverAction(hass, "cover.blinds", "set_tilt_position", { tilt_position: 65 });
  assert.equal(tiltRes.ok, true);
  assert.deepEqual(hass.calls[2], { domain: "cover", service: "set_cover_tilt_position", data: { entity_id: "cover.blinds", tilt_position: 65 } });
});

test("confirm_open cancels safely when rejected and dispatches open_cover when approved", async () => {
  const stateObj = {
    entity_id: "cover.garage_door",
    state: "closed",
    attributes: { friendly_name: "Garage", device_class: "garage", supported_features: FULL_FEATURES },
  };
  const hass = makeHass({ "cover.garage_door": stateObj });
  const card = { id: "c_gar", entity: "cover.garage_door", options: { confirm_open: true } };

  // Cancelled
  const { root } = createStubDom();
  root.innerHTML = renderCoverCardHtml(card, stateObj, hass);
  let confirmPrompted = 0;
  let approveNext = false;
  const detach = attachCoverCardEvents(
    root,
    () => card,
    () => hass,
    async () => {
      confirmPrompted += 1;
      return approveNext;
    }
  );

  const openBtn = root.querySelector('[data-cover-btn="open"]');
  openBtn.dispatchEvent({ type: "click", stopPropagation() {} });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(confirmPrompted, 1);
  assert.equal(hass.calls.length, 0);

  // Approved
  approveNext = true;
  openBtn.dispatchEvent({ type: "click", stopPropagation() {} });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(confirmPrompted, 2);
  assert.equal(hass.calls.length, 1);
  assert.equal(hass.calls[0].service, "open_cover");
  detach();
});

test("unavailable and unknown entities disable all controls and cannot trigger operations", async () => {
  for (const badState of ["unavailable", "unknown"]) {
    const stateObj = { entity_id: "cover.dead", state: badState, attributes: { supported_features: FULL_FEATURES } };
    const hass = makeHass({ "cover.dead": stateObj });
    const vs = getCoverVisualState({ id: "c1", entity: "cover.dead" }, stateObj, hass);
    assert.equal(vs.available, false);
    assert.equal(vs.buttons.open.enabled, false);
    assert.equal(vs.buttons.stop.enabled, false);
    assert.equal(vs.buttons.close.enabled, false);

    const res = await executeCoverAction(hass, "cover.dead", "open");
    assert.equal(res.ok, false);
    assert.equal(res.reason, "unavailable");
    assert.equal(hass.calls.length, 0);
  }
});

test("entity state changes update cover card DOM in-place without destroying elements", () => {
  const card = { id: "c_shutter", entity: "cover.shutter", options: { variant: "expanded", show_slider: true } };
  const stateObj = {
    entity_id: "cover.shutter",
    state: "closed",
    attributes: { friendly_name: "Living Shutter", supported_features: FULL_FEATURES, current_position: 0 },
  };
  const hass = makeHass({ "cover.shutter": stateObj });
  const { root } = createStubDom();
  root.innerHTML = renderCoverCardHtml(card, stateObj, hass);
  const cardEl = root.querySelector('[data-cover-card="1"]');
  const openBtnBefore = cardEl.querySelector('[data-cover-btn="open"]');

  const openingState = { ...stateObj, state: "opening", attributes: { ...stateObj.attributes, current_position: 42 } };
  hass.states["cover.shutter"] = openingState;
  assert.equal(updateCoverCardDom(cardEl, card, openingState, hass), true);

  assert.strictEqual(cardEl.querySelector('[data-cover-btn="open"]'), openBtnBefore);
  assert.equal(cardEl.getAttribute("data-state"), "opening");
  assert.equal(cardEl.querySelector(".hcover__state-label").textContent, "Opening");
  assert.equal(cardEl.querySelector(".hcover__pos-pill").textContent, "42%");
  assert.equal(openBtnBefore.classList.contains("hcover__btn--active"), true);
});

test("cover groups aggregate state and filter capable available members", async () => {
  const hass = makeHass({
    "cover.left": { entity_id: "cover.left", state: "open", attributes: { supported_features: FULL_FEATURES, current_position: 80, device_class: "blind" } },
    "cover.right": { entity_id: "cover.right", state: "closed", attributes: { supported_features: COVER_FEATURES.OPEN | COVER_FEATURES.CLOSE, current_position: 0, device_class: "blind" } },
    "cover.broken": { entity_id: "cover.broken", state: "unavailable", attributes: { supported_features: FULL_FEATURES } },
  });
  const card = { id: "grp", name: "Living Blinds", options: { covers: ["cover.left", "cover.right", "cover.broken"] } };
  const vs = getCoverVisualState(card, null, hass);
  assert.equal(vs.isGroup, true);
  assert.equal(vs.state, "open");
  assert.equal(vs.position, 40);
  assert.equal(vs.groupStats.available, 2);
  assert.equal(vs.groupStats.unavailable, 1);

  // Stop should target ONLY cover.left (cover.right lacks STOP, cover.broken is unavailable)
  const stopRes = await executeCoverAction(hass, card.options.covers, "stop");
  assert.equal(stopRes.ok, true);
  assert.deepEqual(stopRes.entity_ids, ["cover.left"]);
  assert.deepEqual(hass.calls[0].data.entity_id, ["cover.left"]);
});

test("all 4 layout variants render with accessible aria-labels", () => {
  const stateObj = {
    entity_id: "cover.shade",
    state: "open",
    attributes: { friendly_name: "Office Shade", supported_features: FULL_FEATURES, current_position: 60 },
  };
  const hass = makeHass({ "cover.shade": stateObj });
  for (const variant of COVER_VARIANTS) {
    const html = renderCoverCardHtml({ id: `c_${variant}`, entity: "cover.shade", options: { variant } }, stateObj, hass);
    assert.ok(html.includes(`hcover--${variant}`));
    assert.ok(html.includes('aria-label="Open Office Shade"'));
    assert.ok(html.includes('aria-label="Stop Office Shade"'));
    assert.ok(html.includes('aria-label="Close Office Shade"'));
  }
});
