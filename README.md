# Continuity Design System

[English](README.en.md) · [几何规范](rules/shape-and-corners.md) · [API](docs/api.md) · [设计手册](docs/handbook.pdf) · [交互样本](specimen.html)

Continuity 用曲率随弧长的变化定义界面圆角。几何模块 [Continuous Corners](src/smooth-corner.js) 根据曲率函数构造缓和段，用三次 Bézier 曲线拟合，再与圆弧相接。沿这条轮廓的法线向内偏移，就能从标签栏的外框推导出选中底色和焦点线。

## G² 接续与曲率回落

相邻两段曲线在接点处的位置、切向和曲率都相同，曲率梳上仍可能出现一个小折角。下图取自一个 316 × 198 px 的矩形，起弯距离 54 px，接入角 20°。两种拟合都在圆弧两侧各用四段三次 Bézier 曲线。

![左图为指数缓和圆角的曲率梳和法向内缩 16 px 的内框。右图放大距起弯点 6.6 至 7.2 px 的区间，等弧长拟合在接点前出现局部峰值，优化拟合持续上升。](docs/continuous-corners.svg)

等弧长分段时，第一段的曲率在弧长 6.826 px 处达到局部峰值，随后**回落 2.18%**，到接点后再次上升。G² 约束了接点两侧的曲率值，却允许曲率的变化率在这里由负转正。

优化拟合把第一处接点从 6.948 px 移到 5.975 px，并重新求解控制柄。段数不变，四段缓入曲线的曲率均单调不减。图中蓝线经过原接点所在的区间，此时已进入第二段。

```sh
node scripts/measure-join.mjs 20 54
```

在 [specimen.html](specimen.html#sec-corner) 第 04 节选择「常用组合 → 20° 首接点」，切换「优化拟合」即可比较。

[测量方法与原始数值](docs/join-analysis.md)给出接点两侧的导数、降幅的计算方式，以及如何在不依赖采样密度的情况下检查段内单调性。默认的 27° 保留了原始控制点，切换优化开关会得到相同路径。

## 从轮廓到界面

**外框的形状误差和内框的间距误差需要分开测量。** 以指数为 8 的超椭圆为例，同心缩小两个半轴各 16 px，直边间距是 16 px，对角线间距却约为 20.75 px。等距内框沿外轮廓法线偏移，再用三次曲线逼近偏移线。

[间距测试](tests/corner-fit.mjs)直接读取导出的 SVG。对 4,096 × 3,072 px 的矩形，固定起弯距离 1,024 px、内缩 120 px，在六个指数和五种分段请求下，30 组路径的最大采样间距误差约为 0.00150 px。

下例可在仓库根目录以 ES 模块运行。`d` 是从矩形顶点沿边量到起弯点的距离。默认接入角为 27°，中间圆弧占 36°，半径约 36.37 px。

```js
import {
  buildSmoothRectPath, buildExactOffsetRectPath, getSmoothInsetLimit
} from './src/smooth-corner.js'

const w = 316, h = 198, d = 54, inset = 16
if (inset >= getSmoothInsetLimit(w, h, { d })) {
  throw new RangeError('Inset reaches the minimum radius of curvature')
}
const outer = buildSmoothRectPath(w, h, { d })
const inner = buildExactOffsetRectPath(w, h, inset, d)
```

内框使用自己的局部坐标。将它平移 `(16, 16)` 后，两条上边都在 `x = 262` 处起弯。详见[内缩的适用范围与回退行为](docs/api.md#insets)。

[组件适配器](docs/api.md#continuous-ui)按控件实际尺寸生成轮廓，处理裁切、内描边和键盘焦点。应用负责选择状态和键盘行为。自定义表面用 `data-continuous="12"` 标记起弯距离，系统控件和 `role="tab"` 可自动识别。

```html
<link rel="stylesheet" href="./templates/base.css">
<script src="./src/continuous-ui.global.js"></script>
<script>
  const ui = ContinuityUI.bindContinuousUI(document, { alpha: 27, capsuleAlpha: 20 })
</script>
```

[界面状态图版](docs/ui-states.png) · [组件与工作台](rules/components.md) · [胶囊端帽与可用宽度](docs/api.md#capsules) · [键盘与焦点](rules/accessibility-and-focus.md)

## 交互样本与设计规范

在浏览器中直接打开 [specimen.html](specimen.html)。第 04 节可独立比较曲线，选择「应用到全站」后，其他控件按各自尺寸重算轮廓。底部「外观设置 → 圆角与轮廓」可实时切换全局参数，在第 06 节用方向键检查标签切换与焦点环。

样本提供 14 个轮廓选项，包括三种指数缓和、整角单峰、四种多项式缓和、三种单段构造、超椭圆和两种圆弧对照。默认指数缓和的解析目标达到 G∞，其三次拟合以 G² 接续为目标。普通圆弧与直边相接处仅达到 G¹。

| 范围 | 规范与源文件 |
| --- | --- |
| 曲线与拟合 | [接入角、段数与超椭圆](rules/shape-and-corners.md) · [几何参数](tokens/smooth-corners.json) · [类型声明](src/smooth-corner.d.ts) |
| 界面与交互 | [版面层次](rules/visual-principles.md) · [动效](rules/motion-and-layers.md) · [输入校验](rules/microcopy-and-recovery.md) · [动态控件示例](examples/interface.html) |
| 视觉与出版 | [配色](tokens/themes) · [排版](rules/typography.md) · [图表与公式](rules/dataviz-math.md) · [印刷](rules/pdf-print.md) · [跨媒介样板](rules/cross-media.md) |
| 参数交换 | [默认规格](spec.json) · [第 18 节设置导出](specimen.html#sec-export) · [Agent 使用说明](SKILL.md) |

[中英文几何演示](playground.html)使用 ES 模块。在根目录运行 `python3 -m http.server 8000 --bind 127.0.0.1` 后访问 [本地演示](http://127.0.0.1:8000/playground.html)。演示提供九种曲线，完整设计系统保存在 19 节交互样本中。

## 验证

`npm test` 核对控制点、SVG 路径、图版和离线版本。`npm run test:dense` 加密扫描接入角与超椭圆指数。两项检查仅需 Node.js 22.12 或更高版本。浏览器测试、文档构建和贡献流程见 [CONTRIBUTING.md](CONTRIBUTING.md)。

[MIT License](LICENSE)
