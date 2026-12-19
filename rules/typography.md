# 字体、公式与数字

[第 02 节](../specimen.html#sec-type)把同一行标题分别排成六种样式。点击样本可应用到页面。字体使用本机安装的字族，缺失时按字体栈回退。跨设备排版时，先核对实际命中的中文字体，再检查换行和字宽。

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

网页正文可从 `15px`、`1.66` 倍行高起步，每行约 28 至 38 个汉字。第 02 节分别示范 `32px` 大标题、`21px` 章节标题、`15px` 正文和 `13px` 辅助说明。小屏页面标题可以缩小，字号样本保留标示的尺寸。印刷见 [A4 排版](pdf-print.md)。

## 2. 公式

保留 LaTeX 源码。网页可用 [latex-math.js](../templates/latex-math.js) 将所支持的表达式排成 MathML。默认使用 Fira Math。书刊式标题可试用 STIX Two Math，直立字形可试用 Euler Math。切换时检查上下标、根号、向量和分数线。

```html
<div class="tex-display" data-tex="\kappa(s)=\frac{\mathrm d\theta}{\mathrm ds}" data-eq="(1)"></div>
<script type="module">
  import { renderAllLatex } from './templates/latex-math.js'
  renderAllLatex(document)
</script>
```

独立公式居中、编号靠右。窄栏里先在等号、逗号或因子之间分行。可在[第 10 节](../specimen.html#sec-quote)点击公式或聚焦编号后按回车复制源码。

## 3. 数字与代码

表格、坐标刻度和读数区用 `.num` 或 `.tabular`。让数字等宽，列内按小数位对齐，单位写在表头。

```css
.num {
  font-variant-numeric: tabular-nums;
  font-feature-settings: "tnum" 1, "zero" 0;
}
```

实际字形取决于字体提供的 OpenType 特性。`tnum` 控制字宽，`zero` 通常控制斜杠。本机装有 IBM Plex Mono 时，可通过 `ss04` 取得中间留白的 `0`。Source Code Pro 的默认字形带点，可切换为斜杠。Roboto Mono 的默认字形带斜杠。用第 02 节的等宽字体对照看实际效果。
