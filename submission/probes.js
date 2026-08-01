"use strict";

function config(overrides = {}) {
  return {
    worldMin: -64,
    worldMax: 64,
    basePageSize: 4,
    mipCount: 3,
    windowSize: 3,
    topHysteresisRatio: 0.08,
    lruCapacityPerMip: 6,
    ...overrides,
  };
}

function buildProbeSuite() {
  return [
    {
      id: "even-window-center-offset",
      invariant: "geometry",
      useDefaultConfig: false,
      config: config({ windowSize: 4 }),
      initialCamera: { x: 2.1, y: -2.1 },
      operations: [{ op: "snapshot" }],
    },
    {
      id: "camera-clamp-and-bounds",
      invariant: "geometry",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 1000, y: -1000 },
      operations: [{ op: "snapshot" }],
    },
    {
      id: "top-origin-hysteresis-threshold",
      invariant: "hysteresis",
      useDefaultConfig: false,
      config: config({ topHysteresisRatio: 0.1 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 17, y: 0 }, redrawBudget: 0 },
        { op: "tick", camera: { x: 18, y: 0 }, redrawBudget: 0 },
      ],
    },
    {
      id: "negative-world-ring-slots",
      invariant: "ring_slots",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: -0.1, y: -0.1 },
      operations: [
        { op: "tick", camera: { x: -4.1, y: -4.1 }, redrawBudget: 64 },
      ],
    },
    {
      id: "allocation-rebind-lifecycle",
      invariant: "allocation",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 4.1 }, redrawBudget: 64 },
      ],
    },
    {
      id: "cache-hit-reservation-barrier",
      invariant: "cache",
      useDefaultConfig: false,
      config: config({ lruCapacityPerMip: 3 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 64 },
      ],
    },
    {
      id: "zero-capacity-cache-events",
      invariant: "cache",
      useDefaultConfig: false,
      config: config({ windowSize: 2, lruCapacityPerMip: 0 }),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 64 },
      ],
    },
    {
      id: "pending-cancel-and-converge",
      invariant: "pending",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 1 },
        { op: "tick", camera: { x: 8.1, y: 0 }, redrawBudget: 1 },
        { op: "tick", camera: { x: 8.1, y: 0 }, redrawBudget: 64 },
      ],
    },
    {
      id: "redraw-pending-order",
      invariant: "budget_ordering",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 4.1 }, redrawBudget: 3 },
      ],
    },
    {
      id: "fingerprint-reuse-work",
      invariant: "fingerprint",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 64 },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 64 },
      ],
    },
    {
      id: "returned-frame-isolation",
      invariant: "snapshot_isolation",
      useDefaultConfig: false,
      config: config(),
      initialCamera: { x: 0, y: 0 },
      operations: [
        { op: "snapshot" },
        { op: "mutateLastCamera", camera: { x: 999, y: 999 } },
        { op: "snapshot" },
        { op: "tick", camera: { x: 0, y: 0 }, redrawBudget: 0 },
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
