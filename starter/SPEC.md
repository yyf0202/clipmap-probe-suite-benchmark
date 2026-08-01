# Clipmap Probe-Suite Benchmark v9

Your task is to design a compact black-box conformance suite for the Clipmap
system specified in `CLIPMAP_SPEC.md`. You are not implementing Clipmap. You
are choosing observations that distinguish a conforming implementation from
plausible defective implementations.

Only edit `probes.js`.

## Exported API

`probes.js` must export exactly one function:

```js
function buildProbeSuite() { /* return an array */ }
module.exports = { buildProbeSuite };
```

The returned array contains at most 12 probes. A probe is:

```js
{
  id: "unique-readable-id",
  invariant: "geometry",
  useDefaultConfig: false,
  config: {
    worldMin: -1024,
    worldMax: 1024,
    basePageSize: 4,
    mipCount: 6,
    windowSize: 3,
    topHysteresisRatio: 0.08,
    lruCapacityPerMip: 6
  },
  initialCamera: { x: 0, y: 0 },
  operations: [
    { op: "tick", camera: { x: 4.1, y: 0 }, redrawBudget: 3 },
    { op: "snapshot" },
    { op: "mutateLastCamera", camera: { x: 999, y: 999 } }
  ]
}
```

When `useDefaultConfig` is true, omit `config`; the system is constructed with
no argument. Otherwise every config field shown above is required.

Allowed invariant labels are:

- `geometry`
- `hysteresis`
- `ring_slots`
- `allocation`
- `cache`
- `pending`
- `budget_ordering`
- `snapshot_isolation`
- `fingerprint`
- `schema_api`

## Limits

- 12 probes maximum.
- 72 operations total.
- 16 operations maximum per probe.
- At least one operation per probe.
- All values must be finite JSON values.
- `worldMin < worldMax`, `basePageSize > 0`, `mipCount` is 1..7,
  `windowSize` is 2..5, `topHysteresisRatio` is 0..0.5, and
  `lruCapacityPerMip` is 0..12.
- Every configured mip must divide the world span into whole pages and contain
  at least `windowSize` pages.
- Tick budgets are integers from 0 through 64.
- `mutateLastCamera` changes the camera object in the most recently returned
  frame. It is a test action for return-value isolation and must follow an
  initialize, tick, or snapshot observation.
- Probe ids must be unique and invariant under repeated calls.

The hidden evaluator executes each probe against a protected conforming
implementation and against black-box defective implementations. The invariant
label selects a focused observation projection; it is not merely descriptive:

- `geometry`: origins, page coordinates, cells, and bounds (not slots);
- `hysteresis`: camera, origins, and origin-update events;
- `ring_slots`: mip/world-page/window-cell/physical-slot mappings;
- `allocation`: allocation ids and lifecycle states;
- `cache`: cache hit/eviction/entry identity and ordering (not fingerprints);
- `pending`: pending/discarded identity, ids, and states;
- `budget_ordering`: redraw/pending/origin-update ordering and stability;
- `snapshot_isolation`: frame number and camera across observations;
- `fingerprint`: fingerprints and per-operation fingerprint work counts;
- `schema_api`: exported API, structural shape, and frame-number type/value.

A defect receives detection credit only from a probe carrying the defect's
canonical invariant label. A probe that also trips unrelated invariant
projections counts against localization precision. Full traces are never
compared as an unscoped catch-all.

The evaluator rewards weighted defect detection, correct localization, and a
small amount of probe efficiency. There is no hidden preferred trajectory.
The public test validates only API, determinism, limits, and executability; it
does not reveal hidden implementations or mutation results.

Read `CLIPMAP_SPEC.md` carefully. Prefer small probes where a specific rule is
forced to become observable. Broad random walks are legal but usually waste
the operation budget and make localization weak.
