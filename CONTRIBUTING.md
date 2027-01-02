# 参与开发

[公开入口](src/smooth-corner.js)只列出导出项。[曲率函数](src/geometry/laws.js)、[拟合表](docs/fitting.md)、[单位轮廓](src/geometry/unit.js)与[控件绘制](src/surfaces/mask.js)分别维护。直边过渡、圆弧、胶囊、法向偏移与采样只依赖数值参数。[界面适配器](src/continuous-ui.js)负责测量、裁切、描边与焦点。页面负责交互状态和键盘行为。

## 本地检查

使用 Node.js 22.12 或更高版本，在仓库根目录执行命令。先运行 `npm ci` 安装编译器和测试依赖。

| 改动范围 | 同步与验证 |
| --- | --- |
| 新增或修改曲率函数 | 在 `src/algorithms/` 下添加[定义文件](examples/blend.mjs)，按[重新拟合](docs/fitting.md#重新拟合)运行 `npm run fit -- <id> --write` 和 `npm run fit -- --check`，再执行几何、类型与界面测试 |
| 重算拟合表 | 修改 [求解器](scripts/fit/solve.mjs)后用 `--out` 比较新旧误差。保留原始定义，用命令再生 JSON。运行 `npm run test:fit` 检查从注册到重建的过程 |
| 曲线构造、内缩、路径输出 | 在 `src/geometry/` 修改算法，运行 `npm run build:ui`、`npm run art`、`npm test` 和 `npm run test:dense` |
| 公共 API | 同步 [类型声明](src/smooth-corner.d.ts)、[界面类型](src/continuous-ui.d.ts)和 [API 参考](docs/api.md)，运行 `npm run test:types` 与 `npm test` |
| 组件、裁切、描边或交互 | 改动适配器源码后运行 `npm run build:ui`，再执行浏览器测试 |
| 阅读与公式模板 | 运行 `python3 -B tests/reader.py` 检查文章构建。`npm run test:adapter` 会在浏览器中核对 MathML 与原始 TeX |
| 主题、默认参数、媒介规范 | 重新采集 [spec.json](spec.json)，检查第 15 节导出的设置，按需重新生成图版与手册 |

[示例数据](examples/specimen-data/defaults.json)按用途分文件存放。只把静态值写进 JSON，交互状态从默认值复制。主题、示例图标、表格数据与预设供样本页使用，几何模块不会加载它们。

| 要修改的内容 | 唯一来源 |
| --- | --- |
| 全站和画布共用的曲线参数 | [defaults.json](examples/specimen-data/defaults.json) 的 `SHARED_CORNER_DEFAULTS` |
| 画布尺寸、曲线名称与预设 | [corners.json](examples/specimen-data/corners.json) |
| 工作台默认停靠位置与重置 | [workbench.json](examples/specimen-data/workbench.json) |
| 单位轮廓的数值参数与列含义 | [拟合表](src/geometry/data/README.md) |
| 选中底色的运动与取消条件 | [motion.js](templates/motion.js) |

`npm run build:ui` 生成[单文件几何模块](standalone/smooth-corner.js)、[离线脚本](src/continuous-ui.global.js)、曲线注册表及类型声明中的 `generated profiles` 区域。[交互样本](specimen.html)中的 `generated geometry`、`generated specimen data` 和 `generated selection motion` 也由构建器维护。改动对应的源文件即可。新增模块使用相对路径、具名导入和具名函数或常量导出，拟合表用 JSON 默认导入。单文件构建会检查依赖关系、导出和重名。请连同源码一起提交生成物。`npm test` 会核对离线脚本、图稿及测量数据，检查导出名称和文档链接，并运行[几何回归测试](tests/corner-fit.mjs)。

### 几何验证

改动接点附近的拟合时，分别检查**接点连续性**和**段内单调性**。相邻两段可以在接点处具有相同的切向和曲率，同时在接点前出现局部峰值。

```sh
node scripts/measure-join.mjs 20 54
npm run test:dense
```

[接点测量脚本](scripts/measure-join.mjs)比较接入角 20°、起弯距离 54 px 的两组指数缓和拟合。两组都在圆弧两侧各用四段三次 Bézier 曲线。`curvatureGap` 是首个接点两侧的曲率差，单位为 px⁻¹。`dropPercent` 是第一段采样峰值到段末的相对降幅。拟合后接点可以移动，比较时使用各自的弧长坐标。

`nondecreasing` 由[曲率导数检查](scripts/lib/curvature.mjs)给出。检查逐段计算导数分子的 Bernstein 系数。系数有正有负时，细分该段继续检查，避免漏掉相邻采样点之间的短暂回落。

加密测试以 0.01° 为步长检查七种缓和曲线的指定分段组合。超椭圆部分在 `n = 2.005…8` 上每隔 0.001 取值，检查实际控制点、接续条件和采样径向误差。法向间距由另一组测试验证。测试在外框采样点作法线，求它与内框的交点，再将两点距离与指定的内缩量比较。报告误差时，请列出度量方向、单位、取样范围和实际段数，尤其是接近圆时可能自动增加段数的超椭圆。

### 浏览器验证

`npm run test:ui` 默认使用本机 Chrome。使用 Playwright 提供的 Chromium 时，先执行 `npx playwright install chromium`，再执行 `CHANNEL=chromium npm run test:ui`。下列命令使用 WebKit。

```sh
npx playwright install webkit
WEBKIT=1 npm run test:ui
```

Firefox 可单独检查控件挂载、嵌套和短提示。安装 `npx playwright install firefox` 后运行 `FIREFOX=1 npm run test:adapter` 和 `FIREFOX=1 node tests/toast.cjs`。

- [圆角导出测试](tests/corner-export.cjs)核对 1024 px 图标、精确输入、短胶囊、预览、复制和下载内容。
- [任务测试](tests/tasks.cjs)用键盘完成图标导出和表单纠错。[短提示测试](tests/toast.cjs)检查各曲线的法向内缩、同尺寸消息替换、放大文字、横屏滚动和撤销后的焦点。
- [移动端测试](tests/mobile-canvas.cjs)检查触屏高亮、图标工具栏、画布边界、横竖屏切换和退出时的焦点。Chrome 还会模拟双指缩放与单指平移。
- [样本测试](tests/specimen-ui.cjs)覆盖全局设置、局部预览和浮层交互。[组件测试](tests/continuous-ui.cjs)覆盖标签切换、焦点线、减弱动效、动态插入和卸载。
- [工具栏测试](tests/toolbar.cjs)沿按钮公共边检查热区、切换时序与键盘操作。[界面走查测试](tests/interface-review.cjs)核对列对齐、字号、控件尺寸、浮层和焦点返回，也检查离屏内容在窗口收窄后是否撑开页面。验证方法见[界面走查](rules/interface-review.md)。
- `npm run test:ui` 包含[描边测试](tests/outline-width.cjs)，在 0.75×、1×、1.1×、1.25×、1.5×、1.75×、2× 和 3× 下测量配色卡与大面板的像素覆盖率，在分数倍率下另检查胶囊端帽与控件直边。复现渲染差异时，请注明浏览器版本、设备像素比及像素抗锯齿开关状态。

### 拖动性能

```sh
WEBKIT=1 FULL_RECT=1 ONLY_16C=1 npm run test:drag
WEBKIT=1 FULL_RECT=1 ONLY_16C=1 SQUIRCLE=1 npm run test:drag
```

[拖动测试](tests/angle-drag.cjs)使用 1512 × 982 的视口和 2× 像素倍率。第一条命令依次拖动矩形和胶囊的接入角滑杆，第二条拖动超椭圆指数滑杆。两者均核对拖动中的 SVG 控制点，并对比松手后的重绘结果。

默认约每 17 ms 发送一次移动事件。统计排除按住滑杆静止的时间。`BURST=1` 会尽快发送事件，浏览器可能合并输入。请在同一设备、浏览器和输入模式下报告帧间隔的中位数、P95、最长值及超过 25 ms 的帧数。测试对几何一致性设断言，帧间隔只作记录。

## 生成文档

```sh
npm run capture
npm run art
npm run handbook
python3 scripts/prepare-pdf.py
```

- [参数采集](scripts/capture-design.cjs)读取样本第 15 节的实际默认值及各主题颜色，合并 [基础参数](tokens/primitives.json)、[动效和可访问性参数](tokens/motion-and-layers.json)与[媒介规范](rules/media.json)。
- [图版脚本](scripts/art.mjs)调用几何模块与[接点测量函数](scripts/lib/join-study.mjs)，生成 [README 与手册共用的曲率图](docs/continuous-corners.svg)。修改拟合后请比较测量值，再核对刻度、标注和曲线的位置。
- [手册源稿](scripts/build-handbook.mjs)生成 HTML 和 PDF。请在源稿中修改正文与布局，避免下次构建覆盖手工改动。
- [PDF 检查](scripts/prepare-pdf.py)需要 Python 3 与 pypdf 6.x。它替换浏览器写入的文档信息，检查 20 张 A4 页面的尺寸和文本，并核对 19 个内部目标。生成环境需要中文字体。提交前逐页检查缺字、图注、分页和目录跳转。

## 在线样本

GitHub Pages 从 `main` 分支根目录发布静态文件。保留 `.nojekyll`，以便原样提供模板和样本。站点根入口 [index.html](index.html) 将查询参数和片段传给 [完整样本](specimen.html)。[双语几何演示](playground.html) 使用 ES 模块。

在仓库根目录运行 `python3 -m http.server 8000 --bind 127.0.0.1`，打开[全局圆角对照](http://127.0.0.1:8000/?settings=corners#sec-ui)检查第 07 节的标签与按钮，再打开[双语演示](http://127.0.0.1:8000/playground.html)检查语言切换和导出。移动文件或更改章节 ID 时，运行 `npm test` 核对中英文 README 的线上链接。

发布工具可用 `node tests/project.mjs --stdin < draft.html` 在写入仓库前检查候选页面。检查覆盖内联几何、目录顺序、相对链接与定位锚点。它不会执行页面脚本。实际渲染和交互由浏览器测试验证。

## 提交前

在干净的工作目录复现问题。几何改动请附最小参数集、改动前后的测量值及对应测试。界面改动请附复现步骤，必要时提供同一尺寸下的局部截图。移除私人路径、邮箱、令牌、个人设置和未经授权的素材。

仓库采用 [MIT + NO CLAUDE 许可（MITNC-1.0）](LICENSE)。提交前请确认有权按此许可提供所贡献的内容。第三方代码和素材保留原有署名与许可。

[GitHub Actions 配置](docs/ci.yml)包含常规回归、密集采样、高阶拟合和浏览器检查。仓库启用时将配置移到 `.github/workflows/ci.yml`，随后每次推送与合并请求都会触发检查。高阶环境使用 Python 3.11 和 [固定版本的数值依赖](scripts/high-order/requirements.txt)。

运行 `npm run examples:sync` 通过公开采样接口更新中英文 README 和 API 的示例数值。`npm test` 会检查数值是否仍然一致。`npm run capture -- --check` 在浏览器中核对样本与 `spec.json`，`python3 -B templates/reader/design_tokens.py --check` 核对 Reader 的内嵌资源。

## 版本与交付

1. 变更先写入[更新记录](CHANGELOG.md)的「待发布」。标明新入口、用户可见改动、兼容边界和迁移办法。快照的 `snapshotVersion` 只在文件结构变化时调整。
2. 计划发布时以 `package.json` 为版本来源。用 `npm version <版本号> --no-git-tag-version` 同步锁文件，更新 `tokens/smooth-corners.json` 的 `meta.version`，再运行 `npm run build:ui` 和 `npm run capture`。将更新记录归到对应版本。
3. 在干净副本中执行上面的检查和 `npm run test:bundles`。后者用同样的导出、目标浏览器和压缩参数比较完整与轻量入口。用 `npm pack --dry-run` 检查文件范围，再从实际 tarball 导入各入口，运行静态 SVG 示例。对比网页在键盘、窄屏和高倍率下的效果。
4. 版本、标签和分发渠道由维护者确认。工作流只做检查，不发布包。
