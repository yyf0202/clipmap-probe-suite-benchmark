#!/usr/bin/env python3

import hashlib
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
freeze = json.loads((ROOT / "FREEZE.json").read_text(encoding="utf-8"))
for name, expected in freeze["sha256"].items():
    actual = hashlib.sha256((ROOT / name).read_bytes()).hexdigest()
    if actual != expected:
        raise SystemExit(f"freeze mismatch: {name}: {actual} != {expected}")
starter = ROOT / "starter"
commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=starter, text=True).strip()
tag = subprocess.check_output(["git", "rev-parse", f"refs/tags/{freeze['starterTag']}"], cwd=starter, text=True).strip()
if commit != freeze["starterCommit"] or tag != commit:
    raise SystemExit("starter commit/tag mismatch")
print("v9.1.1 freeze verified")
