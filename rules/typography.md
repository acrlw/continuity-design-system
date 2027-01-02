# 字体、公式与数字

[第 04 节](../specimen.html#sec-type)把同一行标题分别排成六种样式。点击样本可应用到页面。字体使用本机安装的字族，缺失时按字体栈回退。跨设备排版时，先核对实际命中的中文字体，再检查换行和字宽。

## 1. 标题与正文

`data-font` 选择一套标题与正文组合，`--font-heading` 和 `--font-ui` 分别控制两者。下表列出首选字体，完整顺序见 [base.css](../templates/base.css)。

| 组合 | 标题 | 正文 |
| --- | --- | --- |
| `misans-fira` | Fira Sans、MiSans | Fira Sans、MiSans |
| `ibm-plex` | IBM Plex Sans、冬青黑体 | IBM Plex Sans、冬青黑体 |
| `source-serif` | Source Serif 4、宋体 | Fira Sans、MiSans |
| `garamond` | EB Garamond、宋体 | Source Serif 4、宋体 |
| `inter-noto` | Inter、思源黑体 | Inter、思源黑体 |
| `hiragino-apple` | 冬青黑体、系统字体、苹方 | 冬青黑体、系统字体、苹方 |

网页正文可从 `15px`、`1.66` 倍行高起步，每行约 28 至 38 个汉字。[字级样本](../specimen.html#type-scale)把标题、正文、操作和说明放在同一页比较。小屏页面标题可以缩小，字号样本保留标示的尺寸。印刷见 [A4 排版](pdf-print.md)。

| 默认字号 | 用途 | 缩窄时先试 |
| --- | --- | --- |
| 32 / 21 / 17 px | 页面、章节、组标题 | 缩短标题，次要说明换行 |
| 15 px | 连续阅读的正文 | 收窄行长，保留行高 |
| 14 px | 常用操作、表单标签、关键读数 | 让字段换行，保留数值和单位 |
| 13 px | 辅助说明、紧凑工具、数据行 | 删掉类型和标题已表达的内容，细节展开读 |
| 12 px | 短刻度、单位、快捷键和紧凑标记 | 减少刻度，合并重复单位，避免把整段说明缩到这一档 |

同一角色先共用一个字级。先按任务决定哪些文字需要常驻，再用字重和间距区分层次。保留出错原因、修正办法和操作后果。内容型页面可以整体上调字号。系统放大、窄屏、长数字与字体回退都要检查，特别是输入框的完整值、表头、行尾和下拉菜单。以上是屏幕样本的起点，印刷与图表按成品尺寸复核。

## 2. 公式

保留 LaTeX 源码。网页可用 [latex-math.js](../templates/latex-math.js) 将所支持的表达式排成 MathML。默认使用 Fira Math。书刊式标题可试用 STIX Two Math，直立字形可试用 Euler Math。切换时检查上下标、根号、向量和分数线。

```html
<div class="tex-display" data-tex="\kappa(s)=\frac{\mathrm d\theta}{\mathrm ds}" data-eq="(1)"></div>
<script type="module">
  import { renderAllLatex } from './templates/latex-math.js'
  renderAllLatex(document)
</script>
```

渲染后可从 `math > semantics > annotation[encoding="application/x-tex"]` 读取原式。检查 `\text{for all } x` 的空格、`\sqrt[3]{x}` 的根指数和 `\notin` 两侧的间距。超出模板支持范围时保留原式，换用适合该文档的排版工具。

独立公式居中、编号靠右。窄栏里先在等号、逗号或因子之间分行。可在[第 11 节](../specimen.html#sec-quote)点击公式或聚焦编号后按回车复制源码。

## 3. 数字与代码

表格、坐标刻度和读数区用 `.num` 或 `.tabular`。让数字等宽，列内按小数位对齐，单位写在表头。

```css
.num {
  font-variant-numeric: tabular-nums;
  font-feature-settings: "tnum" 1, "zero" 0;
}
```

实际字形取决于字体提供的 OpenType 特性。`tnum` 控制字宽，`zero` 通常控制斜杠。本机装有 IBM Plex Mono 时，可通过 `ss04` 取得中间留白的 `0`。Source Code Pro 的默认字形带点，可切换为斜杠。Roboto Mono 的默认字形带斜杠。用第 04 节的等宽字体对照看实际效果。
