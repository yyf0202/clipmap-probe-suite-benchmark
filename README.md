# Clipmap Code-Agent Benchmark v9.1.1

This is a deterministic black-box conformance-test design benchmark. A coding
agent receives the complete Clipmap contract and edits only `probes.js`.
Grading executes the submitted probes against one conforming implementation
and 37 behavioral mutants.

## Repository layout

- `starter/`: public task workspace and smoke tests;
- `reference/`: full-score probe suite;
- `grader/`: conforming implementation, mutant library, and deterministic grader;
- `tools/`: sandbox, freeze, and full-regression verification;
- `experiments/baselines/`: frozen non-agent score anchors;
- `run/NNN` branches: anonymized rollout artifacts, suitable for Git worktrees.

The scored mutants are exclusively contract-level behavioral defects observable
through legal probes. Candidate isolation is verified separately by
`tools/verify_sandbox.py` and never contributes to the behavioral score.

The score has four fixed components:

- 0.15 submission integrity, schema, and reference safety;
- 0.60 mutation detection across ten invariant categories;
- 0.20 correctly labeled localization;
- 0.05 probe efficiency.

Detection and localization each combine 50% category macro average with 50%
of the weakest category, so abandoning one invariant family cannot be hidden
by broad coverage elsewhere. Wrong-label-only detections incur up to a further
0.05 penalty. Mutants are also reported as basic, coupled, or corner cases.

Public tests check only the submission contract. In a blind evaluation, mutant
source, names, outputs, and scores stay outside the candidate workspace.

## Verify the benchmark

Run all self-checks with:

```sh
python3 tools/verify_all.py
```

Expected anchors are Starter 0.3276, default-random 0.3960,
configuration-stratified-random 0.4583, and Reference 1.0000.

## Inspect an anonymous run as a worktree

Fetch all branches, then check out any entry listed in `RUNS.md`:

```sh
git fetch origin '+refs/heads/run/*:refs/remotes/origin/run/*'
git worktree add ../clipmap-run-001 origin/run/001
```

Each run branch adds only `submission/probes.js`, `result/grade.json` when a
valid artifact exists, and `result/summary.json`. Raw transcripts, provider
metadata, endpoints, costs, local paths, and identity mappings are intentionally
excluded from this public dataset.
