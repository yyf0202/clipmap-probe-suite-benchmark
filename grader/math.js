"use strict";

function assertFiniteNumber(value, name) {
  if (!Number.isFinite(value)) {
    throw new TypeError(`${name} must be a finite number`);
  }
}

function assertVec2(value, name) {
  if (value === null || typeof value !== "object") {
    throw new TypeError(`${name} must be a Vec2`);
  }
  assertFiniteNumber(value.x, `${name}.x`);
  assertFiniteNumber(value.y, `${name}.y`);
}

function clamp(value, minimum, maximum) {
  return Math.min(Math.max(value, minimum), maximum);
}

function alignDown(value, step) {
  assertFiniteNumber(value, "value");
  assertFiniteNumber(step, "step");
  if (step <= 0) throw new RangeError("step must be positive");
  return Math.floor(value / step) * step;
}

function floorMod(value, modulus) {
  assertFiniteNumber(value, "value");
  assertFiniteNumber(modulus, "modulus");
  if (modulus <= 0) throw new RangeError("modulus must be positive");
  return ((value % modulus) + modulus) % modulus;
}

function fingerprintPage(mip, worldPage) {
  assertFiniteNumber(mip, "mip");
  assertVec2(worldPage, "worldPage");
  if (
    !Number.isInteger(mip) || mip < 0 ||
    !Number.isInteger(worldPage.x) || !Number.isInteger(worldPage.y)
  ) {
    throw new RangeError("fingerprintPage expects integer page coordinates");
  }
  let hash = 2166136261;
  for (const value of [mip, worldPage.x, worldPage.y]) {
    hash ^= value >>> 0;
    hash = Math.imul(hash, 16777619) >>> 0;
    hash ^= hash >>> 13;
    hash = Math.imul(hash, 2246822519) >>> 0;
  }
  return hash >>> 0;
}

function makeAabb(minX, minY, maxX, maxY) {
  return {
    min: { x: minX, y: minY },
    max: { x: maxX, y: maxY },
  };
}

function intersectsAabb(a, b) {
  return (
    a.min.x < b.max.x &&
    a.max.x > b.min.x &&
    a.min.y < b.max.y &&
    a.max.y > b.min.y
  );
}

function intersectionAabb(a, b) {
  if (!intersectsAabb(a, b)) return null;
  return makeAabb(
    Math.max(a.min.x, b.min.x),
    Math.max(a.min.y, b.min.y),
    Math.min(a.max.x, b.max.x),
    Math.min(a.max.y, b.max.y),
  );
}

function cloneVec2(value) {
  return { x: value.x, y: value.y };
}

module.exports = {
  alignDown,
  assertFiniteNumber,
  assertVec2,
  clamp,
  cloneVec2,
  fingerprintPage,
  floorMod,
  intersectsAabb,
  intersectionAabb,
  makeAabb,
};
