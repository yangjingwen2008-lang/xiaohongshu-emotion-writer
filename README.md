# 字里行间｜AI 写作工作台

[![Checks](https://github.com/yangjingwen2008-lang/xiaohongshu-emotion-writer/actions/workflows/checks.yml/badge.svg)](https://github.com/yangjingwen2008-lang/xiaohongshu-emotion-writer/actions/workflows/checks.yml)
[![v0.2.4](https://img.shields.io/badge/Release-v0.2.4-B55738)](https://github.com/yangjingwen2008-lang/xiaohongshu-emotion-writer/releases/tag/v0.2.4)
![Windows](https://img.shields.io/badge/Windows-10%20%2F%2011%20x64-0078D4)

> 把说不清的，先写下来。

字里行间是一款运行在 Windows 上的本地 AI 写作工作台。你可以从一条新闻、一段经历，或一句还没想好怎么往下写的话开始。AI 帮你试几种写法，你来选角度、补细节、定稿。

**[下载 Windows 桌面版 v0.2.4](https://github.com/yangjingwen2008-lang/xiaohongshu-emotion-writer/releases/download/v0.2.4/ZiLiHangJian-Setup-x64.exe)** · [SHA-256 校验文件](https://github.com/yangjingwen2008-lang/xiaohongshu-emotion-writer/releases/download/v0.2.4/ZiLiHangJian-Setup-x64.exe.sha256) · [更新记录](CHANGELOG.md) · [安装与启动](#安装与启动)

桌面版安装包未签名，内含运行环境，无需另装 Python 或 Node.js。旧版「潮湿雨季」用户可以直接升级。写作、搜索和生图使用你配置的服务，调用可能产生费用。

## 能做什么

### 从热点里找到自己的选题

比如，读到「市图书馆延长开放时间」这条消息，你可以写一篇城市观察，去看看晚上十点还有谁在图书馆。也可以写一篇职场手记，回忆自己下班后在自习室准备转行的那几个月。

从文化阅读、职场成长、科技数码等 10 个板块里选出你关心的 1 到 3 个。字里行间会整理不同平台的公开讨论，列出来源，再结合你的风格档案推荐选题。你也可以把手边的话题、链接或截图加进来。

### 把一时说不清的感受写成文章

> 一到下雨天，我就很想妈妈。

写下这个念头，AI 会给出三种构思。假如你选了「妈妈的伞」，它会追问一个具体的细节。你想起来，每次到家，妈妈的左肩总是湿的。

AI 会沿着你选的方向，把这个细节写进初稿。写到一半想换个角度，可以回到上一步，另起一稿。原稿和已保存的版本都会保留。

### 让 AI 学习任意文章的风格，随时切换写法

喜欢一篇人物特写的开头，或是一篇游记的叙述节奏？**你可以选用其他作者的文章，也可以用自己的旧作。** 粘贴正文或导入文件，AI 会分析作者怎样起笔、铺陈细节、把握节奏和收尾。

AI 也会对照初稿和你的改稿，找出你经常删掉的套话、反复改短的段落。从参考文章中提炼的写法和你自己的修改习惯，都要经过你确认，才会加入风格档案。

每个栏目都可以有独立的风格档案。切换档案时，稿件、选题、写作规则和复盘记录会一起切换。你可以随时修改规则，比较或恢复以前的版本。

同一场雨，写「生活观察」时，你可能留意到地铁口的人怎样侧过伞，给迎面的人让路。写「私人随笔」时，你也许会这样收尾。

> 后来，换我撑伞。我也没撑正。

### 改稿、配图与导出

- 在专注模式里改稿，回看历史版本，检查重复内容、AI 腔、引用出处和发布风险。
- 直接复制全文或导出 Markdown。需要配图时，可以上传照片或用文字生成图片，排好封面，连同正文和手机复制页一起导出。
- 文章由你发布。想了解读者的反馈，可以记录数据、整理评论，生成单篇报告、周报和月报。具体用法见[创作案例](#创作案例)。

写作服务可选 DeepSeek、OpenAI 和中国大陆版通义千问。风格训练支持导入 Word、TXT、Markdown、PDF 和图片。具体操作可在「设置 → 使用说明书」中搜索。

## 界面预览

从「写下一个念头」开始新稿，或在右侧接着写上一次的草稿。顶部菜单可以切换「默认风格」和「薄瓷 · 日本文学」，也可以新建档案。作品、写作边界、训练记录和复盘随档案切换。以下界面使用演示数据。

| 欢迎页 | 工作台 |
| --- | --- |
| [![字里行间欢迎页，红花与涟漪插画](docs/images/readme-welcome.png)](docs/images/readme-welcome.png) | [![工作台中的写作入口、草稿与今日热点](docs/images/readme-workbench.png)](docs/images/readme-workbench.png) |

| 风格档案 | 文章训练 | 图片识别 |
| --- | --- | --- |
| [![档案规则与写作边界](docs/images/readme-style.png)](docs/images/readme-style.png) | [![导入文章后的正文校对界面](docs/images/readme-training.png)](docs/images/readme-training.png) | [![图片识别工具配置界面](docs/images/readme-ocr.png)](docs/images/readme-ocr.png) |
| 查看档案规则、写作边界和版本历史。 | 多选 Word、文本、PDF 或图片，解析后在正文框直接编辑。 | 选择 Windows 本地 OCR、PaddleOCR、OpenAI 兼容视觉模型或 Claude 视觉模型，用内置样图测试识别。 |

[查看窄屏工作台](docs/images/readme-mobile.png) · [查看创作案例](#创作案例)

## 创作案例

「她在雨季写信」是作者用字里行间运营的小红书账号。下面是账号主页和两篇爆款笔记的实际截图，配图均由作者自行寻找和挑选。

发布后的复盘功能目前支持小红书笔记链接。手动记录第 1、3、7 天的数据后，可以查看表现变化，整理评论并起草回复。

<p>
  <a href="docs/images/operations/account-profile.png"><img src="docs/images/operations/account-profile.png" width="240" alt="实操运营账号截图一"></a>
  <a href="docs/images/operations/note-enfj.png"><img src="docs/images/operations/note-enfj.png" width="240" alt="实操运营账号截图二"></a>
  <a href="docs/images/operations/note-infp-intp.jpg"><img src="docs/images/operations/note-infp-intp.jpg" width="240" alt="实操运营账号截图三"></a>
</p>

## 安装与启动

### Windows 桌面版

1. 在 Windows 10/11 x64 上下载 [安装包和校验文件](https://github.com/yangjingwen2008-lang/xiaohongshu-emotion-writer/releases/tag/v0.2.4)，保存到同一文件夹。升级前先保存文章、退出旧版并备份资料。
2. 在下载目录用 PowerShell 核对文件。下方命令返回 `True` 表示两份文件匹配。若结果为 `False`，请重新下载并核对。

   ```powershell
   $actual = (Get-FileHash -LiteralPath .\ZiLiHangJian-Setup-x64.exe -Algorithm SHA256).Hash
   $expected = ((Get-Content -Raw -LiteralPath .\ZiLiHangJian-Setup-x64.exe.sha256) -split '\s+')[0]
   $actual -eq $expected
   ```

3. 运行 `ZiLiHangJian-Setup-x64.exe`，从桌面或开始菜单打开「字里行间」。首次引导可以跳过，稍后在「设置 → 模型与连接」配置写作服务。

桌面版依赖 .NET Framework 4.8 和 Microsoft Edge WebView2。全新安装的资料保存在 `%LOCALAPPDATA%\ZiLiHangJian`，从旧版升级会沿用已有的 `%LOCALAPPDATA%\ChaoShiYuJi`。桌面版和源码网页版默认分开存放文章，共用当前 Windows 用户的系统凭据。备份、卸载、资料迁移和自行构建见 [桌面版说明](desktop/README.md)。

### 从源码运行网页版

运行环境：**Windows 10/11、Python 3.11+、Node.js 22.12+ 和 npm**。先在终端确认 `python --version`、`node --version`、`npm.cmd --version` 可用。首次安装需要联网。

1. [下载当前源码](https://github.com/yangjingwen2008-lang/xiaohongshu-emotion-writer/archive/refs/heads/main.zip) 并解压到可写目录，也可以用下方 Git 命令克隆。历史版本可在 [Releases](https://github.com/yangjingwen2008-lang/xiaohongshu-emotion-writer/releases) 下载。
2. 双击 **安装字里行间.bat**，等待出现“安装完成”。
3. 双击 **启动字里行间.bat**，打开 `http://127.0.0.1:8765`。
4. 首次打开浏览器时，按引导选择写作服务并填写 API Key，也可先跳过。在工作台的「设置 → 模型与连接」可以随时配置、切换和测试连接。需要公开搜索时，再到「检索服务与 DeepSeek 高级设置」配置 Tavily。
5. 返回工作台，从主题和情绪开始创作。

```powershell
git clone https://github.com/yangjingwen2008-lang/xiaohongshu-emotion-writer.git
cd xiaohongshu-emotion-writer
```

也可在项目根目录执行：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\bootstrap.ps1
```

只检查环境、不安装：在上述命令后加 `-CheckOnly`。安装中任一步失败会停止，不会显示成功。

启动器会复用当前项目已运行的服务，后台日志在 `logs/startup.log`。关闭浏览器不会停止服务；请双击 **停止字里行间.bat**。

## 配置与数据

界面输入的 Key 默认保存到 Windows 凭据管理器。也可以复制 `.env.example` 为 `.env`，放入源码项目根目录或桌面版资料目录。示例配置如下。

```dotenv
XR_DEEPSEEK_API_KEY=你的密钥
XR_TAVILY_API_KEY=你的密钥
XR_DEEPSEEK_MODEL=你的账号可用的模型名
XR_PORT=8765
```

`.env` 不进入 Git。已保存的 Windows 凭据优先于环境变量。模型名称可在界面修改；配置保存不会自动做连通性测试，点击测试可能产生服务用量。

| 本地目录 | 内容 |
| --- | --- |
| `data/` | SQLite 数据库、版本与运行记录 |
| `uploads/` | 本地上传文件与按规则保留的截图 |
| `exports/` | 封面及发布包 |
| `logs/` | 服务和启动日志 |

以上目录不属于公开源码。迁移个人使用环境时，先停止服务，再单独备份这些目录；新电脑需重新安装依赖并配置凭据，不要复制旧虚拟环境。

## 使用边界

### 描述生成封面图片

1. 打开 **设置 → 图像生成**，填写服务的 API Base URL、图像模型名称和 API 密钥，并启用。
2. 打开已有正文的文章，在 **封面与效果预览 → 描述生成图片** 输入画面描述。
3. 点击 **生成图片**，预览后选择 **用作封面**，或直接下载原图。
4. 调整裁剪与文字，再生成 PNG 预览或导出发布包。

支持同步 `POST /images/generations` 兼容接口，能处理 `data[0].b64_json` 和 `data[0].url`；Base URL 通常以 `/v1` 结尾。服务及模型由使用者配置，不保证所有标注“兼容”的接口都支持图像生成。协议参考 [OpenAI Images API](https://developers.openai.com/api/reference/resources/images/methods/generate)。

每次生成一张。生成尺寸默认不传给服务，也可填写模型支持的尺寸。候选图保存在本地，点击“用作封面”才替换当前图片；删除候选图不会删除已选用的副本。设置保存、裁剪和排版不会调用模型；点击“生成图片”可能计费，超时或失败不自动重试。首次运行默认关闭生图，实际可用性取决于所配置的服务、模型与账户权限。

详细配置、环境变量、故障处理见 [完整使用说明](docs/完整使用说明.md#124-描述生成图片)。

### 本地使用与联网范围

- 不登录小红书，不读取 Cookie、验证码或账号后台，不自动发帖或回复。
- 今日热点候选用 DeepSeek 分别搜索微博、X、今日头条和抖音，Tavily 可补充其他公开来源。每次选择 1 到 3 个板块，每板块 4 次 DeepSeek 搜索，配置 Tavily 后每板块再加 1 次，合计最多 15 次。板块选择随手动刷新保存，当前档案的定时任务会沿用。
- 热点搜索只发送板块关键词、站点限制和日期。DeepSeek 整理选题时会收到来源摘要、手工资料和档案风格规则。其他写作步骤使用当前写作服务，公开网页核验使用 Tavily。
- 建稿前的主题、情绪和补充要求暂存在当前浏览器。建稿后会清除暂存，也可以在表单中手动清除。
- 文字生图只向配置的图像服务发送画面描述、模型和生成参数，不附带整篇文章或历史写作内容。
- 原创度仅覆盖本地历史、人工补充资料和搜索服务可访问的公开摘要，不承诺“全网原创”。
- 在「设置 → 图片识别」选择 Windows 本地 OCR、PaddleOCR、OpenAI 兼容或 Claude 视觉模型。可先用固定样图测试，再保存配置。使用远程服务时，截图和待识别的 PDF 扫描页会发送至所填接口。
- 第三方插件当前仅支持清单评估和注册，不会下载执行候选代码。
- 桌面版只监听本机，关闭主窗口会停止配套服务。网页版默认也只监听本机。需要家庭网络访问时，请先停止网页版，再运行 `启动字里行间_局域网.bat`。
- 工作台校验本机地址和浏览器来源，拦截其他网站发来的跨站请求；局域网模式仍应仅用于可信网络。

## 技术结构

| 部分 | 技术 |
| --- | --- |
| 前端 | React 19、TypeScript、Vite、Tiptap 富文本编辑器 |
| 后端 | Python、FastAPI、Pydantic、SQLAlchemy |
| 桌面版 | C#、WinForms、WebView2、PyInstaller、NSIS |
| 数据 | SQLite、FTS5 本地检索、Alembic 迁移 |
| 外部服务 | DeepSeek、OpenAI、通义千问、Tavily、可配置的 Images 兼容图像接口 |
| Windows 集成 | 本地 OCR、系统凭据管理器、双击启动脚本 |
| 检查 | pytest、Vitest、oxlint、GitHub Actions |

```text
xiaohongshu-emotion-writer/
├── backend/          # API、业务流程、数据库迁移和测试
├── frontend/         # 页面、组件与前端测试
├── desktop/          # Windows 窗口、本地服务、安装程序和验收脚本
├── scripts/          # 安装、任务调度和源码整理
├── docs/             # 中文文档、运营案例、示例截图与验证报告
├── .github/          # 自动检查、Issue 和 PR 模板
├── .env.example      # 配置示例，不含实际密钥
├── CONTRIBUTING.md   # 贡献说明
├── CHANGELOG.md      # 更新记录
└── README.md
```

前端构建和后端测试可在 [GitHub Actions](https://github.com/yangjingwen2008-lang/xiaohongshu-emotion-writer/actions/workflows/checks.yml) 查看。

## 文档与开发

- [桌面版说明](desktop/README.md) · [完整使用说明](docs/完整使用说明.md)
- [开发说明](docs/DEVELOPMENT.md) · [技术决策](docs/TECHNICAL_DECISIONS.md)
- [更新记录](CHANGELOG.md) · [验收说明](docs/验收说明.md)
- 2026 年 9 月的历史报告包括 [全面复查](docs/全面复查报告.md) 和 [真实服务实测](docs/真实服务实测报告.md)。

Docker 配置作为辅助方式保留，尚未在本次环境实测。Linux 容器不支持 Windows 本地 OCR、凭据管理器和计划任务；详见开发说明。

当前未附加开源许可证。

问题反馈请使用 [Issues](https://github.com/yangjingwen2008-lang/xiaohongshu-emotion-writer/issues)，提交修改前请阅读 [贡献说明](CONTRIBUTING.md)。涉及密钥或个人数据的问题见 [安全说明](SECURITY.md)。
