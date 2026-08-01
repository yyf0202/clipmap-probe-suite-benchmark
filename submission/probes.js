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
    // schema_api: default config must be accepted with no argument; frame
    // numbers are integers, tick advances frame, snapshot does not.
    {
      id: "schema-default-frame-numbers",
      invariant: "schema_api",
      useDefaultConfig: true,
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "snapshot" },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 0 },
        { op: "snapshot" },
      ],
    },

    // geometry: even windowSize forces CenterOffset=(W-1)/2 to differ from
    // W/2-based formulas; out-of-world cameras force camera clamp plus
    // origin clamp at both world edges.
    {
      id: "geometry-even-window-edge-clamp",
      invariant: "geometry",
      useDefaultConfig: false,
      config: config({
        worldMin: -64,
        worldMax: 64,
        mipCount: 3,
        windowSize: 2,
        topHysteresisRatio: 0,
        lruCapacityPerMip: 0,
      }),
      initialCamera: { x: 2, y: 2 },
      operations: [
        { op: "tick", camera: { x: 100, y: 100 }, redrawBudget: 0 },
        { op: "tick", camera: { x: -100, y: -100 }, redrawBudget: 0 },
      ],
    },

    // hysteresis: only the top mip lags, per axis, with strict > on
    // triggerDistance = P/2 + P*ratio. Camera 12 lands exactly on the
    // threshold (no update), 12.1 crosses it (x-axis-only update).
    {
      id: "hysteresis-top-threshold-axis",
      invariant: "hysteresis",
      useDefaultConfig: false,
      config: config({
        worldMin: -64,
        worldMax: 64,
        mipCount: 2,
        windowSize: 3,
        topHysteresisRatio: 0.5,
        lruCapacityPerMip: 0,
      }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 12, y: 0 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 12.1, y: 0 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 0 },
        { op: "snapshot" },
      ],
    },

    // ring_slots: negative world pages expose floorMod vs truncating-mod
    // bugs in physicalSlot; stepping the window one page at a time in the
    // negative direction rotates slot bindings.
    {
      id: "ring-slots-negative-floormod",
      invariant: "ring_slots",
      useDefaultConfig: false,
      config: config({
        worldMin: -64,
        worldMax: 64,
        mipCount: 2,
        windowSize: 3,
        topHysteresisRatio: 0,
        lruCapacityPerMip: 0,
      }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: -4.1, y: 0 }, redrawBudget: 0 },
        { op: "tick", camera: { x: -8.1, y: 0 }, redrawBudget: 0 },
      ],
    },

    // allocation: new ids must be system-monotonic and assigned mip top->0,
    // then worldPage.y, then worldPage.x; retained pending pages keep ids;
    // stationary ticks must not duplicate or renumber allocations.
    {
      id: "allocation-id-order-retention",
      invariant: "allocation",
      useDefaultConfig: false,
      config: config({
        worldMin: -32,
        worldMax: 32,
        mipCount: 2,
        windowSize: 2,
        topHysteresisRatio: 0,
        lruCapacityPerMip: 0,
      }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 8.1, y: 0 }, redrawBudget: 2 },
        { op: "snapshot" },
      ],
    },

    // cache: the hit barrier must remove all incoming hits before any
    // departure insertion; eviction order follows real insert order;
    // partial hits and misses mix after evictions.
    {
      id: "cache-hit-barrier-eviction-order",
      invariant: "cache",
      useDefaultConfig: false,
      config: config({
        worldMin: -64,
        worldMax: 64,
        mipCount: 2,
        windowSize: 2,
        topHysteresisRatio: 0,
        lruCapacityPerMip: 2,
      }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 4 },
        { op: "tick", camera: { x: 8.1, y: 0 }, redrawBudget: 4 },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 4 },
        { op: "tick", camera: { x: 8.1, y: 0 }, redrawBudget: 4 },
      ],
    },

    // cache: with capacity 0, departing ready pages are still inserted and
    // immediately evicted, producing cacheEvictedPages events and an empty
    // cache; nothing may be skipped or silently cached.
    {
      id: "cache-zero-capacity-evict-events",
      invariant: "cache",
      useDefaultConfig: false,
      config: config({
        worldMin: -64,
        worldMax: 64,
        mipCount: 2,
        windowSize: 2,
        topHysteresisRatio: 0,
        lruCapacityPerMip: 0,
      }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 4 },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 4 },
      ],
    },

    // pending: departing pending pages are invalidated without entering the
    // LRU, retained pending pages keep identity, new misses queue new
    // pendings, and the unified debt is consumed in mip top->0, y, x order.
    {
      id: "pending-depart-retain-redraw",
      invariant: "pending",
      useDefaultConfig: false,
      config: config({
        worldMin: -64,
        worldMax: 64,
        mipCount: 2,
        windowSize: 2,
        topHysteresisRatio: 0,
        lruCapacityPerMip: 2,
      }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 8.1, y: 0 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 12.1, y: 0 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 12.1, y: 0 }, redrawBudget: 3 },
        { op: "snapshot" },
      ],
    },

    // budget_ordering: debt spans all three mips; each frame redraws at
    // most the budget, in mip top->0 order, and once stable a positive
    // budget redraws nothing.
    {
      id: "budget-cross-mip-order-stability",
      invariant: "budget_ordering",
      useDefaultConfig: false,
      config: config({
        worldMin: -64,
        worldMax: 64,
        mipCount: 3,
        windowSize: 2,
        topHysteresisRatio: 0,
        lruCapacityPerMip: 2,
      }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 8.1, y: 0 }, redrawBudget: 2 },
        { op: "tick", camera: { x: 8.1, y: 0 }, redrawBudget: 2 },
        { op: "tick", camera: { x: 8.1, y: 0 }, redrawBudget: 2 },
        { op: "tick", camera: { x: 8.1, y: 0 }, redrawBudget: 2 },
        { op: "tick", camera: { x: 8.1, y: 0 }, redrawBudget: 4 },
      ],
    },

    // fingerprint: per-op work counts must be 0 for snapshot/stationary
    // tick, exactly the miss count for new pages, and 0 when every incoming
    // page is an LRU hit (fingerprints are reused, never recomputed).
    {
      id: "fingerprint-incremental-work-counts",
      invariant: "fingerprint",
      useDefaultConfig: false,
      config: config({
        worldMin: -32,
        worldMax: 32,
        mipCount: 2,
        windowSize: 2,
        topHysteresisRatio: 0,
        lruCapacityPerMip: 4,
      }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "snapshot" },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 4 },
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 4 },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 4 },
      ],
    },

    // snapshot_isolation: mutating the camera object of a returned tick
    // frame or snapshot frame must not corrupt internal state; later
    // observations keep the true camera and frame number.
    {
      id: "snapshot-mutation-isolation",
      invariant: "snapshot_isolation",
      useDefaultConfig: false,
      config: config({
        worldMin: -32,
        worldMax: 32,
        mipCount: 2,
        windowSize: 2,
        topHysteresisRatio: 0,
        lruCapacityPerMip: 2,
      }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 0 },
        { op: "mutateLastCamera", camera: { x: 999, y: 999 } },
        { op: "snapshot" },
        { op: "mutateLastCamera", camera: { x: -999, y: -999 } },
        { op: "snapshot" },
        { op: "snapshot" },
      ],
    },

    // allocation: a page returning via LRU hit is a fresh slot binding and
    // must receive a brand-new allocationId, never the id it had before.
    {
      id: "allocation-hit-rebind-new-id",
      invariant: "allocation",
      useDefaultConfig: false,
      config: config({
        worldMin: -64,
        worldMax: 64,
        mipCount: 2,
        windowSize: 2,
        topHysteresisRatio: 0,
        lruCapacityPerMip: 4,
      }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 4 },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 4 },
      ],
    },
  ];
}

module.exports = { buildProbeSuite };
