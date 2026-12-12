import test from "node:test";
import assert from "node:assert/strict";

import {
  SIZE_PRESETS,
  getBreakpoint,
  resolveGridConfig,
  resolveCardSpan,
  computeCardDensityClass,
  buildGridCssVars,
  buildCardGridStyle,
  validateGridPlacement,
  normalizeSection,
  createCustomSection,
  renameSection,
  updateSection,
  deleteSection,
  reorderSections,
  moveCardInSections,
  resizeCardSpan,
  applySizePreset,
  renderSectionHeaderHtml,
} from "../../custom_components/hemma/panel/native-grid.js";

test("arbitrary valid card dimensions and presets resolve accurately", () => {
  const dimensions = [
    [1, 1],
    [2, 1],
    [2, 2],
    [3, 2],
    [4, 1],
    [4, 2],
    [6, 3],
    [5, 4],
  ];
  for (const [c, r] of dimensions) {
    const card = { id: `c_${c}x${r}`, layout: { desktop: { col_span: c, row_span: r, full_width: false } } };
    const span = resolveCardSpan(card, 12, "desktop");
    assert.equal(span.col_span, c);
    assert.equal(span.row_span, r);
    assert.equal(span.full_width, false);
    assert.equal(span.clamped, false);
  }

  // Small & Large convenience presets
  let card = { id: "c1", layout: {} };
  card = applySizePreset(card, "desktop", "small", 12);
  assert.deepEqual(card.layout.desktop, { col_span: 2, row_span: 1, full_width: false });
  card = applySizePreset(card, "desktop", "large", 12);
  assert.deepEqual(card.layout.desktop, { col_span: 4, row_span: 2, full_width: false });
  assert.ok(SIZE_PRESETS["6x3"]);
});

test("full-width mobile cards occupy 4/4 cols with zero horizontal overflow", () => {
  const card = resizeCardSpan({ id: "garage" }, "mobile", 4, 2, true, 4);
  const span = resolveCardSpan(card, 4, "mobile");
  assert.equal(span.col_span, 4);
  assert.equal(span.row_span, 2);
  assert.equal(span.full_width, true);
  assert.equal(computeCardDensityClass(span.col_span, span.row_span, 4), "hgrid-full");

  const style = buildCardGridStyle(span, 4);
  assert.match(style, /grid-column: span 4;/);
  assert.match(style, /min-width: 0;/);
  assert.match(style, /max-width: 100%;/);
});

test("independent responsive overrides for mobile, tablet, and desktop", () => {
  let card = { id: "cover_1", entity: "cover.garage_door", layout: {} };
  card = resizeCardSpan(card, "mobile", 4, 2, true, 4);
  card = resizeCardSpan(card, "tablet", 4, 2, false, 8);
  card = resizeCardSpan(card, "desktop", 6, 3, false, 12);

  assert.deepEqual(resolveCardSpan(card, 4, "mobile"), { col_span: 4, row_span: 2, full_width: true, clamped: false });
  assert.deepEqual(resolveCardSpan(card, 8, "tablet"), { col_span: 4, row_span: 2, full_width: false, clamped: false });
  assert.deepEqual(resolveCardSpan(card, 12, "desktop"), { col_span: 6, row_span: 3, full_width: false, clamped: false });

  // Modifying mobile does NOT alter tablet or desktop
  card = resizeCardSpan(card, "mobile", 2, 1, false, 4);
  assert.equal(card.layout.tablet.col_span, 4);
  assert.equal(card.layout.desktop.col_span, 6);
});

test("section CRUD, renaming built-in & custom sections without touching HA IDs, visibility, collapsible & grid density", () => {
  let sections = [
    normalizeSection({ id: "sec_favorites", type: "favorites", title: "Favorites", cards: [{ id: "c1", entity: "light.kitchen" }] }),
    normalizeSection({ id: "sec_cameras", type: "cameras", title: "Cameras", collapsible: true }),
    normalizeSection({ id: "sec_rooms", type: "room", room_id: "living_room", title: "Living Room", cards: [] }),
  ];

  // Create custom section
  const custom = createCustomSection({ title: "Entrance & Garage", icon: "mdi:garage" });
  assert.equal(custom.type, "custom");
  assert.match(custom.id, /^sec_entrance_garage_/);
  sections = [...sections, custom];

  // Rename built-in Favorites & custom section -> IDs, room_id, and card entity IDs are UNTOUCHED!
  sections = renameSection(sections, "sec_favorites", "Quick Controls");
  sections = renameSection(sections, "sec_rooms", "Main Lounge");
  sections = renameSection(sections, custom.id, "Garage & Gates");

  assert.equal(sections[0].id, "sec_favorites");
  assert.equal(sections[0].title, "Quick Controls");
  assert.equal(sections[0].cards[0].entity, "light.kitchen");
  assert.equal(sections[2].room_id, "living_room");
  assert.equal(sections[2].title, "Main Lounge");
  assert.equal(sections[3].id, custom.id);
  assert.equal(sections[3].title, "Garage & Gates");

  // Reorder sections
  sections = reorderSections(sections, custom.id, "sec_favorites");
  assert.equal(sections[0].id, custom.id);

  // Move card across sections
  sections = moveCardInSections(sections, "c1", custom.id, 0);
  assert.equal(sections[0].cards[0].id, "c1");
  assert.equal(sections.find((s) => s.id === "sec_favorites").cards.length, 0);

  // Heading visibility & collapsible & section-specific grid density
  sections = updateSection(sections, custom.id, {
    show_heading: false,
    collapsible: true,
    collapsed_default: true,
    grid_columns: { mobile: 2, tablet: 6, desktop: 8 },
  });
  const updated = sections[0];
  assert.equal(updated.show_heading, false);
  assert.equal(updated.collapsible, true);
  assert.equal(updated.collapsed_default, true);
  assert.equal(renderSectionHeaderHtml(updated, { editMode: false }), "");
  assert.ok(renderSectionHeaderHtml(updated, { editMode: true }).includes("Heading hidden"));

  const resolvedDesk = resolveGridConfig({ grid: { breakpoints: { desktop: { columns: 12, row_height: 72, gap: 12 } } } }, updated, "desktop");
  assert.equal(resolvedDesk.columns, 8);
  assert.match(buildGridCssVars(resolvedDesk), /--hgrid-cols: 8;/);

  // Delete section
  sections = deleteSection(sections, "sec_cameras");
  assert.equal(sections.some((s) => s.id === "sec_cameras"), false);
});

test("dense placement validator guarantees ZERO overlaps and ZERO overflows across mobile, tablet, desktop", () => {
  const cards = [
    { id: "c1", layout: { mobile: { col_span: 4, row_span: 2, full_width: true }, tablet: { col_span: 4, row_span: 2 }, desktop: { col_span: 6, row_span: 3 } } },
    { id: "c2", layout: { mobile: { col_span: 2, row_span: 1 }, tablet: { col_span: 2, row_span: 2 }, desktop: { col_span: 3, row_span: 2 } } },
    { id: "c3", layout: { mobile: { col_span: 2, row_span: 2 }, tablet: { col_span: 6, row_span: 1 }, desktop: { col_span: 3, row_span: 1 } } },
    { id: "c4", layout: { mobile: { col_span: 5, row_span: 1 }, tablet: { col_span: 10, row_span: 1 }, desktop: { col_span: 16, row_span: 2 } } }, // oversized -> must clamp safely!
    { id: "c5", layout: { mobile: { col_span: 1, row_span: 1 }, tablet: { col_span: 1, row_span: 1 }, desktop: { col_span: 1, row_span: 1 } } },
  ];

  for (const [bp, cols] of [["mobile", 4], ["tablet", 8], ["desktop", 12]]) {
    const res = validateGridPlacement(cards, cols, bp);
    assert.equal(res.placements.length, 5);
    assert.deepEqual(res.overflows, []);
    assert.deepEqual(res.overlaps, []);
    const c4 = res.placements.find((p) => p.id === "c4");
    assert.equal(c4.colSpan, cols);
    assert.equal(c4.clamped, true);
  }

  // Breakpoint resolver
  assert.equal(getBreakpoint(390, true), "mobile");
  assert.equal(getBreakpoint(834, true), "tablet");
  assert.equal(getBreakpoint(1440, false), "desktop");
});
