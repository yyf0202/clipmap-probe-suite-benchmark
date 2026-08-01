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
    // geometry: initial origins/pages/cells/bounds at a non-trivial camera.
    // Forces correct CenterOffset=(W-1)/2 and per-mip aligned origins.
    // At cam (0,0) every mip origin = -P (see math), bounds half-open.
    {
      id: "geometry-initial-origins",
      invariant: "geometry",
      useDefaultConfig: true,
      initialCamera: { x: 0, y: 0 },
      operations: [{ op: "snapshot" }],
    },

    // schema_api: default-config construction must expose the exact frame
    // structure with frame number 0 (integer) after initialize, unchanged by a
    // snapshot. Validates exported API shape and frame-number type/value.
    {
      id: "schema-api-default-shape",
      invariant: "schema_api",
      useDefaultConfig: true,
      initialCamera: { x: 0, y: 0 },
      operations: [{ op: "snapshot" }],
    },

    // hysteresis: a small +X move shifts only fine mips; top mip (mip5) center
    // is 64, |4.1-64|=59.9 < triggerDistance 74.24, so top must NOT move.
    // Only mip0 origin changes (-4 -> 0); coarser mips hold.
    {
      id: "hysteresis-top-holds",
      invariant: "hysteresis",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [{ op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 8 }],
    },

    // hysteresis: cross the top trigger. |139-64|=75 > 74.24, so top mip5
    // finally adopts its ideal origin. Distinguishes P/2 vs P/2+hysteresis and
    // (W-1)/2 vs W/2 center math. originUpdates must include mip5.
    {
      id: "hysteresis-top-crosses",
      invariant: "hysteresis",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [{ op: "tick", camera: { x: 139, y: 0 }, redrawBudget: 24 }],
    },

    // ring_slots: physicalSlot = floorMod(worldPage, W). A negative-side move
    // exercises floorMod on negatives (naive % gives wrong sign). One-page +X
    // step at mip0 rebinds the ring column.
    {
      id: "ring-slots-floormod",
      invariant: "ring_slots",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: -0.1, y: -0.1 },
      operations: [{ op: "tick", camera: { x: 4.1, y: -0.1 }, redrawBudget: 8 }],
    },

    // allocation: initialization creates mipCount*W^2 ready allocations with
    // strictly increasing ids ordered top->0, y, x. Then a move mints new ids
    // for rebound slots (LRU hit / miss both allocate new ids).
    {
      id: "allocation-ids-lifecycle",
      invariant: "allocation",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [{ op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 8 }],
    },

    // cache: departing ready pages enter their per-mip LRU as MRU in
    // discardedPages order; a move back should hit them. Move +X one page then
    // back -X: the original pages should be cache hits (identity + ordering).
    {
      id: "cache-hit-on-return",
      invariant: "cache",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 8 },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 8 },
      ],
    },

    // cache: lruCapacityPerMip=0 forces departing ready pages to be inserted
    // then immediately evicted (must emit eviction events, not skip insert).
    {
      id: "cache-zero-capacity-evict",
      invariant: "cache",
      useDefaultConfig: false,
      config: config({ lruCapacityPerMip: 0 }),
      initialCamera: { x: 0, y: 0 },
      operations: [{ op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 8 }],
    },

    // pending: budget too small to redraw all new misses -> pending debt held
    // across frames; a repeated identical tick keeps same pending ids/slots and
    // finishes when budget allows. Stable only when pending empties.
    {
      id: "pending-debt-carryover",
      invariant: "pending",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 1 },
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 1 },
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 8 },
      ],
    },

    // budget_ordering: a multi-mip move (cam 32.1 shifts mips 0..4) with a tiny
    // budget forces scheduling order top->0, y, x and cross-frame stability of
    // redrawn/pending sequencing.
    {
      id: "budget-ordering-multi-mip",
      invariant: "budget_ordering",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 32.1, y: 0 }, redrawBudget: 2 },
        { op: "tick", camera: { x: 32.1, y: 0 }, redrawBudget: 2 },
      ],
    },

    // snapshot_isolation: snapshot must not advance frame nor emit events, and
    // returned camera object must be isolated from internal state. mutateLastCamera
    // must not corrupt the next observation.
    {
      id: "snapshot-frame-isolation",
      invariant: "snapshot_isolation",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "snapshot" },
        { op: "mutateLastCamera", camera: { x: 999, y: 999 } },
        { op: "snapshot" },
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 8 },
      ],
    },

    // fingerprint: only genuinely-new (uninitialized/miss) pages should invoke
    // fingerprintPage. init counts once/page; a move-away-then-back should reuse
    // fingerprints via LRU hit; snapshots and stationary ticks must not compute.
    {
      id: "fingerprint-reuse-counts",
      invariant: "fingerprint",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 8 },
        { op: "snapshot" },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 8 },
      ],
    },
  ];
}

module.exports = { buildProbeSuite };
