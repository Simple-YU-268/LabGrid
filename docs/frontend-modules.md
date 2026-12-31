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
