---
name: continuity-design-system
description: 使用 Continuity Design System 设计、实现或走查 UI 与 UX，检查图文和图标的视觉对齐、按钮热区、连续圆角与法向内缩。适用于用 Continuous Corners 生成或检验 SVG，按本系统的主题与排版制作出版物、视频和图文，或用 Continuity Reader 创建博客、教程和长文站点。Use when asked to apply this design system, its geometry module, or a supplied specimen snapshot.
---

# Continuity Design System

## 任务与参考文件

- 生成几何时先查 [API](docs/api.md) 和 [连续圆角与等距内缩](rules/shape-and-corners.md)。单文件项目复制 [standalone/smooth-corner.js](standalone/smooth-corner.js) 即可，几何函数无运行时依赖。可对照 [精简演示](playground.html) 和 [第 01 节](specimen.html#sec-corner)。
- 生成界面时，所有原本需要圆角的表面默认使用连续曲线。标签栏、标签、按钮、卡片、菜单、输入框、开关和滑轨都要覆盖。悬停、选中底色、切换动画、焦点线和遮罩沿用相应轮廓。保留正圆图元和直角。完整的 19 节 [交互样本](specimen.html) 可在本地直接打开。
- 设计、实现或评审 UI 和 UX 时，先按[界面走查](rules/interface-review.md)选场景。沿用项目的曲线与交互习惯。优先组合已有控件，新增形态时给出可验证的样例。
- 制作其他媒介时按下表选用相应模板。优先读 [手册](docs/handbook.html) 的相关章节。

先确定读者要看懂什么或完成哪一步。保留用户内容、语言、比例、品牌限制和交付格式。产出所请求的成品或可运行实现。只在用户要求时单独提交设计说明。所有路径以本文件所在目录为基准。

## 界面验收

制作和评审界面时，运行 `node scripts/brief.mjs ui` 或 `node scripts/brief.mjs ux`。先看 `checks`，再从 `review.checks` 选适用项复测。无 Node 时直接读[规则清单](rules/interface-checks.json)。

- **并排图文**　同级文字共用字号与行高。比较按钮、图标和首行标题的可见中心。换行、换字体或放大后再看一次。章节号与大标题可共用基线。
- **图标按钮**　按[图标规范](rules/iconography.md)在实际尺寸下看整排。先看单枚主干，再看组内间距，最后让上下参考线贯穿各组。计入描边、线帽和笔画分布。图标框居中仍可能显得偏低。微调内部路径，保留热区、名称和焦点位置。
- **状态切换**　在图文切为纯图标或发生换行的临界宽度两侧，复查选中、按下、禁用和键盘焦点。看贴边控件与多行提示的等距内缩，验证触屏能完成操作、取消和重试。

记录适用的规则 ID、控件、视口、状态、证据和复测方法。对照修改前后时，保持内容、视口和缩放一致。只有截图时把交互标为待验证，区分可复现问题与风格取舍。

## 参数来源

1. 用户明确要求优先。若附带第 15 节的设置快照，沿用其中的主题、颜色、排版、密度、动效、形状与按钮设置。用 `node scripts/brief.mjs ui --settings my.json` 读取第 15 节导出的 JSON 或 DTCG。文件路径相对命令执行目录。无需安装依赖。
2. 未提供快照时，读 [spec.json](spec.json) 的 `defaults`、`media[用途]` 和相关 `themes[id]`。例如 `node scripts/brief.mjs print --theme swiss-editorial`。默认用瓷白清透、纯平明度、Fira Sans 与本机中文回退。单换主题不改字体和架构。用户指定其他介质时可从下表选最接近的一项。
3. 无 Node 时直接读 JSON。普通设置逐项读取 `$value`。DTCG 的 `$extensions["design.continuity"]` 保存该组内的自定义字段，根组含 meta。颜色保留 alpha，尺寸保留单位。`tokens/design-settings.json` 与 `tokens/design-tokens.dtcg.json` 是基础库，字段与快照不同。需要按当前版本核实时看 [样本第 15 节](specimen.html#sec-pdf)。

自定义曲线的快照含 `shape.cornerLaw` 和 `shape.params`。对照同一版本 `spec.json` 的 `customCurves`，将标识与参数一起传入几何模块，或直接用 `brief.mjs` 输出的 `geometry.rect` 和 `geometry.capsule`。缺少对应曲线时先取得匹配的版本。开发新曲率函数时，在项目的 `src/algorithms/` 中按[单文件示例](examples/blend.mjs)和[接口说明](docs/api.md#custom-profiles)定义曲线。改动后运行 `npm run fit -- <id> --write` 与 `npm run fit -- --check`，详见[重新拟合](docs/fitting.md#重新拟合)。

## 媒介与模板

| 用途键 | 先看 | 可直接改的起点 |
| --- | --- | --- |
| print | [纸张与版心](rules/pdf-print.md)、[字体](rules/typography.md) | [可打印文章](examples/article.html)、[Typst](templates/doc-a4.typ)、[XeLaTeX](templates/doc-a4.tex) |
| ui | [组件](rules/components.md)、[连续圆角](rules/shape-and-corners.md)、[图标](rules/iconography.md) | [温度比较器](examples/interface.html)、[底层样式](templates/base.css) |
| ux | [焦点](rules/accessibility-and-focus.md)、[错误恢复](rules/microcopy-and-recovery.md)、[动效](rules/motion-and-layers.md)、[图标按钮](rules/iconography.md) | [交互示例](examples/interface.html)、[选中动效](templates/motion.js) |
| blog | [编校与排版](templates/reader/SPEC.md)、[字体与公式](rules/typography.md) | [Continuity Reader](templates/reader/README.md) · [单页示例](examples/article.html) |
| video | [跨媒介编排](rules/cross-media.md)、[动效](rules/motion-and-layers.md) | [三镜分镜与字幕](examples/storyboard.html) |
| graphic | [跨媒介编排](rules/cross-media.md)、[图表](rules/dataviz-math.md) | [可编辑图文](examples/post.svg) |

### 博客与系列文章

1. 先阅读 [Reader 使用说明](templates/reader/README.md) 和 [示例文章](templates/reader/examples/01-window.html)。将 `READER` 指向本技能的 `templates/reader` 目录，在用户的项目中执行 `python3 -B "$READER/site.py" init content`。已有站点保留其内容、地址和存储标识，跳过初始化。
2. 新站先填写 `content/site.json`，替换两篇示例。正文独立成篇，定义、推理和结论写在主栏。补充说明随段落放入带 `data-title` 的 `aside`，默认使用宽边注释。编号和双向链接由构建器生成。站点差异放在 `content/site.css`。
3. 执行 `python3 -B "$READER/site.py" build content public`。检查目录、前后篇、上标往返、窄屏折叠、夜间配色和键盘操作。交付可直接打开的 `public/index.html` 与可编辑的内容。只处理获准使用的素材，核对隐私、署名、来源和媒体元数据。发布前确认用户授权的范围。

从同一版本的技能目录读取规范、模板和几何模块。将需要的模板和依赖复制到目标项目，按项目结构调整引用。分发本系统的代码、模板或其实质性部分时，随附 [MITNC-1.0 许可](LICENSE)，保留第三方素材的许可和署名。把用户材料、设置快照和生成结果保存在项目中，保持技能安装目录只读。已有项目沿用其框架和控件语义。全局 CSS 按作用域接入。案例数据为虚构，换成用户素材，缺失信息明确标注，保留单位、来源、时间和不确定性。沿用现有授权范围。

## 几何与输出校核

固定图形可在构建时[生成 SVG](examples/static-icon.mjs)。仅使用 `poly-g3` 的响应式控件可用[轻量入口](docs/api.md#choosing-an-entry)。切换曲线、使用自定义拟合或分析曲率时用完整版。对齐外角的控件可跨过纯布局层，写 [`data-continuous="inset"`](docs/api.md#following-a-container)。复核浮层四角的悬停、按下和焦点。换行后重测两侧间距，内缩超限时保留独立轮廓。返回路径清楚时用箭头。重复操作可用统一图标，保留可访问名称和完整热区。重置要写明范围，多项恢复先确认或可撤销。独立关闭键留白充足时可在方形热区内画正圆，检查热区四角和单一焦点线。

- 先用对齐和留白分组。一个区域优先呈现一个读数、问题或操作。中性背景为主，强调色留给操作和关键信息。颜色用语义角色，标签、点形和线型提供第二条线索。
- 屏幕正文可从 15 px / 1.66 起，约 28–38 个汉字一行。读数用等宽数字，正文与代码分开。通用 A4 版心 170 mm，正文 10 pt / 15 pt。按目标媒介重排。
- 同页切换内容时使用 `.ds-toolbar[role="tablist"]`。单行用胶囊外框，换行后外框改为连续圆角矩形。选项、悬停和滑动底色始终用胶囊。等高文字选项由内向外偏移 4 px 构造相邻外角。同行横移，同列竖移。参考[窄屏示例](specimen.html#demo-toolbar)，收放侧栏验证实际容器宽度、选中项和焦点。
- 界面默认采用 `poly-g3` 三次多项式、27° 接入角，每侧两段七次 Bézier，接点满足 G³。开关上限为 12°。短胶囊用 `resolveHighOrderCapsule` 按尺寸调整角度。`poly-g3` 在表外角度直接从积分原式构造高阶曲线。`pieces` 选每侧一至三段，`degree` 选四至七次。两段六次、两段七次的胶囊接入角上限为 88°，其他高阶方案为 45°。SVG 由同一目标独立拟合，每侧默认 4C，可选 8C、16C，保留中间圆弧。以 `shape.displayDegree` 判断界面次数，`shape.fitSegments` 表示 SVG 段数。
- 网页引入 `templates/base.css` 并挂载 [bindContinuousUI](docs/api.md#continuous-ui)。系统控件、`.ds-btn`、`.ds-card` 和 `role="tab"` 会自动接入，其余圆角表面标记 `data-continuous="12"` 或 `"capsule"`；报告与数据页可直接复用 `.ds-table`、`details.ds-fold`、`.ds-legend`、`.ds-with-sidenotes` 及 `.ds-toolbar-adaptive`。交互图例用 [chart-theme.js](templates/chart-theme.js) 的 `renderLegendSwatchSvg()` 对齐线型和标记；轻量公式可用 `templates/latex-math.js`，含 `cases`/`aligned`/矩阵的复杂公式改用离线 KaTeX/MathJax。文本输入框用外层包裹。检查动态插入、折行、折叠展开、尺寸改变、键盘和触屏状态。仅用 CSS 的 `border-radius` 只能得到普通圆弧。精确圆角用 [几何模块](src/smooth-corner.js)，显式传实际尺寸和起弯距离 d。默认 27°、arc、每侧 4 段。超椭圆显式传 `n`。嵌套等距按法线计算，先用 `getSmoothInsetLimit` 检查内缩上限。矩形内框传外框尺寸，胶囊内框传内框尺寸。裁切与焦点线共用轮廓。
- 圆角按三类指标分别检查。接点处比较位置、切向和曲率。缓入段检查曲率是否局部回落。嵌套表面沿外框法线测间距。可用 `node scripts/measure-join.mjs 20 54` 复算[首个接点的对照试验](docs/join-analysis.md)。这组测量限定为指数缓和（`exp-default`）与每侧四段三次曲线。
- 分清解析目标、屏幕拟合和导出路径。默认 `poly-g3` 的解析目标为 G³，指数缓和的解析目标可达 G∞。默认屏幕接点按 G³ 匹配，默认 SVG 每侧四段三次曲线按 G² 约束。圆弧对照与直线只达 G¹。超椭圆 n = 2 是圆弧，n 接近 2 时 2C 可能升段。报告实际 SVG 的分段与误差，并注明单位和采样范围。
- 交互要能从失败恢复，键盘与触屏可操作，关闭弹层归还焦点。减弱动态时直接到达结果。视频按旁白与读速定时，字幕单独校时。
- 完成后按 `media[用途].checks` 实测。按需交付可编辑源文件与输出，简述关键选择、实测范围及未能验证的部分。请求成片时明确区分视频文件、分镜和字幕。
