"use strict";

const BASE = Object.freeze({
  worldMin: -1024, worldMax: 1024, basePageSize: 4, mipCount: 6,
  windowSize: 3, topHysteresisRatio: 0.08, lruCapacityPerMip: 6,
});
const cfg = (overrides = {}) => ({ ...BASE, ...overrides });
const tick = (x, y, redrawBudget) => ({ op: "tick", camera: { x, y }, redrawBudget });
const probe = (id, invariant, initialCamera, operations, config = cfg()) => ({
  id, invariant, useDefaultConfig: false, config, initialCamera, operations,
});

function buildProbeSuite() {
  return [
    probe("even-window-geometry", "geometry", { x: -0.1, y: -0.1 }, [
      tick(0.1, -0.1, 0), tick(8.1, 8.1, 2), tick(-8.1, -8.1, 3),
    ], cfg({ basePageSize: 8, mipCount: 5, windowSize: 4, lruCapacityPerMip: 4 })),

    probe("top-axis-boundaries", "hysteresis", { x: 64, y: 64 }, [
      tick(138.25, 130, 2), tick(138.25, 138.25, 1),
      tick(64, 138.25, 3), tick(64, 64, 54),
    ]),

    probe("negative-ring-generations", "ring_slots", { x: -64.1, y: -64.1 }, [
      tick(-63.9, -63.9, 0), tick(0.1, 0.1, 1), tick(64.1, 64.1, 2),
      tick(-64.1, -64.1, 3),
    ]),

    probe("allocation-slot-rebind", "allocation", { x: 0.1, y: -7.1 }, [
      tick(4.1, -7.1, 0), tick(8.1, -7.1, 0), tick(12.1, -7.1, 0),
      tick(16.1, -7.1, 0), tick(20.1, -7.1, 1), tick(20.1, -7.1, 2),
      tick(20.1, -7.1, 54), tick(8.1, -7.1, 0),
    ]),

    probe("zero-capacity-events", "cache", { x: 0.1, y: 1.1 }, [
      tick(4.1, 1.1, 54), tick(8.1, 1.1, 54), tick(0.1, 1.1, 0),
    ], cfg({ lruCapacityPerMip: 0 })),

    probe("lru-order-and-reservation", "cache", { x: 0.1, y: 17.1 }, [
      tick(4.1, 17.1, 54), tick(8.1, 17.1, 54), tick(12.1, 17.1, 54),
      tick(16.1, 17.1, 54), tick(0.1, 17.1, 2), tick(4.1, 17.1, 0),
      tick(0.1, 17.1, 54), { op: "snapshot" },
      tick(4.1, 17.1, 0), tick(8.1, 17.1, 0), tick(12.1, 17.1, 0),
      tick(16.1, 17.1, 0), tick(20.1, 17.1, 1), tick(20.1, 17.1, 2),
      tick(20.1, 17.1, 54), { op: "snapshot" },
    ]),

    probe("pending-aba-retarget", "pending", { x: 63.9, y: 42 }, [
      tick(64.1, 42, 0), tick(128.1, 42, 1), tick(192.1, 42, 0),
      tick(128.1, 42, 2), tick(128.1, 42, 1), tick(128.1, 42, 5),
      tick(128.1, 42, 54),
    ]),

    probe("coarse-first-budget", "budget_ordering", { x: -129.5, y: -65.5 }, [
      tick(130.5, 66.5, 0), tick(258.5, -129.5, 1), tick(258.5, -129.5, 3),
      tick(-257.5, 257.5, 5), tick(-257.5, 257.5, 54),
    ]),

    probe("returned-frame-isolation", "snapshot_isolation", { x: 17.25, y: -33.75 }, [
      { op: "mutateLastCamera", camera: { x: 999, y: 999 } },
      { op: "snapshot" }, { op: "snapshot" }, tick(17.25, -33.75, 0),
    ]),

    probe("fingerprint-reuse", "fingerprint", { x: 0.1, y: 1.1 }, [
      { op: "snapshot" }, tick(4.1, 1.1, 54), tick(0.1, 1.1, 0),
      tick(4.1, 1.1, 0), { op: "snapshot" }, tick(4.1, 1.1, 54),
    ]),

    {
      id: "default-api-schema", invariant: "schema_api", useDefaultConfig: true,
      initialCamera: { x: 0, y: 0 },
      operations: [tick(4.1, 0, 0), tick(4.1, 0, 1), { op: "snapshot" }],
    },

    probe("pending-discard-events", "pending", { x: 0.1, y: -7.1 }, [
      tick(4.1, -7.1, 0), tick(8.1, -7.1, 0), tick(16.1, -7.1, 0),
      tick(8.1, -7.1, 1), tick(8.1, -7.1, 54),
    ]),
  ];
}

module.exports = { buildProbeSuite };
