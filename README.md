# Continuity Design System

**[在线体验](https://acrlw.github.io/continuity-design-system/specimen.html)**　·　[全局切换圆角](https://acrlw.github.io/continuity-design-system/specimen.html?settings=corners#sec-ui)　·　[设计手册 PDF](https://acrlw.github.io/continuity-design-system/docs/handbook.pdf)　·　[长文示例](https://acrlw.github.io/continuity-design-system/templates/reader/preview/window.html)　·　[AI Agent](#让-ai-agent-使用设计规范)　·　[API](docs/api.md)　·　[English](README.en.md)

Continuity 是一套以**曲率连续圆角**为基础的设计系统。设计师可以在真实控件上比较轮廓、配色和排版，导出 SVG 和设计变量。开发者可以用同一套 JavaScript 算法绘制按钮、标签页、卡片和胶囊。

以标签栏为例，外框决定转角的形状。选中底色和键盘焦点环沿轮廓向内偏移。切换标签或改变控件宽度时，三层轮廓仍然相互贴合。

[![交互样本第 04 节。左侧为按贝塞尔分段着色的圆角、曲率梳和等距内框，右侧为接入角设置和曲率图。点击打开画布。](docs/specimen.png)](https://acrlw.github.io/continuity-design-system/specimen.html#sec-corner)

## 试用交互样本

[完整样本](https://acrlw.github.io/continuity-design-system/specimen.html)包含 19 节，在浏览器中即可使用。[下载源码](https://github.com/acrlw/continuity-design-system/archive/refs/heads/main.zip)后，直接打开 `specimen.html` 也可以离线操作。

| 用途 | 操作 |
| --- | --- |
| [比较控件上的圆角](https://acrlw.github.io/continuity-design-system/specimen.html?settings=corners#sec-ui) | 在「圆角曲线」中切换指数缓和、超椭圆和传统圆弧，观察标签、焦点环和按钮的变化。矩形与胶囊可分别调整接入角。 |
| [绘制和导出 SVG](https://acrlw.github.io/continuity-design-system/specimen.html#sec-corner) | 第 04 节提供独立画布。拖动起弯距离、接入角或内缩量，在曲率图上点选读数。可直接下载 SVG，或选「应用到全站」更新其他控件。 |
| [导出主题](https://acrlw.github.io/continuity-design-system/specimen.html#sec-export) | 在第 01 节选配色，在底部「外观设置」调整字体与密度，再从同一页的第 18 节导出 JSON、DTCG 或 CSS。 |

全局菜单内置 12 种曲线方案和两种圆弧对照。普通圆弧与直边相切，接点处曲率会从零跳到 `1/R`。默认的指数缓和从零逐渐增至圆弧曲率。[双语几何演示](https://acrlw.github.io/continuity-design-system/playground.html)单独提供其中 9 项。

要比较自己的曲线，在 `src/algorithms/` 下添加一个[曲率定义文件](examples/blend.mjs)。[构建样本](docs/api.md#custom-profiles)时，全局菜单和第 04 节会用同一份定义生成选项和滑杆，第 18 节会导出曲线标识及参数。

## 让 AI Agent 使用设计规范

克隆仓库或[下载并解压 ZIP](https://github.com/acrlw/continuity-design-system/archive/refs/heads/main.zip)，把完整目录放在 Agent 可读取的工作区。让 Agent 从 [SKILL.md](SKILL.md) 开始，按任务读取所需的规范、模板和代码。如果所用工具支持 Skill，把含有 `SKILL.md` 的整个目录作为 `continuity-design-system` 加载。在 Codex 中可以用 `$continuity-design-system` 调用。

> 请阅读 Continuity 仓库根目录的 `SKILL.md`，按 `ui` 规范实现一个包含「账户」和「通知」两个标签页的设置面板。用 Continuous Corners 绘制外框、选中底色和焦点环。交付可运行的页面，验证方向键切换和 320 px 宽度下的布局。

在仓库根目录运行 `node scripts/brief.mjs ui` 可生成一份 JSON，列出设计参数、相关规范、示例文件和验收项。其他用途可将 `ui` 换成 `ux`、`print`、`blog`、`graphic` 或 `video`。脚本无需安装依赖。没有 Node.js 时，Agent 可直接读取 [spec.json](spec.json) 的 `defaults` 和 `media`。

[第 14 节](https://acrlw.github.io/continuity-design-system/specimen.html#sec-pdf)可按媒介复制任务示例。要沿用自己的配色和圆角参数，从[样本第 18 节](https://acrlw.github.io/continuity-design-system/specimen.html#sec-export)导出 JSON 或 DTCG，随任务附上文件。用 `node scripts/brief.mjs ui --settings ./tokens.json` 读取快照，将路径替换为实际文件路径。

## 用 Continuity Reader 发布长文

[阅读《靠窗的座位》](https://acrlw.github.io/continuity-design-system/templates/reader/preview/window.html) · [模板与配置](templates/reader/README.md) · [编校规范](templates/reader/SPEC.md)

一篇文章由一份 HTML 片段组成。构建器按文件顺序生成目录、篇内导航和前后篇链接。注释放在所解释的段落之后，正文上标和注释序号可以往返。宽屏默认在页边展开，窄屏在原段落下折叠。读者可以选择单栏，调整配色、字体和连续圆角。

在自己的文章项目中运行以下命令。示例假定设计系统位于项目的 `continuity-design-system` 目录，使用 Python 3.10 或更高版本即可离线构建。

```sh
READER=continuity-design-system/templates/reader
python3 -B "$READER/site.py" init content
python3 -B "$READER/site.py" build content public
```

打开 `public/index.html` 查看成品。将 `content/` 中的示例替换为自己的文章后，重新执行构建命令。对已有站点保留原有的文章地址和偏好存储标识。

> 请使用 Continuity Reader 将所附文章编排为可离线阅读的博客。保留正文中的完整推导，把补充例子放在相关段落的页边。检查手机上的折叠注释、键盘跳转和深色配色，交付可编辑的内容和静态网页。

## 在项目中使用

### 为现有控件应用连续圆角

将 [基础样式](templates/base.css)和[浏览器脚本](src/continuous-ui.global.js)放入项目。下面的示例沿用仓库目录，保存在根目录的 HTML 文件里即可运行。

```html
<link rel="stylesheet" href="./templates/base.css">
<button type="button" data-continuous="16"
        style="background:var(--accent);color:var(--accent-ink);padding:12px 24px">
  保存更改
</button>
<script src="./src/continuous-ui.global.js"></script>
<script>
  const ui = ContinuityUI.bindContinuousUI(document, { alpha: 27, capsuleAlpha: 20 })
</script>
```

`data-continuous="16"` 指定 16 px 的起弯距离。[界面适配器](docs/api.md#continuous-ui)会识别 `role="tab"`、`.ds-btn`、`.ds-card` 等控件，随尺寸变化更新裁切、描边和焦点环。应用负责选中状态和键盘操作。卸载时调用 `ui.destroy()`。

### 生成 SVG 路径

[Continuous Corners](src/smooth-corner.js) 是独立的几何模块，无运行时依赖。以下 ES 模块从仓库根目录导入，返回值可直接用作 SVG 的 `<path d="…">`。

```js
import { buildSmoothRectPath, buildExactOffsetRectPath } from './src/smooth-corner.js'

const outer = buildSmoothRectPath(316, 198, { d: 54, alpha: 27 })
const inner = buildExactOffsetRectPath(316, 198, 16, 54)
```

`d` 从矩形顶点沿边量到起弯点。本例的起弯距离为 54 px，圆弧半径约为 36.37 px。内框使用局部坐标，平移 `(16, 16)` 后，两条上边都在 `x = 262` 处起弯。动态内缩前请用 [`getSmoothInsetLimit`](docs/api.md#insets) 检查可用范围。

## 曲线与拟合

同样的圆角半径可以对应不同的转角。Continuous Corners 用曲率随弧长的变化描述直边如何接入圆弧，再用三次 Bézier 曲线拟合。默认方案在圆弧两侧各用四段三次曲线，接点处匹配位置、切向和曲率（G²）。

**为什么还要检查段内的曲率？** 在 [20° 接入角的对照试验](docs/join-analysis.md)中，两种拟合都满足 G²，但等弧长分段的曲率在 6.826 px 处达到局部峰值，到 6.948 px 的接点时回落了 **2.18%**。优化拟合将接点移至 5.975 px，重新求解控制柄，四段缓入曲线的曲率全程单调不减。

[![相同段数下的两种拟合，右图放大了第一处接点附近的曲率回落。](docs/continuous-corners.svg)](docs/join-analysis.md)

在[画布](https://acrlw.github.io/continuity-design-system/specimen.html#sec-corner)中选择「常用组合 → 20° 首接点」，切换「优化拟合」即可复现。也可以运行 `node scripts/measure-join.mjs 20 54`。默认的 27° 保留原始控制点，两种设置得到相同的路径。

[几何规范](rules/shape-and-corners.md) · [超椭圆与分段](docs/api.md#laws-and-fitting) · [胶囊端帽](docs/api.md#capsules) · [等距内缩](docs/api.md#insets) · [误差测试](tests/corner-fit.mjs)

## 设计规范与样板

「城市树荫调查」用同一组示例数据展示四种版式。可以直接查看[交互页面](https://acrlw.github.io/continuity-design-system/examples/interface.html)、[网页与印刷文章](https://acrlw.github.io/continuity-design-system/examples/article.html)、[图文海报](https://acrlw.github.io/continuity-design-system/examples/post.svg)和 [15 秒视频分镜](https://acrlw.github.io/continuity-design-system/examples/storyboard.html)。

| 资料 | 内容 |
| --- | --- |
| 视觉语言 | [八套主题](tokens/themes) · [排版](rules/typography.md) · [图标](rules/iconography.md) · [图表与公式](rules/dataviz-math.md) |
| 交互规范 | [控件与工作台](rules/components.md) · [键盘与焦点](rules/accessibility-and-focus.md) · [动效](rules/motion-and-layers.md) · [错误恢复](rules/microcopy-and-recovery.md) |
| 出版与内容 | [A4 预览](https://acrlw.github.io/continuity-design-system/specimen.html#sec-pdf) · [印刷规范](rules/pdf-print.md) · [跨媒介编排](rules/cross-media.md) · [模板](templates) |
| 工程与 Agent | [默认规格](spec.json) · [设计令牌](tokens/design-tokens.dtcg.json) · [类型声明](src/smooth-corner.d.ts) · [Agent 使用说明](SKILL.md) |

## 开发与验证

使用 Node.js 22.12 或更高版本运行 `npm test`。如需以更小的步长检查接入角与超椭圆指数，运行 `npm run test:dense`。浏览器测试、手册构建和贡献流程见[贡献指南](CONTRIBUTING.md)。

## 许可

本项目的代码、文档和 Continuity Reader 采用 [MIT + NO CLAUDE 许可（MITNC-1.0）](LICENSE)。第 2 条将 Anthropic 及相关主体排除在授权范围之外。独立用户选用工具的条件见第 2(c) 条。

再分发本项目或其实质性部分时，请随附完整许可并保留第 2 条的限制。第三方依赖和素材各自沿用原许可。
