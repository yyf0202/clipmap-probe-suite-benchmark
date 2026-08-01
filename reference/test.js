"use strict";

const assert = require("node:assert/strict");
const { buildProbeSuite } = require("./probes.js");

const allowed = new Set([
  "geometry", "hysteresis", "ring_slots", "allocation", "cache", "pending",
  "budget_ordering", "snapshot_isolation", "fingerprint", "schema_api",
]);

const first = buildProbeSuite();
const second = buildProbeSuite();
assert.deepEqual(second, first, "buildProbeSuite must be deterministic");
assert.ok(Array.isArray(first) && first.length > 0 && first.length <= 12);
assert.equal(new Set(first.map((probe) => probe.id)).size, first.length);
let operations = 0;
for (const probe of first) {
  assert.equal(typeof probe.id, "string");
  assert.ok(allowed.has(probe.invariant));
  assert.ok(Array.isArray(probe.operations) && probe.operations.length > 0 && probe.operations.length <= 16);
  operations += probe.operations.length;
  JSON.stringify(probe);
}
assert.ok(operations <= 72);
console.log("probe API and schema smoke test passed");
