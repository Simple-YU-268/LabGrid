<!-- readme-gen:start:hero -->
<div align="center">
  <img src="public/apple-touch-icon.png" alt="LabGrid logo" width="88">
  <h1>LabGrid · 知格</h1>
  <p><strong>From experiment planning to traceable research data</strong></p>
  <p>A self-hosted research workspace for experimental work</p>
  <p><a href="README.md">简体中文</a> · <a href="README.en.md">English</a></p>
</div>
<!-- readme-gen:end:hero -->

<!-- readme-gen:start:badges -->
<div align="center">

[![Docker CI](https://github.com/Simple-YU-268/LabGrid/actions/workflows/docker.yml/badge.svg?branch=main)](https://github.com/Simple-YU-268/LabGrid/actions/workflows/docker.yml)
[![Version](https://img.shields.io/badge/version-6.1.2-6366f1?style=flat-square)](package.json)
[![License](https://img.shields.io/badge/license-AGPL--3.0--only-0d9488?style=flat-square)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-24.12%2B-339933?style=flat-square)](package.json)
[![Docker](https://img.shields.io/badge/Docker-amd64%20%7C%20arm64-2496ed?style=flat-square)](docs/deployment.md)
[![SQLite](https://img.shields.io/badge/Database-SQLite-003b57?style=flat-square)](docs/deployment.md)

[English guide](docs/wiki/en/README.md) · [中文指南](docs/wiki/README.md) · [Deployment and upgrades (Chinese)](docs/deployment.md) · [Issues](https://github.com/Simple-YU-268/LabGrid/issues)

</div>
<!-- readme-gen:end:badges -->

<!-- readme-gen:start:hook -->
LabGrid (formerly Fermentation Notes) brings planning, execution, sample records, data analysis and experiment review into one workflow. Researchers can use the same account on desktop and mobile, keeping raw data, revision history and analysis snapshots on their own server rather than in a public repository.

[![LabGrid v6.0.0: desktop visual analytics and mobile Today workspace](docs/media/v6.0.0/posters/hero-en.png)](docs/media/v6.0.0/README.md)

Actual v6.0.0 application screenshots using isolated synthetic demo data. The product UI is currently in Chinese. [View the complete screenshots and promotional gallery](docs/media/v6.0.0/README.md) · [Capture provenance](docs/media/v6.0.0/source.json)
<!-- readme-gen:end:hook -->

## Product gallery

Explore all nine actual v6.0.0 product screens. Click an image to open the full-size poster; sample readings are synthetic demo data.

<table>
  <tr>
    <td align="center"><strong>Today workspace</strong><br><a href="docs/media/v6.0.0/posters/01-today.png"><img src="docs/media/v6.0.0/posters/01-today.png" width="250" alt="Today workspace"></a></td>
    <td align="center"><strong>Unified calendar</strong><br><a href="docs/media/v6.0.0/posters/02-calendar.png"><img src="docs/media/v6.0.0/posters/02-calendar.png" width="250" alt="Unified calendar"></a></td>
    <td align="center"><strong>Workflow designer</strong><br><a href="docs/media/v6.0.0/posters/03-workflows.png"><img src="docs/media/v6.0.0/posters/03-workflows.png" width="250" alt="Workflow designer"></a></td>
  </tr>
  <tr>
    <td align="center"><strong>Execution workspace</strong><br><a href="docs/media/v6.0.0/posters/04-execution.png"><img src="docs/media/v6.0.0/posters/04-execution.png" width="250" alt="Execution workspace"></a></td>
    <td align="center"><strong>Structured records</strong><br><a href="docs/media/v6.0.0/posters/05-records.png"><img src="docs/media/v6.0.0/posters/05-records.png" width="250" alt="Structured records"></a></td>
    <td align="center"><strong>Experiment data center</strong><br><a href="docs/media/v6.0.0/posters/06-data.png"><img src="docs/media/v6.0.0/posters/06-data.png" width="250" alt="Experiment data center"></a></td>
  </tr>
  <tr>
    <td align="center"><strong>Visual analytics</strong><br><a href="docs/media/v6.0.0/posters/07-analytics.png"><img src="docs/media/v6.0.0/posters/07-analytics.png" width="250" alt="Visual analytics"></a></td>
    <td align="center"><strong>Mobile &amp; iCal</strong><br><a href="docs/media/v6.0.0/posters/08-mobile.png"><img src="docs/media/v6.0.0/posters/08-mobile.png" width="250" alt="Mobile &amp; iCal"></a></td>
    <td align="center"><strong>Project management</strong><br><a href="docs/media/v6.0.0/posters/09-projects.png"><img src="docs/media/v6.0.0/posters/09-projects.png" width="250" alt="Project management"></a></td>
  </tr>
</table>

For original desktop and mobile screenshots, see the [complete product gallery](docs/media/v6.0.0/README.md). The current application interface is in Chinese.

<!-- readme-gen:start:features -->
## Features

| Area | What you can do |
| --- | --- |
| Planning | Manage projects and experiments, quick checklists, visual workflows, conditional branches, repeated steps, Gantt charts and deadline-based scheduling |
| Execution | Track tasks, reminders, timers, postponements, attendance, exclusive-equipment conflicts and anomalies |
| Structured records | Use custom fields, multi-sample readings, logs, photos, attachments and offline capture with synchronization |
| Data analysis | Import CSV or Excel clipboard data; use workbooks, documents, line/bar/scatter charts, sample means, SD and SEM error bars |
| Reporting and review | Export or print PDF, Excel, Markdown, CSV and ZIP; trace original readings, compare batches and save fixed analysis results |
| Reuse and administration | Reuse templates and experiments, inspect versions, restore deleted items, isolate accounts and back up data |
| Mobile | Responsive web UI, PWA, iCal subscriptions and iOS web push |

### Current version v6.1.2

- In Data, choose a project without narrowing to a single experiment, then select the project summary. It includes latest execution records from non-deleted experiments, including archived batches. Identical sample IDs in different batches remain distinct.
- Dashboard, Data Center, chart recommendations and workflow editor views are separated from state and actions, without changing the database schema or existing endpoints.

[Upgrade with the original data volume (Chinese)](docs/deployment.md#升级到-612) · [Frontend module guide](docs/frontend-modules.md)

### Previous version v6.1.1

- [Reuse workflow](docs/wiki/en/Getting-Started.md#run-again) lists recent experiments and templates from the selected project first. Search by name or batch. Choosing a source from another project keeps your destination unchanged.
- Choose [Compare batches](docs/wiki/en/Records-and-Charts.md#cross-batch-review) in the project overview and select 2–4 batches. The first is the baseline. You can change it before starting. Return to resume the original list with its filters and position.

[Upgrade with the original data volume (Chinese)](docs/deployment.md#升级到-612)

### Previous version v6.1.0

Select a [project name](docs/wiki/en/Getting-Started.md#work-within-a-project) in Experiments to keep Today, Calendar, Execution and Data in the same project. IDs distinguish experiments with matching names. A reminder opens the intended step. Use Back to resume the previous project.

Search saved results by name or linked experiment. Project filters narrow the list and keep cross-project comparisons intact. [How summaries work](docs/wiki/en/Records-and-Charts.md)

### Previous version v6.0.0

When [creating an experiment](docs/wiki/en/Getting-Started.md), open Project to browse existing names or type a new name to save with the experiment. Editing and Run again use the same picker. Buttons, menus, segmented controls, calendar views and charts share [motion guidelines (Chinese)](docs/ui-motion.md) and respect the system's reduced motion setting.

On iOS, the Add to Home Screen and push settings panels now fit the visible area. Closing an expanded chart preserves the selected data point and returns keyboard focus to the expand button.

### Previous version v5.15.1

Version 5.15.1 introduces the LabGrid name for the app and its GitHub repository. Existing data volumes and subscriptions stay in place. It improves countdown restoration, offline actual start/end records, shortcuts and on-demand review details. Cross-batch review traces raw readings, anomalies and corrections and saves comparison snapshots with source rows. Recalculation does not overwrite an old snapshot. See the [English walkthrough](docs/wiki/en/Records-and-Charts.md#save-a-comparison) and [original README with release history (Chinese)](README.old.md).

### Scope and limitations

- Accounts have separate workspaces. Equipment conflict checks apply within one account, not across a shared laboratory booking system.
- Charts provide descriptive statistics, not a substitute for independent replication, inferential statistics or specialist analysis.
- The locally bundled open-source Univer editors do not include commercial Office format conversion or real-time collaborative editing.
- The current application UI is Chinese and planning uses Beijing time. The English README and Wiki translate documentation, not the application interface.
<!-- readme-gen:end:features -->

<!-- readme-gen:start:quick-start -->
## Quick start

Use a Linux host with Docker Engine and a recent Docker Compose version.

```sh
git clone https://github.com/Simple-YU-268/LabGrid.git
cd LabGrid
sh deploy.sh localhost
```

Open `http://localhost:3000` on the server. For production, use trusted HTTPS:

| Scenario | Command |
| --- | --- |
| Dedicated domain with Caddy HTTPS | `sh deploy.sh lab.example.org` |
| Existing HTTPS reverse proxy | `sh deploy.sh lab.example.org proxy` |

Replace the example domain. Caddy needs DNS to point at the host and access to TCP 80/443 and UDP 443. In reverse-proxy mode, forward the domain root to `http://127.0.0.1:3000`. Follow the first-login instructions to change the initial password. The HTTPS activation code is managed on the server. Never publish `.env`. See the [login and member management guide (Chinese)](docs/deployment.md#登录和成员管理).

> [!IMPORTANT]
> **Network requirement for live iCal / ICS subscriptions:** The calendar client (including a cloud service that fetches the feed on its behalf) must be able to reach the subscription HTTPS URL continuously. A publicly reachable IP or VPS with a domain and trusted HTTPS is recommended; a secure public reverse proxy or tunnel is an alternative if the host has no public IP. LAN-only, `localhost` or unreachable VPN-only URLs cannot guarantee refresh outside that network. One-time ICS downloads do not require a live feed. Treat the subscription URL as a private credential. See [Calendars and reminders](docs/wiki/en/Calendar-and-Reminders.md#subscribe-in-a-system-calendar).

### Use a GHCR image

Earlier images remain under `ghcr.io/simple-yu-268/fermentation-notes`. New builds use `ghcr.io/simple-yu-268/labgrid`. Verify the tag and pull access before running these commands in the original deployment directory.

```sh
export LAB_IMAGE=ghcr.io/simple-yu-268/labgrid:v6.1.2
docker pull "$LAB_IMAGE"
sh setup.sh lab.example.org
docker compose -f compose.yaml -f compose.image.yaml up -d --no-build
```

Skip setup when the deployment already has `.env`; for an existing reverse proxy, follow the [deployment guide (Chinese)](docs/deployment.md) for the proxy Compose file. Pin a verified commit tag or image digest for production.

### Mobile setup

1. Open the HTTPS site in Safari and add it to the home screen.
2. Launch the app from the home screen, sign in and configure an iCal subscription.
3. On iOS 16.4+, enable step and countdown web push individually in device push settings, then send a test notification.

Before upgrading, back up SQLite, attachments and required configuration outside the data volume. Retain your existing Compose project name, `labdata` volume and configuration. Do not run `docker compose down -v`. See [deployment, backups and rollback (Chinese)](docs/deployment.md).
<!-- readme-gen:end:quick-start -->

<!-- readme-gen:start:architecture -->
## Architecture

```mermaid
graph LR
  U["Desktop / mobile / PWA"] --> P["public/ · Web workspace"]
  P --> S["server/ · Node.js service"]
  S --> D[("SQLite · labdata")]
  S --> A["Attachments and revisions"]
  S --> I["iCal / Web Push"]
  O["office/ · Univer build"] --> P
  W["docs/wiki/ · User guide"] --> S
```

The browser and Node.js service use same-origin interfaces. The workbook and document editors are built as local static assets. Data remains in the self-hosted instance. Docker supports amd64 and arm64.
<!-- readme-gen:end:architecture -->

<!-- readme-gen:start:tree -->
## Repository layout

```text
.
├── public/          # Workspace, workflow, charts, PWA
├── server/          # API, SQLite, scheduling, notifications, reports
├── office/          # Univer workbook and document build
├── docs/            # Deployment, data center and design notes
│   └── wiki/        # Chinese guides and en/ English guides
├── scripts/         # Setup, backup, restore and container checks
├── tests/           # Application and API tests
├── Dockerfile
└── LICENSE
```
<!-- readme-gen:end:tree -->

## Development and contributing

Use Node.js 24.12+ and run from the repository root.

```sh
npm ci --ignore-scripts
npm run build:office
npm test
docker build -t fermentation-notes:check .
bash scripts/smoke-docker.sh fermentation-notes:check
```

<!-- readme-gen:start:health -->
| Check | Repository status |
| --- | --- |
| Automated CI | Docker workflow configured |
| Application tests | tests/ present |
| Documentation | docs/ present |
| Multi-architecture publishing | Workflow builds and verifies amd64 and arm64 after checks pass |
<!-- readme-gen:end:health -->

Report problems through [Issues](https://github.com/Simple-YU-268/LabGrid/issues) or submit a pull request. Include reproduction steps, version information and sanitized logs. Never upload private experiment records, databases, backups, calendar URLs or credentials.

## Documentation

- [English user guide](docs/wiki/en/README.md) · [中文使用指南](docs/wiki/README.md)
- [Data center and statistical definitions (Chinese)](docs/data-center.md)
- [Deployment, accounts, upgrades, backups and rollback (Chinese)](docs/deployment.md)
- [Design system (Chinese)](docs/design-system.md)
- [Original README and upgrade history (Chinese)](README.old.md)

## License

This repository is released under the [GNU Affero General Public License v3.0 only (AGPL-3.0-only)](LICENSE). Use, modification, distribution and commercial use are permitted under its terms; distribution and modified network services must meet the applicable corresponding-source obligations. Third-party components retain their own licenses; see [Licensing and third-party notices](docs/licensing.md). The software license does not apply to a user's own experimental data.

<!-- readme-gen:start:footer -->
<div align="center">
  <sub>Open source · Self-hosted · Research workflows</sub>
</div>
<!-- readme-gen:end:footer -->
