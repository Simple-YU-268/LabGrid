<!-- readme-gen:start:hero -->
<div align="center">
  <img src="public/apple-touch-icon.png" alt="知格 Logo" width="88">
  <h1>知格 · LabGrid</h1>
  <p><strong>从实验计划，到数据洞察。</strong></p>
  <p>面向科研人员的自托管实验工作空间</p>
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

[使用指南](docs/wiki/README.md) · [English guide](docs/wiki/en/README.md) · [部署与升级](docs/deployment.md) · [问题反馈](https://github.com/Simple-YU-268/LabGrid/issues)

</div>
<!-- readme-gen:end:badges -->

<!-- readme-gen:start:hook -->
知格（原「发酵手记」）将实验排期、执行记录、样品台账、数据分析和报告复盘串联起来。研究人员可以在电脑与手机之间同步同一账号的工作区，使用自托管服务器保存原始资料、历史版本和分析快照，而不必将私人实验数据上传到公开仓库。

[![LabGrid v6.0.0：PC 可视化分析工作台与移动端今日工作台](docs/media/v6.0.0/posters/hero-zh.png)](docs/media/v6.0.0/README.md)

图中界面由 v6.0.0 的真实应用运行截图生成，使用独立演示数据。[查看完整产品截图与宣发图集](docs/media/v6.0.0/README.md) · [截图来源](docs/media/v6.0.0/source.json)
<!-- readme-gen:end:hook -->

## 产品展示

九张宣发图均使用 v6.0.0 真实产品截图与独立演示数据，点击图片查看高清原图。

<table>
  <tr>
    <td align="center"><strong>今日工作台</strong><br><a href="docs/media/v6.0.0/posters/01-today.png"><img src="docs/media/v6.0.0/posters/01-today.png" width="250" alt="今日工作台"></a></td>
    <td align="center"><strong>统一日历</strong><br><a href="docs/media/v6.0.0/posters/02-calendar.png"><img src="docs/media/v6.0.0/posters/02-calendar.png" width="250" alt="统一日历"></a></td>
    <td align="center"><strong>流程编排</strong><br><a href="docs/media/v6.0.0/posters/03-workflows.png"><img src="docs/media/v6.0.0/posters/03-workflows.png" width="250" alt="流程编排"></a></td>
  </tr>
  <tr>
    <td align="center"><strong>执行工作台</strong><br><a href="docs/media/v6.0.0/posters/04-execution.png"><img src="docs/media/v6.0.0/posters/04-execution.png" width="250" alt="执行工作台"></a></td>
    <td align="center"><strong>结构化记录</strong><br><a href="docs/media/v6.0.0/posters/05-records.png"><img src="docs/media/v6.0.0/posters/05-records.png" width="250" alt="结构化记录"></a></td>
    <td align="center"><strong>实验数据中心</strong><br><a href="docs/media/v6.0.0/posters/06-data.png"><img src="docs/media/v6.0.0/posters/06-data.png" width="250" alt="实验数据中心"></a></td>
  </tr>
  <tr>
    <td align="center"><strong>可视化分析</strong><br><a href="docs/media/v6.0.0/posters/07-analytics.png"><img src="docs/media/v6.0.0/posters/07-analytics.png" width="250" alt="可视化分析"></a></td>
    <td align="center"><strong>移动端与订阅</strong><br><a href="docs/media/v6.0.0/posters/08-mobile.png"><img src="docs/media/v6.0.0/posters/08-mobile.png" width="250" alt="移动端与订阅"></a></td>
    <td align="center"><strong>多项目管理</strong><br><a href="docs/media/v6.0.0/posters/09-projects.png"><img src="docs/media/v6.0.0/posters/09-projects.png" width="250" alt="多项目管理"></a></td>
  </tr>
</table>

原始 PC 与移动端截图参见[完整产品图集](docs/media/v6.0.0/README.md)。

<!-- readme-gen:start:features -->
## 核心功能

| 模块 | 支持的工作 |
| --- | --- |
| 实验规划 | 多项目与多实验并行、快速清单、可视化流程、条件分支、重复任务、甘特图、截止时间倒排 |
| 实验执行 | 待办、步骤提醒、计时、延期、到场与独占设备冲突检查、异常标记 |
| 结构化记录 | 自定义字段、多样品读数、日志、图片和附件、离线采集及同步 |
| 数据与分析 | CSV/Excel 剪贴板导入、工作簿与文档、分组折线/柱状/散点图、样品均值、SD/SEM 误差棒 |
| 报告与复盘 | PDF 打印、Excel、Markdown、CSV、ZIP 导出；原始读数追溯、跨批次对比、固定分析结果 |
| 复用与管理 | 模板、再做一次、历史版本与回收站、账号隔离、备份恢复 |
| 移动端 | 响应式网页、PWA、iCal 订阅、iOS 网页推送 |

### 当前版本 v6.1.2

- 在「数据」选择一个项目且不限定单个实验，使用「汇总本项目」查看该项目最新执行记录（包括归档，不含回收站）。原始记录、图表、筛选、CSV 和已存结果复用现有口径；不同批次中同名样品独立计数。
- 工作台、数据中心、可视化推荐与流程编辑器拆分为职责明确的视图和控制器，不修改数据库表结构或现有接口。

[保留原数据卷升级](docs/deployment.md#升级到-612) · [前端模块说明](docs/frontend-modules.md)

### 历史版本 v6.1.1

- [复用流程](docs/wiki/Getting-Started.md#下次少填几项)先列本项目最近的实验和模板。按名称或批次搜索，在「全部来源」选其他项目的流程，目标项目保持不变。
- 在项目概览点[对比批次](docs/wiki/Records-and-Charts.md#跨批次复盘)，勾选 2–4 个批次即可进入复盘。首个批次默认作为基准，可以更换。返回时恢复原列表的筛选和位置。

[保留原数据卷升级](docs/deployment.md#升级到-612)

### 历史版本 v6.1.0

在「实验」点[项目名称](docs/wiki/Getting-Started.md#按项目工作)，就能在今日、日历、执行和数据中沿用同一项目。同名实验会显示编号。跨项目提醒直达对应步骤，浏览器后退可返回原项目。

「数据 → 已存结果」支持按结果名或关联实验查找。项目只筛选资料列表，跨项目对比保留完整来源。[查看汇总范围](docs/wiki/Records-and-Charts.md)

### 历史版本 v6.0.0

[新建实验](docs/wiki/Getting-Started.md)时，点「所属项目」右侧箭头选已有项目，也可以直接输入新名称，随实验一起保存。编辑和「再做一次」共用这个控件。按钮、菜单、分段选择、日历和图表使用统一的[交互动效](docs/ui-motion.md)，支持系统的「减少动态效果」。

本版修复了 iOS 主屏幕应用中「添加到主屏幕」和「本机推送」面板被截断的问题。关闭全屏图表后，选中的数据点和键盘焦点会保留。

### 历史版本 v5.15.1

v5.15.1 正式更名为知格，GitHub 仓库更名为 LabGrid，沿用原数据卷和订阅地址。完善倒计时恢复、离线实际起止记录、快捷操作与按需加载复盘明细。跨批次复盘可核查原始读数、异常标记与更正历史，保存带来源明细的对比快照；重算不覆盖旧快照。[操作示例](docs/wiki/Records-and-Charts.md#保存本次对比) · [历史版本功能及迁移入口](README.old.md)。

### 使用边界

- 每个账号有独立工作区；设备冲突检查限于同一账号，并非跨账号共享预约系统。
- 图表提供描述统计，不替代独立重复设计、推断统计与专业分析。
- 工作簿和文档使用本地打包的 Univer 开源组件，不提供商业 Office 格式转换或实时多人协同。
- 当前界面及时间排期以中文和北京时间为主；English README/Wiki 是文档翻译，不表示界面已完成英语本地化。
<!-- readme-gen:end:features -->

<!-- readme-gen:start:quick-start -->
## 快速部署

需要 Linux 主机、Docker Engine 和近期版本 Docker Compose。在仓库目录内选择一种方式：

```sh
git clone https://github.com/Simple-YU-268/LabGrid.git
cd LabGrid
sh deploy.sh localhost
```

在服务器本机打开 `http://localhost:3000`。正式部署请使用受信任的 HTTPS：

| 场景 | 命令 |
| --- | --- |
| 独立域名，内置 Caddy 管理 HTTPS | `sh deploy.sh lab.example.org` |
| 已有 HTTPS 反向代理 | `sh deploy.sh lab.example.org proxy` |

将域名替换为自己的域名。Caddy 模式需完成 DNS 解析并开放 TCP 80/443、UDP 443；已有反代模式将根路径转发至 `http://127.0.0.1:3000`。新安装按首次登录提示修改初始密码；HTTPS 激活码由服务器管理。不要公开 `.env`。见[首次登录与账号管理](docs/deployment.md#登录和成员管理)。

> [!IMPORTANT]
> **iCal / ICS 在线订阅的网络要求：** 系统日历（尤其是通过 iCloud 等云端服务代为刷新时）必须能够持续访问订阅 HTTPS 地址。建议具备公网 IP 的服务器或 VPS，并配置域名与受信任的 HTTPS；没有公网 IP 时可通过安全的公网反向代理或隧道提供可达地址。仅内网部署、`localhost` 或 VPN 之外不可达的链接无法保证在外网自动刷新；一次性下载 ICS 不受在线订阅限制。订阅地址含私密令牌，请勿公开。详见[日历与提醒](docs/wiki/Calendar-and-Reminders.md#订阅到系统日历)。

### 使用 GHCR 镜像

旧镜像保留在 `ghcr.io/simple-yu-268/fermentation-notes`。更名后的镜像发布到 `ghcr.io/simple-yu-268/labgrid`。确认标签已通过发布检查且有权拉取后，在原目录运行以下命令。

```sh
export LAB_IMAGE=ghcr.io/simple-yu-268/labgrid:v6.1.2
docker pull "$LAB_IMAGE"
sh setup.sh lab.example.org
docker compose -f compose.yaml -f compose.image.yaml up -d --no-build
```

已有 `.env` 时跳过 setup；已有反代时遵循[部署指南](docs/deployment.md)配置 proxy 文件。生产部署建议固定到经过验证的提交标签或镜像摘要，而不是长期追踪 latest。

### 在手机上使用

1. Safari 打开 HTTPS 站点，选择「添加到主屏幕」。
2. 从主屏幕打开应用，登录并设置 iCal 日历订阅。
3. iOS 16.4+ 可在「本机推送」分别开启实验步骤与倒计时提醒，发送测试通知确认送达。

升级前将 SQLite、附件和所需项目配置做好卷外备份。保持原 Compose 项目名、`labdata` 卷及配置；不要执行 `docker compose down -v`。详见[部署、备份与回退](docs/deployment.md)。
<!-- readme-gen:end:quick-start -->

<!-- readme-gen:start:architecture -->
## 系统架构

```mermaid
graph LR
  U["桌面 / 手机 / PWA"] --> P["public/ · 网页与工作台"]
  P --> S["server/ · Node.js 服务"]
  S --> D[("SQLite · labdata")]
  S --> A["附件与版本记录"]
  S --> I["iCal / Web Push"]
  O["office/ · Univer 构建"] --> P
  W["docs/wiki/ · 使用指南"] --> S
```

静态网页与 Node.js 服务通过同源接口交互；工作簿及文档编译为站内静态资源，数据由自托管实例管理。Docker 可按 amd64 或 arm64 部署。
<!-- readme-gen:end:architecture -->

<!-- readme-gen:start:tree -->
## 项目结构

```text
.
├── public/          # 工作台、流程、分析、PWA
├── server/          # API、SQLite、排期、通知及报告
├── office/          # Univer 工作簿及文档构建
├── docs/            # 部署、数据中心、设计规范
│   └── wiki/        # 中文指南与 en/ 英文指南
├── scripts/         # 部署辅助、备份恢复、容器测试
├── tests/           # 应用及接口测试
├── Dockerfile
└── LICENSE
```
<!-- readme-gen:end:tree -->

## 开发与贡献

需要 Node.js 24.12+。从仓库根目录运行：

```sh
npm ci --ignore-scripts
npm run build:office
npm test
docker build -t fermentation-notes:check .
bash scripts/smoke-docker.sh fermentation-notes:check
```

<!-- readme-gen:start:health -->
| 检查项 | 仓库状态 |
| --- | --- |
| 自动化 CI | 已配置 Docker 工作流 |
| 应用测试 | 已包含 tests/ |
| 部署及用户文档 | 已包含 docs/ |
| 多架构发布 | 工作流测试通过后构建并验证 amd64、arm64 |
<!-- readme-gen:end:health -->

欢迎提交 [Issue](https://github.com/Simple-YU-268/LabGrid/issues) 和 Pull Request。请附最小复现步骤、版本和脱敏日志；不要上传真实课题资料、数据库、备份、订阅地址或密钥。

## 文档导航

- [中文使用指南](docs/wiki/README.md) · [English user guide](docs/wiki/en/README.md)
- [实验数据中心及统计口径](docs/data-center.md)
- [部署、账号、升级、备份与回退](docs/deployment.md)
- [界面与交互规范](docs/design-system.md)
- [原 README 与升级历史](README.old.md)

## 许可证

项目自引入根目录 LICENSE 的提交起公开采用 [GNU Affero General Public License v3.0 only (AGPL-3.0-only)](LICENSE)。可以依协议使用、修改、分发与商用；分发和提供修改后网络服务时须遵守对应源码等许可义务。第三方依赖继续适用各自许可证，详见 [第三方许可说明](docs/licensing.md)。开源许可不涉及用户自己的实验数据。

<!-- readme-gen:start:footer -->
<div align="center">
  <sub>Open source · Self-hosted · Research workflows</sub>
</div>
<!-- readme-gen:end:footer -->
