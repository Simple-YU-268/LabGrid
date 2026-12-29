# 发酵手记 · Fermentation Notes

用于实验室的自托管日历和记录工具。每个账号都有独立工作区，同一账号可在电脑与手机之间同步，支持将日程订阅到系统日历，也可以将网页安装到 iPhone 主屏幕。

| 功能 | 使用方式 |
| --- | --- |
| 今日工作台 | 按项目查看今日待办、逾期提醒、未来七天、最近日志和全局计时 |
| 多实验并行 | 新建、复制、套用模板、快速记录、暂停与恢复、结束、归档及回收站 |
| 执行工作台 | 切换实验，查看待办和计时，按轮次填写、延期、跳过或标记异常 |
| 结构化记录 | 在步骤设置中添加数值、短文本、长文本、单选、多选、勾选、日期时间和表格 |
| 历史版本 | 执行记录逐次留存，支持查看差异、带原因恢复，文档保留最近 12 版 |
| 统一日历 | 七日时间轴， 月、周、日视图，按项目、实验和任务状态筛选，标记重叠时段 |
| 可视化编辑器 | 依赖图、条件分支、并行任务、多项汇合、调整预览和独立试运行 |
| 记录与样品 | 分组登记、复核、关联日志、CSV 导出、化学式快捷输入 |
| 全局计时 | 放大显示、暂停与恢复，通过服务器时间戳跨设备同步 |
| iCal 与推送 | 只读订阅、通用标题、链接撤销，以及关页后的倒计时通知 |
| 数据管理 | 管理员和成员登录、SQLite、版本历史、旧版 JSON 导入、备份恢复 |

演示模板只展示批次管理。请把私人课题的模板和数据导入自己的实例。公开仓库和镜像中都不应存放个人工作区副本。

## 升级到 5.5.0

先同步并关闭各设备的旧页面，按[升级说明](docs/deployment.md#升级到-550)把 SQLite 完整备份保存至数据卷外。保留原来的 `.env`、Compose 项目名和 `labdata` 卷。首次从 5.3 或 5.4 启动时程序还会在卷内创建校验过的迁移快照，然后新增执行历史表。

1. 在「实验 → 流程」选中步骤，设置「记录表单」，等待同步。模板与实验副本只继承表单定义。
2. 在「执行」选定实验，点「填写记录」，可完成、暂存、延期、跳过或标记异常。在「日历 → 时间轴」按项目、实验和状态查看未来七日安排。
3. 在「实验 → … → 历史版本」查看执行历史，进入具体任务可恢复旧版。选择「流程、模板和批次版本」可比较文档快照。

## 从 5.3 升级到 5.4

升级前请先完成同步并将 SQLite 备份保存到卷外，保留原来的 `.env`、Compose 项目名和 `labdata` 卷。5.4 沿用 5.3 的数据库结构。更新后请在各设备重新打开页面，避免旧编辑器继续写入。[升级与回退步骤](docs/deployment.md#从-53-升级到-54)

打开「实验 → 流程」，选中流程图中的步骤，在「步骤关系」中设置条件、并行或汇合。未判定路径不加入工作台待办或日历。动态调整可预览前后时间，确认后才保存。试运行允许独立调整排期、插入步骤，不会改写正式草稿。

## 从 5.2 升级到 5.3

先完成同步并将数据库备份到卷外，再按[升级与回退说明](docs/deployment.md#从-52-升级到-53)更新镜像。保留原来的 `.env`、Compose 项目名和 `labdata` 卷。首次启动会在数据卷内另存并校验一份旧库快照。

- 打开首页「实验」→「默认项目」→「初始实验」，可查看当前账号此前的工作区。编辑实验信息可修改名称、项目、标签、颜色和负责人。
- 同一项目下可以并行管理多个实验。不同标签页可同时编辑不同实验，顶部「工作台」可返回首页。新建时可从该账号已保存的模板中选择。
- 原有 iCal 链接只订阅初始实验。要加入其他实验，在「订阅 iCal」中选择「全部实验」或指定实验，点「更新订阅内容」。

## 从 5.1 升级到 5.2

先参考[升级与回退说明](docs/deployment.md#从-51-升级到-52)备份数据库。沿用原来的 `.env`、Compose 项目名和 `labdata` 卷。首次启动会先创建并校验旧库副本，然后把原工作区保留给 `owner`。旧登录全部失效。**如果过去共用过密码，请在启动新版前更换 `LAB_PASSWORD`**，并检查原有日历链接与推送设备。

## 快速部署

在装有 Docker Engine 和近期 Docker Compose 的 Linux 主机上操作。进入解压后的目录或仓库根目录，选择一种方式执行。脚本首次生成 `.env`，再次执行时保留已有配置和数据卷。

| 使用场景 | 执行命令 |
| --- | --- |
| 仅在服务器本机试用 | `sh deploy.sh localhost` |
| 独立域名，内置 Caddy 管理 HTTPS | `sh deploy.sh lab.example.org` |
| 已有 HTTPS 反向代理 | `sh deploy.sh lab.example.org proxy` |

替换示例域名。Caddy 模式需要域名已解析到主机，并可使用 TCP 80、TCP 443 和 UDP 443。首次需可拉取 Caddy 镜像。代理模式的上游是 `http://127.0.0.1:3000`，请将域名根路径转发到这里。本机试用的地址为 `http://localhost:3000`。

管理员使用 `owner` 和 `.env` 中的 `LAB_PASSWORD` 登录。点击左上角「发酵手记」→「成员管理」创建账号，成员可自行修改密码。移动端请使用受信任的 HTTPS 域名。部署包带有 `image.sha256` 时，安装脚本会校验镜像、加载对应架构的本地镜像并启动服务。从源码运行时自动构建镜像，需要能够访问 Docker 镜像仓库和 npm。

## 使用已有镜像

手动加载时请选择与 Docker 主机架构一致的 tar 包。以下以 Linux amd64 为例，在包含配置文件的目录中运行。若已使用上面的部署脚本，请跳过本节。

```sh
docker load -i fermentation-notes-5.5.0-amd64.tar
sh setup.sh lab.example.org
docker compose -f compose.yaml -f compose.image.yaml up -d --no-build
```

在可拉取远端镜像的环境下，也可以使用 GitHub Container Registry。请先确认仓库 Actions 已发布对应标签，且当前用户有权读取该软件包。

```sh
export LAB_IMAGE=ghcr.io/simple-yu-268/fermentation-notes:latest
docker pull "$LAB_IMAGE"
sh setup.sh lab.example.org
docker compose -f compose.yaml -f compose.image.yaml up -d --no-build
```

已有 `.env` 时跳过 `setup.sh`。已有反向代理时首次配置给 `setup.sh` 加 `proxy` 参数，并在 Compose 的 `up` 前额外指定 `-f compose.proxy.yaml`。生产环境建议用已验证的 `sha-<12位提交号>` 标签或镜像摘要。不要将其他项目共用的目录挂载到应用容器内。

## 在手机上使用

1. Safari 打开 HTTPS 站点，选择「共享」→「添加到主屏幕」，如有「作为网页 App 打开」开关请开启。
2. 从主屏幕进入，点击「发酵手记」→「订阅 iCal」，选择来源，生成链接并在系统日历中订阅。保管好链接，任何持有人都能读取勾选的日程。
3. iOS 16.4 及以上可以在「倒计时推送」中允许本机通知并发送测试提醒。网页关闭后由服务器负责触发。日历刷新和系统推送均可能延迟。

更多细节请参阅 [部署、备份与旧版迁移](docs/deployment.md)。默认数据库在容器 `/app/data/lab.sqlite`，由 `labdata` 命名卷保存。切勿将 `.env`、数据库、备份、订阅链接、推送密钥或实际记录上传至 GitHub。升级前先备份，不要执行 `docker compose down -v`。

## 开发与维护

```sh
npm ci --ignore-scripts
npm test
docker build -t fermentation-notes:check .
bash scripts/smoke-docker.sh fermentation-notes:check
```

本地开发使用 Node.js 24.12+。测试使用临时数据库及模拟设备。容器测试单独创建并清理测试卷，验证健康状态、非 root 运行、身份验证和跨重建的计时数据。

- Pull Request 和主分支推送运行测试与 Compose 检查。通过后，主分支自动构建 Linux amd64 和 arm64 镜像并向 GHCR 发布 `latest` 及提交标签。包版本号变更时同时发布对应版本镜像。单独推送版本标签不会覆盖 `latest`。
- GitHub 仓库和 GHCR 包分别管理访问权限。首次发布后请检查 [GitHub Packages 可见性](https://docs.github.com/en/packages/learn-github-packages/configuring-a-packages-access-control-and-visibility)。私有镜像需要先登录或改用源码构建。
- Dependabot 每周检查 npm、Docker、Compose 与 GitHub Actions 依赖。更新由维护者审核，不自动合并，也不自动部署到个人服务器。
