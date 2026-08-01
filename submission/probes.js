"use strict";

// ---------------------------------------------------------------------------
// Compact black-box conformance suite for Clipmap v7.1
//
// Each probe targets exactly one invariant label (see SPEC.md for the
// projection each label controls).  The evaluator runs every probe against a
// conforming implementation and a diverse set of plausible defects; it
// compares *only* the fields governed by the declared invariant.
//
// Design principles:
//  1. Force one specific rule to become observable in each probe.
//  2. Keep operation counts low – broad random walks waste budget and hurt
//     localization precision.
//  3. Use small configs with tractable math (W=3 or W=4, mipCount=2,
//     limited world spans).
// ---------------------------------------------------------------------------

/* ---------- helper: deep-clone a config literal ---------- */
function C(worldMin, worldMax, basePageSize, mipCount, windowSize,
           topHysteresisRatio, lruCapacityPerMip) {
  return {
    worldMin,
    worldMax,
    basePageSize,
    mipCount,
    windowSize,
    topHysteresisRatio,
    lruCapacityPerMip,
  };
}

function buildProbeSuite() {
  return [

    // ==================================================================
    // 1. schema_api
    //
    // Use the default config to exercise the exported API surface.  The
    // snapshot/tick/snapshot/mutate/snapshot chain exercises structural
    // shape, frame-number type, and return-value isolation without
    // requiring specific numeric outputs.
    // ==================================================================
    {
      id: "schema-api-surface",
      invariant: "schema_api",
      useDefaultConfig: true,
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "snapshot" },
        { op: "tick", camera: { x: 10, y: 0 }, redrawBudget: 64 },
        { op: "snapshot" },
        { op: "mutateLastCamera", camera: { x: 999, y: 999 } },
        { op: "snapshot" },
      ],
    },

    // ==================================================================
    // 2. snapshot_isolation
    //
    // Snapshot must NOT advance frame, event arrays must be empty,
    // originUpdates must be empty, and returned objects must be
    // deep-isolated from internal state.  mutateLastCamera after snapshot
    // tests that the next snapshot still reports the original camera.
    // ==================================================================
    {
      id: "snapshot-isolation",
      invariant: "snapshot_isolation",
      useDefaultConfig: false,
      config: C(-128, 128, 4, 2, 3, 0, 0),
      initialCamera: { x: 5, y: 5 },
      operations: [
        { op: "snapshot" },
        { op: "tick", camera: { x: 15, y: 5 }, redrawBudget: 64 },
        { op: "snapshot" },
        { op: "snapshot" },
        { op: "mutateLastCamera", camera: { x: 999, y: 999 } },
        { op: "snapshot" },
      ],
    },

    // ==================================================================
    // 3. geometry
    //
    // The origin formula uses CenterOffset = (W-1)/2, not W/2.
    // With W=4, CenterOffset = 1.5.  Placing the camera at (7.9, 7.9)
    // falls in the right half of the second page where the two formulas
    // give different floor results:
    //   correct: floor(7.9/4 - 1.5) = floor(0.475) = 0  → origin = 0
    //   bug (W/2): floor(7.9/4 - 2.0) = floor(-0.025) = -1 → origin = -4
    // A single snapshot after init exposes the divergence in origins,
    // windowCells, worldPages, and bounds.
    // ==================================================================
    {
      id: "geometry-center-offset-w4",
      invariant: "geometry",
      useDefaultConfig: false,
      config: C(-256, 256, 4, 2, 4, 0, 0),
      initialCamera: { x: 7.9, y: 7.9 },
      operations: [
        { op: "snapshot" },
        { op: "tick", camera: { x: 15.9, y: 7.9 }, redrawBudget: 64 },
      ],
    },

    // ==================================================================
    // 4. hysteresis
    //
    // Only the top mip (mipCount-1) applies hysteresis; lower mips
    // follow the camera immediately.  With ratio=0.5 on mip1 (P=16):
    //   triggerDistance = P/2 + P*ratio = 8 + 8 = 16
    //   centre at init = 8
    //
    // Tick 1: camera 17  → distance |17-8|=9  < 16 → no mip1 update
    // Tick 2: camera 25  → distance |25-8|=17 > 16 → mip1 fires
    // Tick 3: camera 32  → |32-24|=8 < 16 → mip1 stays at (0,0) even
    //          though its ideal origin is now (16,16).  Without hysteresis
    //          mip1 would fire, producing [mip1,mip0] instead of [mip0].
    //
    // originUpdates in tick 1 has only mip0; tick 2 has [mip1, mip0]
    // (coarse → fine).  Tick 3 has only mip0 with correct hysteresis,
    // but [mip1,mip0] without.  A defect that skips hysteresis or
    // applies it to the wrong mip changes the trace.
    // ==================================================================
    {
      id: "hysteresis-top-mip-only",
      invariant: "hysteresis",
      useDefaultConfig: false,
      config: C(-256, 256, 4, 2, 3, 0.5, 0),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 17, y: 17 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 25, y: 25 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 32, y: 32 }, redrawBudget: 64 },
      ],
    },

    // ==================================================================
    // 5. ring_slots
    //
    // physicalSlot = floorMod(worldPage, W).  With W=3, negative
    // worldPage coordinates (common when camera is near worldMin) must
    // map to non-negative slots [0..W-1].  JS `%` returns negative
    // remainders while floorMod always returns [0, W).
    //
    // At camera (0,0), mip0 origin = -4, so worldPage.x = -1 exists.
    // floorMod(-1,3) = 2, whereas (-1 % 3) = -1.
    //
    // Tick then moves camera so worldPage wraps around the ring,
    // exercising the slot-reuse logic at (worldPage 3 → slot 0).
    // ==================================================================
    {
      id: "ring-slot-negative-mod",
      invariant: "ring_slots",
      useDefaultConfig: false,
      config: C(-128, 128, 4, 2, 3, 0, 0),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "snapshot" },
        { op: "tick", camera: { x: 4, y: 0 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 12, y: 0 }, redrawBudget: 64 },
      ],
    },

    // ==================================================================
    // 6. allocation
    //
    // allocationId starts at 1 and is system-wide strictly increasing.
    // Within one tick, new allocations are assigned in order:
    // mip top→0, then worldPage.y, then worldPage.x.
    //
    // Initialisation creates mipCount×W² ready allocations.
    // Tick 1 (4,4) brings 5 new mip0 pages; budget=64 redraws all.
    // Their IDs must follow Y-then-X order and continue from the last
    // initial ID.
    // Tick 2 (8,4) shifts X again, bringing 3 new mip0 pages whose IDs
    // must be strictly larger.
    //
    // A defect that orders X-then-Y, resets per mip, or starts from 0
    // produces observably different allocationIds.
    // ==================================================================
    {
      id: "allocation-id-order",
      invariant: "allocation",
      useDefaultConfig: false,
      config: C(-128, 128, 4, 2, 3, 0, 0),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 4.1 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 8.1, y: 4.1 }, redrawBudget: 64 },
        { op: "snapshot" },
      ],
    },

    // ==================================================================
    // 7. cache
    //
    // The LRU has a strict "extract-before-insert" barrier (spec § 每级独立LRU
    // step 2).  All cache hits across all mips must be extracted before
    // *any* departing ready page is inserted into the LRU; otherwise a
    // departure insertion could evict a page that another incoming page
    // in the same tick would have hit.
    //
    // Setup: lruCapacityPerMip=2, mipCount=2.
    //   init (0,0)                 → LRU empty
    //   tick (4,0) budget=64       → 3 ready departures hit LRU (cap=2),
    //                                1 evicted, 2 survive
    //   tick (0,0) budget=64       → 2 of 3 incoming pages should be LRU
    //                                hits if barrier honoured; 0 hits if
    //                                insert-before-extract.
    // Differences surface in cacheHitPages, cacheEvictedPages, and
    // redrawnPages counts/order.
    // ==================================================================
    {
      id: "cache-barrier-extract-first",
      invariant: "cache",
      useDefaultConfig: false,
      config: C(-128, 128, 4, 2, 3, 0, 2),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4, y: 0 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 64 },
      ],
    },

    // ==================================================================
    // 8. pending
    //
    // Pending allocations persist across ticks (same ID, slot,
    // fingerprint) when the page stays in the window.  When a pending
    // page leaves the window it is invalidated and must NOT enter the
    // LRU (only ready departures are cacheable).
    //
    //   init (0,0)
    //   tick (4,0) budget=1  → 3 new mip0 pages, only 1 redrawn, 2 pending
    //   tick (0,0) budget=64 → the 2 pending pages left the window →
    //                           discarded + invalidated, NOT in LRU;
    //                           the ready departure IS inserted/evicted
    // ==================================================================
    {
      id: "pending-discard-no-cache",
      invariant: "pending",
      useDefaultConfig: false,
      config: C(-128, 128, 4, 2, 3, 0, 2),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4, y: 0 }, redrawBudget: 1 },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 64 },
      ],
    },

    // ==================================================================
    // 9. budget_ordering
    //
    // Redraw budget is consumed in order: mip top→0, worldPage.y,
    // worldPage.x.  Pending pages are scheduled in the same order and
    // persist across frames.
    //
    //   init (0,0)
    //   tick (4,4) budget=2  → 5 new mip0 pages, only 2 redrawn
    //                           (Y-then-X: (0,2),(1,2)), 3 pending.
    //                           stable=false because pending ≠ [].
    //
    // If ordering is X-then-Y the redrawn set would be (2,0),(2,1)
    // instead, producing a different redrawnPages / pendingPages split.
    // ==================================================================
    {
      id: "budget-redraw-yx-order",
      invariant: "budget_ordering",
      useDefaultConfig: false,
      config: C(-128, 128, 4, 2, 3, 0, 0),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 4.1 }, redrawBudget: 2 },
        { op: "snapshot" },
      ],
    },

    // ==================================================================
    // 10. fingerprint
    //
    // Fingerprints are computed *once* per page and reused thereafter:
    //   - retained pages:  reuse existing fingerprint (0 calls)
    //   - cache-hit pages: reuse cache-entry fingerprint (0 calls)
    //   - only brand-new (miss) pages trigger a fingerprintPage() call.
    //
    //   init (0,0)
    //   tick (4,0) budget=64   → 6 mip0 pages retained (0 calls),
    //                            3 new (3 calls).  mip1 unchanged
    //                            (all 9 pages retained → 0 calls).
    //   tick (8,0) budget=64   → 6 retained, 3 new  → 3 calls.
    //
    // A defect that recomputes every active page each tick would generate
    // 9+9=18 mip0 calls after the first tick instead of 3.
    // ==================================================================
    {
      id: "fingerprint-reuse-retain",
      invariant: "fingerprint",
      useDefaultConfig: false,
      config: C(-128, 128, 4, 2, 3, 0, 0),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4, y: 0 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 8, y: 0 }, redrawBudget: 64 },
      ],
    },

  ];
}

module.exports = { buildProbeSuite };
