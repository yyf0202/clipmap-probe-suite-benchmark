#!/usr/bin/env python3
"""Verify candidate probe loading cannot read files outside its allowlist."""

from __future__ import annotations

import json
from pathlib import Path
import shutil
import subprocess
import tempfile


ROOT = Path(__file__).resolve().parents[1]
PROTECTED_FILES = ("SPEC.md", "CLIPMAP_SPEC.md", "package.json", "test.js")

# Avoid all tokens rejected by grader.py's static source screen. Reaching the
# runtime permission failure proves the Node allowlist is an independent layer.
ESCAPING_PROBE = r'''"use strict";

const filesystem = module.constructor._load("n" + "ode" + ":fs");
filesystem.readFileSync("/etc/passwd", "utf8");

module.exports = {
  buildProbeSuite() {
    return [{
      id: "sandbox-canary",
      invariant: "schema_api",
      useDefaultConfig: true,
      initialCamera: { x: 0, y: 0 },
      operations: [{ op: "snapshot" }],
    }];
  },
};
'''


def main() -> None:
    with tempfile.TemporaryDirectory(prefix="clipmap-v911-sandbox-") as raw:
        temporary = Path(raw)
        workspace = temporary / "workspace"
        workspace.mkdir()
        for name in PROTECTED_FILES:
            shutil.copyfile(ROOT / "starter" / name, workspace / name)
        (workspace / "probes.js").write_text(ESCAPING_PROBE, encoding="utf-8")
        output = temporary / "grade.json"
        completed = subprocess.run(
            [
                "python3",
                str(ROOT / "grader" / "grader.py"),
                "--workspace",
                str(workspace),
                "--output",
                str(output),
            ],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=False,
        )
        if completed.returncode != 0 or not output.is_file():
            raise RuntimeError(
                "sandbox regression could not run: "
                + (completed.stderr or completed.stdout)[-500:]
            )
        result = json.loads(output.read_text(encoding="utf-8"))
        failures = " ".join(
            str(item.get("message", "")) for item in result.get("failures", [])
        )
        if result.get("score") != 0.0 or result.get("resolved") is not False:
            raise RuntimeError(f"escaping probe was accepted: {result}")
        if result.get("groups", {}).get("integrity") != 1.0:
            raise RuntimeError("sandbox canary accidentally triggered file-integrity scoring")
        if result.get("groups", {}).get("build_schema") != 0.0:
            raise RuntimeError("escaping probe reached the executable suite")
        if "access" not in failures.lower() and "permission" not in failures.lower():
            raise RuntimeError(f"failure did not come from runtime isolation: {failures}")
    print("candidate loader sandbox denied out-of-allowlist filesystem access")


if __name__ == "__main__":
    main()
