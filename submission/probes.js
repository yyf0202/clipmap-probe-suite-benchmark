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

// A compact world used for cache/allocation/pending probes: mipCount=2 (top=1),
// P0=4, P1=8, span=32 divides by both and holds >=3 pages per mip. Small LRU
// capacity so a single move triggers insert + eviction deterministically.
function smallWorld(overrides = {}) {
  return {
    worldMin: -16,
    worldMax: 16,
    basePageSize: 4,
    mipCount: 2,
    windowSize: 3,
    topHysteresisRatio: 0.08,
    lruCapacityPerMip: 1,
    ...overrides,
  };
}

function buildProbeSuite() {
  return [
    // schema_api: default construction, exact frame shape and frame-number 0.
    {
      id: "schema-default-init",
      invariant: "schema_api",
      useDefaultConfig: true,
      initialCamera: { x: 0, y: 0 },
      operations: [{ op: "snapshot" }],
    },

    // geometry: even windowSize forces CenterOffset=(W-1)/2 (=1.5), not W/2.
    // cam=6.1 -> mip0 origin 0 (correct) vs -4 (wrong). Also checks bounds/cells.
    {
      id: "geometry-center-offset",
      invariant: "geometry",
      useDefaultConfig: false,
      config: {
        worldMin: -64,
        worldMax: 64,
        basePageSize: 4,
        mipCount: 2,
        windowSize: 4,
        topHysteresisRatio: 0.08,
        lruCapacityPerMip: 4,
      },
      initialCamera: { x: 6.1, y: 6.1 },
      operations: [{ op: "snapshot" }],
    },

    // geometry: clamp of origin at the world's far edge (origin capped at
    // worldMax - W*P). Camera pushed to +worldMax must not run pages out of bounds.
    {
      id: "geometry-edge-clamp",
      invariant: "geometry",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 1024, y: 1024 },
      operations: [{ op: "snapshot" }],
    },

    // ring_slots: physicalSlot = floorMod(worldPage, W). Negative world pages
    // distinguish floorMod (0..W-1) from a raw % that yields negatives.
    {
      id: "ring-slots-negative",
      invariant: "ring_slots",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: -0.1, y: -0.1 },
      operations: [{ op: "tick", camera: { x: -4.1, y: -8.1 }, redrawBudget: 8 }],
    },

    // hysteresis: top mip (mip5, P=128, center@0=64, trigger=74.24). cam=138 keeps
    // top origin (no update), cam=139 crosses trigger and updates only the top mip.
    {
      id: "hysteresis-top-boundary",
      invariant: "hysteresis",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 138, y: 0 }, redrawBudget: 16 },
        { op: "tick", camera: { x: 139, y: 0 }, redrawBudget: 16 },
      ],
    },

    // allocation: initialize makes mipCount*W^2 ready allocations with ids from 1
    // strictly increasing; a shift retains overlapping pages' ids and mints new
    // ids for entrants, allocated top->0, y, x.
    {
      id: "allocation-shift-ids",
      invariant: "allocation",
      useDefaultConfig: false,
      config: smallWorld({ lruCapacityPerMip: 4 }),
      initialCamera: { x: 0, y: 0 },
      operations: [{ op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 16 }],
    },

    // cache: move away then back. Leaving ready pages enter LRU; return is a hit
    // (reused entry) rather than a fresh miss. Tests hit/entry identity + ordering.
    {
      id: "cache-hit-roundtrip",
      invariant: "cache",
      useDefaultConfig: false,
      config: smallWorld({ lruCapacityPerMip: 4 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 16 },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 16 },
      ],
    },

    // cache: capacity 1 forces insert-then-evict on the same tick when >1 ready
    // page leaves a mip; cacheEvictedPages must reflect actual eviction order.
    {
      id: "cache-evict-order",
      invariant: "cache",
      useDefaultConfig: false,
      config: smallWorld({ lruCapacityPerMip: 1 }),
      initialCamera: { x: 0, y: 0 },
      operations: [{ op: "tick", camera: { x: 4.1, y: 4.1 }, redrawBudget: 16 }],
    },

    // pending: budget=1 leaves entrants pending across frames; a second tick with
    // budget=1 drains more. Pending scheduled top->0,y,x and carried by id.
    {
      id: "pending-carried-debt",
      invariant: "pending",
      useDefaultConfig: false,
      config: smallWorld({ lruCapacityPerMip: 4 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 4.1 }, redrawBudget: 1 },
        { op: "tick", camera: { x: 4.1, y: 4.1 }, redrawBudget: 1 },
      ],
    },

    // budget_ordering: after a move under-served by budget, holding the camera
    // still with positive budget must converge in finite frames; once stable a
    // further tick redraws nothing.
    {
      id: "budget-converge-stable",
      invariant: "budget_ordering",
      useDefaultConfig: false,
      config: smallWorld({ lruCapacityPerMip: 4 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 4.1 }, redrawBudget: 1 },
        { op: "tick", camera: { x: 4.1, y: 4.1 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 4.1, y: 4.1 }, redrawBudget: 64 },
      ],
    },

    // fingerprint: initialize computes one fingerprint per initial page; a
    // stationary tick recomputes none; snapshot recomputes none. Per-op work
    // counts should be [init-count, 0, 0].
    {
      id: "fingerprint-stationary-reuse",
      invariant: "fingerprint",
      useDefaultConfig: false,
      config: smallWorld({ lruCapacityPerMip: 4 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 16 },
        { op: "snapshot" },
      ],
    },

    // snapshot_isolation: snapshot does not advance the frame number nor mutate
    // camera; mutating the returned camera must not leak into internal state.
    {
      id: "snapshot-isolation",
      invariant: "snapshot_isolation",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 2.5, y: 3.5 },
      operations: [
        { op: "snapshot" },
        { op: "mutateLastCamera", camera: { x: 999, y: 999 } },
        { op: "snapshot" },
        { op: "tick", camera: { x: 2.5, y: 3.5 }, redrawBudget: 0 },
      ],
    },
  ];
}

module.exports = { buildProbeSuite };
