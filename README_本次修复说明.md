# v3.11.1 知识图谱焦点漂移修复说明

## 本次修复的问题

你截图里的“鼠标在空白处，但实际 hover / 焦点落在别的节点上”的根因不是图谱数据，而是前端 CSS 对整个页面做了全局缩放：

```css
html { zoom: .8; }
body { transform: scale(.8); width: 125%; }
```

ECharts 的鼠标命中检测依赖真实 DOM 坐标。页面被 `zoom` 或 `transform: scale()` 整体缩放后，鼠标看到的位置和 ECharts 内部计算的位置不一致，所以会出现焦点漂移、空白处触发节点、hover 状态卡住等问题。

## 已修改内容

1. 删除全局 `html/body` 缩放，改为正常 1:1 坐标渲染。
2. 更新 `index.html` 中 CSS / JS 的版本号为 `v3.11.1`，避免浏览器继续使用旧缓存。
3. 给图谱增加 `ResizeObserver`，容器尺寸变化、放大/退出图谱、窗口缩放时自动 `chart.resize()`。
4. 增加 `globalout / mouseout / scroll` 清理逻辑，鼠标离开图谱或页面滚动时自动隐藏 tooltip、取消旧高亮。
5. 禁用 ECharts 节点 hover 的放大/强调效果，避免焦点残留造成误判。
6. 增加 `labelLayout.hideOverlap`，减少标题堆叠造成的视觉混乱。

## 使用方法

直接用这个版本覆盖旧项目后启动即可：

```bash
python -m uvicorn app:app --host 0.0.0.0 --port 8000
```

如果你是双击 bat 启动，就继续双击原来的启动文件。

浏览器打开后建议按一次：

```text
Ctrl + F5
```

强制刷新缓存，确保加载的是 `style.css?v=3.11.1` 和 `app.js?v=3.11.1`。
