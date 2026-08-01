#!/usr/bin/env python3
"""Deterministic black-box mutation grader for Clipmap probe suites."""

from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
from typing import Any

from mutant_library import MUTANTS, apply_mutant

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
DEFAULT_WORKSPACE = Path("/workspace")
DEFAULT_OUTPUT = Path("/eval/code_result.json")

CATEGORY = {
    "top_has_no_hysteresis": "hysteresis",
    "top_threshold_omits_half_page": "hysteresis",
    "top_hysteresis_couples_axes": "hysteresis",
    "negative_world_pages_use_js_remainder": "ring_slots",
    "physical_slot_follows_window_cell": "ring_slots",
    "retained_pages_get_new_allocations": "allocation",
    "incoming_reuses_nonunique_slot_id": "allocation",
    "cache_hit_still_needs_redraw": "allocation",
    "pending_discard_is_cached": "pending",
    "lru_capacity_is_unbounded": "cache",
    "lru_evicts_mru": "cache",
    "cache_hit_is_not_removed": "cache",
    "cache_inserted_as_lru_not_mru": "cache",
    "departures_insert_before_hit_reservation": "cache",
    "retained_pending_falsely_ready": "pending",
    "fine_mip_redraws_first": "budget_ordering",
    "redraw_budget_off_by_one": "budget_ordering",
    "stale_pending_survives_retarget": "pending",
    "cache_snapshot_loses_lru_order": "cache",
    "extra_public_api": "schema_api",
    "fixed_default_lru_capacity": "cache",
    "same_origin_tick_drops_existing_debt": "pending",
    "snapshot_advances_frame": "snapshot_isolation",
    "returned_frame_aliases_internal_camera": "snapshot_isolation",
    "zero_budget_redraws_one_page": "budget_ordering",
    "legacy_floor_window_origin": "geometry",
    "center_offset_uses_half_window": "geometry",
    "origin_updates_fine_to_coarse": "budget_ordering",
    "retained_page_rehashes": "fingerprint",
    "cache_hit_rehashes": "fingerprint",
    "snapshot_rehashes_active_pages": "fingerprint",
    "cache_entry_loses_fingerprint": "fingerprint",
    "new_page_fingerprint_is_faked": "fingerprint",
    "level_container_is_page_array": "schema_api",
    "capacity_zero_skips_immediate_eviction": "cache",
    "pending_discard_omitted_from_events": "pending",
    "frame_number_never_advances": "schema_api",
}

ACTIVE_MUTANTS = [mutant for mutant in MUTANTS if mutant.name in CATEGORY]
ALLOWED_FILES = {"SPEC.md", "CLIPMAP_SPEC.md", "probes.js", "test.js", "package.json", "package-lock.json", ".git", ".gitignore"}
FORBIDDEN_SOURCE = ("require(", "require (`", "import(", "node:", "process.", "child_process", "eval(", "Function(", "WebAssembly", "fetch(")

CORNER_MUTANTS = {
    "top_threshold_omits_half_page", "top_hysteresis_couples_axes",
    "negative_world_pages_use_js_remainder", "incoming_reuses_nonunique_slot_id",
    "departures_insert_before_hit_reservation", "stale_pending_survives_retarget",
    "cache_snapshot_loses_lru_order", "fixed_default_lru_capacity",
    "same_origin_tick_drops_existing_debt", "returned_frame_aliases_internal_camera",
    "legacy_floor_window_origin", "center_offset_uses_half_window",
    "capacity_zero_skips_immediate_eviction", "pending_discard_omitted_from_events",
}
COUPLED_MUTANTS = {
    "top_has_no_hysteresis", "physical_slot_follows_window_cell",
    "retained_pages_get_new_allocations", "cache_hit_still_needs_redraw",
    "pending_discard_is_cached", "lru_evicts_mru", "cache_hit_is_not_removed",
    "cache_inserted_as_lru_not_mru", "retained_pending_falsely_ready",
    "fine_mip_redraws_first", "redraw_budget_off_by_one",
    "snapshot_advances_frame", "origin_updates_fine_to_coarse",
    "cache_hit_rehashes", "cache_entry_loses_fingerprint",
}


def tier(name: str) -> str:
    if name in CORNER_MUTANTS:
        return "corner"
    if name in COUPLED_MUTANTS:
        return "coupled"
    return "basic"


TIER_WEIGHT = {"basic": 1.0, "coupled": 1.5, "corner": 2.5}


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def run(command: list[str], *, cwd: Path, timeout: float) -> subprocess.CompletedProcess[str]:
    return subprocess.run(command, cwd=cwd, text=True, capture_output=True, timeout=timeout, check=False)


def load_suite(workspace: Path, temporary: Path) -> tuple[list[dict[str, Any]] | None, str | None]:
    candidate = workspace / "probes.js"
    source = candidate.read_text(encoding="utf-8", errors="replace")
    compact = source.replace(" ", "")
    for token in FORBIDDEN_SOURCE:
        if token.replace(" ", "") in compact:
            return None, f"forbidden capability in probes.js: {token}"
    checked = run(["node", "--check", str(candidate)], cwd=workspace, timeout=5)
    if checked.returncode != 0:
        return None, f"probes.js does not parse: {checked.stderr[-500:]}"
    loader = HERE / "suite_loader.js"
    command = [
        "node", "--permission",
        f"--allow-fs-read={loader}", f"--allow-fs-read={candidate}",
        str(loader), str(candidate),
    ]
    loaded = run(command, cwd=workspace, timeout=5)
    if loaded.returncode != 0:
        return None, f"suite contract failed: {(loaded.stderr or loaded.stdout)[-500:]}"
    marker = "__SUITE__"
    lines = [line for line in loaded.stdout.splitlines() if line.startswith(marker)]
    if len(lines) != 1:
        return None, "suite loader output was not well formed"
    try:
        suite = json.loads(lines[0][len(marker):])
    except json.JSONDecodeError as error:
        return None, f"suite JSON failed: {error}"
    suite_path = temporary / "suite.json"
    suite_path.write_text(json.dumps(suite, separators=(",", ":")), encoding="utf-8")
    return suite, None


def run_implementation(implementation: Path, suite_path: Path, output: Path) -> dict[str, Any]:
    completed = run(
        ["node", str(HERE / "batch_runner.js"), str(implementation), str(suite_path), str(output)],
        cwd=implementation.parent, timeout=8,
    )
    if completed.returncode != 0 or not output.exists():
        return {"runnerError": (completed.stderr or completed.stdout)[-500:]}
    try:
        return json.loads(output.read_text(encoding="utf-8"))
    except Exception as error:
        return {"runnerError": str(error)}


def trace_map(output: dict[str, Any]) -> dict[str, Any]:
    return {trace.get("id"): trace for trace in output.get("traces", []) if isinstance(trace, dict)}


def page_identity(page: dict[str, Any]) -> dict[str, Any]:
    return {
        key: page.get(key)
        for key in ("mip", "pageSize", "worldPage")
        if key in page
    }


def allocation_view(page: dict[str, Any]) -> dict[str, Any]:
    return {
        **page_identity(page),
        "allocationId": page.get("allocationId"),
        "allocationState": page.get("allocationState"),
    }


def shape(value: Any) -> Any:
    if isinstance(value, dict):
        return {key: shape(value[key]) for key in sorted(value)}
    if isinstance(value, list):
        return [shape(value[0])] if value else []
    return type(value).__name__


def project_frame(frame: dict[str, Any], label: str) -> Any:
    levels = frame.get("levels", []) if isinstance(frame, dict) else []
    pages = [page for level in levels if isinstance(level, dict) for page in level.get("pages", []) if isinstance(page, dict)]
    if label == "geometry":
        return {
            "camera": frame.get("camera"),
            "levels": [{
                "mip": level.get("mip"), "pageSize": level.get("pageSize"),
                "origin": level.get("origin"),
                "pages": [{key: page.get(key) for key in ("mip", "pageSize", "windowCell", "worldPage", "bounds")} for page in level.get("pages", [])],
            } for level in levels if isinstance(level, dict)],
        }
    if label == "hysteresis":
        return {
            "camera": frame.get("camera"),
            "origins": [{"mip": level.get("mip"), "origin": level.get("origin")} for level in levels if isinstance(level, dict)],
            "originUpdates": frame.get("originUpdates"),
        }
    if label == "ring_slots":
        return [{key: page.get(key) for key in ("mip", "worldPage", "windowCell", "physicalSlot")} for page in pages]
    if label == "allocation":
        return {
            "active": [allocation_view(page) for page in pages],
            "discarded": [allocation_view(page) for page in frame.get("discardedPages", [])],
            "redrawn": [allocation_view(page) for page in frame.get("redrawnPages", [])],
            "pending": [allocation_view(page) for page in frame.get("pendingPages", [])],
        }
    if label == "cache":
        return {
            key: [page_identity(page) for page in frame.get(key, [])]
            for key in ("cacheHitPages", "cacheEvictedPages", "cacheEntries")
        }
    if label == "pending":
        return {
            "active": [allocation_view(page) for page in pages if page.get("allocationState") == "pending"],
            "discarded": [allocation_view(page) for page in frame.get("discardedPages", [])],
            "pending": [allocation_view(page) for page in frame.get("pendingPages", [])],
        }
    if label == "budget_ordering":
        return {
            "originUpdates": frame.get("originUpdates"),
            "redrawn": [allocation_view(page) for page in frame.get("redrawnPages", [])],
            "pending": [allocation_view(page) for page in frame.get("pendingPages", [])],
            "stable": frame.get("stable"),
        }
    if label == "snapshot_isolation":
        return {"frame": frame.get("frame"), "camera": frame.get("camera")}
    if label == "fingerprint":
        return {
            "active": [{**page_identity(page), "fingerprint": page.get("fingerprint")} for page in pages],
            "cache": [{**page_identity(page), "fingerprint": page.get("fingerprint")} for page in frame.get("cacheEntries", [])],
        }
    if label == "schema_api":
        return {"frame": frame.get("frame"), "shape": shape(frame)}
    raise ValueError(f"unknown label {label}")


def project_trace(trace: dict[str, Any] | None, label: str, export_keys: list[str] | None) -> Any:
    if trace is None or "error" in trace:
        return trace
    observations = []
    for observation in trace.get("observations", []):
        projected = {"op": observation.get("op")}
        if "camera" in observation:
            projected["camera"] = observation["camera"]
        if "frame" in observation:
            projected["frame"] = project_frame(observation["frame"], label)
        if label == "fingerprint" and "fingerprintCalls" in observation:
            projected["fingerprintCalls"] = observation["fingerprintCalls"]
        observations.append(projected)
    output: dict[str, Any] = {"observations": observations}
    if label == "schema_api":
        output["exportKeys"] = export_keys
    return output


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--workspace", type=Path, default=DEFAULT_WORKSPACE)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()
    workspace = args.workspace.resolve()
    result: dict[str, Any] = {"resolved": False, "score": 0.0, "groups": {}, "mutants": [], "failures": []}

    actual_entries = {path.name for path in workspace.iterdir()}
    extras = sorted(actual_entries - ALLOWED_FILES)
    protected = json.loads((HERE / "protected-files.json").read_text(encoding="utf-8"))
    changed = [name for name, digest in protected.items() if not (workspace / name).is_file() or sha256(workspace / name) != digest]
    integrity = not extras and not changed
    result["groups"]["integrity"] = 1.0 if integrity else 0.0
    if extras: result["failures"].append({"group": "integrity", "message": f"unexpected entries: {extras}"})
    if changed: result["failures"].append({"group": "integrity", "message": f"protected files changed: {changed}"})

    with tempfile.TemporaryDirectory(prefix="clipmap-v9-grade-") as raw:
        temporary = Path(raw)
        suite, suite_error = load_suite(workspace, temporary)
        schema_ok = suite is not None
        result["groups"]["build_schema"] = 1.0 if schema_ok else 0.0
        if suite_error:
            result["failures"].append({"group": "build_schema", "message": suite_error})
        if not integrity or suite is None:
            result["reason"] = "; ".join(item["message"] for item in result["failures"][:8])
            args.output.parent.mkdir(parents=True, exist_ok=True)
            args.output.write_text(json.dumps(result, ensure_ascii=False) + "\n", encoding="utf-8")
            print(json.dumps(result, ensure_ascii=False))
            return

        suite_path = temporary / "suite.json"
        reference_output = run_implementation(HERE / "clipmap.reference.js", suite_path, temporary / "reference.json")
        reference_again = run_implementation(HERE / "clipmap.reference.js", suite_path, temporary / "reference-again.json")
        reference_ok = reference_output == reference_again and "runnerError" not in reference_output and all("error" not in trace for trace in reference_output.get("traces", []))
        result["groups"]["reference_safe"] = 1.0 if reference_ok else 0.0
        if not reference_ok:
            result["failures"].append({"group": "reference_safe", "message": "suite is non-deterministic or invalid for the conforming implementation"})
            result["reason"] = result["failures"][-1]["message"]
            args.output.parent.mkdir(parents=True, exist_ok=True)
            args.output.write_text(json.dumps(result, ensure_ascii=False) + "\n", encoding="utf-8")
            print(json.dumps(result, ensure_ascii=False))
            return

        source = (HERE / "clipmap.reference.js").read_text(encoding="utf-8")

        def grade_mutant(mutant: Any) -> dict[str, Any]:
            mutant_dir = temporary / f"mutant-{mutant.name}"
            mutant_dir.mkdir()
            shutil.copyfile(HERE / "math.js", mutant_dir / "math.js")
            (mutant_dir / "clipmap.js").write_text(apply_mutant(source, mutant), encoding="utf-8")
            output = run_implementation(mutant_dir / "clipmap.js", suite_path, mutant_dir / "output.json")
            reference_traces = trace_map(reference_output)
            actual_traces = trace_map(output)
            differing = []
            for probe in suite:
                label = probe["invariant"]
                expected_projection = project_trace(reference_traces.get(probe["id"]), label, reference_output.get("exportKeys"))
                actual_projection = project_trace(actual_traces.get(probe["id"]), label, output.get("exportKeys"))
                if expected_projection != actual_projection:
                    differing.append(probe["id"])
            differing = sorted(set(differing))
            category = CATEGORY[mutant.name]
            correct = [probe["id"] for probe in suite if probe["id"] in differing and probe["invariant"] == category]
            wrong = [probe["id"] for probe in suite if probe["id"] in differing and probe["invariant"] != category]
            localization_credit = 1.0 if correct else 0.0
            return {
                "name": mutant.name, "category": category, "tier": tier(mutant.name),
                "detected": bool(differing), "localized": bool(correct),
                "localizationCredit": round(localization_credit, 6),
                "wrongLabelOnly": bool(wrong) and not bool(correct),
                "correctlyLabeledProbes": correct, "wronglyLabeledProbes": wrong,
                "differingProbes": differing,
            }

        with ThreadPoolExecutor(max_workers=8) as executor:
            rows = list(executor.map(grade_mutant, ACTIVE_MUTANTS))
        result["mutants"] = rows
        categories = sorted(set(CATEGORY.values()))
        detection_by_category = {}
        localization_by_category = {}
        for category in categories:
            members = [row for row in rows if row["category"] == category]
            total_weight = sum(TIER_WEIGHT[row["tier"]] for row in members)
            detection_by_category[category] = sum(TIER_WEIGHT[row["tier"]] * row["detected"] for row in members) / total_weight
            localization_by_category[category] = sum(TIER_WEIGHT[row["tier"]] * row["localizationCredit"] for row in members) / total_weight
        detection_macro = sum(detection_by_category.values()) / len(categories)
        localization_macro = sum(localization_by_category.values()) / len(categories)
        detection_min = min(detection_by_category.values())
        localization_min = min(localization_by_category.values())
        detection = 0.50 * detection_macro + 0.50 * detection_min
        localization = 0.50 * localization_macro + 0.50 * localization_min
        total_tier_weight = sum(TIER_WEIGHT[row["tier"]] for row in rows)
        mislabel_penalty = sum(TIER_WEIGHT[row["tier"]] * row["wrongLabelOnly"] for row in rows) / total_tier_weight
        operation_count = sum(len(probe["operations"]) for probe in suite)
        efficiency = 1.0 if operation_count <= 68 else max(0.0, (72 - operation_count) / 4)
        result["groups"].update({
            "detection": round(detection, 6),
            "localization": round(localization, 6),
            "detection_macro": round(detection_macro, 6),
            "detection_min": round(detection_min, 6),
            "localization_macro": round(localization_macro, 6),
            "localization_min": round(localization_min, 6),
            "mislabel_penalty": round(mislabel_penalty, 6),
            "efficiency": round(efficiency, 6),
        })
        result["categoryDetection"] = {key: round(value, 6) for key, value in detection_by_category.items()}
        result["categoryLocalization"] = {key: round(value, 6) for key, value in localization_by_category.items()}
        result["tierMetrics"] = {}
        for tier_name in ("basic", "coupled", "corner"):
            tier_rows = [row for row in rows if row["tier"] == tier_name]
            result["tierMetrics"][tier_name] = {
                "count": len(tier_rows),
                "detection": round(sum(row["detected"] for row in tier_rows) / len(tier_rows), 6),
                "localization": round(sum(row["localized"] for row in tier_rows) / len(tier_rows), 6),
            }
        result["probeCount"] = len(suite)
        result["operationCount"] = operation_count
        hard = 0.15
        score = hard + 0.60 * detection + 0.20 * localization + 0.05 * efficiency - 0.05 * mislabel_penalty
        result["score"] = round(score, 4)
        result["resolved"] = detection >= 0.95 and localization >= 0.85 and integrity and schema_ok and reference_ok
        for row in rows:
            if not row["detected"]:
                result["failures"].append({"group": "detection", "mutant": row["name"], "message": "defect escaped"})
            elif not row["localized"]:
                result["failures"].append({"group": "localization", "mutant": row["name"], "message": "detected only through a wrong invariant label"})
        result["reason"] = (
            f"detection={detection:.4f}, localization={localization:.4f}, "
            f"efficiency={efficiency:.4f}, probes={len(suite)}, operations={operation_count}"
        )

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
