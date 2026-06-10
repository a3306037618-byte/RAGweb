# v3.11.2 力导向布局恢复说明

本版本在 v3.11.1 焦点漂移修复基础上，恢复 v3.5 风格的 ECharts force 力导向图谱布局。

## 修改点

1. 图谱 `layout` 从 `none` 改回 `force`。
2. 去掉节点 `fixed:true` 和固定坐标，节点可以自动拉开。
3. 保留 v3.11.1 的焦点漂移修复：禁止全局 `zoom/transform` 缩放页面。
4. 保留鼠标离开图谱、滚动页面时自动清除 hover/tooltip。
5. 保留标签重叠隐藏，减少大图谱文字混乱。

## 覆盖文件

至少覆盖：

```text
static/app.js
static/index.html
static/style.css
```

覆盖后浏览器按 `Ctrl + F5` 强制刷新。
