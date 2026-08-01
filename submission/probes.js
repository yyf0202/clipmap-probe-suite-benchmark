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

function tick(camera, redrawBudget) {
  return { op: "tick", camera, redrawBudget };
}

function buildProbeSuite() {
  return [
    // geometry: even window (CenterOffset = (W-1)/2) + origin clamping at world edge.
    // camera 2/6 have camera/P fractional parts in [0.5,1) where W/2 or
    // alignDown-then-subtract formulas yield a different origin than the spec.
    // camera 1020 pushes mip0/mip1 ideal origins past worldMax - W*P.
    {
      id: "geometry-even-w-origin-and-clamp",
      invariant: "geometry",
      useDefaultConfig: false,
      config: config({ mipCount: 2, windowSize: 2, topHysteresisRatio: 0 }),
      initialCamera: { x: 2, y: 2 },
      operations: [
        { op: "snapshot" },
        tick({ x: 6, y: 6 }, 0),
        tick({ x: 1020, y: 0 }, 0),
        { op: "snapshot" },
      ],
    },

    // hysteresis: top mip must lag inside triggerDistance and emit origin-update
    // events only when it truly adopts a new origin. camera 4.3 stays within
    // |camera-center| < P/2 + P*ratio so origin must remain -4; camera 6 triggers.
    {
      id: "top-mip-hysteresis-lag-window",
      invariant: "hysteresis",
      useDefaultConfig: false,
      config: config({ mipCount: 1, windowSize: 3, topHysteresisRatio: 0.08 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        tick({ x: 4.3, y: 0 }, 0),
        { op: "snapshot" },
        tick({ x: 6, y: 0 }, 0),
        { op: "snapshot" },
      ],
    },

    // ring_slots: physicalSlot = floorMod(worldPage, W) differs from windowCell
    // when the window origin is not a multiple of W pages (init origin -4 -> cell 0
    // holds worldPage -1 whose slot is 2). A shift must keep retained slots stable.
    {
      id: "ring-slot-floor-mod-negative",
      invariant: "ring_slots",
      useDefaultConfig: false,
      config: config({ mipCount: 1, windowSize: 3, topHysteresisRatio: 0 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "snapshot" },
        tick({ x: 8, y: 0 }, 0),
        { op: "snapshot" },
        tick({ x: 40, y: 0 }, 0),
      ],
    },

    // allocation: system-wide strictly-increasing allocationId assigned in
    // Mip top->0, worldPage.y, worldPage.x order; retained pages keep their id;
    // new allocations on later ticks keep counting (no per-mip restart).
    {
      id: "allocation-id-global-monotonic",
      invariant: "allocation",
      useDefaultConfig: false,
      config: config({ mipCount: 2, windowSize: 3, topHysteresisRatio: 0 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "snapshot" },
        tick({ x: 8, y: 0 }, 0),
        { op: "snapshot" },
        tick({ x: 16, y: 0 }, 0),
        { op: "snapshot" },
      ],
    },

    // cache: LRU reservation barrier. After building LRU=[3,4] at origin 20,
    // returning to origin 12 must reserve the hits 3,4 BEFORE inserting departed
    // pages 6,7; an interleaved/insert-first implementation evicts the would-be
    // hits (3,4) and re-creates them as misses.
    {
      id: "lru-reservation-barrier",
      invariant: "cache",
      useDefaultConfig: false,
      config: config({ mipCount: 1, windowSize: 3, topHysteresisRatio: 0, lruCapacityPerMip: 2 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        tick({ x: 8, y: 0 }, 64),
        tick({ x: 16, y: 0 }, 64),
        tick({ x: 24, y: 0 }, 64),
        tick({ x: 16, y: 0 }, 64),
        { op: "snapshot" },
      ],
    },

    // pending: debt persists across frames; when the window moves, a retained
    // pending keeps its identity while a departed pending is invalidated and must
    // NOT enter the LRU; new misses are re-sorted and consumed within budget.
    {
      id: "pending-debt-window-move",
      invariant: "pending",
      useDefaultConfig: false,
      config: config({ mipCount: 1, windowSize: 3, topHysteresisRatio: 0 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        tick({ x: 8, y: 0 }, 1),
        { op: "snapshot" },
        tick({ x: 40, y: 0 }, 1),
        { op: "snapshot" },
        tick({ x: 40, y: 0 }, 2),
        tick({ x: 40, y: 0 }, 0),
      ],
    },

    // budget_ordering: a budget-1 tick that moves both mips must emit
    // originUpdates top->0 (mip1 before mip0) and redraw the coarse mip's first
    // page; once stable a stationary tick must redraw nothing.
    {
      id: "origin-update-redraw-ordering",
      invariant: "budget_ordering",
      useDefaultConfig: false,
      config: config({ mipCount: 2, windowSize: 3, topHysteresisRatio: 0 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        tick({ x: 16, y: 0 }, 1),
        { op: "snapshot" },
        tick({ x: 16, y: 0 }, 64),
        tick({ x: 16, y: 0 }, 0),
      ],
    },

    // snapshot_isolation: snapshot must not advance the frame number and the
    // returned camera must be deeply isolated: mutateLastCamera writes to the
    // last returned frame only and must not corrupt the internal camera.
    {
      id: "snapshot-frame-camera-isolation",
      invariant: "snapshot_isolation",
      useDefaultConfig: true,
      initialCamera: { x: 5, y: 5 },
      operations: [
        { op: "snapshot" },
        { op: "mutateLastCamera", camera: { x: 999, y: 999 } },
        { op: "snapshot" },
        tick({ x: 5, y: 5 }, 0),
      ],
    },

    // fingerprint: fingerprintPage must be called exactly once per brand-new LRU
    // miss page, never for retained pages, LRU hits, snapshots, or stationary
    // ticks. Per-operation work counts expose over/under-computation.
    {
      id: "fingerprint-reuse-work-count",
      invariant: "fingerprint",
      useDefaultConfig: false,
      config: config({ mipCount: 1, windowSize: 3, topHysteresisRatio: 0 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        tick({ x: 8, y: 0 }, 64),
        { op: "snapshot" },
        tick({ x: 8, y: 0 }, 0),
        tick({ x: 16, y: 0 }, 64),
        tick({ x: 8, y: 0 }, 64),
        { op: "snapshot" },
      ],
    },

    // schema_api: a rich tick (origin updates, discards, cache inserts/evictions,
    // redraws, pending) plus snapshots forces every frame array/Level/page field
    // contract to be exercised; frame number and object shapes are checked.
    {
      id: "schema-frame-shape-rich",
      invariant: "schema_api",
      useDefaultConfig: false,
      config: config({ mipCount: 2, windowSize: 3, topHysteresisRatio: 0, lruCapacityPerMip: 2 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "snapshot" },
        tick({ x: 8, y: 0 }, 1),
        tick({ x: 16, y: 0 }, 64),
        { op: "snapshot" },
      ],
    },

    // geometry (default config): all six mips initialized from ideal origin at a
    // large camera, then a jump to the world edge clamps origins to
    // [worldMin, worldMax - W*P] so every page stays fully inside the world.
    {
      id: "geometry-clamp-at-world-edge-default",
      invariant: "geometry",
      useDefaultConfig: true,
      initialCamera: { x: 600, y: -600 },
      operations: [
        { op: "snapshot" },
        tick({ x: 1010, y: -1010 }, 0),
        { op: "snapshot" },
      ],
    },

    // cache: capacity-0 LRU still inserts each departed ready page and then
    // immediately evicts it, so cacheEvictedPages must reflect every departure.
    {
      id: "cache-zero-capacity-insert-evict",
      invariant: "cache",
      useDefaultConfig: false,
      config: config({ mipCount: 1, windowSize: 3, topHysteresisRatio: 0, lruCapacityPerMip: 0 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        tick({ x: 8, y: 0 }, 64),
        tick({ x: 16, y: 0 }, 64),
        { op: "snapshot" },
      ],
    },
  ];
}

module.exports = { buildProbeSuite };
