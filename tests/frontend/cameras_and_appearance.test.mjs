import test from "node:test";
import assert from "node:assert/strict";

import {
  resolveCameras,
  buildCameraCardHtml,
  CameraStreamManager,
  buildNativeCamSettings,
} from "../../custom_components/hemma/panel/native-cameras.js";
import {
  resolveAppearance,
  applyAppearanceToHost,
  formatHeroHeader,
} from "../../custom_components/hemma/panel/native-appearance.js";
import { createStubDom } from "./dom_stub.mjs";

function makeCamHass() {
  return {
    entities: {
      "camera.front": { device_id: "dev_front" },
      "binary_sensor.front_motion": { device_id: "dev_front" },
      "camera.garden": { device_id: "dev_garden" },
    },
    states: {
      "camera.front": { entity_id: "camera.front", state: "streaming", attributes: { friendly_name: "Front Live View", entity_picture: "/api/camera_proxy/camera.front?token=a" } },
      "camera.front_sub": { entity_id: "camera.front_sub", state: "idle", attributes: { entity_picture: "/api/camera_proxy/camera.front_sub?token=s" } },
      "camera.garden": { entity_id: "camera.garden", state: "idle", attributes: { friendly_name: "Garden", entity_picture: "/api/camera_proxy/camera.garden?token=b" } },
      "camera.secret": { entity_id: "camera.secret", state: "idle", attributes: { friendly_name: "Secret", entity_picture: "/api/camera_proxy/camera.secret?token=c" } },
      "binary_sensor.front_motion": { entity_id: "binary_sensor.front_motion", state: "on", attributes: { device_class: "motion" }, last_changed: new Date().toISOString() },
    },
  };
}

test("cameras selection, ordering, hidden exclusions, custom names, aspect ratio, live vs snapshot, and window bridge", () => {
  const hass = makeCamHass();
  const cfg = {
    cameras: {
      enabled: true,
      entities: ["camera.garden", "camera.front", "camera.secret"],
      hidden: ["camera.secret"],
      names: { "camera.front": "Porch Cam" },
      preview_from: { "camera.front": "camera.front_sub" },
      aspect_ratio: "4:3",
      display_mode: "live",
      refresh_seconds: 15,
      motion_minutes: 5,
    },
  };

  // Publish window.__hemmaNativeCameras bridge
  globalThis.window = {};
  const nativeSettings = buildNativeCamSettings(cfg);
  assert.deepEqual(nativeSettings.cameras, ["camera.garden", "camera.front"]);
  assert.strictEqual(globalThis.window.__hemmaNativeCameras, nativeSettings);
  delete globalThis.window;

  const list = resolveCameras(cfg, hass);
  assert.deepEqual(list.map((c) => c.entity_id), ["camera.garden", "camera.front"]);
  assert.equal(list[1].name, "Porch Cam");
  assert.equal(list[1].preview_entity, "camera.front_sub");
  assert.equal(list[1].aspect_ratio, "4:3");
  assert.equal(list[1].display_mode, "live");
  assert.equal(list[1].motion, true);

  // Camera card placed inside custom section overrides aspect & display mode even if global cameras section disabled
  cfg.cameras.enabled = false;
  assert.equal(resolveCameras(cfg, hass).length, 0);
  const customCardHtml = buildCameraCardHtml(
    { id: "c_cam", entity: "camera.garden", name: "Backyard", options: { aspect_ratio: "16:9", display_mode: "snapshot" } },
    cfg,
    hass
  );
  assert.ok(customCardHtml.includes('data-cam-entity="camera.garden"'));
  assert.ok(customCardHtml.includes('data-cam-mode="snapshot"'));
  assert.ok(customCardHtml.includes('data-cam-aspect="16:9"'));
  assert.ok(customCardHtml.includes("Backyard"));
});

test("CameraStreamManager lazy-loads on viewport entry, caps live streams, and suspends on hide/destroy", () => {
  const hass = makeCamHass();
  const { doc, root } = createStubDom();
  const ioInstances = [];

  class FakeIO {
    constructor(cb) {
      this.cb = cb;
      this.observed = new Set();
      ioInstances.push(this);
    }
    observe(el) { this.observed.add(el); }
    unobserve(el) { this.observed.delete(el); }
    disconnect() { this.observed.clear(); }
    trigger(el, isIntersecting) {
      this.cb([{ target: el, isIntersecting }]);
    }
  }

  const prevIO = globalThis.IntersectionObserver;
  const prevDoc = globalThis.document;
  globalThis.IntersectionObserver = FakeIO;
  globalThis.document = doc;

  try {
    const cfg = { cameras: { enabled: true, aspect_ratio: "16:9", display_mode: "live" } };
    root.innerHTML =
      buildCameraCardHtml({ id: "c1", entity: "camera.front", options: { display_mode: "live" } }, cfg, hass) +
      buildCameraCardHtml({ id: "c2", entity: "camera.garden", options: { display_mode: "live" } }, cfg, hass) +
      buildCameraCardHtml({ id: "c3", entity: "camera.secret", options: { display_mode: "live" } }, cfg, hass);

    const mgr = new CameraStreamManager({ maxLiveStreams: 2, hass });
    mgr.attach(root, hass);
    assert.equal(mgr.observedCount, 3);
    // Lazy-loading: zero active live streams before entering viewport!
    assert.equal(mgr.activeLiveCount, 0);

    const cards = root.querySelectorAll("[data-cam-entity]");
    const io = ioInstances[0];
    io.trigger(cards[0], true);
    io.trigger(cards[1], true);
    io.trigger(cards[2], true);
    // Capped at maxLiveStreams === 2!
    assert.equal(mgr.activeLiveCount, 2);

    // Leaving viewport frees slot and promotes waiting 3rd camera
    io.trigger(cards[0], false);
    assert.equal(mgr.activeLiveCount, 2);
    assert.equal(cards[0].classList.contains("is-streaming"), false);
    assert.equal(cards[2].classList.contains("is-streaming"), true);

    // Tab hidden suspends all streams
    doc.hidden = true;
    doc.dispatchEvent({ type: "visibilitychange" });
    assert.equal(mgr.activeLiveCount, 0);

    // Tab visible resumes visible streams
    doc.hidden = false;
    doc.dispatchEvent({ type: "visibilitychange" });
    assert.equal(mgr.activeLiveCount, 2);

    mgr.destroy();
    assert.equal(mgr.activeLiveCount, 0);
    assert.equal(mgr.observedCount, 0);
  } finally {
    globalThis.IntersectionObserver = prevIO;
    globalThis.document = prevDoc;
  }
});

test("appearance resolution & DOM application cover all tokens, modes, mobile overrides, and performance mode", () => {
  const cfg = {
    appearance: {
      style: "minimal",
      theme_mode: "dark",
      backdrop: "palette",
      backdrop_phone: "color",
      background_palette: "sunset",
      background_color: "blue",
      accent_color: "#FF375F",
      sidebar_color: "#121418",
      sidebar_icon_color: "#32ADE6",
      icon_color: "#F0F0F5",
      card_background: "#1c1e24",
      card_opacity: 0.7,
      border_radius: 22,
      font: "hanken-grotesk",
      font_scale: 1.15,
      spacing: "relaxed",
      performance: "reduced",
      home_layout: "rooms",
      mobile_overrides: { spacing: "compact", border_radius: 12 },
    },
  };

  const desk = resolveAppearance(cfg, "desktop", null, null, null);
  assert.equal(desk.style, "minimal");
  assert.equal(desk.dark, true);
  assert.equal(desk.backdrop, "gradient"); // "palette" resolves cleanly to gradient!
  assert.equal(desk.perfMode, true); // "reduced" enables perfMode directly!
  assert.equal(desk.homeLayout, "focus"); // "rooms" maps to focus!
  assert.equal(desk.cssVars["--acc"], "#FF375F");
  assert.equal(desk.cssVars["--hemma-sidebar-bg"], "#121418");
  assert.equal(desk.cssVars["--hemma-sidebar-icon"], "#32ADE6");
  assert.equal(desk.cssVars["--hemma-icon-color"], "#F0F0F5");
  assert.equal(desk.cssVars["--hemma-radius"], "22px");
  assert.equal(desk.cssVars["--hemma-font-scale"], "1.15");
  assert.ok(desk.cssVars["--hemma-font"].includes("Hanken Grotesk"));
  assert.equal(desk.cssVars["--hemma-blur"], "none");

  const mob = resolveAppearance(cfg, "mobile", null, null, null);
  assert.equal(mob.backdrop, "color");
  assert.equal(mob.borderRadius, 12);
  assert.equal(mob.spacing, "compact");

  const { doc, root } = createStubDom();
  const host = doc.createElement("div");
  root.innerHTML = `<div class="hemma-backdrop"></div>`;
  applyAppearanceToHost(host, root, cfg, "desktop");
  assert.equal(host.classList.contains("mini"), true);
  assert.equal(host.classList.contains("dk"), true);
  assert.equal(host.classList.contains("perf"), true);
  assert.equal(host.classList.contains("focus"), true);
  assert.equal(host.style.getPropertyValue("--acc"), "#FF375F");
});

test("formatHeroHeader honors hero_title, hero_line, conditions, date_style, use_12h, and show_temp_unit", () => {
  const hass = {
    user: { id: "u1", name: "Alex" },
    locale: { language: "en-US" },
    config: { unit_system: { temperature: "°C" } },
    states: {
      "weather.home": { entity_id: "weather.home", state: "sunny", attributes: { temperature: 21.4 } },
    },
  };
  const cfg = {
    global: {
      title: "My Loft",
      hero_title: "greeting",
      hero_line: "both",
      conditions: true,
      date_style: "full",
      use_12h: true,
      time_suffix: true,
      weather_entity: "weather.home",
      show_temp_unit: false,
    },
  };
  const morning = new Date(2026, 4, 15, 9, 5, 0); // May 15, 2026 09:05
  const h = formatHeroHeader(cfg, hass, null, morning);
  assert.equal(h.title, "Good morning, Alex");
  assert.equal(h.time, "9:05 AM");
  assert.equal(h.weather.tempText, "21°");
  assert.equal(h.showConditionIcon, true);
  assert.ok(h.subtitle.includes("21°"));
  assert.ok(h.subtitle.includes("May"));
});
