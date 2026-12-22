---
name: 字里行间
description: 安静、清晰的中文随笔写作工作台
colors:
  primary: "#cc785c"
  primary-hover: "#a9583e"
  background: "#faf9f5"
  paper: "#faf9f5"
  ink: "#141413"
  muted: "#6c6a64"
  border: "#e6dfd8"
  selected: "#e8e0d2"
  surface-card: "#efe9de"
  surface-soft: "#f5f0e8"
  surface-dark: "#181715"
  on-primary: "#ffffff"
  success-background: "#dceade"
  success-ink: "#244c34"
typography:
  display:
    fontFamily: "Copernicus, Tiempos Headline, Rain Serif, Songti SC, SimSun, serif"
    fontSize: "32px–60px"
    fontWeight: 400
    lineHeight: 1.16
  body:
    fontFamily: "StyreneB, Inter, Rain Sans, PingFang SC, Microsoft YaHei, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.65
  prose:
    fontFamily: "Rain Serif, Noto Serif CJK SC, Songti SC, SimSun, serif"
    fontSize: "17px"
    fontWeight: 500
    lineHeight: 2.1
rounded:
  control: "8px"
  panel: "12px"
  writing-sheet: "12px"
spacing:
  small: "8px"
  medium: "16px"
  large: "24px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.control}"
    padding: "10px 16px"
  button-success:
    backgroundColor: "{colors.success-background}"
    textColor: "{colors.success-ink}"
    rounded: "{rounded.control}"
---

# Design System: 字里行间

## Overview

工作台用暖奶油色铺底，衬线标题用于起笔、草稿和实际记录。新稿入口沿用雨纹，深墨色卡片展示待续的草稿。功能解释集中在设置的使用说明书，资料依据按需展开。

## Colors

画布、侧栏和卡片按奶油色深浅区分。主操作使用珊瑚色，常规字号的白色按钮文字搭配较深的珊瑚底色。墨色用于草稿与创作面板，成功和错误反馈使用各自的语义色。

## Typography

`Rain Serif` 是本地 Noto Serif SC 的 500 字重子集；`Rain Sans` 是本地 Noto Sans SC 的 400–650 可变字重子集。字体、许可位于 `frontend/public/fonts`。覆盖 GB2312 常用字、标点及项目文案，其余字符由系统中文字体补充。`font-display: swap`，预加载操作字体。

常规标题随宽度在 32–54px 内变化，工作台标题上限为 60px。分区标题 20–25px，常用操作文字 14–16px。编辑器保留可调字体、字号、行距、宽度和纸色。

## Layout

桌面侧栏宽 210px，可收起至 72px，内容最宽 1200px。64px 顶栏提供风格切换和搜索。新稿与草稿并排显示。768–950px 使用紧凑侧栏，手机上主导航收进顶栏菜单，内容变为单列。

## Elevation & Depth

纸面与编辑器仅使用很淡的软阴影，普通按钮保持平面。焦点使用深珊瑚色描边。异步操作显示等待状态和具体结果。

## Shapes

按钮和输入框圆角 8px，内容卡 12px，引导插画 16px。雨纹贯穿引导与工作台的起笔入口。

## Components

Windows 桌面版的标题栏以画布色为底，标题居中，右侧保留最小化、最大化或还原、关闭按钮。首次打开最大化，之后沿用用户上次退出时的窗口大小。滚动条使用暖灰色圆头滑块，拖动时呈珊瑚色。

`Select` 统一单选下拉框。支持 `base-select` 的浏览器使用原生菜单，其他浏览器使用相同样式的浮动列表。选中项带有浅珊瑚底色和对勾，焦点轮廓独立表示键盘所在的选项。过长的风格名收起时省略，展开时换行。复选框保留整行标签点击、空格切换和禁用状态，高对比度下使用系统勾选标记。

`FileButton` 用图片或文档图标标示上传入口。文件按钮与对应的字段标签同行，空间不足时换行。点击后打开系统文件选择器，处理期间只在当前按钮上显示进度。文章导入允许多选，截图和封面一次选择一张。

`ActionButton` 统一保存、连接测试、建稿、生成、检查和导出时的状态：默认图标、等待文案和转圈、完成勾选。等待期间阻止重复提交；失败显示具体错误并恢复可操作状态。编辑器保存期间暂时锁定正文与标题，保存完成后恢复编辑；用户再次改动时退出“已保存”状态。

按钮按下用 80ms 轻微收缩，松开和颜色变化用 180ms。鼠标悬停在珊瑚色主操作上时，按钮上浮 1px，一道低亮度光泽扫过一次。次级按钮以纸色加深提示悬停，图标按钮同时轻微放大图标。键盘焦点使用 2px 深珊瑚色轮廓。异步按钮为各状态的图标和文字预留宽度，失败图标关联到具体错误文字。

页面淡入 180ms，标题与首批卡片用 240ms 进入。相邻卡片间隔 32ms，最晚一张在 336ms 内归位。起笔和草稿卡使用局部微光，起笔图标的磁吸位移限于水平 3px、垂直 2px。点击区域固定。编辑纸面保持静止，版本历史在单独的只读纸面展示。弹窗与手机菜单在淡出完成后归还键盘焦点。

触屏保留按压反馈。系统和应用内的减少动态效果设置均可即时停止动画、过渡和鼠标跟随，状态文字、图标、焦点环仍然可见。具体时长和缓动集中在 `frontend/src/motion.css`。

侧栏、启动页和首次引导共用 `frontend/src/assets/page-bloom.svg`。两片墨色书页之间翻起一瓣珊瑚红。浏览器标签使用 `frontend/public/favicon.svg`，缩小到 16px 时仍能看清书页间的留白。手机主屏幕图标沿用暖白底色。

开场采用新编辑主义的随笔扉页版式。奶油色纸面上用 Rain Serif 排出“字里行间”，页眉展示书页与花瓣标记和当天日期。珊瑚色雨滴落下，九道斜向雨纹依次散开，墨色枝叶托起一朵带有油墨颗粒的花。“先写下来”下方最后添一笔手绘线。横屏图文并排，手机竖屏让花落在标题右下方。

首次打开、日常返回和设置重播的动画均为 5 秒。`frontend/src/components/WelcomeScene.tsx` 将时长传给 `frontend/src/components/folio.css`，各段动画按比例播放。点击“跳过动画”或按 Esc 可立即结束。首次打开停在“把说不清的，先写下来。”，保留原页的标题和插画，由用户开始或跳过引导。起笔、成篇、连接写作服务共用同一页眉，换页后焦点到达新标题。减少动态效果时首次直接展示静态封面，之后直接进入工作台。在设置里重播只预览开场，结束后焦点回到重播按钮。

## Do's and Don'ts

- 使用真实数据和诚实的空状态。
- 每个关键操作提供 hover、press、focus、disabled、busy、success 或 error 状态。
- 使用现有 Lucide 图标系统，避免用字符模拟工具图标。
- 保留真实流程步骤，避免在标题上方叠加装饰性步骤标签。
- 字体资产必须随发布包提供，不能只在本机可见。
