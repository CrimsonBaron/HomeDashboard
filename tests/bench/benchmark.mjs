/**
 * Hemma Native Dashboard v3 — Measured Performance Benchmarks
 * Run via: node tests/bench/benchmark.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

import { EntityWatcher, HemmaStore, deepClone } from "../../custom_components/hemma/panel/native-store.js";
import { evaluateAllBadges, BUILTIN_BADGE_IDS } from "../../custom_components/hemma/panel/native-badges.js";
import { validateGridPlacement, resizeCardSpan } from "../../custom_components/hemma/panel/native-grid.js";
import { COVER_FEATURES, updateCoverCardDom, renderCoverCardHtml } from "../../custom_components/hemma/panel/native-cover-card.js";
import { createStubDom } from "../frontend/dom_stub.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

function dirSizeBytes(dirPath) {
  if (!fs.existsSync(dirPath)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) total += dirSizeBytes(full);
    else total += fs.statSync(full).size;
  }
  return total;
}

function stats(samples) {
  const sorted = samples.slice().sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const avg = sum / sorted.length;
  const p50 = sorted[Math.floor(sorted.length * 0.5)];
  const p99 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99))];
  return { avg, p50, p99, min: sorted[0], max: sorted[sorted.length - 1] };
}

function fmtBytes(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB (${bytes.toLocaleString()} B)`;
  return `${(bytes / 1024).toFixed(1)} KB (${bytes.toLocaleString()} B)`;
}

// 1. Bundle & Repository Footprint Comparison
const panelDir = path.join(REPO_ROOT, "custom_components/hemma/panel");
const scriptsDir = path.join(REPO_ROOT, "custom_components/hemma/scripts");
const dashboardsDir = path.join(REPO_ROOT, "dashboards");

const panelBytes = dirSizeBytes(panelDir);
const scriptsBytes = dirSizeBytes(scriptsDir);
const dashboardsBytes = dirSizeBytes(dashboardsDir);
const editorBytes = fs.statSync(path.join(panelDir, "native-editor.js")).size;
const bootPanelBytes = panelBytes - editorBytes; // native-editor.js is lazy-loaded only on edit/settings!

// 2. Build realistic 500-entity HA state table & 50-card v3 config
const states = {};
for (let i = 0; i < 450; i++) {
  states[`sensor.house_metric_${i}`] = {
    entity_id: `sensor.house_metric_${i}`,
    state: String((i * 1.37) % 100),
    last_changed: "2026-05-01T10:00:00Z",
    last_updated: "2026-05-01T10:00:00Z",
    attributes: { unit_of_measurement: "W", friendly_name: `Metric ${i}` },
  };
}
for (let i = 0; i < 30; i++) {
  states[`light.room_light_${i}`] = {
    entity_id: `light.room_light_${i}`,
    state: i % 3 === 0 ? "on" : "off",
    last_changed: "2026-05-01T10:00:00Z",
    last_updated: "2026-05-01T10:00:00Z",
    attributes: { brightness: 180, friendly_name: `Light ${i}` },
  };
}
for (let i = 0; i < 10; i++) {
  states[`cover.shutter_${i}`] = {
    entity_id: `cover.shutter_${i}`,
    state: i % 2 === 0 ? "open" : "closed",
    last_changed: "2026-05-01T10:00:00Z",
    last_updated: "2026-05-01T10:00:00Z",
    attributes: {
      friendly_name: `Shutter ${i}`,
      current_position: i % 2 === 0 ? 75 : 0,
      supported_features: COVER_FEATURES.OPEN | COVER_FEATURES.CLOSE | COVER_FEATURES.STOP | COVER_FEATURES.SET_POSITION,
    },
  };
}
for (let i = 0; i < 10; i++) {
  states[`sensor.temp_${i}`] = {
    entity_id: `sensor.temp_${i}`,
    state: String(20 + i * 0.3),
    last_changed: "2026-05-01T10:00:00Z",
    last_updated: "2026-05-01T10:00:00Z",
    attributes: { unit_of_measurement: "°C", device_class: "temperature" },
  };
}

const cards50 = [];
for (let i = 0; i < 50; i++) {
  const isCover = i < 10;
  cards50.push({
    id: `card_${i}`,
    type: isCover ? "cover" : "light",
    entity: isCover ? `cover.shutter_${i}` : `light.room_light_${i % 30}`,
    enabled: true,
    layout: {
      mobile: { col_span: isCover ? 4 : 2, row_span: isCover ? 2 : 1, full_width: isCover },
      tablet: { col_span: isCover ? 4 : 2, row_span: isCover ? 2 : 1, full_width: false },
      desktop: { col_span: isCover ? 4 : (i % 5 === 0 ? 3 : 2), row_span: isCover ? 2 : 1, full_width: false },
    },
    options: isCover ? { variant: "standard", show_slider: true } : {},
  });
}

const benchConfig = {
  version: 3,
  revision: 1,
  global: { title: "Bench Home", weather_entity: "sensor.temp_0" },
  appearance: { style: "glass", theme_mode: "dark" },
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
      climate: { enabled: true, temp_sensors: ["sensor.temp_0", "sensor.temp_1"] },
      lights: { enabled: true, entities: Array.from({ length: 10 }, (_, i) => `light.room_light_${i}`) },
      people: { enabled: true, entities: [] },
      media: { enabled: true, players: [] },
      security: { enabled: true, locks: [] },
      energy: { enabled: true, power_entity: "sensor.house_metric_0" },
      covers: { enabled: true, entities: ["cover.shutter_0", "cover.shutter_1"] },
    },
    custom: [
      { id: "c1", entity: "sensor.house_metric_1", name: "Net", unit: "Mbps", precision: 1, enabled: true, visibility: "always", rooms: ["home"] },
      { id: "c2", entity: "sensor.house_metric_2", name: "Solar", unit: "W", precision: 0, enabled: true, visibility: "always", rooms: ["home"] },
    ],
  },
  cameras: { enabled: false, entities: [] },
  views: {
    home: {
      id: "home",
      title: "Home",
      sections: [{ id: "sec_main", type: "custom", title: "Main", visible: true, cards: cards50 }],
    },
  },
  rooms: [],
};

// Benchmark A: Boot WS request count & initial config connect latency
let wsRequestCount = 0;
const bootSamples = [];
for (let iter = 0; iter < 50; iter++) {
  wsRequestCount = 0;
  const mockHass = {
    states,
    connection: {
      async subscribeMessage(cb) {
        wsRequestCount += 1;
        cb({ config: benchConfig, revision: 1 });
        return () => {};
      },
    },
    async callWS() {
      wsRequestCount += 1;
      return { config: benchConfig, revision: 1 };
    },
  };
  const store = new HemmaStore();
  const t0 = performance.now();
  await store.connect(mockHass);
  bootSamples.push(performance.now() - t0);
  store.disconnect();
}

// Benchmark B: EntityWatcher.diffHass + targeted badge & cover DOM update on 500-entity HA table when 1 entity changes
const watcher = new EntityWatcher();
watcher.collectFromConfig(benchConfig, { states });
const { root } = createStubDom();
root.innerHTML = renderCoverCardHtml(cards50[0], states["cover.shutter_0"], { states });
const coverEl = root.querySelector('[data-cover-card="1"]');

const prevHass = { states };
const tickSamples = [];
for (let iter = 0; iter < 500; iter++) {
  const nextStates = {
    ...states,
    "cover.shutter_0": {
      ...states["cover.shutter_0"],
      state: iter % 2 === 0 ? "opening" : "open",
      last_updated: `2026-05-01T10:00:${String(iter % 60).padStart(2, "0")}Z`,
      attributes: { ...states["cover.shutter_0"].attributes, current_position: (iter * 7) % 101 },
    },
  };
  const nextHass = { states: nextStates };
  const t0 = performance.now();
  const changed = watcher.diffHass(prevHass, nextHass);
  const targets = watcher.getTargetsFor(changed);
  for (const tgt of targets) {
    if (tgt === "card:card_0") {
      updateCoverCardDom(coverEl, cards50[0], nextStates["cover.shutter_0"], nextHass);
    } else if (tgt.startsWith("badge:")) {
      evaluateAllBadges(benchConfig, nextHass);
    }
  }
  tickSamples.push(performance.now() - t0);
}

// Benchmark C: Grid layout placement + resize calculation across 50 cards (mobile, tablet, desktop)
const gridSamples = [];
for (let iter = 0; iter < 500; iter++) {
  const t0 = performance.now();
  const resized = resizeCardSpan(cards50[0], "desktop", (iter % 6) + 1, (iter % 3) + 1, false, 12);
  const nextCards = [resized, ...cards50.slice(1)];
  validateGridPlacement(nextCards, 12, "desktop");
  validateGridPlacement(nextCards, 8, "tablet");
  validateGridPlacement(nextCards, 4, "mobile");
  gridSamples.push(performance.now() - t0);
}

const bootStats = stats(bootSamples);
const tickStats = stats(tickSamples);
const gridStats = stats(gridSamples);

console.log("=== Hemma v3 Measured Performance Benchmarks ===");
console.log("\n1. Bundle & Asset Footprint (Before vs After):");
console.log(`   panel/ total      : 3.09 MB (3,092,171 B) -> ${fmtBytes(panelBytes)} (${(((3092171 - panelBytes) / 3092171) * 100).toFixed(1)}% reduction)`);
console.log(`   panel/ boot JS    : ~2.16 MB (incl. 1.44 MB Studio) -> ${fmtBytes(bootPanelBytes)} (editor ${fmtBytes(editorBytes)} lazy-loaded)`);
console.log(`   scripts/ total    : 2.78 MB (2,781,718 B) -> ${fmtBytes(scriptsBytes)} (${(((2781718 - scriptsBytes) / 2781718) * 100).toFixed(1)}% reduction)`);
console.log(`   dashboards/ YAML  : 1.00 MB -> ${fmtBytes(dashboardsBytes)}`);
console.log(`   Boot WS requests  : 9-13 calls -> ${wsRequestCount} call (hemma/config/subscribe)`);

console.log("\n2. Initial Config Load & Store Connect (50 runs):");
console.log(`   avg=${bootStats.avg.toFixed(3)} ms | p50=${bootStats.p50.toFixed(3)} ms | p99=${bootStats.p99.toFixed(3)} ms`);

console.log("\n3. Targeted 500-Entity Hass Tick (diffHass + cover DOM + badge eval, 500 runs):");
console.log(`   avg=${tickStats.avg.toFixed(3)} ms | p50=${tickStats.p50.toFixed(3)} ms | p99=${tickStats.p99.toFixed(3)} ms (60 FPS budget = 16.67 ms)`);

console.log("\n4. Grid Resize + Dense Placement Validation (50 cards × 3 breakpoints, 500 runs):");
console.log(`   avg=${gridStats.avg.toFixed(3)} ms | p50=${gridStats.p50.toFixed(3)} ms | p99=${gridStats.p99.toFixed(3)} ms`);
