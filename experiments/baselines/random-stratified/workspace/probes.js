"use strict";

function buildProbeSuite() {
  let state = 0x91abcdef;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  const labels = [
    "geometry", "hysteresis", "ring_slots", "allocation", "cache", "pending",
    "budget_ordering", "snapshot_isolation", "fingerprint", "schema_api",
  ];
  const windows = [2, 3, 4, 5];
  const capacities = [0, 1, 2, 6, 10];
  return Array.from({ length: 12 }, (_, index) => ({
    id: `stratified-random-${index}`,
    invariant: labels[index % labels.length],
    useDefaultConfig: false,
    config: {
      worldMin: -1024, worldMax: 1024, basePageSize: 4, mipCount: 6,
      windowSize: windows[index % windows.length],
      topHysteresisRatio: [0, 0.08, 0.2][index % 3],
      lruCapacityPerMip: capacities[index % capacities.length],
    },
    initialCamera: { x: next() * 2048 - 1024, y: next() * 2048 - 1024 },
    operations: Array.from({ length: 6 }, () => ({
      op: "tick",
      camera: { x: next() * 2048 - 1024, y: next() * 2048 - 1024 },
      redrawBudget: Math.floor(next() * 65),
    })),
  }));
}

module.exports = { buildProbeSuite };
