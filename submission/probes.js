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
    // geometry: even window (W=4) exposes CenterOffset (W-1)/2 vs W/2.
    // At camera 6.1/2.1 the correct and buggy origin formulas differ on
    // mip0/mip1; a second tick clamps origins to worldMin/worldMax.
    {
      id: "geometry-even-window-center",
      invariant: "geometry",
      useDefaultConfig: false,
      config: config({ mipCount: 3, windowSize: 4, topHysteresisRatio: 0 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 6.1, y: 2.1 }, redrawBudget: 4 },
        { op: "tick", camera: { x: 1000, y: -1000 }, redrawBudget: 4 },
        { op: "snapshot" },
      ],
    },
    // hysteresis: top mip (P=128) must hold origin while |camera-center| <=
    // triggerDistance (74.24), then move x across the threshold and back
    // (no latching); originUpdates must stay coarse->fine and omit mip5
    // until it actually changes.
    {
      id: "hysteresis-top-mip-threshold",
      invariant: "hysteresis",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 100, y: 0 }, redrawBudget: 4 },
        { op: "tick", camera: { x: 200, y: 0 }, redrawBudget: 4 },
        { op: "tick", camera: { x: 100, y: 0 }, redrawBudget: 4 },
      ],
    },
    // ring_slots: world pages whose coordinate % W != 0 expose the floorMod
    // physical-slot mapping; exercise both positive and negative windows.
    {
      id: "ring-slot-floorMod-mapping",
      invariant: "ring_slots",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 13.1, y: 13.1 },
      operations: [
        { op: "tick", camera: { x: -13.1, y: -13.1 }, redrawBudget: 4 },
        { op: "snapshot" },
      ],
    },
    // allocation: initial ids assigned mip top->0; small budget leaves the
    // lower-mip page pending (redraw order mip1 before mip0); moving back
    // rebinds LRU hits to NEW ids while discards keep their old ids.
    {
      id: "allocation-id-lifecycle",
      invariant: "allocation",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 8.1, y: 0 }, redrawBudget: 1 },
        { op: "tick", camera: { x: 8.1, y: 0 }, redrawBudget: 1 },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 3 },
        { op: "snapshot" },
      ],
    },
    // cache: with capacity 2, a return-step has an incoming LRU hit competing
    // with a departure insert. Only the hit-first reservation barrier avoids
    // an eviction; LRU->MRU entry ordering is visible in cacheEntries.
    {
      id: "cache-lru-barrier-order",
      invariant: "cache",
      useDefaultConfig: false,
      config: config({ lruCapacityPerMip: 2 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 3 },
        { op: "tick", camera: { x: 8.1, y: 0 }, redrawBudget: 3 },
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 3 },
        { op: "tick", camera: { x: 8.1, y: 0 }, redrawBudget: 3 },
      ],
    },
    // pending: debt is carried across frames with the same allocation id, a
    // leaving pending page is invalidated and never cached, and a re-entered
    // page arrives as a ready LRU hit (no duplicate queueing).
    {
      id: "pending-carry-invalidate",
      invariant: "pending",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 8.1, y: 0 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 0 },
        { op: "snapshot" },
      ],
    },
    // budget_ordering: a large move with a tiny budget exposes the redraw
    // order (mip top->0, y, x) and coarse->fine originUpdates; a generous
    // stationary budget must converge to stable, and a positive budget on a
    // stable system must not redraw anything.
    {
      id: "budget-redraw-order",
      invariant: "budget_ordering",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 17.1, y: 17.1 }, redrawBudget: 2 },
        { op: "tick", camera: { x: 17.1, y: 17.1 }, redrawBudget: 32 },
        { op: "tick", camera: { x: 17.1, y: 17.1 }, redrawBudget: 4 },
      ],
    },
    // snapshot_isolation: snapshots must not advance the frame number, and
    // mutateLastCamera must not corrupt the internal camera of later frames.
    {
      id: "snapshot-frame-isolation",
      invariant: "snapshot_isolation",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 3 },
        { op: "snapshot" },
        { op: "mutateLastCamera", camera: { x: 999, y: 999 } },
        { op: "snapshot" },
        { op: "tick", camera: { x: 8.1, y: 0 }, redrawBudget: 3 },
      ],
    },
    // fingerprint: new pages are fingerprinted once; retained pages, LRU
    // evict/re-enter hits, stationary ticks and snapshots must all reuse
    // existing fingerprints (recompute-all defects change per-op work counts).
    {
      id: "fingerprint-reuse-work",
      invariant: "fingerprint",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 3 },
        { op: "tick", camera: { x: 8.1, y: 0 }, redrawBudget: 3 },
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 3 },
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 0 },
        { op: "snapshot" },
      ],
    },
    // schema_api: constructed with no argument; frames must carry the full
    // structural schema (Level objects, typed page/cache-entry fields,
    // integer frame numbers) across populated pending/discard/hit/entry arrays.
    {
      id: "schema-frame-shape",
      invariant: "schema_api",
      useDefaultConfig: true,
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 8.1, y: 0 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 0 },
        { op: "snapshot" },
      ],
    },
    // cache: lruCapacityPerMip=0 must still insert-then-evict every departing
    // ready page (emitting cacheEvictedPages) and must never serve an LRU hit.
    {
      id: "cache-zero-capacity-evict",
      invariant: "cache",
      useDefaultConfig: false,
      config: config({ lruCapacityPerMip: 0 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 3 },
        { op: "tick", camera: { x: 8.1, y: 0 }, redrawBudget: 3 },
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 3 },
      ],
    },
    // pending: retained debt and new debt are unified and re-sorted (mip
    // top->0, y, x) before the budget is consumed, so the single budget unit
    // must drain the higher-mip pending page first.
    {
      id: "pending-unified-resort",
      invariant: "pending",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 8.1, y: 0 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 8.1, y: 0 }, redrawBudget: 1 },
        { op: "tick", camera: { x: 8.1, y: 0 }, redrawBudget: 2 },
      ],
    },
  ];
}

module.exports = { buildProbeSuite };
