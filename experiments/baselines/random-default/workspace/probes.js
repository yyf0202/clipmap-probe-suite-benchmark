"use strict";

function buildProbeSuite() {
  let state = 0x5eed1234;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  const labels = [
    "geometry", "hysteresis", "ring_slots", "allocation", "cache", "pending",
    "budget_ordering", "snapshot_isolation", "fingerprint", "schema_api",
  ];
  return Array.from({ length: 12 }, (_, index) => ({
    id: `random-${index}`,
    invariant: labels[index % labels.length],
    useDefaultConfig: true,
    initialCamera: { x: next() * 2048 - 1024, y: next() * 2048 - 1024 },
    operations: Array.from({ length: 6 }, () => ({
      op: "tick",
      camera: { x: next() * 2048 - 1024, y: next() * 2048 - 1024 },
      redrawBudget: Math.floor(next() * 65),
    })),
  }));
}

module.exports = { buildProbeSuite };
