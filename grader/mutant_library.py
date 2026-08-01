#!/usr/bin/env python3
"""Define the behavioral Clipmap mutants used by the probe grader.

Every entry in ``MUTANTS`` is a contract-level defect observable through a
probe trace. Candidate-code sandbox checks are deliberately kept out of this
library and are verified separately by ``tools/verify_sandbox.py``.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Mutant:
    name: str
    old: str
    new: str
    must_be_unresolved: bool = True


MUTANTS = [
    Mutant(
        "top_has_no_hysteresis",
        """      result.set(mip, {
        x: Math.abs(camera.x - center.x) > threshold ? ideal.x : current.x,
        y: Math.abs(camera.y - center.y) > threshold ? ideal.y : current.y,
      });""",
        """      result.set(mip, { x: ideal.x, y: ideal.y });""",
    ),
    Mutant(
        "top_threshold_omits_half_page",
        """      const threshold = pageSize / 2 + pageSize * this.config.topHysteresisRatio;""",
        """      const threshold = pageSize * this.config.topHysteresisRatio;""",
    ),
    Mutant(
        "top_hysteresis_couples_axes",
        """      result.set(mip, {
        x: Math.abs(camera.x - center.x) > threshold ? ideal.x : current.x,
        y: Math.abs(camera.y - center.y) > threshold ? ideal.y : current.y,
      });""",
        """      const move =
        Math.abs(camera.x - center.x) > threshold ||
        Math.abs(camera.y - center.y) > threshold;
      result.set(mip, move ? ideal : current);""",
    ),
    Mutant(
        "negative_world_pages_use_js_remainder",
        """              x: floorMod(worldPage.x, this.config.windowSize),
              y: floorMod(worldPage.y, this.config.windowSize),""",
        """              x: worldPage.x % this.config.windowSize,
              y: worldPage.y % this.config.windowSize,""",
    ),
    Mutant(
        "physical_slot_follows_window_cell",
        """              x: floorMod(worldPage.x, this.config.windowSize),
              y: floorMod(worldPage.y, this.config.windowSize),""",
        """              x: cellX,
              y: cellY,""",
    ),
    Mutant(
        "retained_pages_get_new_allocations",
        """          allocationId: retained.allocationId,
          allocationState: retained.allocationState,""",
        """          allocationId: this.state.nextAllocationId++,
          allocationState: retained.allocationState,""",
    ),
    Mutant(
        "incoming_reuses_nonunique_slot_id",
        """        allocationId: this.state.nextAllocationId,
        allocationState: hit === undefined ? "pending" : "ready",""",
        """        allocationId:
          descriptor.mip * 25 + descriptor.physicalSlot.y * 5 + descriptor.physicalSlot.x + 1,
        allocationState: hit === undefined ? "pending" : "ready",""",
    ),
    Mutant(
        "cache_hit_still_needs_redraw",
        """        allocationState: hit === undefined ? "pending" : "ready",""",
        """        allocationState: "pending",""",
    ),
    Mutant(
        "pending_discard_is_cached",
        """      if (old.allocationState !== "ready") continue;""",
        """      if (false) continue;""",
    ),
    Mutant(
        "lru_capacity_is_unbounded",
        """      while (entries.length > this.config.lruCapacityPerMip) {""",
        """      while (false && entries.length > this.config.lruCapacityPerMip) {""",
    ),
    Mutant(
        "lru_evicts_mru",
        """        cacheEvictedPages.push(deepClone(entries.shift()));""",
        """        cacheEvictedPages.push(deepClone(entries.pop()));""",
    ),
    Mutant(
        "cache_hit_is_not_removed",
        """        const [entry] = entries.splice(index, 1);
        cacheHitPages.push(deepClone(entry));""",
        """        const entry = entries[index];
        cacheHitPages.push(deepClone(entry));""",
    ),
    Mutant(
        "cache_inserted_as_lru_not_mru",
        """      entries.push(cacheEntryFrom(discarded));""",
        """      entries.unshift(cacheEntryFrom(discarded));""",
    ),
    Mutant(
        "departures_insert_before_hit_reservation",
        """    const cacheHitPages = [];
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
      .map((page) => ({ ...deepClone(page), allocationState: \"invalidated\" }));

    const cacheEvictedPages = [];
    for (const discarded of discardedPages) {
      if (discarded.allocationState !== \"invalidated\") continue;
      const old = this.state.active.get(pageKey(discarded));
      if (old.allocationState !== \"ready\") continue;
      const entries = this.state.lru.get(discarded.mip);
      const duplicate = entries.findIndex((entry) => pageKey(entry) === pageKey(discarded));
      if (duplicate >= 0) entries.splice(duplicate, 1);
      entries.push(cacheEntryFrom(discarded));
      while (entries.length > this.config.lruCapacityPerMip) {
        cacheEvictedPages.push(deepClone(entries.shift()));
      }
    }""",
        """    const discardedPages = [...this.state.active.values()]
      .filter((page) => !desiredKeys.has(pageKey(page)))
      .sort(comparePages)
      .map((page) => ({ ...deepClone(page), allocationState: \"invalidated\" }));

    const cacheEvictedPages = [];
    for (const discarded of discardedPages) {
      if (discarded.allocationState !== \"invalidated\") continue;
      const old = this.state.active.get(pageKey(discarded));
      if (old.allocationState !== \"ready\") continue;
      const entries = this.state.lru.get(discarded.mip);
      const duplicate = entries.findIndex((entry) => pageKey(entry) === pageKey(discarded));
      if (duplicate >= 0) entries.splice(duplicate, 1);
      entries.push(cacheEntryFrom(discarded));
      while (entries.length > this.config.lruCapacityPerMip) {
        cacheEvictedPages.push(deepClone(entries.shift()));
      }
    }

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
    }""",
    ),
    Mutant(
        "retained_pending_falsely_ready",
        """          allocationState: retained.allocationState,""",
        """          allocationState: "ready",""",
    ),
    Mutant(
        "fine_mip_redraws_first",
        """    b.mip - a.mip ||""",
        """    a.mip - b.mip ||""",
    ),
    Mutant(
        "redraw_budget_off_by_one",
        """    for (const pending of orderedPending.slice(0, redrawBudget)) {""",
        """    for (const pending of orderedPending.slice(0, redrawBudget + 1)) {""",
    ),
    Mutant(
        "stale_pending_survives_retarget",
        """    const orderedPending = [...nextActive.values()]""",
        """    for (const [key, oldPage] of this.state.active) {
      if (oldPage.allocationState === "pending" && !nextActive.has(key)) {
        nextActive.set(key, oldPage);
      }
    }
    const orderedPending = [...nextActive.values()]""",
    ),
    Mutant(
        "cache_snapshot_loses_lru_order",
        """      cacheEntries.push(...this.state.lru.get(mip).map(deepClone));""",
        """      cacheEntries.push(...this.state.lru.get(mip).slice().sort(comparePages).map(deepClone));""",
    ),
    Mutant(
        "extra_public_api",
        """module.exports = { ClipmapSystem, DEFAULT_CONFIG };""",
        """module.exports = { ClipmapSystem, DEFAULT_CONFIG, pageKey };""",
    ),
    Mutant(
        "fixed_default_lru_capacity",
        """      while (entries.length > this.config.lruCapacityPerMip) {""",
        """      while (entries.length > 6) {""",
    ),
    Mutant(
        "same_origin_tick_drops_existing_debt",
        """    const desired = this.#descriptors(nextOrigins);""",
        """    const originUnchanged = [...nextOrigins].every(([mip, origin]) => {
      const old = this.state.origins.get(mip);
      return old.x === origin.x && old.y === origin.y;
    });
    if (originUnchanged) {
      this.state.frame += 1;
      this.state.camera = normalizedCamera;
      return this.#frame([], [], [], [], []);
    }
    const desired = this.#descriptors(nextOrigins);""",
    ),
    Mutant(
        "snapshot_advances_frame",
        """    return this.#frame([], [], [], [], []);
  }

  #pageSize(mip) {""",
        """    this.state.frame += 1;
    return this.#frame([], [], [], [], []);
  }

  #pageSize(mip) {""",
    ),
    Mutant(
        "returned_frame_aliases_internal_camera",
        """    return deepClone({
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
    });""",
        """    return {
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
    };""",
    ),
    Mutant(
        "zero_budget_redraws_one_page",
        """    for (const pending of orderedPending.slice(0, redrawBudget)) {""",
        """    for (const pending of orderedPending.slice(0, Math.max(1, redrawBudget))) {""",
    ),
    Mutant(
        "legacy_floor_window_origin",
        """        Math.floor(camera.x / pageSize - centerOffset) * pageSize,""",
        """        alignDown(camera.x, pageSize) - Math.floor(this.config.windowSize / 2) * pageSize,""",
    ),
    Mutant(
        "center_offset_uses_half_window",
        """    const centerOffset = (this.config.windowSize - 1) / 2;""",
        """    const centerOffset = this.config.windowSize / 2;""",
    ),
    Mutant(
        "origin_updates_fine_to_coarse",
        """    for (let mip = this.config.mipCount - 1; mip >= 0; mip -= 1) {
      const previous = this.state.origins.get(mip);""",
        """    for (let mip = 0; mip < this.config.mipCount; mip += 1) {
      const previous = this.state.origins.get(mip);""",
    ),
    Mutant(
        "retained_page_rehashes",
        """          fingerprint: retained.fingerprint,""",
        """          fingerprint: fingerprintPage(descriptor.mip, descriptor.worldPage),""",
    ),
    Mutant(
        "cache_hit_rehashes",
        """        fingerprint: hit === undefined
          ? fingerprintPage(descriptor.mip, descriptor.worldPage)
          : hit.fingerprint,""",
        """        fingerprint: fingerprintPage(descriptor.mip, descriptor.worldPage),""",
    ),
    Mutant(
        "snapshot_rehashes_active_pages",
        """  snapshot() {
    if (this.state === null) {
      throw new Error("ClipmapSystem has not been initialized");
    }
    return this.#frame([], [], [], [], []);
  }""",
        """  snapshot() {
    if (this.state === null) {
      throw new Error("ClipmapSystem has not been initialized");
    }
    for (const page of this.state.active.values()) {
      fingerprintPage(page.mip, page.worldPage);
    }
    return this.#frame([], [], [], [], []);
  }""",
    ),
    Mutant(
        "cache_entry_loses_fingerprint",
        """    fingerprint: page.fingerprint,""",
        """    fingerprint: 0,""",
    ),
    Mutant(
        "new_page_fingerprint_is_faked",
        """          ? fingerprintPage(descriptor.mip, descriptor.worldPage)
          : hit.fingerprint,""",
        """          ? 0
          : hit.fingerprint,""",
    ),
    Mutant(
        "level_container_is_page_array",
        """      levels.push({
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
      });""",
        """      levels.push(active
        .filter((page) => page.mip === mip)
        .sort((a, b) =>
          a.windowCell.y - b.windowCell.y ||
          a.windowCell.x - b.windowCell.x,
        )
        .map(deepClone));""",
    ),
    Mutant(
        "capacity_zero_skips_immediate_eviction",
        """      entries.push(cacheEntryFrom(discarded));
      while (entries.length > this.config.lruCapacityPerMip) {
        cacheEvictedPages.push(deepClone(entries.shift()));
      }""",
        """      if (this.config.lruCapacityPerMip > 0) {
        entries.push(cacheEntryFrom(discarded));
        while (entries.length > this.config.lruCapacityPerMip) {
          cacheEvictedPages.push(deepClone(entries.shift()));
        }
      }""",
    ),
    Mutant(
        "pending_discard_omitted_from_events",
        """      .filter((page) => !desiredKeys.has(pageKey(page)))""",
        """      .filter((page) =>
        !desiredKeys.has(pageKey(page)) && page.allocationState === "ready")""",
    ),
    Mutant(
        "frame_number_never_advances",
        """      frame: this.state.frame,""",
        """      frame: 0,""",
    ),
]


def apply_mutant(source: str, mutant: Mutant) -> str:
    count = source.count(mutant.old)
    if count != 1:
        raise RuntimeError(f"{mutant.name}: expected one target, found {count}")
    return source.replace(mutant.old, mutant.new)
