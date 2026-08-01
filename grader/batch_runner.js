"use strict";

const fs = require("node:fs");
const path = require("node:path");

function clone(value) { return JSON.parse(JSON.stringify(value)); }

function main() {
  const [implementationPath, suitePath, outputPath] = process.argv.slice(2);
  const suite = JSON.parse(fs.readFileSync(suitePath, "utf8"));
  const resolved = path.resolve(implementationPath);
  const mathPath = path.join(path.dirname(resolved), "math.js");
  const math = require(mathPath);
  const original = math.fingerprintPage;
  let calls = 0;
  math.fingerprintPage = (...args) => { calls += 1; return original(...args); };
  const exported = require(resolved);
  const exportKeys = Object.keys(exported).sort();
  const ClipmapSystem = exported.ClipmapSystem;
  const traces = [];
  for (const probe of suite) {
    const observations = [];
    try {
      const system = probe.useDefaultConfig ? new ClipmapSystem() : new ClipmapSystem(clone(probe.config));
      calls = 0;
      let last = system.initialize(clone(probe.initialCamera));
      observations.push({ op: "initialize", frame: clone(last), fingerprintCalls: calls });
      for (const operation of probe.operations) {
        if (operation.op === "mutateLastCamera") {
          last.camera.x = operation.camera.x;
          last.camera.y = operation.camera.y;
          observations.push({ op: operation.op, camera: clone(operation.camera) });
          continue;
        }
        calls = 0;
        last = operation.op === "snapshot"
          ? system.snapshot()
          : system.tick(clone(operation.camera), operation.redrawBudget);
        observations.push({ op: operation.op, frame: clone(last), fingerprintCalls: calls });
      }
      traces.push({ id: probe.id, invariant: probe.invariant, observations });
    } catch (error) {
      traces.push({ id: probe.id, invariant: probe.invariant, error: { name: error && error.name, message: error && error.message } });
    }
  }
  fs.writeFileSync(outputPath, `${JSON.stringify({ exportKeys, traces })}\n`);
}

main();
