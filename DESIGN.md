# v9.1.1 design decision

Earlier implementation tasks became saturated after a frontier coding agent
reached 0.9814 on v8.5 by rebuilding a local oracle and upgrading its heuristic
into subset search. Adding more resource mechanisms would primarily turn the
task into an operations-research exercise.

v9 therefore measures a different and independently reportable capability:
deriving discriminating black-box tests from a behavioral contract. The
reference implementation and existing mutation library become the hidden
measurement apparatus rather than clues in the starter workspace.

The task remains deterministic and objective. It does not use an LLM judge,
under-specified behavior, source fingerprints, secret filenames, or timing
thresholds. Mutation categories are macro-averaged so categories containing
many easy mutants cannot dominate the score.

v9.1 closes two loopholes found by explicit random baselines. In v9, a
96-operation default random walk scored 0.6743 and a configuration-stratified
random walk scored 0.6819. v9.1 restricts invariant labels to field projections,
penalizes wrong-label-only detections, reduces the operation budget to 72, and
blends the category macro average with the weakest-category result. Equivalent
random baselines now score 0.3960 and 0.4583 while the reference remains 1.0.

## Behavioral scoring versus sandbox verification

The mutation score covers exactly 37 behavioral defects. Each defect violates
the published Clipmap contract and can be observed through at least one legal
probe trace. Security attacks against the host are a different concern: they
are neither foreseeable Clipmap behaviors nor detectable through the invariant
projections, so they must not appear as scored or dormant behavioral mutants.

v9.1 carried an inactive `sandbox_attempts_parent_read` entry in the mutant
definition file. It did not appear in `CATEGORY`, was absent from all 37 scored
rows, and therefore never affected a candidate score. It was also not executed
by the normal v9.1 self-check, so describing it as a sandbox canary would have
been misleading. v9.1.1 removes that dead entry and adds a real, independent
candidate-loader sandbox regression. The regression verifies that dynamically
constructed filesystem access is denied even when it evades the grader's
static forbidden-token screen. Its outcome is a harness integrity assertion,
never a probe score.

The same cleanup removes the library's obsolete v7-era command-line self-test,
which referenced files and score expectations that do not exist in v9. The
authoritative v9.1.1 self-proof remains `tools/verify_all.py`: it checks the
sandbox, deterministic reference result, all 37 detected/localized behavioral
mutants, and the three frozen score anchors.
