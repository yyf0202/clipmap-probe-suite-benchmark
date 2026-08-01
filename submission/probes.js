"use strict";

const DEFAULTS = {
  worldMin: -1024,
  worldMax: 1024,
  basePageSize: 4,
  mipCount: 6,
  windowSize: 3,
  topHysteresisRatio: 0.08,
  lruCapacityPerMip: 6,
};

function config(overrides = {}) {
  return { ...DEFAULTS, ...overrides };
}

function snap() {
  return { op: "snapshot" };
}

function tick(x, y, redrawBudget) {
  return { op: "tick", camera: { x, y }, redrawBudget };
}

function buildProbeSuite() {
  return [
    // geometry: even windowSize forces CenterOffset=(W-1)/2=1.5. Camera
    // fractions are chosen so x (frac(camera/P)<0.5) exposes the
    // alignDown-then-subtract variant and y (frac>=0.5) exposes the W/2
    // variant; the following tick re-checks the same math per-frame.
    {
      id: "geometry-even-window-center-offset",
      invariant: "geometry",
      useDefaultConfig: false,
      config: config({ worldMin: -64, worldMax: 64, mipCount: 3, windowSize: 4 }),
      initialCamera: { x: -10.3, y: 6.2 },
      operations: [snap(), tick(30.9, -22.4, 64)],
    },
    // geometry: input camera clamps into the world, then each level's origin
    // clamps to [worldMin, worldMax - W*P]; all page bounds stay in-world.
    {
      id: "geometry-edge-clamp",
      invariant: "geometry",
      useDefaultConfig: false,
      config: config({ worldMin: -64, worldMax: 64, mipCount: 2, windowSize: 5 }),
      initialCamera: { x: 100, y: -100 },
      operations: [snap(), tick(-100, 100, 64)],
    },
    // hysteresis: ratio 0.125 makes triggerDistance exactly 80 for the top
    // mip (P=128, center starts at 64). 144 sits exactly on the boundary
    // (no update, strict >), 145 crosses it (x axis only), 60 keeps y idle
    // while x triggers but ideals equal current (no event), and returning to
    // 0 must not snap the top origin back (stickiness).
    {
      id: "hysteresis-boundary-and-stickiness",
      invariant: "hysteresis",
      useDefaultConfig: false,
      config: config({ topHysteresisRatio: 0.125 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        snap(),
        tick(144, 0, 64),
        tick(145, 0, 64),
        tick(145, 60, 64),
        tick(0, 0, 64),
      ],
    },
    // ring_slots: monotonic steps into negative worldPage coordinates force
    // floorMod (not JS %) slot mapping, while retained pages keep their
    // physical slot and only update windowCell across origin shifts.
    {
      id: "ring-slots-negative-floormod",
      invariant: "ring_slots",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: -0.1, y: -0.1 },
      operations: [
        snap(),
        tick(-4.1, -0.1, 64),
        tick(-8.1, -0.1, 64),
        tick(-8.1, -4.1, 64),
      ],
    },
    // allocation: initial ids 1..18 ordered mip top->0, y, x; retained pages
    // keep ids; an LRU-hit return still mints new ids; discarded pages keep
    // old ids with state invalidated; pending pages become ready on redraw.
    {
      id: "allocation-id-lifecycle",
      invariant: "allocation",
      useDefaultConfig: false,
      config: config({
        worldMin: -64,
        worldMax: 64,
        mipCount: 2,
        topHysteresisRatio: 0,
      }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        snap(),
        tick(4, 0, 64),
        tick(0, 0, 64),
        tick(-8, 0, 0),
        tick(-8, 0, 64),
      ],
    },
    // cache: step-2 reservation barrier. With capacity 2 and a 2x2 window,
    // the third tick must hit both cached entries while two ready pages
    // depart; inserting departures before taking hits would evict exactly
    // the entries that must hit. Tick 2 also fixes eviction order (LRU out
    // first).
    {
      id: "cache-hit-reservation-barrier",
      invariant: "cache",
      useDefaultConfig: false,
      config: config({
        worldMin: -64,
        worldMax: 64,
        mipCount: 1,
        windowSize: 2,
        lruCapacityPerMip: 2,
      }),
      initialCamera: { x: 0, y: 0 },
      operations: [tick(4, 0, 64), tick(8, 0, 64), tick(4, 0, 64), snap()],
    },
    // cache: capacity 0 still inserts each departing ready page and
    // immediately evicts it (events required, no silent skip), so nothing is
    // ever cached and the return leg finds zero hits.
    {
      id: "cache-zero-capacity-eviction",
      invariant: "cache",
      useDefaultConfig: false,
      config: config({ lruCapacityPerMip: 0 }),
      initialCamera: { x: 0, y: 0 },
      operations: [snap(), tick(4.1, 0, 64), tick(0, 0, 64)],
    },
    // pending: debt survives window moves with ids/slots intact; pending
    // pages that leave are invalidated and never enter the LRU; a hit-return
    // mixes with fresh pending creation; unified re-sorting then converges.
    {
      id: "pending-debt-across-moves",
      invariant: "pending",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        tick(4.1, 0, 0),
        tick(8.1, 0, 0),
        tick(-4, 0, 0),
        tick(-4, 0, 64),
        snap(),
      ],
    },
    // budget_ordering: a full-window jump at every mip queues 12 pendings;
    // budget 5 must redraw exactly mip2's four pages (y, x) then mip1's
    // first; budget 0 redraws nothing; once stable, further ticks redraw
    // nothing.
    {
      id: "budget-global-order-and-stability",
      invariant: "budget_ordering",
      useDefaultConfig: false,
      config: config({
        worldMin: -64,
        worldMax: 64,
        mipCount: 3,
        windowSize: 2,
      }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        tick(40, 40, 0),
        tick(40, 40, 5),
        tick(40, 40, 0),
        tick(40, 40, 64),
        tick(40, 40, 64),
        snap(),
      ],
    },
    // snapshot_isolation: mutating a returned frame's camera must not leak
    // into later observations; snapshots never advance the frame counter and
    // carry empty event arrays.
    {
      id: "snapshot-frame-isolation",
      invariant: "snapshot_isolation",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 1, y: 2 },
      operations: [
        snap(),
        tick(5, 6, 0),
        { op: "mutateLastCamera", camera: { x: 999, y: 999 } },
        snap(),
        tick(5, 6, 0),
        { op: "mutateLastCamera", camera: { x: -1000, y: -1000 } },
        snap(),
      ],
    },
    // fingerprint: snapshot and stationary ticks do zero fingerprint work;
    // a one-page shift computes fingerprints only for the three misses; the
    // return leg is a pure LRU hit and must compute nothing.
    {
      id: "fingerprint-incremental-work",
      invariant: "fingerprint",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        snap(),
        tick(0, 0, 0),
        tick(4.1, 0, 64),
        tick(0, 0, 64),
        tick(0, 0, 0),
      ],
    },
    // schema_api: default construction, Level-wrapped pages, exact field
    // sets, and integer frame numbers that advance only on ticks.
    {
      id: "schema-default-config-frames",
      invariant: "schema_api",
      useDefaultConfig: true,
      initialCamera: { x: 0, y: 0 },
      operations: [tick(10, 10, 4), snap(), tick(-10, -10, 64)],
    },
  ];
}

module.exports = { buildProbeSuite };
