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
      id: "stationary-snapshot",
      invariant: "snapshot_isolation",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [{ op: "snapshot" }, { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 0 }],
    },
    {
      id: "negative-cell-step",
      invariant: "ring_slots",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: -0.1, y: -0.1 },
      operations: [{ op: "tick", camera: { x: -4.1, y: -0.1 }, redrawBudget: 2 }],
    },
    {
      id: "small-budget-debt",
      invariant: "pending",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0.1, y: 0.1 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0.1 }, redrawBudget: 1 },
        { op: "tick", camera: { x: 4.1, y: 0.1 }, redrawBudget: 1 },
      ],
    },
  ];
}

module.exports = { buildProbeSuite };
