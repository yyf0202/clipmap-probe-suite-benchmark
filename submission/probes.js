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
    // geometry: even windowSize forces the (W-1)/2 center offset to differ
    // from W/2 and alignDown-then-subtract variants; edge cameras force
    // origin clamping on both sides of the world.
    {
      id: "geometry-even-window-clamp",
      invariant: "geometry",
      useDefaultConfig: false,
      config: config({
        worldMin: -16,
        worldMax: 16,
        mipCount: 2,
        windowSize: 2,
        topHysteresisRatio: 0.1,
        lruCapacityPerMip: 2,
      }),
      initialCamera: { x: 3, y: -3 },
      operations: [
        { op: "tick", camera: { x: 15, y: 15 }, redrawBudget: 0 },
        { op: "tick", camera: { x: -20, y: -20 }, redrawBudget: 0 },
      ],
    },
    // geometry: default six-mip stack initialized against both world edges;
    // every level's origin, page coords, and bounds must clamp inside.
    {
      id: "geometry-default-edge-init",
      invariant: "geometry",
      useDefaultConfig: true,
      initialCamera: { x: 1023.9, y: -1023.9 },
      operations: [{ op: "snapshot" }],
    },
    // hysteresis: top mip center is at +64 with trigger 74.24 (P/2 + 0.08P).
    // x=138 sits just under the threshold while y=139 crosses it, so the two
    // axes must update independently; the next tick crosses x too; the final
    // stationary tick must produce no origin work.
    {
      id: "hysteresis-per-axis-threshold",
      invariant: "hysteresis",
      useDefaultConfig: true,
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 138, y: 139 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 139, y: 139 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 139, y: 139 }, redrawBudget: 64 },
      ],
    },
    // ring_slots: negative-ward steps exercise floorMod on negative world
    // pages; retained pages must keep their physical slot while only the
    // window cell changes.
    {
      id: "ring-slots-negative-floormod",
      invariant: "ring_slots",
      useDefaultConfig: true,
      initialCamera: { x: -0.1, y: -0.1 },
      operations: [
        { op: "tick", camera: { x: -4.1, y: -0.1 }, redrawBudget: 2 },
        { op: "tick", camera: { x: -8.1, y: -4.1 }, redrawBudget: 2 },
      ],
    },
    // allocation: ids start at 1 assigned mip top->0, then y, then x; the
    // return trip brings pages back via LRU hit, which must still mint new
    // allocation ids rather than resurrect the old ones.
    {
      id: "allocation-hit-rebind-new-ids",
      invariant: "allocation",
      useDefaultConfig: false,
      config: config({
        worldMin: -8,
        worldMax: 16,
        mipCount: 2,
        topHysteresisRatio: 0,
        lruCapacityPerMip: 3,
      }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 6, y: 0 }, redrawBudget: 9 },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 9 },
      ],
    },
    // cache: the tick-2 return must hit all three cached pages; a defective
    // insert-before-query order would evict them first. Tick 3 mixes hits
    // with misses and forces evictions in true LRU order.
    {
      id: "cache-hit-barrier-eviction-order",
      invariant: "cache",
      useDefaultConfig: false,
      config: config({
        worldMin: -8,
        worldMax: 16,
        mipCount: 1,
        topHysteresisRatio: 0,
        lruCapacityPerMip: 3,
      }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 6, y: 0 }, redrawBudget: 9 },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 9 },
        { op: "tick", camera: { x: 10, y: 0 }, redrawBudget: 9 },
      ],
    },
    // cache: with zero capacity, departing ready pages must still be
    // inserted and immediately evicted, producing eviction events.
    {
      id: "cache-zero-capacity-evict-events",
      invariant: "cache",
      useDefaultConfig: false,
      config: config({
        worldMin: -8,
        worldMax: 12,
        mipCount: 1,
        topHysteresisRatio: 0,
        lruCapacityPerMip: 0,
      }),
      initialCamera: { x: 0, y: 0 },
      operations: [{ op: "tick", camera: { x: 6, y: 0 }, redrawBudget: 9 }],
    },
    // pending: debt persists across frames; moving again with debt keeps
    // surviving pendings (same ids) and re-sorts them jointly with new
    // debt; reversing direction cancels departing pendings without caching
    // them; a final stationary tick converges.
    {
      id: "pending-debt-retain-cancel-resort",
      invariant: "pending",
      useDefaultConfig: false,
      config: config({
        worldMin: -8,
        worldMax: 16,
        mipCount: 2,
        topHysteresisRatio: 0,
        lruCapacityPerMip: 2,
      }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 6, y: 0 }, redrawBudget: 1 },
        { op: "tick", camera: { x: 10, y: 0 }, redrawBudget: 1 },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 1 },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 64 },
      ],
    },
    // budget_ordering: zero budget redraws nothing; redraws drain in mip
    // top->0, y, x order across frames; once stable, further ticks do no
    // work and emit no events.
    {
      id: "budget-drain-order-then-stable",
      invariant: "budget_ordering",
      useDefaultConfig: false,
      config: config({
        worldMin: -16,
        worldMax: 32,
        mipCount: 2,
        topHysteresisRatio: 0,
        lruCapacityPerMip: 2,
      }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 13, y: 0 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 13, y: 0 }, redrawBudget: 3 },
        { op: "tick", camera: { x: 13, y: 0 }, redrawBudget: 4 },
        { op: "tick", camera: { x: 13, y: 0 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 13, y: 0 }, redrawBudget: 64 },
      ],
    },
    // snapshot_isolation: mutating the camera object of a tick frame and of
    // a snapshot must not leak into later observations; snapshot must not
    // advance the frame counter.
    {
      id: "snapshot-no-advance-deep-isolation",
      invariant: "snapshot_isolation",
      useDefaultConfig: true,
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4, y: 0 }, redrawBudget: 0 },
        { op: "mutateLastCamera", camera: { x: 999, y: 999 } },
        { op: "snapshot" },
        { op: "mutateLastCamera", camera: { x: -999, y: -999 } },
        { op: "tick", camera: { x: 8, y: 0 }, redrawBudget: 0 },
      ],
    },
    // fingerprint: per-op work counts must be 9 at init, 3 for the outgoing
    // move (only brand-new pages), 0 for the LRU-hit return, and 0 for the
    // snapshot; fingerprints themselves must stay stable across rebinds.
    {
      id: "fingerprint-incremental-work-counts",
      invariant: "fingerprint",
      useDefaultConfig: false,
      config: config({
        worldMin: -8,
        worldMax: 12,
        mipCount: 1,
        topHysteresisRatio: 0,
        lruCapacityPerMip: 3,
      }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 6, y: 0 }, redrawBudget: 9 },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 9 },
        { op: "snapshot" },
      ],
    },
    // schema_api: a minimal run on the default config exposing the exported
    // surface, exact frame shape, level wrapping, and frame numbering.
    {
      id: "schema-default-frame-shape",
      invariant: "schema_api",
      useDefaultConfig: true,
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 1 },
        { op: "snapshot" },
      ],
    },
  ];
}

module.exports = { buildProbeSuite };
