# 更新日志

## [Unreleased] - 开发中

## [0.2.0] - 2026-12-19

在公式里输入 `\` 就能查找命令和片段，并在插入前预览整条公式。管理片段时，可以在条目和源码之间切换。

> **升级提示**：请先将 Vsidian 更新至 1.25.0 或更高版本。本版需要附加组件 API 1.12.0 及对应的补全接口。

> **首次保存前备份**：如果可能退回 0.1.0，请在 0.2.0 首次保存前备份 LaTeX Suite 数据目录里的 `snippets.json`。仅打开不会改写文件，但首次保存（即使只改一项偏好）就会写成 0.1.0 无法读取的 v2 格式。回退时请先另存 v2 文件，再恢复旧备份；旧备份不包含升级后的改动。

### 新功能

**公式补全与浏览器**（[#5](https://github.com/ONEGAYI/vsidian-latex-suite/pull/5)）

- 用 `Alt+[` 和 `Alt+]` 在「命令」与「我的片段」之间切换，预览选中候选放入当前公式后的效果。
- 输入 `\begin{` 或 `\end{` 可补全环境名，结束环境时优先匹配尚未闭合的环境。
- 在公式浏览器中按分类搜索、用键盘选择并连续插入简单符号。可在 Vsidian 快捷键页为浏览器绑定快捷键。

**片段管理**（[#5](https://github.com/ONEGAYI/vsidian-latex-suite/pull/5)）

- 「条目」与「源码」共用一份草稿，源码编辑器提供实时语法高亮和错误行提示。
- 支持单条或批量复原预设，也能从「已移除预设」找回删除的条目。

### 改进

- 在 VS Code 扩展列表中用蓝紫求和符号标识 LaTeX Suite。（[#6](https://github.com/ONEGAYI/vsidian-latex-suite/pull/6)）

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

[0.2.0]: https://github.com/ONEGAYI/vsidian-latex-suite/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/ONEGAYI/vsidian-latex-suite/commits/v0.1.0
