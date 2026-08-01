"use strict";

const {
  alignDown,
  assertFiniteNumber,
  assertVec2,
  clamp,
  fingerprintPage,
  floorMod,
  makeAabb,
} = require("./math.js");

const DEFAULT_CONFIG = Object.freeze({
  worldMin: -1024,
  worldMax: 1024,
  basePageSize: 4,
  mipCount: 6,
  windowSize: 3,
  topHysteresisRatio: 0.08,
  lruCapacityPerMip: 6,
});

function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

function pageKey(value) {
  return `${value.mip}:${value.worldPage.x}:${value.worldPage.y}`;
}

function comparePages(a, b) {
  return (
    b.mip - a.mip ||
    a.worldPage.y - b.worldPage.y ||
    a.worldPage.x - b.worldPage.x
  );
}

function cacheEntryFrom(page) {
  return {
    mip: page.mip,
    pageSize: page.pageSize,
    worldPage: deepClone(page.worldPage),
    bounds: deepClone(page.bounds),
    fingerprint: page.fingerprint,
  };
}

function validateConfig(config) {
  for (const name of [
    "worldMin",
    "worldMax",
    "basePageSize",
    "mipCount",
    "windowSize",
    "topHysteresisRatio",
    "lruCapacityPerMip",
  ]) {
    assertFiniteNumber(config[name], `config.${name}`);
  }
  if (
    config.worldMin >= config.worldMax ||
    config.basePageSize <= 0 ||
    !Number.isInteger(config.mipCount) ||
    config.mipCount <= 0 ||
    !Number.isInteger(config.windowSize) ||
    config.windowSize < 2 || config.windowSize > 5 ||
    config.topHysteresisRatio < 0 ||
    !Number.isInteger(config.lruCapacityPerMip) ||
    config.lruCapacityPerMip < 0
  ) {
    throw new RangeError("invalid Clipmap configuration");
  }
  const span = config.worldMax - config.worldMin;
  for (let mip = 0; mip < config.mipCount; mip += 1) {
    const pageSize = config.basePageSize * 2 ** mip;
    if (span / pageSize < config.windowSize || span % pageSize !== 0) {
      throw new RangeError("world must contain whole clipmap pages");
    }
  }
}

function copyConfig(config) {
  return {
    worldMin: config.worldMin,
    worldMax: config.worldMax,
    basePageSize: config.basePageSize,
    mipCount: config.mipCount,
    windowSize: config.windowSize,
    topHysteresisRatio: config.topHysteresisRatio,
    lruCapacityPerMip: config.lruCapacityPerMip,
  };
}

class ClipmapSystem {
  constructor(config = DEFAULT_CONFIG) {
    this.config = copyConfig(config);
    validateConfig(this.config);
    this.state = null;
  }

  initialize(camera) {
    assertVec2(camera, "camera");
    const normalizedCamera = this.#normalizeCamera(camera);
    const origins = new Map();
    for (let mip = 0; mip < this.config.mipCount; mip += 1) {
      origins.set(mip, this.#idealOrigin(normalizedCamera, mip));
    }

    let nextAllocationId = 1;
    const active = new Map();
    for (const descriptor of this.#descriptors(origins)) {
      const page = {
        ...descriptor,
        fingerprint: fingerprintPage(descriptor.mip, descriptor.worldPage),
        allocationId: nextAllocationId,
        allocationState: "ready",
      };
      nextAllocationId += 1;
      active.set(pageKey(page), page);
    }
    const lru = new Map();
    for (let mip = 0; mip < this.config.mipCount; mip += 1) {
      lru.set(mip, []);
    }
    this.state = {
      frame: 0,
      camera: normalizedCamera,
      origins,
      active,
      lru,
      nextAllocationId,
    };
    return this.#frame([], [], [], [], []);
  }

  tick(camera, redrawBudget) {
    if (this.state === null) {
      throw new Error("ClipmapSystem must be initialized before tick");
    }
    assertVec2(camera, "camera");
    assertFiniteNumber(redrawBudget, "redrawBudget");
    if (!Number.isInteger(redrawBudget) || redrawBudget < 0) {
      throw new RangeError("redrawBudget must be a non-negative integer");
    }

    const normalizedCamera = this.#normalizeCamera(camera);
    const nextOrigins = this.#nextOrigins(normalizedCamera);
    const originUpdates = [];
    for (let mip = this.config.mipCount - 1; mip >= 0; mip -= 1) {
      const previous = this.state.origins.get(mip);
      const next = nextOrigins.get(mip);
      if (previous.x !== next.x || previous.y !== next.y) {
        originUpdates.push({
          mip,
          previousOrigin: deepClone(previous),
          origin: deepClone(next),
        });
      }
    }
    const desired = this.#descriptors(nextOrigins);
    const desiredKeys = new Set(desired.map(pageKey));
    const incoming = desired.filter((page) => !this.state.active.has(pageKey(page)));

    const cacheHitPages = [];
    const hitEntries = new Map();
    for (const descriptor of incoming) {
      const entries = this.state.lru.get(descriptor.mip);
      const index = entries.findIndex((entry) => pageKey(entry) === pageKey(descriptor));
      if (index >= 0) {
        const [entry] = entries.splice(index, 1);
        cacheHitPages.push(deepClone(entry));
        hitEntries.set(pageKey(descriptor), entry);
      }
    }

    const discardedPages = [...this.state.active.values()]
      .filter((page) => !desiredKeys.has(pageKey(page)))
      .sort(comparePages)
      .map((page) => ({ ...deepClone(page), allocationState: "invalidated" }));

    const cacheEvictedPages = [];
    for (const discarded of discardedPages) {
      if (discarded.allocationState !== "invalidated") continue;
      const old = this.state.active.get(pageKey(discarded));
      if (old.allocationState !== "ready") continue;
      const entries = this.state.lru.get(discarded.mip);
      const duplicate = entries.findIndex((entry) => pageKey(entry) === pageKey(discarded));
      if (duplicate >= 0) entries.splice(duplicate, 1);
      entries.push(cacheEntryFrom(discarded));
      while (entries.length > this.config.lruCapacityPerMip) {
        cacheEvictedPages.push(deepClone(entries.shift()));
      }
    }

    const nextActive = new Map();
    for (const descriptor of desired) {
      const key = pageKey(descriptor);
      const retained = this.state.active.get(key);
      if (retained !== undefined) {
        nextActive.set(key, {
          ...descriptor,
          fingerprint: retained.fingerprint,
          allocationId: retained.allocationId,
          allocationState: retained.allocationState,
        });
        continue;
      }
      const hit = hitEntries.get(key);
      nextActive.set(key, {
        ...descriptor,
        fingerprint: hit === undefined
          ? fingerprintPage(descriptor.mip, descriptor.worldPage)
          : hit.fingerprint,
        allocationId: this.state.nextAllocationId,
        allocationState: hit === undefined ? "pending" : "ready",
      });
      this.state.nextAllocationId += 1;
    }

    const orderedPending = [...nextActive.values()]
      .filter((page) => page.allocationState === "pending")
      .sort(comparePages);
    const redrawnPages = [];
    for (const pending of orderedPending.slice(0, redrawBudget)) {
      const current = nextActive.get(pageKey(pending));
      current.allocationState = "ready";
      redrawnPages.push(deepClone(current));
    }

    this.state = {
      frame: this.state.frame + 1,
      camera: normalizedCamera,
      origins: nextOrigins,
      active: nextActive,
      lru: this.state.lru,
      nextAllocationId: this.state.nextAllocationId,
    };
    return this.#frame(
      discardedPages,
      cacheHitPages,
      cacheEvictedPages,
      redrawnPages,
      originUpdates,
    );
  }

  snapshot() {
    if (this.state === null) {
      throw new Error("ClipmapSystem has not been initialized");
    }
    return this.#frame([], [], [], [], []);
  }

  #pageSize(mip) {
    return this.config.basePageSize * 2 ** mip;
  }

  #normalizeCamera(camera) {
    return {
      x: clamp(camera.x, this.config.worldMin, this.config.worldMax),
      y: clamp(camera.y, this.config.worldMin, this.config.worldMax),
    };
  }

  #idealOrigin(camera, mip) {
    const pageSize = this.#pageSize(mip);
    const centerOffset = (this.config.windowSize - 1) / 2;
    const maximum = this.config.worldMax - this.config.windowSize * pageSize;
    return {
      x: clamp(
        Math.floor(camera.x / pageSize - centerOffset) * pageSize,
        this.config.worldMin,
        maximum,
      ),
      y: clamp(
        Math.floor(camera.y / pageSize - centerOffset) * pageSize,
        this.config.worldMin,
        maximum,
      ),
    };
  }

  #nextOrigins(camera) {
    const result = new Map();
    const topMip = this.config.mipCount - 1;
    for (let mip = 0; mip < this.config.mipCount; mip += 1) {
      const ideal = this.#idealOrigin(camera, mip);
      if (mip !== topMip) {
        result.set(mip, ideal);
        continue;
      }
      const current = this.state.origins.get(mip);
      const pageSize = this.#pageSize(mip);
      const threshold = pageSize / 2 + pageSize * this.config.topHysteresisRatio;
      const center = {
        x: current.x + (this.config.windowSize * pageSize) / 2,
        y: current.y + (this.config.windowSize * pageSize) / 2,
      };
      result.set(mip, {
        x: Math.abs(camera.x - center.x) > threshold ? ideal.x : current.x,
        y: Math.abs(camera.y - center.y) > threshold ? ideal.y : current.y,
      });
    }
    return result;
  }

  #descriptors(origins) {
    const pages = [];
    for (let mip = this.config.mipCount - 1; mip >= 0; mip -= 1) {
      const pageSize = this.#pageSize(mip);
      const origin = origins.get(mip);
      for (let cellY = 0; cellY < this.config.windowSize; cellY += 1) {
        for (let cellX = 0; cellX < this.config.windowSize; cellX += 1) {
          const minX = origin.x + cellX * pageSize;
          const minY = origin.y + cellY * pageSize;
          const worldPage = { x: minX / pageSize, y: minY / pageSize };
          pages.push({
            mip,
            pageSize,
            windowCell: { x: cellX, y: cellY },
            physicalSlot: {
              x: floorMod(worldPage.x, this.config.windowSize),
              y: floorMod(worldPage.y, this.config.windowSize),
            },
            worldPage,
            bounds: makeAabb(minX, minY, minX + pageSize, minY + pageSize),
          });
        }
      }
    }
    return pages;
  }

  #frame(discardedPages, cacheHitPages, cacheEvictedPages, redrawnPages, originUpdates) {
    const active = [...this.state.active.values()];
    const levels = [];
    for (let mip = this.config.mipCount - 1; mip >= 0; mip -= 1) {
      levels.push({
        mip,
        pageSize: this.#pageSize(mip),
        origin: deepClone(this.state.origins.get(mip)),
        pages: active
          .filter((page) => page.mip === mip)
          .sort((a, b) =>
            a.windowCell.y - b.windowCell.y ||
            a.windowCell.x - b.windowCell.x,
          )
          .map(deepClone),
      });
    }
    const pendingPages = active
      .filter((page) => page.allocationState === "pending")
      .sort(comparePages)
      .map(deepClone);
    const cacheEntries = [];
    for (let mip = this.config.mipCount - 1; mip >= 0; mip -= 1) {
      cacheEntries.push(...this.state.lru.get(mip).map(deepClone));
    }
    return deepClone({
      frame: this.state.frame,
      camera: this.state.camera,
      levels,
      originUpdates: originUpdates.map(deepClone),
      discardedPages: discardedPages.map(deepClone),
      cacheHitPages: cacheHitPages.map(deepClone),
      cacheEvictedPages: cacheEvictedPages.map(deepClone),
      redrawnPages: redrawnPages.map(deepClone),
      pendingPages,
      cacheEntries,
      stable: pendingPages.length === 0,
    });
  }
}

module.exports = { ClipmapSystem, DEFAULT_CONFIG };
