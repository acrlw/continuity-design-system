# Continuity Design System

**凡是界面中需要圆角的地方，默认都使用曲率连续的轮廓。**

Continuous Corners 是这套系统的几何模块。它生成圆角矩形、胶囊和等距内框的 SVG 路径。完整的 [19 节交互样本](specimen.html) 展示这些轮廓如何用于控件、焦点环、遮罩和嵌套面板，并把配色、排版、图表与动效放到实际界面里检验。

[设计手册 · PDF](docs/handbook.pdf)　·　[几何与内缩](rules/shape-and-corners.md)　·　[API reference](docs/api.md)　·　[设计参数](spec.json)　·　[Agent 入口](SKILL.md)

![由几何模块生成的右上角曲率梳、弧长曲率图和法向内缩轮廓](docs/continuous-corners.svg)

**English** · A design system that uses curvature-continuous paths for rounded surfaces throughout the interface, including tabs, selection states, switches and focus rings. See the [UI adapter](docs/api.md#continuous-ui). Try the bilingual [playground](index.html) over local HTTP, or open [specimen.html](specimen.html) directly for the full Chinese specimen. The [geometry module](src/smooth-corner.js) has zero runtime dependencies and ships with [TypeScript declarations](src/smooth-corner.d.ts).

## 先试一个角

下载仓库，解压后双击 `specimen.html` 即可离线查看。直接进第 04 节，把接入角从 27° 改为 20°，在曲率图上移动指针，再切换「优化拟合」观察第一段接缝。选「矩形」检查四条边，切换到「胶囊」可以单独调整端帽。

使用精简版中英文演示时，在仓库根目录启动静态服务器。打开 [http://127.0.0.1:8000/](http://127.0.0.1:8000/)，可调整参数、查看曲率梳和下载 SVG。演示直接加载 ES 模块，无需打包。

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

## 把连续圆角用在整个界面

先打开[第 06 节的标签页](specimen.html#surface-tabs)。在全局设置里改变接入角，用方向键切换「外框」「选中态」「焦点环」。观察标签栏、移动的选中底色和外层卡片。它们共用曲线，起弯距离随尺寸变化。开关和胶囊另有端部角度。正圆滑块、圆点和直角保留各自的几何形状。

![样本第 06 节，带键盘焦点的标签页以及八种按钮的默认、悬停、按下和禁用状态](docs/ui-states.png)

在自己的页面引入 [基础样式](templates/base.css)，挂载一次 [界面适配器](src/continuous-ui.js)。标签栏、标签页、`.ds-card`、`.ds-btn`、工具栏、选项列表、徽标、开关、复选框和滑轨会自动接入。自定义按钮、卡片、输入框外层和弹层用 `data-continuous` 指定起弯距离。新加入的控件和尺寸变化会自动更新。

```html
<link rel="stylesheet" href="./templates/base.css">
<section data-continuous="24" style="background:var(--surface-soft);padding:16px">
  <button type="button" data-continuous="12" data-continuous-stroke="1">预览</button>
  <span class="ds-badge">已保存</span>
</section>
<script src="./src/continuous-ui.global.js"></script>
<script>
  const ui = ContinuityUI.bindContinuousUI(document)
  // 全局设置变化时调用 ui.refresh({ alpha: 20, capsuleAlpha: 32 })
</script>
```

上例可直接离线打开。ES 模块用 `import { bindContinuousUI } from './src/continuous-ui.js'`。应用维护键盘操作和选择状态，适配器负责轮廓。参见[组件规范](rules/components.md)和[可运行样板](examples/interface.html)。在无脚本、强制颜色或不支持路径裁切时保留基础样式。第 04 节的普通圆弧和 n = 2 用于对照。

## 只引入几何模块

将下面的代码保存为根目录下的 `demo.mjs`，运行 `node demo.mjs`。复制 `src/smooth-corner.js` 到已有项目也可直接使用。

```js
import {
  buildSmoothRectPath, buildExactOffsetRectPath, buildSmoothCapsulePath,
  getSmoothInsetLimit
} from './src/smooth-corner.js'

const w = 316, h = 198, d = 54, gap = 16
const outer = buildSmoothRectPath(w, h, { d, alpha: 27 })
const limit = getSmoothInsetLimit(w, h, { d, alpha: 27 })
if (gap >= limit) throw new RangeError('Reduce the inset')
const inner = buildExactOffsetRectPath(w, h, gap, d)
const pill = buildSmoothCapsulePath(240, 56, { alpha: 32 })

console.log(outer, inner, pill)
```

- `d` 是从直角顶点沿边量到起弯点的距离。上例中 `d = 54`，中间圆弧半径约为 `36.37`。每侧转过 27°，中央圆弧占 36°。
- `inner` 使用内框局部坐标。绘制时把它平移 `(gap, gap)`。内缩过大时偏移线会出现奇点，模板有同形回退。要求等距时先检查上限。
- 默认 `fitMode: 'arc'` 按每侧计三次段，单角是 `4C + 1A + 4C`。`pure` 按整角计。使用超椭圆时显式传 `{ law: 'squircle-4', n: 4, fitMode: 'pure', segs: 8 }`。
- 默认指数缓和的解析目标在两端达到 G∞，三次曲线拟合以 G² 接续为目标。普通圆弧与直边只相切。`n = 2` 对应精确圆弧，接近 2 时 2C 可能升段。详细条件和误差见[拟合规范](rules/shape-and-corners.md)。

## 19 节交互样本

在 `specimen.html` 按 ⌘ K 或 Ctrl K 查找章节。下表的链接是仓库内源文件，交互需要在浏览器中打开本地副本。

| 范围 | 可以检查的内容 | 相关文件 |
| --- | --- | --- |
| 01–03 视觉基础 | 8 套主题、字体与数字、间距和栅格 | [字体](rules/typography.md) · [基础令牌](tokens/primitives.json) |
| 04 连续圆角与胶囊 | 14 种轮廓选项、曲率梳、法向内缩、SVG、分段和拟合误差 | [圆角工具](specimen.html#sec-corner) · [几何参数](tokens/smooth-corners.json) |
| 05–09 控件与布局 | 图标对齐、交互状态、面板停靠、实验表格、参数调节 | [组件](rules/components.md) · [图标](rules/iconography.md) |
| 10–13 编辑与图表 | 引用、LaTeX、图表配色、甘特图、火焰图、训练曲线 | [图表与公式](rules/dataviz-math.md) |
| 14 印刷与应用 | 20 页手册、三页 A4 打印预览、六种用途的委托示例 | [手册 HTML](docs/handbook.html) · [印刷](rules/pdf-print.md) |
| 15–17 交互反馈 | 键盘、文字对比度、动效、图层、错误恢复 | [焦点](rules/accessibility-and-focus.md) · [动效](rules/motion-and-layers.md) · [恢复](rules/microcopy-and-recovery.md) |
| 18–19 复用 | 导出当前设置、组件和路径，比较三种版面架构 | [导出工具](specimen.html#sec-export) · [视觉层次](rules/visual-principles.md) |

字体按本机字体栈回退。用 PDF 查看固定版面，另行编排时检查中文缺字、行尾与分页。

## 在不同媒介复用

[可打印文章](examples/article.html)、[交互比较器](examples/interface.html)、[三镜分镜与 SRT](examples/storyboard.html)和[可编辑竖图](examples/post.svg)用同一组虚构的地表温度读数演示出版、UI、UX、Blog、视频与图文的编排。它们展示内容如何跨媒介重排。精确圆角请直接参考 [Continuous Corners](index.html) 和[组件接入](rules/components.md)。

支持 Agent 的工具可把整个目录作为 `continuity-design-system` 技能加载，也可以先读 [SKILL.md](SKILL.md)。要复现自定义设置，从第 14 或 18 节导出当前 JSON 或 DTCG，把快照和原始材料一起提交。选用主题只切换颜色。

```sh
node scripts/brief.mjs --help
node scripts/brief.mjs print --theme swiss-editorial
node scripts/brief.mjs ui --settings tokens.json
```

## 验证与贡献

几何和仓库完整性检查只需 Node.js 22.12 或更新版本。运行 `npm test`。`npm run test:dense` 还会检查接入角、超椭圆指数与分段的密集组合。测试直接从控制点计算切向和曲率，对照独立样本中的实现。

开发依赖、浏览器验证和文档生成见 [CONTRIBUTING.md](CONTRIBUTING.md)。欢迎附带最小复现、尺寸、角度及导出路径提交改进。

[MIT License](LICENSE)
