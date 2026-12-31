# Frontend module boundaries (v6.1.2)

The existing dependency-free classic-script HTML entry points are unchanged. No framework, bundler, storage migration, or additional runtime dependency is introduced.

| Controller | Companion | Responsibility |
|---|---|---|
| dashboard.js | dashboard-views.js | Today, experiments, calendar, task and timer markup; the controller owns navigation, project scope, networking and mutations |
| datasets.js | dataset-views.js | Catalog, filters, table, settings, history and import markup; the controller owns asynchronous operations, dirty state and chart/record lifecycle |
| designer.js | designer-views.js | Step list, agenda, derived schedule and inspector; the controller owns workflow mutations, persistence, history and drag/drop |
| chart-workbench.js | chart-recommendations.js | Default chart recommendations from paired visible rows; the workbench owns chart configuration, edit history and persistence |

Views use an explicit state snapshot and injected helper functions, not a second copy of the application's mutable state. The dataset view reports only pagination clamping; the designer view updates the inspector element. Keep script tags in dependency order, including the browser fixture. Existing data/chart models, navigation and account APIs remain in place.

## Project summary
`GET /api/datasets?project=<name>` is a separate, read-only projection of the latest execution records for the exact current-account project; archived members are included, deleted members excluded. A missing project returns 404, ambiguous input returns 400, and oversized data or more than 5,000 project members returns 413. It does not change the account-wide or single-run source. Results are frozen by `source: "project:<name>"` and a server-recomputed source token including member IDs and the projected rows. Membership or data changes invalidate the token. The snapshot includes the member scope, the filtered contributing experiment IDs and source revisions; existing chart aggregation uses the experiment ID in sample identity. No database schema change.

## Performance boundaries

- Workflow scheduling computes the immutable attendance/equipment reservations once per task for a conflict pass. The account-wide calendar reuses the same reservations for active tasks. Pair order, parallel-lane exceptions, resource exclusivity, the displayed interval, and first-conflict reporting are unchanged.
- The mounted data editor retains only the last filtered/sorted array of row indices. A different dataset or filter/sort signature is a cache miss; editing a row or column and opening/closing an editor clears it. The immutable index array preserves row identity, blanks, zeroes and sorting. Server-side result freezing continues to compute its selection independently; this is not a data cache or a persisted snapshot.
- The execution projection is isolated from the dataset pivot, with account/project/run predicates and exact first/latest revision semantics. No schema, index, API, snapshot or storage change is required. Alternative aggregate and narrower-predicate queries were evaluated but not adopted: neither improved all revision densities and scopes. The original SQL and index paths are retained.

Reproduce the synthetic comparison from a full Git checkout:

```sh
node scripts/benchmark-performance.mjs 3beb10d83e97e5d109d961ec1fe9b28c65010249
npm test
```

The benchmark uses generated tasks, a 280,000-cell read-only projection and in-memory SQLite revision histories, and checks SQL projection parity and output equality before timing the median of nine calculation runs. It measures computation time, not browser rendering, network latency or overall application speed. Absolute timings depend on hardware and runtime; they are not release guarantees.

Rust/WASM is intentionally not a dependency of v6.1.2. Prefer profiling and removing redundant computation first. If a remaining hot path warrants Rust, evaluate a small pure calculation kernel against identical JavaScript fixtures and exact statistical/ordering semantics, with reproducible wasm/native builds for both deployment architectures, before replacing any shared implementation. Do not migrate the database or add a second persistent representation merely to change languages.
