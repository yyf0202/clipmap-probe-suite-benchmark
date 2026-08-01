"use strict";

function makeConfig(overrides = {}) {
  return {
    worldMin: -32,
    worldMax: 32,
    basePageSize: 4,
    mipCount: 2,
    windowSize: 2,
    topHysteresisRatio: 0.08,
    lruCapacityPerMip: 2,
    ...overrides,
  };
}

function buildProbeSuite() {
  return [
    {
      id: "even-window-geometry",
      invariant: "geometry",
      useDefaultConfig: false,
      config: makeConfig({ mipCount: 3, windowSize: 4 }),
      initialCamera: { x: 0.25, y: -0.25 },
      operations: [
        { op: "snapshot" },
        { op: "tick", camera: { x: 6.25, y: -6.25 }, redrawBudget: 64 },
      ],
    },
    {
      id: "top-axis-hysteresis",
      invariant: "hysteresis",
      useDefaultConfig: false,
      config: makeConfig({ worldMin: -64, worldMax: 64, mipCount: 3, windowSize: 3 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 17, y: 0 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 17.5, y: 0 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 17.5, y: -17.5 }, redrawBudget: 0 },
      ],
    },
    {
      id: "negative-ring-slots",
      invariant: "ring_slots",
      useDefaultConfig: false,
      config: makeConfig({ worldMin: -64, worldMax: 64, mipCount: 1, windowSize: 3 }),
      initialCamera: { x: 0.1, y: 0.1 },
      operations: [{ op: "tick", camera: { x: -4.1, y: -4.1 }, redrawBudget: 64 }],
    },
    {
      id: "allocation-rebind-lifecycle",
      invariant: "allocation",
      useDefaultConfig: false,
      config: makeConfig({ mipCount: 1, windowSize: 2, lruCapacityPerMip: 2 }),
      initialCamera: { x: 0.1, y: 0.1 },
      operations: [{ op: "tick", camera: { x: 8.1, y: 0.1 }, redrawBudget: 64 }],
    },
    {
      id: "cache-reservation-barrier",
      invariant: "cache",
      useDefaultConfig: false,
      config: makeConfig({ mipCount: 1, windowSize: 2, lruCapacityPerMip: 1 }),
      initialCamera: { x: 0.1, y: 0.1 },
      operations: [
        { op: "tick", camera: { x: 8.1, y: 0.1 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 0.1, y: 0.1 }, redrawBudget: 64 },
      ],
    },
    {
      id: "zero-capacity-cache",
      invariant: "cache",
      useDefaultConfig: false,
      config: makeConfig({ mipCount: 1, windowSize: 2, lruCapacityPerMip: 0 }),
      initialCamera: { x: 0.1, y: 0.1 },
      operations: [{ op: "tick", camera: { x: 8.1, y: 0.1 }, redrawBudget: 64 }],
    },
    {
      id: "pending-window-cancellation",
      invariant: "pending",
      useDefaultConfig: false,
      config: makeConfig({ mipCount: 1, windowSize: 2, lruCapacityPerMip: 2 }),
      initialCamera: { x: 0.1, y: 0.1 },
      operations: [
        { op: "tick", camera: { x: 8.1, y: 0.1 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 0.1, y: 0.1 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 0.1, y: 0.1 }, redrawBudget: 1 },
        { op: "tick", camera: { x: 0.1, y: 0.1 }, redrawBudget: 1 },
      ],
    },
    {
      id: "coarse-first-redraw",
      invariant: "budget_ordering",
      useDefaultConfig: false,
      config: makeConfig({ mipCount: 2, windowSize: 2, lruCapacityPerMip: 2 }),
      initialCamera: { x: 0.1, y: 0.1 },
      operations: [
        { op: "tick", camera: { x: 8.1, y: 0.1 }, redrawBudget: 1 },
        { op: "tick", camera: { x: 8.1, y: 0.1 }, redrawBudget: 2 },
      ],
    },
    {
      id: "fingerprint-reuse",
      invariant: "fingerprint",
      useDefaultConfig: false,
      config: makeConfig({ mipCount: 1, windowSize: 2, lruCapacityPerMip: 2 }),
      initialCamera: { x: 0.1, y: 0.1 },
      operations: [
        { op: "tick", camera: { x: 8.1, y: 0.1 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 0.1, y: 0.1 }, redrawBudget: 64 },
        { op: "snapshot" },
        { op: "tick", camera: { x: 0.1, y: 0.1 }, redrawBudget: 64 },
      ],
    },
    {
      id: "returned-frame-isolation",
      invariant: "snapshot_isolation",
      useDefaultConfig: false,
      config: makeConfig({ mipCount: 1, windowSize: 2 }),
      initialCamera: { x: 0.1, y: 0.1 },
      operations: [
        { op: "tick", camera: { x: 0.1, y: 0.1 }, redrawBudget: 0 },
        { op: "mutateLastCamera", camera: { x: 999, y: 999 } },
        { op: "snapshot" },
        { op: "mutateLastCamera", camera: { x: -999, y: -999 } },
        { op: "snapshot" },
      ],
    },
    {
      id: "default-schema-contract",
      invariant: "schema_api",
      useDefaultConfig: true,
      initialCamera: { x: 0, y: 0 },
      operations: [{ op: "snapshot" }],
    },
  ];
}

module.exports = { buildProbeSuite };
