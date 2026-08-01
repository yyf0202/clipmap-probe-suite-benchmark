#!/usr/bin/env python3

from __future__ import annotations

import json
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]


def run(command: list[str], cwd: Path = ROOT) -> None:
    completed = subprocess.run(command, cwd=cwd, text=True, capture_output=True, check=False)
    if completed.returncode != 0:
        raise RuntimeError(f"command failed: {command}\n{completed.stdout}\n{completed.stderr}")


def grade(workspace: str) -> dict:
    with tempfile.NamedTemporaryFile(suffix=".json") as output:
        run(["python3", "grader/grader.py", "--workspace", workspace, "--output", output.name])
        return json.loads(Path(output.name).read_text(encoding="utf-8"))


def main() -> None:
    run(["python3", "tools/verify_sandbox.py"])
    run(["node", "--check", "grader/suite_loader.js"])
    run(["node", "--check", "grader/batch_runner.js"])
    run(["python3", "-m", "py_compile", "grader/grader.py", "grader/mutant_library.py"])
    run(["npm", "test"], ROOT / "starter")
    starter = grade("starter")
    reference = grade("reference")
    reference_again = grade("reference")
    assert starter["score"] == 0.3276 and not starter["resolved"], starter
    assert reference == reference_again, "grader is not deterministic"
    assert reference["score"] == 1.0 and reference["resolved"], reference
    assert len(reference["mutants"]) == 37
    assert all(row["detected"] and row["localized"] for row in reference["mutants"])
    default_random = grade("experiments/baselines/random-default/workspace")
    stratified_random = grade("experiments/baselines/random-stratified/workspace")
    assert default_random["score"] == 0.396, default_random
    assert stratified_random["score"] == 0.4583, stratified_random
    print("v9.1.1 verification passed: sandbox=denied starter=0.3276 random=0.3960/0.4583 reference=1.0000 mutants=37")


if __name__ == "__main__":
    main()
