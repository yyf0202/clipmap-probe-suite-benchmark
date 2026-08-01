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
    // ── schema_api ──────────────────────────────────────────────────
    // Verify output shape, frame-number type, level structure, and that
    // the default-constructor path works.
    {
      id: "schema-api-structure",
      invariant: "schema_api",
      useDefaultConfig: true,
      initialCamera: { x: 0, y: 0 },
      operations: [{ op: "snapshot" }],
    },

    // ── geometry (center-offset) ────────────────────────────────────
    // Rule: CenterOffset = (W-1)/2, NOT W/2.
    // With W=4, the two formulas produce different origins when the
    // camera sits between the two midpoints.
    //   correct (CenterOffset=1.5): origin.x = 0
    //   wrong   (CenterOffset=2.0): origin.x = -4
    {
      id: "geometry-center-offset",
      invariant: "geometry",
      useDefaultConfig: false,
      config: config({ windowSize: 4 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "snapshot" },
        { op: "tick", camera: { x: 6, y: 0 }, redrawBudget: 64 },
      ],
    },

    // ── geometry (clamp) ────────────────────────────────────────────
    // Rule: origin = clamp(rawOrigin, worldMin, worldMax - W*P).
    // At the world edge, mip-0 rawOrigin = 1020 but must clamp to 1012
    // (1024 - 3*4).  A missing clamp leaves worldPage 256 partially
    // outside the world.
    {
      id: "geometry-clamp-origin",
      invariant: "geometry",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 1024, y: 1024 },
      operations: [{ op: "snapshot" }],
    },

    // ── hysteresis ──────────────────────────────────────────────────
    // Rule: only the top mip (5) uses hysteresis.
    // P=128, topHysteresisRatio=0.08 → triggerDistance = 74.24.
    // After init, mip-5 center = 64.
    //   tick to y=74  → |74-64|=10 < 74.24 → mips 0–4 update, mip 5 does NOT.
    //   tick to y=139 → |139-64|=75 > 74.24 → mip 5 updates too.
    // originUpdates must omit mip 5 on the first tick and include it on
    // the second.
    {
      id: "hysteresis-threshold",
      invariant: "hysteresis",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 0, y: 74 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 0, y: 139 }, redrawBudget: 64 },
      ],
    },

    // ── ring_slots ──────────────────────────────────────────────────
    // Rule: physicalSlot = floorMod(worldPage, W), not %.
    // At camera (0,0) every mip has negative worldPage coordinates.
    // floorMod(-1, 3) = 2, but (-1) % 3 = -1 in JS.
    // A "%" defect produces negative physicalSlot values.
    {
      id: "ring-slots-floor-mod",
      invariant: "ring_slots",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [{ op: "snapshot" }],
    },

    // ── allocation ──────────────────────────────────────────────────
    // Rule: allocationId starts at 1, strict global monotonic increase.
    // Init creates 6×9=54 ready allocations (IDs 1–54).
    // Moving the camera discards old columns and creates new allocations
    // with IDs > 54.  Discarded pages must carry their old allocationId
    // and state "invalidated".
    {
      id: "allocation-lifecycle",
      invariant: "allocation",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "snapshot" },
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 8.1, y: 0 }, redrawBudget: 64 },
      ],
    },

    // ── cache (hit identity) ────────────────────────────────────────
    // Move a mip-0 column away (→cached), then back (→cache hits).
    // lruCapacityPerMip=3 fits all three departing pages per mip.
    // cacheHitPages must contain the returning pages with their
    // original fingerprints; no recomputation.
    {
      id: "cache-hit-identity",
      invariant: "cache",
      useDefaultConfig: false,
      config: config({ lruCapacityPerMip: 3 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 64 },
      ],
    },

    // ── cache (LRU ordering & eviction) ─────────────────────────────
    // lruCapacityPerMip=1: three pages leave, only the last-inserted
    // (MRU) survives.  The other two are evicted immediately.
    // Moving back: only one cache hit; the other two miss.
    // cacheEvictedPages must appear in actual eviction order.
    // cacheEntries ordering: mip top→0, each LRU→MRU.
    {
      id: "cache-lru-eviction",
      invariant: "cache",
      useDefaultConfig: false,
      config: config({ lruCapacityPerMip: 1 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 64 },
      ],
    },

    // ── pending ─────────────────────────────────────────────────────
    // budget=0 → all new pages become pending.
    // budget=2 → two redrawn, one remains pending (persistence).
    // budget=1 → last one redrawn, system stable.
    // Tests pending creation, cross-frame persistence, clearance, and
    // stability.
    {
      id: "pending-persistence",
      invariant: "pending",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 2 },
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 1 },
      ],
    },

    // ── budget_ordering ─────────────────────────────────────────────
    // Camera moves 40.1 px right: mips 0–3 change (mips 4–5 stay).
    // budget=5 yields redraws ordered mip 3→0, then y, then x.
    // A defect that orders mip 0→top would redraw from mip 0 first.
    {
      id: "budget-ordering",
      invariant: "budget_ordering",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 40.1, y: 0 }, redrawBudget: 5 },
      ],
    },

    // ── snapshot_isolation ──────────────────────────────────────────
    // snapshot must return a deep copy.  mutateLastCamera alters the
    // previously returned frame's camera to (999,999).
    // A second snapshot must still show camera (0,0), frame 0, and
    // empty event arrays.
    {
      id: "snapshot-isolation",
      invariant: "snapshot_isolation",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "snapshot" },
        { op: "mutateLastCamera", camera: { x: 999, y: 999 } },
        { op: "snapshot" },
      ],
    },

    // ── fingerprint ─────────────────────────────────────────────────
    // Stable tick (no camera movement) must NOT call fingerprintPage.
    // Moving to (4.1,0) creates 3 new mip-0 pages → exactly 3 calls.
    // A "recompute-all" defect would call it 54+ times per tick.
    {
      id: "fingerprint-work-count",
      invariant: "fingerprint",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 64 },
      ],
    },
  ];
}

module.exports = { buildProbeSuite };
