# 滚动、长文本与边界状态

## 1. 控制滚动范围

主页面只负责纵向阅读。代码、宽表与放大的图纸各自滚动，标题、关闭按钮和当前缩放比例留在可见处。浮层高度受可见视口限制，内容超过可用高度时只滚动内容区。

指针进入滚动区后，滚轮应作用于当前内容。画布有专用缩放模式时提供明确的开关、缩放按钮和适应窗口的入口。滚动或拖动结束后及时释放指针。

```css
.ds-scroll {
  overflow: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--scroll-thumb) transparent;
  scrollbar-gutter: stable;
}
.ds-scroll::-webkit-scrollbar { width: 8px; height: 8px; }
.ds-scroll::-webkit-scrollbar-track { background: transparent; }
.ds-scroll::-webkit-scrollbar-thumb {
  background: var(--scroll-thumb);
  border-radius: 999px;
  border: 2px solid transparent;
  background-clip: content-box;
}
.ds-scroll::-webkit-scrollbar-thumb:hover { background: var(--scroll-thumb-hover); }
```

在系统隐藏滚动条时，保留页码、滚动提示或可聚焦的上一项与下一项。外观设置中的菜单优先展开在标题栏与底部工具栏之间。选项显示不全时，在右边的留白里标出滚动位置。有原生滚动条时沿用系统控件。渐隐提示只在确有后续内容时显示，避免覆盖文字和焦点。

## 2. 内容长度

- **标题与标记**　标题自然换行，短标记整体移行。标签行不锁定高度，参见[组件示例](components.md)。
- **路径与文件名**　默认留出关键名称和扩展名。省略部分可通过点击或键盘展开。悬停提示作为补充。
- **列表**　每行按内容增高，首末行的选中背景随实际高度计算。窄屏可把用途、电量、说明等移到当前行的详情。
- **读数**　预留极值、符号和单位的空间，使用等宽数字。值从 `0.00 ms` 变为 `128.45 ms` 时，旁边的操作仍在原位。

## 3. 空白、等待与错误

等待时保持布局，标出正在处理的对象。筛选为空时给出清空筛选的入口。导入失败时保留已选文件并说明原因。缺失数值以短横线表示，并让读者能查到原因。原位修正与重试见[提示、校验与恢复](microcopy-and-recovery.md)。
