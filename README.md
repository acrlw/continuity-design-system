# Continuity Design System

**[在线体验](https://acrlw.github.io/continuity-design-system/specimen.html)**　·　[全局切换圆角](https://acrlw.github.io/continuity-design-system/specimen.html?settings=corners#sec-ui)　·　[设计手册 PDF](https://acrlw.github.io/continuity-design-system/docs/handbook.pdf)　·　[长文示例](https://acrlw.github.io/continuity-design-system/templates/reader/preview/window.html)　·　[AI Agent](#让-ai-agent-使用设计规范)　·　[API](docs/api.md)　·　[English](README.en.md)

Continuity 是一套以**曲率连续圆角**为基础的设计系统。设计师可以在真实控件上比较轮廓、配色和排版，导出 SVG 和设计变量。开发者可以用同一套 JavaScript 算法绘制按钮、标签页、卡片和胶囊。

以标签栏为例，外框决定转角的形状。选中底色和键盘焦点环沿轮廓向内偏移。切换标签或改变控件宽度时，三层轮廓仍然相互贴合。

[![交互样本第 01 节。80 × 64 px 胶囊的实际接入角为 14.81792°，两段七次 Bézier 与曲率梳、曲率图按分段同色显示。](docs/specimen.png)](https://acrlw.github.io/continuity-design-system/specimen.html?capsule=80x64#sec-corner)

## 试用交互样本

[完整样本](https://acrlw.github.io/continuity-design-system/specimen.html)包含 19 节，在浏览器中即可使用。[下载源码](https://github.com/acrlw/continuity-design-system/archive/refs/heads/main.zip)后，直接打开 `specimen.html` 也可以离线操作。

| 用途 | 操作 |
| --- | --- |
| [调整圆角](https://acrlw.github.io/continuity-design-system/specimen.html#sec-corner) | 第 01 节可查看单角、1024 × 1024 px 方形和胶囊。默认方形参照 iOS 图标模板，起弯距离 373 px，接入角 27°。点击滑杆右侧数值输入小数，回车或移开焦点确认，Esc 取消。确认后仍可撤销。「重置」只恢复本节预览。 |
| [只看轮廓](https://acrlw.github.io/continuity-design-system/specimen.html#sec-corner) | 首次打开时显示完整轮廓，指针经过时不取点。用第 01 节标题旁的「曲率分析」查看接点、内框与曲率梳。切回「轮廓预览」可隐藏辅助图层，保留几何参数和分析设置。 |
| [切换拟合方式](https://acrlw.github.io/continuity-design-system/specimen.html?compare=fits#sec-corner) | 选「高阶拟合」可在误差表里切换段数与次数。选「SVG」可直接预览下载路径并调整贝塞尔段数。打开「内框」后，在「内缩」下方选择内框画法。 |
| [导出图标与轮廓](https://acrlw.github.io/continuity-design-system/specimen.html#sec-export) | [跟随指引导出图标](https://acrlw.github.io/continuity-design-system/specimen.html#task-icon)。第 02 节的方形 SVG 默认使用白底与项目标志。可切换到网格模板或单路径纯色轮廓。第 01 节的复制和下载也沿用所选 SVG 样式。胶囊、CSS、Tailwind 和 React 只输出轮廓，React 会随宽高重算。 |
| [比较控件上的圆角](https://acrlw.github.io/continuity-design-system/specimen.html?settings=corners#sec-ui) | 在「圆角曲线」中切换指数缓和、超椭圆和传统圆弧，观察标签、焦点环和按钮的变化。矩形与胶囊可分别调整接入角。 |

全局菜单内置 12 种曲线方案和两种圆弧对照。普通圆弧与直边相切，接点处曲率会从零跳到 `1/R`。默认采用 G³ 三次多项式。曲率从零增至圆弧曲率，在两端对弧长的导数均为零。[双语几何演示](https://acrlw.github.io/continuity-design-system/playground.html)单独提供其中 9 项。

将[示例](examples/blend.mjs)复制到 `src/algorithms/blend.mjs`，运行 `npm run fit -- blend --write`，即可在样本第 01 节比较 4C、8C、16C。修改函数后重复同一条命令。见[重新拟合](docs/fitting.md#重新拟合)与[参数定义](docs/api.md#custom-profiles)。

## 让 AI Agent 使用设计规范

克隆仓库或[下载并解压 ZIP](https://github.com/acrlw/continuity-design-system/archive/refs/heads/main.zip)，把完整目录放在 Agent 可读取的工作区。让 Agent 从 [SKILL.md](SKILL.md) 开始，按任务读取所需的规范、模板和代码。如果所用工具支持 Skill，把含有 `SKILL.md` 的整个目录作为 `continuity-design-system` 加载。在 Codex 中可以用 `$continuity-design-system` 调用。

> 请阅读 Continuity 仓库根目录的 `SKILL.md`，按 `ui` 规范实现一个包含「账户」和「通知」两个标签页的设置面板。用 Continuous Corners 绘制外框、选中底色和焦点环。交付可运行的页面，验证方向键切换和 320 px 宽度下的布局。

在仓库根目录运行 `node scripts/brief.mjs ui` 可生成一份 JSON，列出设计参数、相关规范、示例文件和验收项。其他用途可将 `ui` 换成 `ux`、`print`、`blog`、`graphic` 或 `video`。脚本无需安装依赖。没有 Node.js 时，Agent 可直接读取 [spec.json](spec.json) 的 `defaults` 和 `media`。

评审现有项目时，在第 15 节选择 UI 或 UX 交互，勾选「走查已有界面」并复制指令。也可以直接从[界面走查](rules/interface-review.md)中选一个任务，在相同内容和宽度下复现问题。两份简报都列出[工具栏](https://acrlw.github.io/continuity-design-system/specimen.html#demo-format)的命中范围与提示时序，项目可按设备和输入方式调整。

[第 15 节](https://acrlw.github.io/continuity-design-system/specimen.html#sec-pdf)提供各媒介的任务示例和全局设置快照。要复用第 03 节的配色和「外观设置」中的参数，下载 JSON 或 DTCG，随任务附上文件。用 `node scripts/brief.mjs ui --settings ./tokens.json` 读取快照，将路径替换为实际文件路径。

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

按图形会不会随内容变化来选入口。固定图标可参考[构建时示例](examples/static-icon.mjs)，执行 `node examples/static-icon.mjs > icon.svg`，网页直接引用生成的 SVG。只用默认 `poly-g3` 的项目可从 `continuity-design-system/lite` 导入路径函数，或从 `continuity-design-system/lite/ui` 导入控件适配器。要让用户切换曲线、加载自定义拟合或检查曲率，沿用完整入口。详见[入口选择](docs/api.md#choosing-an-entry)。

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
  const ui = ContinuityUI.bindContinuousUI(document)
</script>
```

`data-continuous="16"` 指定 16 px 的起弯距离。[界面适配器](docs/api.md#continuous-ui)会识别 `role="tab"`、`.ds-btn`、`.ds-card` 等控件，随尺寸变化更新裁切、描边和焦点环。应用负责选中状态和键盘操作。卸载时调用 `ui.destroy()`。

如果按钮需要贴合外层矩形，可在它上面写 [`data-continuous="inset"`](docs/api.md#following-a-container)。页眉或操作行可以只负责排版。相邻两边到最近受管外框的留白相等时，按钮随容器尺寸和换行位置重新计算等距曲线。

### 高阶圆角与批量绘制

在[第 07 节的描边对比](https://acrlw.github.io/continuity-design-system/specimen.html#surface-proof)切换曲率函数、拟合次数和像素偏移。`bindContinuousUI(document)` 默认使用 `poly-g3`、27°，每侧两段七次 Bézier。矩形单角保留 36° 圆弧，胶囊端部保留 126°。开关上限为 12°。短胶囊按尺寸反求角度，[80 × 64 px 的实例](https://acrlw.github.io/continuity-design-system/specimen.html?capsule=80x64#sec-corner)采用 14.81792°，保留两段七次和 G³ 接点。密集图形可用 [`createCornerLayer`](docs/api.md#decorative-batches) 共享画布。参见[重新拟合与描边检查](docs/rendering.md)。

在[拟合对比](https://acrlw.github.io/continuity-design-system/specimen.html?compare=fits#sec-corner)选择每侧一至三段、每段四至七次。放大[多行工具栏的左下角](https://acrlw.github.io/continuity-design-system/specimen.html?profile=poly-g3@27&pieces=3&degree=4#proof-inspection)，核对直边、缓和段与圆弧的描边覆盖面积。打开“核对全站轮廓”，可以查看因尺寸调整接入角的控件数量，以及使用其他轮廓的控件示例。

### 生成 SVG 路径

[Continuous Corners](src/smooth-corner.js) 是公开入口。按功能拆分的[源码](src/geometry/unit.js)与[拟合数据](docs/fitting.md)分别维护。如果只复制一个文件，用[单文件版](standalone/smooth-corner.js)。两者均无第三方运行时依赖。以下 ES 模块从仓库根目录导入，返回值可直接用作 SVG 的 `<path d="…">`。

```js
import { buildSmoothRectPath, buildExactOffsetRectPath } from './src/smooth-corner.js'

const outer = buildSmoothRectPath(316, 198, { d: 54, alpha: 27 })
const inner = buildExactOffsetRectPath(316, 198, 16, 54)
```

`d` 从矩形顶点沿边量到起弯点。本例的起弯距离为 54 px，圆弧半径约为 36.20 px。内框使用局部坐标，平移 `(16, 16)` 后，两条上边都在 `x = 262` 处起弯。动态内缩前请用 [`getSmoothInsetLimit`](docs/api.md#insets) 检查可用范围。

## 曲线与拟合

界面绘制和 SVG 导出共享曲率随弧长变化的目标函数，分别拟合。界面默认用每侧两段七次曲线，接点同时匹配位置、切向、曲率及曲率对弧长的导数（G³）。SVG 保留中间圆弧，每侧默认用 4 段三次曲线（G²），也可在第 01、02 节选择 8C 或 16C。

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
