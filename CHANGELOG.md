# 更新日志

## [Unreleased] - 开发中

### 改进

- 在 VS Code 扩展列表中使用求和符号图标，方便辨认 LaTeX Suite。

## [0.1.0] - 2026-11-23

Vsidian Latex Suite 首次发布，将 Obsidian Latex Suite 1.13.1 的 LaTeX 片段和公式编辑辅助移植到 Vsidian Live 编辑器（[#1](https://github.com/ONEGAYI/vsidian-latex-suite/pull/1)）。

### 新功能

**LaTeX 片段与键盘导航**

- 内置 199 条片段，可自动展开，也可用 `Tab` 手动展开适用的规则。
- 输入 `mk` 开启行内公式，光标留在一对美元符号之间，无须删除花括号；输入 `dm` 开启块公式。
- 用 `Tab` 和 `Shift+Tab` 在公式模板的占位符之间跳转。

**片段管理**

- 在 Vsidian 设置中查看、修改或禁用默认片段，也可沿用 Obsidian 原版语法新增自定义片段，保存即生效。
- 在固定工具栏中批量启用或禁用选中片段，也可删除所选自定义片段。

**公式编辑辅助**

- 编辑行内或块公式时可显示实时渲染浮窗，并可配置符号隐藏和括号高亮。
- 支持自动分式、矩阵快捷键，以及对选中的公式添加括注或删除线。

<!-- 变更链接 -->

[0.1.0]: https://github.com/ONEGAYI/vsidian-latex-suite/commits/v0.1.0
