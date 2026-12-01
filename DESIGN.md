---
name: 潮湿雨季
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

# Design System: 潮湿雨季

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

`ActionButton` 统一保存、连接测试、建稿、生成、检查和导出时的状态：默认图标、等待文案和转圈、完成勾选。等待期间阻止重复提交；失败显示具体错误并恢复可操作状态。编辑器保存期间暂时锁定正文与标题，保存完成后恢复编辑；用户再次改动时退出“已保存”状态。

按钮按下反馈 80ms，松开和颜色变化 180ms。当前导航以暖色底标记，页面切换 200ms，表单展开 260ms。启动欢迎页播放雨滴落下、五圈涟漪展开和“欢迎”逐字显现，停留 2200ms 后用 360ms 退出；首次引导后的欢迎页等待用户进入。欢迎文字不带句号，支持跳过和重播。减少动态效果模式跳过自动开场，并同时清除动画时长与延迟，保留状态文字和颜色。

## Do's and Don'ts

- 使用真实数据和诚实的空状态。
- 每个关键操作提供 hover、press、focus、disabled、busy、success 或 error 状态。
- 使用现有 Lucide 图标系统，避免用字符模拟工具图标。
- 保留真实流程步骤，避免在标题上方叠加装饰性步骤标签。
- 字体资产必须随发布包提供，不能只在本机可见。
