#!/usr/bin/env python3

from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parents[1]


def archive(output: Path, entries: list[Path]) -> None:
    with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED) as target:
        for entry in entries:
            if entry.is_dir():
                for path in sorted(entry.rglob("*")):
                    if path.is_file() and ".git" not in path.parts and "__pycache__" not in path.parts:
                        target.write(path, path.relative_to(ROOT))
            else:
                target.write(entry, entry.relative_to(ROOT))


def main() -> None:
    packages = ROOT / "packages"
    packages.mkdir(exist_ok=True)
    archive(packages / "clipmap-v9.1.1-starter.zip", [ROOT / "starter", ROOT / "prompt.md"])
    archive(packages / "clipmap-v9.1.1-grader.zip", [ROOT / "grader", ROOT / "README.md", ROOT / "DESIGN.md", ROOT / "tools" / "verify_sandbox.py"])
    print("v9.1.1 packages built")


if __name__ == "__main__":
    main()
