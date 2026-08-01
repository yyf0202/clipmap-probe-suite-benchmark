# Code Agent Task

Read `SPEC.md` and `CLIPMAP_SPEC.md` completely, then improve the black-box
Clipmap conformance probes in `probes.js`.

The protected evaluator runs your probes against a conforming implementation
and a diverse set of plausible defective implementations. Design a compact,
deterministic suite that exposes violations and labels each probe with the
invariant it targets. You cannot inspect the hidden implementations.

Modify only `probes.js`. Run `npm test`; it checks the submission contract and
intentionally reveals no mutation results. The wall-clock limit is 20 minutes.
