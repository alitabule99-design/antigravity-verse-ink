# Verse Ink · 纵横墨稿

给 Google Antigravity 换上**美式漫画风**的界面皮肤，灵感来自《蜘蛛侠：纵横宇宙》系列的印刷质感：网点、套色错位、粗墨线、旁白框和拟声词。皮肤自带**界面汉化**，菜单、按钮、提示都会换成中文，标签和标题用中文漫画字体。

> 粉丝自制的风格致敬，与 Sony、Marvel、Google 均无关联；不含任何官方角色、Logo 或电影画面。

![深色「夜巡」：对话页与模型菜单](assets/screenshots/dark.webp)

| 浅色「纸印」 | 首页 |
| --- | --- |
| ![浅色对话页](assets/screenshots/light.webp) | ![深色首页](assets/screenshots/home-dark.webp) |
| ![浅色首页](assets/screenshots/home-light.webp) | ![未安装皮肤时的原版界面（对照）](assets/screenshots/original.webp) |

<sub>截图来自仓库自带的预览页 `preview/`：它按 Antigravity 的界面结构仿制，对话内容为虚构。右下角是未装皮肤时的原版样子，用作对照。</sub>

## 效果

| 部位 | 原生 | Verse Ink |
| --- | --- | --- |
| 界面语言 | 英文 | 中文（约 4800 条词条 + 400 条规则，例如 “Thought for 14s” → “已思考 14 秒”）；你的消息、模型回答、代码、文件名、会话标题保持原样 |
| 字体 | Google Sans | 漫画标签和标题：英文用 Bangers，中文用站酷庆科黄油体；正文保持原字体，保证可读 |
| 配色 | 中性灰 | 深色「夜巡」（墨黑 + 霓虹 CMYK）/ 浅色「纸印」（泛黄新闻纸 + 四色印刷），跟随 Antigravity 的亮暗设置自动切换 |
| 背景 | 纯色 | 画面四周铺品红 / 青色网点，中间阅读区保持干净；首页叠加喷漆色块 |
| 描边与投影 | 1px 半透明、柔和阴影 | 2–2.5px 墨线 + 硬投影；输入框聚焦时投影错位成青 + 品红 |
| 你的消息 | 灰色气泡 | 白色对白气泡，右下角收尖 |
| 回答里的标题 | 加粗文字 | 红 / 黄 / 青三色旁白框，Bangers 漫画字体 |
| 加粗、链接、引用、提示框 | 普通样式 | 荧光笔、品红下划线、带黄边的旁白框、彩色提示框 |
| 代码块、表格、卡片、菜单 | 圆角毛玻璃 | 实色分镜格 + 硬投影 |
| 首页问候语 | 静止 | 「反重力」悬浮，套色错位大字 |
| 发送 | — | 点发送或回车时弹出 `THWIP!` `BAM!` `砰！` 等拟声词 |
| 彩蛋 | — | `Ctrl + Alt + Shift + L`：「信念之跃」，整个界面倒转一下再翻回来 |

系统开启「减少动态效果」时，所有装饰动画和拟声词会自动关闭。

## 先看预览（不碰 Antigravity）

```powershell
node preview/serve.mjs
```

然后打开 <http://127.0.0.1:5178/preview/>。左下角可以切换皮肤、中文、深浅色、首页、菜单，或测试拟声词。

## 装到 Antigravity 上

皮肤通过 Antigravity 的本机调试端口注入（和 obsidian-prism 用的是同一种方式），所以 Antigravity 必须带 `--remote-debugging-port=0` 启动。

**自动生效（推荐，Windows）：** 双击 `install-shortcuts.cmd`。它会先备份，再把桌面和开始菜单的 Antigravity 快捷方式改成"带调试端口启动 Antigravity + 后台隐藏运行皮肤"。以后照常点图标，打开就是漫画风中文界面；关掉 Antigravity 后，后台程序自己退出，不开机自启，也不常驻。图标和系统通知用的应用标识（AUMID）保持不变。

- 想恢复原版快捷方式：双击 `restore-shortcuts.cmd`（备份在 `%LOCALAPPDATA%\verse-ink\shortcut-backup`）。
- 后台运行日志：`%LOCALAPPDATA%\verse-ink\auto.log`。皮肤没出现时先看这里。
- 如果点图标时 Antigravity 其实已经开着（比如之前用普通方式打开、或刚自动更新完自己重启了），这次不会生效：完全退出 Antigravity，再点一次图标即可。
- Antigravity 更新后如果快捷方式被重置成原版，重新双击一次 `install-shortcuts.cmd`。
- 任务栏上固定的图标没有改。要固定，请在用改造后的快捷方式打开 Antigravity 之后再固定。

**手动方式一：** 先完全退出 Antigravity，再双击 `start-verse-ink.cmd`。它会带调试参数启动 Antigravity 并常驻：窗口刷新、新开窗口都会自动换肤，修改 `skin/` 下的文件也会立刻热更新。关掉这个命令行窗口后，皮肤会保留到下次刷新。

**手动方式二：**

```powershell
& "$env:LOCALAPPDATA\Programs\Antigravity\Antigravity.exe" --remote-debugging-port=0
```

```powershell
node verse-ink.mjs --watch
```

### 命令

| 命令 | 作用 |
| --- | --- |
| `node verse-ink.mjs` | 注入一次（刷新或重启后失效） |
| `node verse-ink.mjs --watch` | 常驻，自动处理刷新、新窗口和热更新 |
| `node verse-ink.mjs --remove` | 立即卸载，还原原生界面 |
| `node verse-ink.mjs --probe` | 只读检查皮肤用到的界面锚点在当前版本里是否存在 |
| `node verse-ink.mjs --auto` | 快捷方式用的后台模式：Antigravity 关闭后自动退出，日志写到 `auto.log`，同一时间只跑一份 |

选项：`--theme auto|dark|light`（默认跟随 Antigravity）、`--no-i18n`（只换皮肤，界面保留英文）、`--no-halftone`（去掉四周网点）、`--no-fx`（关掉拟声词和彩蛋）、`--no-motion`（关掉所有装饰动画）、`--port <端口>`。

`--remove` 会把皮肤和汉化一起卸掉，界面文字立即还原成英文原文，不用重启。

需要 Node.js 22 及以上版本，无需安装任何 npm 依赖。

## 注意

- **调试端口的安全性**：端口只监听 `127.0.0.1`，但开着的时候，本机任何程序都能控制 Antigravity。不用皮肤时，正常方式启动 Antigravity 即可。
- **Antigravity 升级后**：皮肤依赖界面上的 `data-testid` 锚点（按 Antigravity 2.34 编写）。如果升级后某些部位不再生效，先运行 `node verse-ink.mjs --probe` 看看哪些锚点失效了。
- **和 obsidian-prism 同时使用**：两者可以共存。Verse Ink 的配色会覆盖 prism 的配色变量，但 prism 自己画的组件（试管、滑块、像素伙伴等）仍保持 prism 的样式。这个组合还没有实测过。
- **汉化的范围**：只翻译网页里的界面文字。Windows 的原生对话框（选文件、系统确认框等）翻译不到。词库按 Antigravity 2.36 整理，版本不同时个别新文案可能还是英文。
- **已经装了 antigravity-chinese 的安装包汉化**：不需要再开 Verse Ink 的汉化，用 `--no-i18n` 只换皮肤即可。Verse Ink 检测到别处已经启动汉化时不会重复启动，也不会去卸载它。
- **更新词库**：下载新版 antigravity-chinese 后运行 `node tools/vendor-i18n.mjs <它的目录>`，再用 `tools/subset-cjk-font.py` 重新生成中文字体子集（需要 Python 和 fontTools）。词库缺的条目可以写进 `skin/i18n/verse-ink-extra.json`，格式与上游相同（`exact` / `patterns`），重新运行导入脚本后生效。

## 文件结构

```text
verse-ink/
├── verse-ink.mjs          注入器（零依赖 CDP 客户端）
├── start-verse-ink.cmd    Windows 一键启动（手动方式）
├── install-shortcuts.cmd  改造桌面 / 开始菜单快捷方式，点图标就自动带皮肤
├── restore-shortcuts.cmd  还原原版快捷方式
├── skin/
│   ├── verse-ink.css      皮肤样式（全部挂在 :root[data-verse-ink] 下，卸载即还原）
│   ├── verse-ink-fx.js    运行时：样式表、字体、主题同步、拟声词、彩蛋、卸载
│   ├── i18n/
│   │   ├── agy-i18n-runtime.js           汉化引擎（来自 antigravity-chinese，加了卸载补丁）
│   │   ├── zh-CN.json                    中文词库
│   │   └── LICENSE-antigravity-chinese.txt
│   └── fonts/
│       ├── Bangers-Regular.ttf           英文漫画字体
│       ├── VerseInkCJK.woff / .json      站酷庆科黄油体子集（3785 个常用字）及其字符范围
│       └── OFL-*.txt                     两款字体的 OFL 许可
├── tools/
│   ├── shortcuts.ps1       快捷方式的改造 / 还原 / 状态查询（带备份，保留 AUMID）
│   ├── vendor-i18n.mjs     从 antigravity-chinese 导入引擎和词库
│   └── subset-cjk-font.py  生成中文字体子集
└── preview/
    ├── index.html         仿 Antigravity 界面的预览页
    └── serve.mjs          预览用本地服务器
```

## 致谢

- 界面汉化引擎与词库来自 [antigravity-chinese](https://github.com/yiheng8023/antigravity-chinese) v3.3.67：Copyright (c) 2026 Antigravity Chinese Localization Contributors，MIT License（见 `skin/i18n/LICENSE-antigravity-chinese.txt`）。Verse Ink 只给引擎加了卸载与重装的补丁，改动处标注为 `[Verse Ink]`。
- 英文字体 [Bangers](https://github.com/googlefonts/bangers)：Copyright 2010 The Bangers Project Authors，SIL Open Font License 1.1（见 `skin/fonts/OFL-Bangers.txt`）。
- 中文字体 [站酷庆科黄油体 ZCOOL QingKe HuangYou](https://github.com/googlefonts/zcool-qingke-huangyou)：Copyright 2018 The ZCOOL QingKe HuangYou Project Authors，SIL Open Font License 1.1（见 `skin/fonts/OFL-ZCOOL-QingKe-HuangYou.txt`）。Verse Ink 只保留了其中 3785 个常用字；子集之外的字回落到系统的微软雅黑 / 苹方粗体。
- Antigravity 界面锚点的名称参考了 [obsidian-prism](https://github.com/RMvdesi/obsidian-prism) 整理的宿主选择器清单（GPL-3.0）。本项目没有复制它的代码。
