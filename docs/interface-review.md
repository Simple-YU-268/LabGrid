当前规范与改版对比见[界面与交互规范](design-system.md)。以下保留历史审计记录。

## 界面审计 · 发酵手记 5.5.5

### 结论

审计基线为 [5.5.4 的 8bb66dc](https://github.com/Simple-YU-268/fermentation-notes/tree/8bb66dc06e261a89b33a3868af8599cea7831057)。旧版存在严重的可访问性问题，集中在小字号对比度、键盘焦点和小屏触控。新版保留实验绿色与批次页烧瓶标识，以「今天要做什么、哪天最忙」组织工作台。下列行号指向基线，改动均为本次 Web 界面的实现选择。

### 严重问题

**流程编辑器的提醒状态与工作台焦点不够醒目**

- 现象　`public/designer.css:1` 的无提醒文字 `#7e8e8c` 在白底上为 3.42∶1。`public/dashboard.css:6` 的焦点色 `#64b49e` 在白底上为 2.45∶1。
- 依据　[accessibility.md › Vision](https://github.com/dickwu/apple-design-skill/blob/main/references/hig/accessibility.md#vision) 提出 “Strive to meet color contrast minimum standards.”
- 改动　正文与次要文字按至少 4.5∶1 检查，焦点和输入边框以 3∶1 为项目目标。触控与键盘操作都能看到控件状态。

**日历更新打断键盘操作**

- 现象　`public/dashboard.js:141,171` 在切换日期后整体重建列表，原来获得焦点的按钮随之消失。单独读出日期数字时，无法确定年月。
- 依据　[accessibility.md › Vision](https://github.com/dickwu/apple-design-skill/blob/main/references/hig/accessibility.md#vision) 提出 “Describe your app’s interface and content for VoiceOver.”
- 改动　每个日期提供完整日期和任务数。用 `aria-pressed` 表达选中日期，`aria-current="date"` 表达今天。重新渲染后恢复焦点，切换主页面时进入主内容区。取消整个工作台的实时播报，保留错误、加载和状态提示。

**实验颜色难以在小屏点选**

- 现象　`public/dashboard.css:81,115,118` 在最窄布局中将色块标签缩至 23 × 38 CSS px。`public/dashboard.js:196` 以序号表示颜色，缺少可识别的名称。
- 依据　[accessibility.md › Mobility](https://github.com/dickwu/apple-design-skill/blob/main/references/hig/accessibility.md#mobility) 提出 “Offer sufficiently sized controls.”
- 改动　色块、移动端导航和主要操作采用至少 44 × 44 CSS px 的触控目标。色块可换行，有颜色名称、选中勾号和独立焦点环。44 CSS px 是本项目对 Web 的设计取值，原生平台规格使用 pt。

### 其他改进

**高 · 导航与操作混排**

- 现象　`public/dashboard.js:33–41` 中「我的」和右上角头像都打开设置弹窗。`public/dashboard.css:93–95` 给未选中的执行入口也加了主色底。
- 依据　[tab-bars.md › Best practices](https://github.com/dickwu/apple-design-skill/blob/main/references/hig/tab-bars.md#best-practices) 建议 “Include tab labels to help with navigation.”
- 改动　工作台导航固定为「今日、日历、执行、实验」，仅突出当前页面。头像打开账号、订阅和设备面板。进入具体实验后，继续保留引导、流程、日历、台账和日志五个子页面，保留原链接。

**高 · 浅深色和字号适配不统一**

- 现象　`public/ui.css:1` 和 `public/login.css:1` 固定浅色。离线页和编辑器各自指定颜色。
- 依据　[dark-mode.md › Best practices](https://github.com/dickwu/apple-design-skill/blob/main/references/hig/dark-mode.md#best-practices) 建议 “Ensure that your app looks good in both appearance modes.”
- 改动　六个页面共用 `appearance.css`，按系统外观调整。深色样式限屏幕，纸面报告继续用浅色。离线缓存只新增公开样式表，登录和用户数据仍不进入页面缓存。

**中 · 首页的时间信息难以比较**

- 现象　`public/dashboard.js:91–105` 每日只有数字，用户需要逐个比较，项目选择器位于统计信息下方。
- 依据　[layout.md › Visual hierarchy](https://github.com/dickwu/apple-design-skill/blob/main/references/hig/layout.md#visual-hierarchy) 建议 “Order content by relative importance.”
- 改动　项目筛选和快速记录前移。七日条形长度相对本周可见七天中的最大待办数，保留数字。今天已逾期的任务仍属今日待办，两个统计有交集。点击日期进入当天日历。

### 视觉细节

`public/appearance.css` 定义颜色角色。以下比值按 sRGB 相对亮度计算，以白色 `#ffffff` 和深色表面 `#1a2422` 为底。色值和文字层级为项目设计取值。

| 角色 | 浅色 | 对比度 | 深色 | 对比度 |
| --- | --- | --- | --- | --- |
| 正文 | `#152522` | 15.91∶1 | `#eff6f4` | 14.52∶1 |
| 次要文字 | `#506460` | 6.30∶1 | `#b3c6c0` | 8.91∶1 |
| 操作 | `#006653` | 6.94∶1 | `#78e0bc` | 9.99∶1 |
| 错误 | `#aa3026` | 6.65∶1 | `#ffa89f` | 8.61∶1 |
| 焦点 | `#095eb6` | 6.39∶1 | `#87caff` | 9.04∶1 |

正文采用系统字体，基础字号跟随浏览器设置，工作台标题 1.65–2.1 rem，辅助文字通常 0.8125–0.875 rem。用等宽数字对齐时间。取消首页装饰点阵与对话框背景模糊，把最明显的色块留给七日任务与当前执行记录。选择器和卡片均使用实色背景，支持增强对比度及减少动态效果。

### 保留的设计

批次标识、计时器、每轮填写入口和回收站保留原有含义。危险操作仍需确认，流程图仍可切换列表。保留首次激活、网页改密和旧账号登录，原有数据库结构及离线加密副本格式未更改。

### 平台和验证范围

这是手机和桌面共用的 PWA。采用 [Apple Design Skill](https://github.com/dickwu/apple-design-skill/tree/1a49b2289d23e34be196334786c8d176827586a5) 的排版、布局、对比度与输入原则，通过原生 HTML 表单、媒体查询和安全区实现。手机按单列显示待办和计时，宽屏将计时与最近记录放在右侧。

- `npm test` 包括主题文字与控件对比度、公开样式访问、离线缓存白名单及账号测试。安装 Chrome 的环境还会运行 `tests/ui-browser.test.mjs`，也可通过 `CHROME_BIN` 指定可执行文件。测试使用合成工作区。
- 另用模拟 DOM 核对登录、首次激活、改密后重新登录、日历焦点和筛选恢复。上述数值仅覆盖列出的颜色组合。
- 真机验收仍需在 iPhone 主屏幕模式检查安全区、横屏、放大文字、VoiceOver、软键盘和动态计时。超窄屏七列日期的单格可能小于 44 CSS px，可使用时间轴视图。
