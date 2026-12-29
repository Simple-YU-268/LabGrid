# 发酵手记 · Fermentation Notes

用于个人实验室的自托管日历和记录工具。网页在电脑与手机上共用同一个工作区，支持将日程订阅到系统日历，也可以将网页安装到 iPhone 主屏幕。

| 功能 | 使用方式 |
| --- | --- |
| 流程与日历 | 编辑步骤、依赖、时间点和重复规则，保存模板，预览提醒 |
| 记录与样品 | 分组登记、复核、关联日志、CSV 导出、化学式快捷输入 |
| 全局计时 | 放大显示、暂停与恢复，通过服务器时间戳跨设备同步 |
| iCal 与推送 | 只读订阅、通用标题、链接撤销，以及关页后的倒计时通知 |
| 数据管理 | 单人密码登录、SQLite、版本历史、旧版 JSON 导入、备份恢复 |

演示模板只展示批次管理。请把私人课题的模板和数据导入自己的实例。公开仓库和镜像中都不应存放个人工作区副本。

## 快速部署

在装有 Docker Engine 和近期 Docker Compose 的 Linux 主机上操作。进入解压后的目录或仓库根目录，选择一种方式执行。脚本首次生成 `.env`，再次执行时保留已有配置和数据卷。

| 使用场景 | 执行命令 |
| --- | --- |
| 仅在服务器本机试用 | `sh deploy.sh localhost` |
| 独立域名，内置 Caddy 管理 HTTPS | `sh deploy.sh lab.example.org` |
| 已有 HTTPS 反向代理 | `sh deploy.sh lab.example.org proxy` |

替换示例域名。Caddy 模式需要域名已解析到主机，并可使用 TCP 80、TCP 443 和 UDP 443。首次需可拉取 Caddy 镜像。代理模式的上游是 `http://127.0.0.1:3000`，请将域名根路径转发到这里。本机试用的地址为 `http://localhost:3000`。

到 `.env` 查看 `LAB_PASSWORD`。不需要注册账号。移动端请使用受信任的 HTTPS 域名。部署包带有 `image.sha256` 时，安装脚本会校验镜像、加载对应架构的本地镜像并启动服务。从源码运行时自动构建镜像，需要能够访问 Docker 镜像仓库和 npm。

## 使用已有镜像

手动加载时请选择与 Docker 主机架构一致的 tar 包。以下以 Linux amd64 为例，在包含配置文件的目录中运行。若已使用上面的部署脚本，请跳过本节。

```sh
docker load -i fermentation-notes-5.1.0-amd64.tar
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

- Pull Request 和主分支推送运行测试与 Compose 检查。通过后，主分支自动构建 Linux amd64 和 arm64 镜像并向 GHCR 发布 `latest` 及提交标签。版本标签单独发布，不覆盖 `latest`。
- GitHub 仓库和 GHCR 包分别管理访问权限。首次发布后请检查 [GitHub Packages 可见性](https://docs.github.com/en/packages/learn-github-packages/configuring-a-packages-access-control-and-visibility)。私有镜像需要先登录或改用源码构建。
- Dependabot 每周检查 npm、Docker、Compose 与 GitHub Actions 依赖。更新由维护者审核，不自动合并，也不自动部署到个人服务器。
