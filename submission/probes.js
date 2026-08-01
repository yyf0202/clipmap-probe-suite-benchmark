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
    {
      // schema_api: default-config structural shape, frame-number type/value,
      // level/page schema fields, and a repeated static frame for determinism.
      id: "schema-api-default-frame",
      invariant: "schema_api",
      useDefaultConfig: true,
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 5, y: 0 }, redrawBudget: 0 },
        { op: "snapshot" },
        { op: "tick", camera: { x: 5, y: 0 }, redrawBudget: 0 },
      ],
    },
    {
      // geometry: even windowSize (W=4) forces CenterOffset=(W-1)/2 on both
      // axes; wrong offsets (W/2, or alignDown then floor(W/2)*P) diverge.
      id: "geometry-even-window-origin",
      invariant: "geometry",
      useDefaultConfig: false,
      config: config({ windowSize: 4, mipCount: 2 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 6.4, y: 6.4 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 6.4, y: 6.4 }, redrawBudget: 0 },
        { op: "snapshot" },
      ],
    },
    {
      // hysteresis: top-mip origin lags behind the ideal origin on reverse
      // moves (originUpdates fire only when abs(camera-center) > trigger).
      id: "hysteresis-origin-lag-reverse",
      invariant: "hysteresis",
      useDefaultConfig: false,
      config: config({ mipCount: 1, windowSize: 2 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 8, y: 0 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 6, y: 0 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 12, y: 0 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 10, y: 0 }, redrawBudget: 0 },
      ],
    },
    {
      // ring_slots: negative worldPage.x forces floorMod (a naive % gives
      // negative slots); also windowCell = worldPage - originPage and
      // per-axis camera clamping/hysteresis independence.
      id: "ring-slots-negative-floor-mod",
      invariant: "ring_slots",
      useDefaultConfig: false,
      config: config({ mipCount: 1, windowSize: 3, lruCapacityPerMip: 2 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: -4.1, y: -0.1 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 0 },
        { op: "snapshot" },
      ],
    },
    {
      // allocation: init order is mip top->0 then y then x (mip1 gets ids
      // before mip0); ids strictly increase system-wide; an LRU hit re-binds
      // the slot to a fresh id while retained pages keep their id.
      id: "allocation-ids-monotonic-rebind",
      invariant: "allocation",
      useDefaultConfig: false,
      config: config({ mipCount: 2 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 0 },
        { op: "snapshot" },
      ],
    },
    {
      // cache: reservation barrier. Entering pages must be fetched from the
      // LRU before departing ready pages are inserted; inserting departures
      // first evicts this frame's hit entries (capacity is small enough that
      // the interaction is forced).
      id: "cache-hit-before-departure-insert",
      invariant: "cache",
      useDefaultConfig: false,
      config: config({ mipCount: 1, windowSize: 2, lruCapacityPerMip: 3 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4, y: 0 }, redrawBudget: 4 },
        { op: "tick", camera: { x: 8, y: 0 }, redrawBudget: 4 },
        { op: "tick", camera: { x: 4, y: 0 }, redrawBudget: 4 },
      ],
    },
    {
      // pending: a retained pending keeps its allocation id across a window
      // move; a pending that leaves is invalidated, discarded and never cached;
      // retained and new debt are re-sorted into one budget-limited queue.
      id: "pending-retained-identity-and-eviction",
      invariant: "pending",
      useDefaultConfig: false,
      config: config({ mipCount: 1, windowSize: 2, lruCapacityPerMip: 4 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4, y: 0 }, redrawBudget: 1 },
        { op: "tick", camera: { x: 8, y: 0 }, redrawBudget: 1 },
        { op: "tick", camera: { x: 12, y: 0 }, redrawBudget: 0 },
        { op: "snapshot" },
      ],
    },
    {
      // budget_ordering: originUpdates list every changed mip coarse->fine;
      // redraw debt consumes at most the budget per tick, is ordered
      // top->0,y,x, and a stopped camera converges to stable (no redraw after).
      id: "budget-origin-order-and-converge",
      invariant: "budget_ordering",
      useDefaultConfig: false,
      config: config({ mipCount: 3 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 20, y: 0 }, redrawBudget: 2 },
        { op: "tick", camera: { x: 20, y: 0 }, redrawBudget: 3 },
        { op: "tick", camera: { x: 20, y: 0 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 20, y: 0 }, redrawBudget: 5 },
      ],
    },
    {
      // snapshot_isolation: snapshot does not advance the frame nor change the
      // camera; mutating the returned frame's camera must not leak into
      // internal state (the following tick still sees the real camera).
      id: "snapshot-frame-camera-isolation",
      invariant: "snapshot_isolation",
      useDefaultConfig: true,
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 5, y: 0 }, redrawBudget: 0 },
        { op: "snapshot" },
        { op: "mutateLastCamera", camera: { x: 999, y: 999 } },
        { op: "tick", camera: { x: 5, y: 0 }, redrawBudget: 0 },
      ],
    },
    {
      // fingerprint: fingerprint work happens only for brand-new (miss) pages;
      // LRU re-entry, retained pages, static ticks and snapshots must reuse,
      // so per-operation fingerprint work counts expose the difference.
      id: "fingerprint-work-on-miss-only",
      invariant: "fingerprint",
      useDefaultConfig: false,
      config: config({ mipCount: 1, windowSize: 2, lruCapacityPerMip: 2 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 0 },
        { op: "snapshot" },
      ],
    },
    {
      // cache: with lruCapacityPerMip=0 a departing ready page must still be
      // inserted then immediately evicted (the eviction event must appear),
      // not skipped; cacheEntries stays empty.
      id: "cache-capacity-zero-still-evicts",
      invariant: "cache",
      useDefaultConfig: false,
      config: config({ mipCount: 1, windowSize: 2, lruCapacityPerMip: 0 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 8.1, y: 0 }, redrawBudget: 0 },
        { op: "snapshot" },
      ],
    },
    {
      // geometry: origin is clamped to [worldMin, worldMax - W*P]; near the
      // world edge the clamp keeps origins/pages/bounds inside the world even
      // when the ideal origin would escape it.
      id: "geometry-clamp-at-world-edge",
      invariant: "geometry",
      useDefaultConfig: false,
      config: config({
        worldMin: -64,
        worldMax: 64,
        mipCount: 1,
        windowSize: 2,
        lruCapacityPerMip: 2,
      }),
      initialCamera: { x: 60, y: 0 },
      operations: [
        { op: "tick", camera: { x: 64, y: 0 }, redrawBudget: 0 },
        { op: "snapshot" },
      ],
    },
  ];
}

module.exports = { buildProbeSuite };
