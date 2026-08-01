"use strict";

const path = require("node:path");

function fail(message) { throw new Error(message); }
function finite(value, name) {
  if (typeof value !== "number" || !Number.isFinite(value)) fail(`${name} must be finite`);
}

const allowedLabels = new Set([
  "geometry", "hysteresis", "ring_slots", "allocation", "cache", "pending",
  "budget_ordering", "snapshot_isolation", "fingerprint", "schema_api",
]);

function validateConfig(config) {
  if (!config || typeof config !== "object" || Array.isArray(config)) fail("config must be an object");
  const keys = ["worldMin", "worldMax", "basePageSize", "mipCount", "windowSize", "topHysteresisRatio", "lruCapacityPerMip"];
  if (Object.keys(config).sort().join() !== keys.slice().sort().join()) fail("config fields mismatch");
  for (const key of keys) finite(config[key], `config.${key}`);
  if (config.worldMin >= config.worldMax || config.basePageSize <= 0) fail("invalid world or page size");
  if (!Number.isInteger(config.mipCount) || config.mipCount < 1 || config.mipCount > 7) fail("invalid mipCount");
  if (!Number.isInteger(config.windowSize) || config.windowSize < 2 || config.windowSize > 5) fail("invalid windowSize");
  if (config.topHysteresisRatio < 0 || config.topHysteresisRatio > 0.5) fail("invalid hysteresis ratio");
  if (!Number.isInteger(config.lruCapacityPerMip) || config.lruCapacityPerMip < 0 || config.lruCapacityPerMip > 12) fail("invalid LRU capacity");
  const span = config.worldMax - config.worldMin;
  for (let mip = 0; mip < config.mipCount; mip += 1) {
    const page = config.basePageSize * 2 ** mip;
    if (span % page !== 0 || span / page < config.windowSize) fail("world/page configuration is not integral");
  }
}

function validateCamera(camera, name) {
  if (!camera || Object.keys(camera).sort().join() !== "x,y") fail(`${name} fields mismatch`);
  finite(camera.x, `${name}.x`); finite(camera.y, `${name}.y`);
}

function main() {
  const file = path.resolve(process.argv[2]);
  const exported = require(file);
  if (Object.keys(exported).sort().join() !== "buildProbeSuite" || typeof exported.buildProbeSuite !== "function") fail("probes.js must export only buildProbeSuite");
  const first = exported.buildProbeSuite();
  const second = exported.buildProbeSuite();
  if (JSON.stringify(first) !== JSON.stringify(second)) fail("suite is not deterministic");
  if (!Array.isArray(first) || first.length < 1 || first.length > 12) fail("suite must contain 1..12 probes");
  const ids = new Set();
  let total = 0;
  for (const [index, probe] of first.entries()) {
    if (!probe || typeof probe !== "object" || Array.isArray(probe)) fail(`probe ${index} must be an object`);
    if (typeof probe.id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(probe.id) || ids.has(probe.id)) fail(`invalid/duplicate probe id ${probe.id}`);
    ids.add(probe.id);
    if (!allowedLabels.has(probe.invariant)) fail(`invalid invariant in ${probe.id}`);
    if (typeof probe.useDefaultConfig !== "boolean") fail(`useDefaultConfig must be boolean in ${probe.id}`);
    if (probe.useDefaultConfig) {
      if (Object.hasOwn(probe, "config")) fail(`default-config probe ${probe.id} must omit config`);
    } else validateConfig(probe.config);
    validateCamera(probe.initialCamera, `${probe.id}.initialCamera`);
    if (!Array.isArray(probe.operations) || probe.operations.length < 1 || probe.operations.length > 16) fail(`invalid operations in ${probe.id}`);
    total += probe.operations.length;
    for (const [opIndex, op] of probe.operations.entries()) {
      if (!op || typeof op !== "object") fail(`invalid operation ${probe.id}/${opIndex}`);
      if (op.op === "tick") {
        if (Object.keys(op).sort().join() !== "camera,op,redrawBudget") fail(`tick fields mismatch in ${probe.id}`);
        validateCamera(op.camera, `${probe.id}.operations[${opIndex}].camera`);
        if (!Number.isInteger(op.redrawBudget) || op.redrawBudget < 0 || op.redrawBudget > 64) fail(`invalid redraw budget in ${probe.id}`);
      } else if (op.op === "snapshot") {
        if (Object.keys(op).join() !== "op") fail(`snapshot fields mismatch in ${probe.id}`);
      } else if (op.op === "mutateLastCamera") {
        if (Object.keys(op).sort().join() !== "camera,op") fail(`mutation fields mismatch in ${probe.id}`);
        validateCamera(op.camera, `${probe.id}.operations[${opIndex}].camera`);
      } else fail(`unknown operation ${op.op}`);
    }
  }
  if (total > 72) fail("operation budget exceeded");
  process.stdout.write(`__SUITE__${JSON.stringify(first)}\n`);
}

main();
