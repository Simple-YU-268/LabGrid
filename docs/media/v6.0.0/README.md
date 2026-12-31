# 知格 · LabGrid v6.0.0 — 产品截图与宣发 / Product gallery

[中文 README](../../../README.md) · [English README](../../../README.en.md) · [使用指南](../../wiki/README.md) · [English guide](../../wiki/en/README.md)

![中文主视觉](posters/hero-zh.png)

[English hero / 英文主视觉](posters/hero-en.png)

本套图片均基于 [v6.0.0 源码提交 1819caf](https://github.com/Simple-YU-268/LabGrid/commit/1819caf9c69fbf4bb105e7a450207b6b3834b712)，在隔离临时 SQLite 数据库中通过真实应用 API 写入演示数据，然后在浏览器中截图。不是功能示意图，不包含真实科研资料、账号凭据或订阅令牌。英文宣发使用真实中文软件界面。

All screenshots are captured from the actual, unmodified v6.0.0 application running with isolated synthetic data. The English artwork uses the actual Chinese product interface, not a fabricated English UI. [Capture provenance](source.json) · [Capture run](https://github.com/Simple-YU-268/LabGrid/actions/runs/52871434045).

## 系列宣发 / Promotional series

主视觉 1920 × 1080；系列海报 1080 × 1350。使用软件原始浅色主题：#f4f5f8、#ffffff、#005dc6。

| 主题 / Feature | 宣发图 / Poster | 原始截图 / Original screenshot |
| --- | --- | --- |
| 今日工作台 / Today | [今天的实验，一眼掌握。](posters/01-today.png) | [PC](screenshots/pc-today.png) · [Mobile](screenshots/mobile-today.png) |
| 统一日历 / Calendar | [实验再多，也井然有序。](posters/02-calendar.png) | [PC](screenshots/pc-calendar.png) |
| 流程编排 / Workflows | [让每次实验，有据可循。](posters/03-workflows.png) | [PC](screenshots/pc-workflow.png) |
| 执行工作台 / Execution | [专注于下一步。](posters/04-execution.png) | [PC](screenshots/pc-execution.png) |
| 结构化记录 / Records | [每一次读数，都能找到来处。](posters/05-records.png) | [PC](screenshots/pc-record.png) |
| 实验数据中心 / Data center | [让数据，不再散落。](posters/06-data.png) | [PC](screenshots/pc-data.png) |
| 可视化分析 / Visual analytics | [从实验数据，到科研洞察。](posters/07-analytics.png) | [PC](screenshots/pc-analysis.png) |
| 移动端与订阅 / Mobile & iCal | [离开电脑，节奏依然在线。](posters/08-mobile.png) | [Today](screenshots/mobile-today.png) · [ICS](screenshots/mobile-ics.png) |
| 多项目管理 / Projects | [既可选择，也能新建。](posters/09-projects.png) | [PC](screenshots/pc-runs.png) |

## 使用边界 / Notes

- 图表使用合成演示数据，展示描述统计；SD/SEM 不等于显著性检验。
- ICS 在线订阅需要客户端持续可达的 HTTPS 地址。推荐公网 IP / VPS 配合域名与 HTTPS，或安全的公网反向代理/隧道；一次性下载 ICS 不受在线订阅限制。请勿公开私人订阅链接。
- 移动端截图为浏览器移动视口，展示实际响应式界面，不宣称为原生 iOS 应用。
- Synthetic data are not experimental findings. SD/SEM are descriptive statistics, not significance tests.
- Live iCal/ICS subscription requires a continuously reachable HTTPS endpoint (typically a public-IP server or VPS, or a secure public proxy/tunnel). A one-time ICS download is separate. Do not disclose private subscription links.
- The mobile screenshots are from the responsive web app in a mobile browser viewport, not a native iOS application.
