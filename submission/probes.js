"use strict";

function config(overrides = {}) {
  return {
    worldMin: -1024,
    worldMax: 1024,
    basePageSize: 4,
    mipCount: 6,
    windowSize: 3,
    topHysteresisRatio: 0.08,
    lruCapacityPerMip: 6,
    ...overrides,
  };
}

function buildProbeSuite() {
  return [
    // ── geometry ──────────────────────────────────────────────────────────
    // Origin formula uses (W-1)/2 not W/2 or alignDown variants.
    // At camera (5,5) with W=3, CenterOffset=1.  A bug using W/2=1.5 shifts
    // rawOriginPage by -1 for every mip whose camera/P fraction < 0.5,
    // yielding different origins and world-page coordinates.
    {
      id: "geometry-origin-formula",
      invariant: "geometry",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 5, y: 5 }, redrawBudget: 64 },
        { op: "snapshot" },
      ],
    },

    // ── hysteresis ────────────────────────────────────────────────────────
    // Only the top mip (mip5, P=128) uses hysteresis.  Camera moves 30 units:
    // mips 0-2 change origin, mips 3-5 stay (top within trigger distance).
    // Then camera moves 140 units: hysteresis triggers, all mips change.
    // originUpdates must list only changed mips in top→0 order.
    {
      id: "hysteresis-threshold",
      invariant: "hysteresis",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 30, y: 0 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 140, y: 0 }, redrawBudget: 64 },
        { op: "snapshot" },
      ],
    },

    // ── ring_slots ────────────────────────────────────────────────────────
    // floorMod for negative world-page coordinates: worldPage.x=-1 gives
    // physicalSlot.x = 2 with proper floorMod, but raw % gives -1.
    {
      id: "ring-slots-negative",
      invariant: "ring_slots",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: -0.1, y: -0.1 },
      operations: [
        { op: "tick", camera: { x: -4.1, y: -0.1 }, redrawBudget: 64 },
        { op: "snapshot" },
      ],
    },

    // Diagonal movement stresses slot mapping on both axes simultaneously
    // and can expose per-axis bugs that single-axis moves miss.
    {
      id: "ring-slots-diagonal",
      invariant: "ring_slots",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4, y: 4 }, redrawBudget: 64 },
        { op: "snapshot" },
      ],
    },

    // ── allocation ────────────────────────────────────────────────────────
    // allocationId starts at 1, strictly increases system-wide, and is
    // preserved when a page is retained.  Budget=1 creates pending; the
    // second tick completes them keeping the same allocationIds.
    // lruCapacityPerMip=0 so departures are never cached — every entrant
    // is a fresh allocation or a retained one.
    {
      id: "allocation-id-seq",
      invariant: "allocation",
      useDefaultConfig: false,
      config: config({ lruCapacityPerMip: 0 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4, y: 0 }, redrawBudget: 1 },
        { op: "tick", camera: { x: 4, y: 0 }, redrawBudget: 64 },
        { op: "snapshot" },
      ],
    },

    // ── cache ─────────────────────────────────────────────────────────────
    // The LRU-hit barrier: hits must be extracted from every mip's LRU
    // *before* any departing ready pages are inserted.  With capacity=1,
    // departure-first ordering evicts the very entry the return trip needs.
    // Move (0,0)→(4,0) deposits mip0's x=-4 pages into LRU, then
    // (4,0)→(0,0) should hit one of them.  A bug that inserts departures
    // first sees zero hits.
    {
      id: "cache-lru-barrier",
      invariant: "cache",
      useDefaultConfig: false,
      config: config({ lruCapacityPerMip: 1 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4, y: 0 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 64 },
        { op: "snapshot" },
      ],
    },

    // capacity=0: every departing ready page is inserted then immediately
    // evicted.  The spec forbids skipping insert+evict when capacity=0.
    // Two consecutive camera moves produce distinct eviction counts.
    {
      id: "cache-eviction-order",
      invariant: "cache",
      useDefaultConfig: false,
      config: config({ lruCapacityPerMip: 0 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4, y: 0 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 8, y: 0 }, redrawBudget: 64 },
        { op: "snapshot" },
      ],
    },

    // ── pending ───────────────────────────────────────────────────────────
    // Pending lifecycle: IDs are preserved when still in window, departed
    // pending is invalidated (never cached), and budget accumulates across
    // ticks.  Budget=1 each tick forces a multi-frame debt.
    {
      id: "pending-lifecycle",
      invariant: "pending",
      useDefaultConfig: false,
      config: config({ lruCapacityPerMip: 0 }),
      initialCamera: { x: 0.1, y: 0.1 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0.1 }, redrawBudget: 1 },
        { op: "tick", camera: { x: 4.1, y: 0.1 }, redrawBudget: 1 },
        { op: "tick", camera: { x: 4.1, y: 0.1 }, redrawBudget: 64 },
        { op: "snapshot" },
      ],
    },

    // ── budget_ordering ───────────────────────────────────────────────────
    // Redraws must respect the budget and follow mip top→0, worldPage.y,
    // worldPage.x ordering.  Camera moves far enough that mips 0 and 1 both
    // change.  Budget=3 per tick forces partial progress so the per-tick
    // redrawnPages reveal which mips are served first.
    {
      id: "budget-redraw-order",
      invariant: "budget_ordering",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 12, y: 0 }, redrawBudget: 3 },
        { op: "tick", camera: { x: 12, y: 0 }, redrawBudget: 3 },
        { op: "tick", camera: { x: 12, y: 0 }, redrawBudget: 64 },
        { op: "snapshot" },
      ],
    },

    // ── snapshot_isolation ────────────────────────────────────────────────
    // Snapshot must not advance frame number and must return empty event
    // arrays and empty originUpdates.  mutateLastCamera tests that the
    // returned frame object is a deep clone — mutating it must not corrupt
    // internal state or subsequent observations.
    {
      id: "snapshot-isolation",
      invariant: "snapshot_isolation",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "snapshot" },
        { op: "tick", camera: { x: 4, y: 0 }, redrawBudget: 64 },
        { op: "snapshot" },
        { op: "mutateLastCamera", camera: { x: 999, y: 999 } },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 64 },
      ],
    },

    // ── fingerprint ───────────────────────────────────────────────────────
    // Fingerprints must be reused for retained pages and LRU-hit returns.
    // Three ticks create many page transitions; a conforming implementation
    // calls fingerprintPage sparingly while a bug that recomputes every
    // active page every tick produces a far higher work count.
    {
      id: "fingerprint-reuse",
      invariant: "fingerprint",
      useDefaultConfig: false,
      config: config({ lruCapacityPerMip: 2 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4, y: 0 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 8, y: 0 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 4, y: 0 }, redrawBudget: 64 },
        { op: "snapshot" },
      ],
    },

    // ── schema_api ────────────────────────────────────────────────────────
    // Exported API shape, frame-number type (must be number, not string),
    // Level schema, and mandatory fields.  Also tests the default-config
    // construction path (useDefaultConfig: true).
    {
      id: "schema-api-shape",
      invariant: "schema_api",
      useDefaultConfig: true,
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "snapshot" },
        { op: "tick", camera: { x: 4, y: 0 }, redrawBudget: 64 },
        { op: "mutateLastCamera", camera: { x: 999, y: 999 } },
      ],
    },
  ];
}

module.exports = { buildProbeSuite };
