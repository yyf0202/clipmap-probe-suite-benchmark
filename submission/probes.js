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

// A small single-mip world (span 48, P=4, 12 pages/axis) makes departures,
// entries and LRU behaviour exactly predictable when the camera steps by whole
// pages. windowSize=3 => 3x3 window; one whole-page x-step swaps one column.
function smallSingle(overrides = {}) {
  return {
    worldMin: -24,
    worldMax: 24,
    basePageSize: 4,
    mipCount: 1,
    windowSize: 3,
    topHysteresisRatio: 0,
    lruCapacityPerMip: 6,
    ...overrides,
  };
}

function buildProbeSuite() {
  return [
    // schema_api: exported shape and frame-number type/value after init only.
    {
      id: "schema-init-shape",
      invariant: "schema_api",
      useDefaultConfig: true,
      initialCamera: { x: 0, y: 0 },
      operations: [{ op: "snapshot" }],
    },

    // geometry: cross-mip aligned origins from a single initialize. Uses the
    // CenterOffset=(W-1)/2 formula; a W/2 or alignDown variant diverges. The
    // fractional camera also checks floor semantics.
    {
      id: "geometry-cross-mip-origins",
      invariant: "geometry",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 65.3, y: -0.1 },
      operations: [{ op: "snapshot" }],
    },

    // hysteresis: top mip (P=128) center starts at 64 after init@0. cam=-10
    // (dist 74) is just under trigger 74.24 => top origin must NOT move while
    // finer mips do. Then cam=-11 (dist 75) crosses => top updates.
    {
      id: "hysteresis-top-threshold",
      invariant: "hysteresis",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: -10, y: 0 }, redrawBudget: 64 },
        { op: "tick", camera: { x: -11, y: 0 }, redrawBudget: 64 },
      ],
    },

    // ring_slots: physicalSlot = floorMod(worldPage, W). Stepping into negative
    // world pages forces floorMod (not %) to be observable; slots must not
    // collide across the 3x3 window.
    {
      id: "ring-slots-negative-floormod",
      invariant: "ring_slots",
      useDefaultConfig: false,
      config: smallSingle(),
      initialCamera: { x: 0, y: 0 },
      operations: [{ op: "tick", camera: { x: -8, y: -8 }, redrawBudget: 64 }],
    },

    // allocation: init creates mipCount*W^2 ready allocations with strictly
    // increasing ids in top->0, y, x order; retained pages keep ids, rebound
    // slots get new ids. One page-step tick exposes the id assignment order.
    {
      id: "allocation-ids-order",
      invariant: "allocation",
      useDefaultConfig: false,
      config: smallSingle(),
      initialCamera: { x: 0, y: 0 },
      operations: [{ op: "tick", camera: { x: 4, y: 0 }, redrawBudget: 64 }],
    },

    // cache: leave then return a page column so it must be served from the
    // per-mip LRU. cam 0->4 evicts column x=-1 (ready) into LRU; 4->0 must hit
    // it. Checks hit/eviction identity and LRU ordering, not fingerprints.
    {
      id: "cache-lru-hit-return",
      invariant: "cache",
      useDefaultConfig: false,
      config: smallSingle({ lruCapacityPerMip: 6 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4, y: 0 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 64 },
      ],
    },

    // cache: capacity 0 must still insert departing ready pages then evict them
    // immediately, emitting cacheEvictedPages rather than silently skipping.
    {
      id: "cache-zero-capacity-evict",
      invariant: "cache",
      useDefaultConfig: false,
      config: smallSingle({ lruCapacityPerMip: 0 }),
      initialCamera: { x: 0, y: 0 },
      operations: [{ op: "tick", camera: { x: 4, y: 0 }, redrawBudget: 64 }],
    },

    // pending: with budget 1 a full-column move (3 new pages) cannot finish in
    // one frame; remaining work stays pending and stable is false, then a
    // budgeted tick converges. Checks pending identity/scheduling across frames.
    {
      id: "pending-debt-carryover",
      invariant: "pending",
      useDefaultConfig: false,
      config: smallSingle(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4, y: 0 }, redrawBudget: 1 },
        { op: "tick", camera: { x: 4, y: 0 }, redrawBudget: 1 },
        { op: "tick", camera: { x: 4, y: 0 }, redrawBudget: 64 },
      ],
    },

    // budget_ordering: pending scheduled top->0,y,x and redraws consume budget
    // in that stable order. Small budget across multiple mips reveals ordering.
    {
      id: "budget-ordering-partial",
      invariant: "budget_ordering",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 40, y: 40 }, redrawBudget: 2 },
        { op: "tick", camera: { x: 40, y: 40 }, redrawBudget: 3 },
      ],
    },

    // snapshot_isolation: snapshot must not advance frame nor emit events, and
    // the returned camera must be a deep copy (mutateLastCamera must not affect
    // internal state / subsequent frames).
    {
      id: "snapshot-frame-and-isolation",
      invariant: "snapshot_isolation",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 3, y: 7 },
      operations: [
        { op: "snapshot" },
        { op: "mutateLastCamera", camera: { x: 999, y: 999 } },
        { op: "snapshot" },
        { op: "tick", camera: { x: 3, y: 7 }, redrawBudget: 64 },
      ],
    },

    // fingerprint: init calls fingerprintPage once per page; a stationary tick
    // and a snapshot must call zero times; a page-step must call only for the
    // genuinely new (LRU-miss) pages, and a return must reuse the cached one.
    {
      id: "fingerprint-work-counts",
      invariant: "fingerprint",
      useDefaultConfig: false,
      config: smallSingle(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 64 },
        { op: "snapshot" },
        { op: "tick", camera: { x: 4, y: 0 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 64 },
      ],
    },

    // allocation/discard: departing pages become invalidated in discardedPages
    // keeping old id/windowCell/slot/fingerprint. A diagonal move departs a
    // whole L of the window at once, exercising discard ordering.
    {
      id: "discard-invalidated-order",
      invariant: "allocation",
      useDefaultConfig: false,
      config: smallSingle(),
      initialCamera: { x: 0, y: 0 },
      operations: [{ op: "tick", camera: { x: 8, y: 8 }, redrawBudget: 64 }],
    },
  ];
}

module.exports = { buildProbeSuite };
