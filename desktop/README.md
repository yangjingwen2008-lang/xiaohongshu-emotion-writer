# 字里行间 Windows 桌面版 0.2.4

## 安装与启动

在 Windows 10 或 11 x64 上运行 `ZiLiHangJian-Setup-x64.exe`。升级前先保存文章、退出旧版，再运行安装程序。无需先卸载。安装完成后，从桌面或开始菜单打开“字里行间”。程序内置 Python、FastAPI、SQLite 和界面资源，依赖系统的 .NET Framework 4.8 和 Microsoft Edge WebView2。若电脑缺少 WebView2，按启动提示前往 [微软下载页](https://developer.microsoft.com/microsoft-edge/webview2/) 安装 Evergreen Runtime。安装包未签名。

| 项目 | 普通安装的行为 |
| --- | --- |
| 安装方式 | NSIS 安装程序，按当前 Windows 用户安装，无需管理员权限 |
| 程序目录 | 全新安装使用 `%LOCALAPPDATA%\Programs\ZiLiHangJian`，升级沿用已有安装目录 |
| 注册表 | 写入 `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\ChaoShiYuJi`，用于系统的已安装应用列表和卸载入口 |
| 快捷方式 | 在当前用户的桌面和开始菜单各创建一个“字里行间”入口 |
| 从 0.2.0 升级 | 按 `remove-0.2.0.nsh` 清理旧版随附的网页文件、配置清单和迁移源码，保留用户资料 |
| 卸载 | 删除已知程序文件、快捷方式和上述卸载注册项，保留文章、偏好、导出和凭据 |

首次启动默认最大化。双击标题栏即可切换最大化和还原，拖动标题栏移动窗口。退出时将窗口大小与状态记录在资料目录的 `window.txt`。高对比度模式下保留系统标题栏。下拉列表使用圆角纸面和珊瑚色勾选标记。较旧的 WebView2 使用界面内的兼容菜单。截图、封面和文章导入使用统一的文件按钮，点击后打开系统文件选择器。

关闭主窗口会通知自己的后端退出。编辑器原有的未保存提示仍由网页处理。再次启动会尝试激活已有窗口。系统中原有的 8765 服务可以继续使用，桌面服务优先监听 127.0.0.1 的 18765 端口，占用时由系统分配空闲端口。端口变化可能使仅存在浏览器 localStorage 里的偏好和临时草稿暂时不可见。

## 交付范围

向使用者交付 `release\windows\ZiLiHangJian-Setup-x64.exe` 和同名 `.sha256` 校验文件即可。`.work`、项目目录、源码压缩包以及用户资料都不随安装程序分发。

- 桌面程序从内嵌压缩包在内存中读取 HTML、样式、脚本、插图和字体。WebView2 仅在本应用的地址上接收这些资源，响应带有 `Cache-Control: no-store`。桌面服务不托管网页或交互式 API 文档。
- 每次启动生成一份临时凭据，通过父子进程管道传递。桌面窗口只给自己的本机 API 请求添加凭据。外部浏览器直接访问接口会收到 403。图片放大预览保留在应用内。此限制仅适用于桌面版。
- 已关闭 WebView2 的开发者工具和浏览器快捷键。右键菜单保留文本编辑等常用操作。网页版仍可按原方式开发调试。
- 内置提示词与插件清单编入服务程序。数据库迁移使用 Alembic 支持的字节码格式。运行库、迁移字节码、本地 OCR 的 PowerShell 脚本和定时任务的批处理入口会安装到磁盘。WebView2 仍会保存用户配置和运行缓存。

这些措施减少安装目录中可以直接查看的内容。具备本机访问权限的人仍可能提取客户端资源。已分发的旧版文件和公开过的代码不会因此撤回。不要把服务密钥或必须保密的逻辑放进客户端。

## 数据与设置

顶栏风格菜单提供「默认风格」与「薄瓷 · 日本文学」。薄瓷的档案规则和写作边界随程序提供，首次使用时分别保存为 V1。修改或重命名后会保留你的版本。已有同名档案或名为「薄瓷」的旧档案会继续使用原有数据。切换档案后各自管理稿件，切回原档案即可查看之前的内容。

全新安装默认使用 `%LOCALAPPDATA%\ZiLiHangJian`。升级时继续使用已有的 `%LOCALAPPDATA%\ChaoShiYuJi` 目录。可用 `ZLHJ_HOME` 指定资料目录，仍兼容 `CSYJ_HOME`。新主库为 `data\zili_hangjian.db`，已有 `data\chaoshi_yuji.db` 时优先使用原库。风格分库保存在 `data\style_archives`，uploads 为上传文件，exports 为导出内容，logs 为日志。WebView2 保存桌面浏览器配置。备份时先退出应用并等待后端结束，再复制整个目录。卸载保留这些内容。若设置过定时热点刷新，请在卸载前从对应档案中关闭计划。

桌面版首次启动使用独立数据目录，不自动导入网页文章或浏览器草稿。同一 Windows 用户的桌面版和网页版共用系统凭据。未保存新密钥时仍可读取原凭据。原项目 .env 不随安装包分发。可在桌面版数据目录使用 .env 配置服务。联网功能仍需网络、对应服务和有效密钥。

### 可选操作：在原电脑上打开网页版的本地资料

仅适用于使用项目默认 data、uploads、exports 目录的网页版。先退出桌面版、停止网页版并备份这三个目录。以下命令会让本次会话直接读写原资料，原有数据库迁移也会在该目录执行。若希望两份数据独立，继续使用桌面快捷方式即可。

在原项目根目录打开 PowerShell 7，运行以下命令。进程退出后会恢复环境变量。此方式不会自动带入原浏览器的 localStorage。定时任务独立启动，不继承临时的目录选择，在此模式下请沿用网页版的定时任务。

~~~powershell
$install = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\ChaoShiYuJi').InstallLocation
$originalHome = $env:ZLHJ_HOME
$originalProfile = $env:WEBVIEW2_USER_DATA_FOLDER
try {
    $env:ZLHJ_HOME = (Get-Location).Path
    $env:WEBVIEW2_USER_DATA_FOLDER = "$env:LOCALAPPDATA\ZiLiHangJian\WebProjectView"
    Start-Process -FilePath "$install\ZiLiHangJian.exe" -Wait
} finally {
    $env:ZLHJ_HOME = $originalHome
    $env:WEBVIEW2_USER_DATA_FOLDER = $originalProfile
}
~~~

## 从源码重新构建

在原项目的 Python 虚拟环境和 frontend/node_modules 依赖准备完成后，安装 PyInstaller 6.22.3，准备 Microsoft.Web.WebView2 1.0.2365.46 的 NuGet 解压目录以及 NSIS 3。运行以下 PowerShell 7 命令，按实际环境修改 SDK 和编译器路径。

~~~powershell
.\.venv\Scripts\python.exe -m pip install PyInstaller==6.22.3
.\desktop\build.ps1 -WebViewSdk 'C:\SDK\Microsoft.Web.WebView2.1.0.2365.46' -MakeNsis 'C:\NSIS\makensis.exe'
.\.venv\Scripts\python.exe desktop\smoke.py
~~~

构建使用独立的 `.work\desktop` 目录，每次都以 Vite 的 `desktop` 模式重新构建界面，原 `frontend\dist` 保持不变。修改 Python、迁移、内置提示词或插件清单后请完整构建。仅修改前端、桌面窗口或安装器时可加 `-ReuseService`。

验收脚本通过 `/S /EXTRACT` 解包至临时目录，核对旧版清理、内嵌资源、接口访问限制、会话凭据轮换、档案迁移、端口冲突、持久化、计划任务入口和 WebView2 加载。这个解包模式跳过快捷方式和卸载注册信息。验收不会调用付费接口。安装后可通过开始菜单中的“字里行间”打开程序。故障排查先查看数据目录内的 `logs\desktop.log` 和 `logs\app.log`。
