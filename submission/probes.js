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
      id: "even-window-geometry",
      invariant: "geometry",
      useDefaultConfig: false,
      config: config({ worldMin: -32, worldMax: 32, mipCount: 2, windowSize: 4 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "snapshot" },
        { op: "tick", camera: { x: 3.9, y: -3.9 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 999, y: -999 }, redrawBudget: 64 },
      ],
    },
    {
      id: "top-hysteresis-threshold",
      invariant: "hysteresis",
      useDefaultConfig: false,
      config: config({ worldMin: -32, worldMax: 32, mipCount: 1, windowSize: 3, topHysteresisRatio: 0.1 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 8.7, y: 0 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 8.9, y: 0 }, redrawBudget: 64 },
      ],
    },
    {
      id: "negative-page-slots",
      invariant: "ring_slots",
      useDefaultConfig: false,
      config: config({ worldMin: -32, worldMax: 32, mipCount: 1, windowSize: 2, topHysteresisRatio: 0 }),
      initialCamera: { x: -0.1, y: -0.1 },
      operations: [{ op: "tick", camera: { x: -4.1, y: -0.1 }, redrawBudget: 64 }],
    },
    {
      id: "allocation-lifecycle",
      invariant: "allocation",
      useDefaultConfig: false,
      config: config({ worldMin: -32, worldMax: 32, mipCount: 2, windowSize: 2, topHysteresisRatio: 0 }),
      initialCamera: { x: 0, y: 0 },
      operations: [{ op: "tick", camera: { x: 8.1, y: 8.1 }, redrawBudget: 64 }],
    },
    {
      id: "lru-hit-reservation",
      invariant: "cache",
      useDefaultConfig: false,
      config: config({ worldMin: -32, worldMax: 32, mipCount: 1, windowSize: 2, topHysteresisRatio: 0, lruCapacityPerMip: 1 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 64 },
      ],
    },
    {
      id: "pending-cancellation",
      invariant: "pending",
      useDefaultConfig: false,
      config: config({ worldMin: -32, worldMax: 32, mipCount: 1, windowSize: 2, topHysteresisRatio: 0 }),
      initialCamera: { x: 0.1, y: 0.1 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0.1 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 8.1, y: 0.1 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 8.1, y: 0.1 }, redrawBudget: 64 },
      ],
    },
    {
      id: "zero-capacity-cache",
      invariant: "cache",
      useDefaultConfig: false,
      config: config({ worldMin: -32, worldMax: 32, mipCount: 1, windowSize: 2, topHysteresisRatio: 0, lruCapacityPerMip: 0 }),
      initialCamera: { x: 0, y: 0 },
      operations: [{ op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 64 }],
    },
    {
      id: "redraw-order",
      invariant: "budget_ordering",
      useDefaultConfig: false,
      config: config({ worldMin: -32, worldMax: 32, mipCount: 2, windowSize: 2, topHysteresisRatio: 0 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 8.1, y: 8.1 }, redrawBudget: 2 },
        { op: "tick", camera: { x: 8.1, y: 8.1 }, redrawBudget: 2 },
      ],
    },
    {
      id: "returned-frame-isolation",
      invariant: "snapshot_isolation",
      useDefaultConfig: false,
      config: config({ worldMin: -32, worldMax: 32, mipCount: 1, windowSize: 2, topHysteresisRatio: 0 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "snapshot" },
        { op: "mutateLastCamera", camera: { x: 999, y: 999 } },
        { op: "snapshot" },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 0 },
      ],
    },
    {
      id: "fingerprint-reuse",
      invariant: "fingerprint",
      useDefaultConfig: false,
      config: config({ worldMin: -32, worldMax: 32, mipCount: 1, windowSize: 2, topHysteresisRatio: 0, lruCapacityPerMip: 2 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 64 },
        { op: "snapshot" },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 64 },
      ],
    },
    {
      id: "default-schema",
      invariant: "schema_api",
      useDefaultConfig: true,
      initialCamera: { x: 0, y: 0 },
      operations: [{ op: "snapshot" }],
    },
  ];
}

module.exports = { buildProbeSuite };
