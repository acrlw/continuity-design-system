# 组件与工作台

先决定哪一块内容需要持续可见。画布旁放形状、图层与参数，实验表的列下放差值，输入框旁放修正操作。若每次切换选项都要滚走再回来看结果，先调整布局。

## 1. 标题与状态

[版面对照](../specimen.html#sec-arch)中的标题只写「纯平明度」，状态只写「默认」。来源、说明与适用场合另起一段。相邻卡片的标题、内容起点和操作区尽量对齐。

- 短状态保持一行。横向空间不足时，把整个标记移到下一行，容器随文字增高。独立按钮、图例和折叠标题可随长名称增高。连续的英文标识超出容器时允许在词内断行。
- 数字和单位尽量相邻。预留选中标记的位置，切换状态时保持列宽。
- 桌面、窄屏和放大文字时都要检查首行与末行。截断的名称应能用点击或键盘展开。

```html
<div class="ds-label-row">
  <strong>纯平明度</strong>
  <span class="ds-badge" data-tone="accent">默认</span>
</div>
```

## 2. 工具栏与选项列表

[圆角工具](../specimen.html#sec-corner)的浮动工具栏沿水平方向排列。形状互斥，曲率梳与内框可单独开关。打开画布设置时，用参数区调节短线长度、数量、配色与背景，让轮廓完整可见。用「返回参数」或 `Esc` 切回尺寸调节。缩放按钮和画布手势改变视图，下载时仍取参数指定的完整外框。窄屏先收起次要操作，保证画布与常用开关能同时看到。

| 部位 | 轮廓 | 状态反馈 |
| --- | --- | --- |
| 单行浮动工具栏 | 胶囊外框，文字按钮为胶囊，等宽高的图标按钮为圆 | 悬停、按下、选中共用轮廓，底色改变，按钮尺寸和文字位置不变 |
| 多行或单列工具栏 | 外框为连续圆角矩形，文字选项为胶囊。相邻弯角和直边沿法线留 `4px` | 选中底色同行横移、同列竖移，斜向直接切换。重新排版时保留选择和焦点 |
| 纵向列表 | 行底色距外沿 `4px`，行间 `2px`。每行最小高度 `34px` | 首末行贴合外框的等距线，中间行沿用同一角形。高亮时隐藏相邻分隔线 |
| 导出菜单 | 选项距菜单最外沿 `4px`，含向内的 `1px` 描边 | 格式靠左，对勾留在当前项右侧。悬停只改底色，选择后再点主按钮下载或复制 |

浮动与分段工具栏的胶囊轮廓独立于普通按钮的形状设置，见[图标样式](../specimen.html#sec-icon)与[回报平滑](../specimen.html#sec-rl)。文字按钮的宽度要大于高度，给两端的缓和曲线留出空间。并排的独立按钮用 `.ds-btn-toolbar` 对齐单行工具栏外高。默认桌面为 `40px`，触屏为 `48px`。

### 工作台与侧栏

[工作台](../specimen.html#sec-dock)在宽屏里允许展开、收窄和隐藏左栏。临时面板用于放不下左右两栏的窗口。栏宽由最长常用名称、尾列和主画布需要的空间共同决定。收窄后保留有名称的快捷操作、当前选择和展开入口。快捷操作未覆盖的项可以从展开后的列表访问。

同一排的图标按钮共享热区和高亮形状。工作台的嵌入式按钮用连续圆角方形，浮动胶囊上的等宽高按钮用圆形。列表与菜单使用同一类行高亮，贴近各自外框时按实际内缩计算。菜单、侧栏与外观设置的行尾分配稳定的图标列或数值列。悬停只改变明暗，文字、单位和箭头都留在原位。多层设置要有可见的返回入口。

### 连续操作的热区

在[文字工具栏](../specimen.html#demo-format)上，从粗体滑到斜体，经过留白时仍能点击。外层原生按钮承接指针和键盘输入，内层绘制图标、选中底色与焦点线。两者共用一个名称和操作。分隔线画在交界处，保留给用户点击的空间。

| 场景 | 尺寸与反馈 |
| --- | --- |
| 桌面排版 | 示例的按钮为 `36 × 36 px`，高亮为 `28 × 28 px`。相邻高亮间距为 `8 px`，按钮间距为零 |
| 紧凑画布 | 缩放操作至少留出 `32 × 32 px`。数字居中，百分比变化时保留按钮宽度 |
| 触屏 | 优先留出 `44 × 44 px`。宽度不足时先精简文字、分组换行或收起次要操作。常用操作直接可见 |

在同一排连续选择工具时，命中区可以相接。删除、提交等后果不同的独立操作要有清楚的间隔。狭窄容器、移动端或桌面端可分别调整按钮高度与内边距。外框到高亮的等距内缩量要包含这两层留白。

文字工具栏用 `Tab` 进入或离开整组，左右方向键移动焦点，回车或空格执行。粗体、斜体和下划线可以同时生效，对齐方式只能选一种。快捷键只在编辑文字或操作工具栏时生效。对照[标签页](../specimen.html#demo-toolbar)，方向键选中标签时会直接切换内容。提示的时序见[动效与图层](motion-and-layers.md#工具提示)。

### 容器变窄时

在[圆角画布](../specimen.html#sec-corner)中，文字快要贴到胶囊两端时，整组切为图标。以工具栏实际可用宽度为准。保留顺序、选中状态、键盘操作和可访问名称，缩放比例等读数始终可见。难用图标讲清的选项优先保留文字并换行。

在[自适应工具栏](../specimen.html#demo-toolbar)中切换宽度。八个标签放不下一行时，先试两行各四项。列宽足够就等分，较长的英文和数字需要更多空间时，单独加宽所在列。七项要分三行时，按三、二、二排列。标签的先后顺序保持不变。

- 同页切换的标签使用 `.ds-toolbar[role="tablist"]`。其他允许折行的按钮组加 `.ds-toolbar-wrap`。两者都按容器实际宽度分行。
- 需要在 `260px` 及以下切换为左对齐单列时，外层用 `.ds-toolbar-host`，工具栏加 `.ds-toolbar-adaptive`。混排的图标保留正圆，分隔线和自定网格沿用原布局。
- 折行时 `bindSmoothGroup` 标记 `data-sc-wrapped`。按按钮高度和胶囊轮廓[计算外角](shape-and-corners.md)。悬停、选中、焦点线和移动底色共用选项的胶囊轮廓。恢复单行时外框也切回胶囊。自定断行规则可在工具栏上设置 `--sc-balance:0`。
- 检查时收放侧栏，切换字体，隐藏或增加一项。确认首末项完整可见、长标签没有被相邻项遮住，方向键仍能选中每一项。

以窄屏的 [A4 预览](../specimen.html#sec-pdf)为例。「单页」「双页」各留出至少 `40 × 36 px` 的触控区域，与缩放、导出按钮居中对齐。页码过长时先缩短标题，辅助线开关单独排一行。

[图层列表](../specimen.html#sec-motion)将名称、层级数字和变量名分列，用途放在选中项的详情中。方向键切换行，按 `Tab` 离开整组。状态文字、对勾或按下状态应能独立表达当前选择。

### 直接复用

将示例放在含 `templates/` 的项目根目录，通过本地开发服务器打开。CSS 提供底色、布局和无脚本时的圆角。脚本测量实际尺寸，计算[工具栏端部和列表的内缩](shape-and-corners.md#4-工具栏与选项列表)。

```html
<link rel="stylesheet" href="./templates/base.css">
<div class="ds-toolbar" role="group" aria-label="图层">
  <button type="button" aria-pressed="true">曲率梳</button>
  <button type="button" aria-pressed="false">内框</button>
</div>
<div class="ds-option-list" role="group" aria-label="导出内容">
  <button type="button" aria-pressed="true">实验参数</button>
  <button type="button" aria-pressed="true">测量数据</button>
  <button type="button" aria-pressed="false">运行日志</button>
</div>
<script type="module">
  import { bindSmoothGroup } from './src/smooth-corner.js'
  const groups = document.querySelectorAll('.ds-toolbar, .ds-option-list')
  for (const group of groups) {
    const shape = bindSmoothGroup(group)
    group.addEventListener('click', event => {
      const item = event.target.closest('button[aria-pressed]')
      if (item && item.parentElement === group) {
        const on = item.getAttribute('aria-pressed') === 'true'
        item.setAttribute('aria-pressed', String(!on))
      }
    })
    // 改变曲线时调用 shape.refresh({ law: 'cubic-g3' })
    // 组件卸载前调用 shape.destroy()
  }
</script>
```

示例里的选项可多选。单选组在组件中维护 `aria-checked` 与键盘焦点。`bindSmoothGroup` 只管理轮廓，支持直接子 `<button>` 和 `[role="tab"]`，监听尺寸、像素比、子项增减与 `hidden` 切换。图标按钮加 `data-icon` 和可读的 `aria-label`。调整 `--tool-inset` 或 `--row-inset` 后可主动调用 `refresh()`。

### 标签页和其他圆角表面

[第 07 节](../specimen.html#surface-tabs)可检查标签列表、选中底色和描边。键盘左右移动焦点，Home 和 End 跳到首尾，Tab 进入对应内容。焦点线画在内侧。选择动画只移动底色，保持文字、点击区和端部曲线不变。减少动态效果时直接切换。

引入 [基础样式](../templates/base.css)，用 [bindContinuousUI](../docs/api.md#continuous-ui) 接管 `role="tab"`、`.ds-tab`、`.ds-btn`、`.ds-card` 以及系统控件。`.ds-toolbar` 内的 `[role="tab"]` 由工具栏组接管并沿用工具栏选中态，不会与独立标签样式冲突。`<details>` 展开、切换显隐类名和字体就绪后会自动重绘可见轮廓；卡片、按钮、标签栏、弹层和输入框外层也可用 `data-continuous` 标记。菜单浮层放在裁切容器之外。新组件须在窄屏、键盘聚焦、动态插入和切换主题后复查。

### 开关

[开关示例](../specimen.html#sec-a11y)的轨道高 `22px`，接入角上限为 12°。滑块直径 `18px`，保持正圆。停在端点时水平和垂直间隙均为 `2px`，斜向间隙随轨道变化。按钮响应点击和空格键，选中状态写在 `aria-checked` 上。若页面已挂载适配器，只需添加按钮和状态逻辑。

```html
<button type="button" class="ds-switch" id="readout"
        role="switch" aria-label="显示读数" aria-checked="true"></button>
<script src="../src/continuous-ui.global.js"></script>
<script>
  ContinuityUI.bindContinuousUI(document)
  const readout = document.querySelector('#readout')
  readout.addEventListener('click', () => {
    const checked = readout.getAttribute('aria-checked') === 'true'
    readout.setAttribute('aria-checked', String(!checked))
  })
</script>
```

## 3. 数据与表单

[实验对比](../specimen.html#sec-components)按选择顺序标记 A、B，表尾三项差值均为 A 减 B。表格用水平细线分行，数值右对齐，单位写在列名内。排序或筛选时按记录身份跟踪选择，CSV 按选择顺序导出。

同一行的输入框、搜索框和步进器在常规布局下取 `34px` 高，操作按钮取 `32px`。窄屏允许整组换行，输入区保留可用宽度。数值用等宽数字。范围保持可见，提交后才更新生效值。见[校验与恢复](microcopy-and-recovery.md)。

[基础样式](../templates/base.css)内置了零特异度的常用报告与数据基元：`.ds-btn`（含 `-primary`、`-ghost`、`-danger`、`-sm`、`-lg`、`-toolbar`）、`.ds-card`、`.ds-table-wrap` / `.ds-table`（`th.num` 与 `td.num` 统一右对齐且启用等宽数字）、`details.ds-fold` / `.ds-accordion`、`.ds-legend` / `.ds-legend-item` 以及 `.ds-with-sidenotes` / `.ds-sidenote`（宽屏双栏、窄屏自动折为单栏并约束主栏最小宽度）。

[第 10 节](../specimen.html#sec-pro-controls)按操作方式组织控件。

- [数值框](../specimen.html#numeric-controls)可拖动微调，按住 `Shift` 降低步长，双击键入。进度色和输入区共用外框。三轴向量的两个外端随外框转弯，轴与轴之间保持直边。
- [单值滑杆](../specimen.html#sec-corner)旁的读数和单位右对齐，平时不加底色或边框。点击读数时原位显示连续圆角输入框，滑杆长度保持不变。确认或取消后恢复读数。
- 滑杆禁用时，调浅进度条和圆点描边，去掉悬停放大和阴影。圆点中心保持不透明，以遮住下方的轨道。
- 双端滑块调节上下限，拖动中间选区整体平移。离散档位用刻度表示。旋钮和二维坐标板在邻近位置显示读数。
- 多选框用回车添加选项，退格删除。键入时整框高亮，焦点移到移除按钮时只标记该按钮。下拉菜单关闭后，焦点回到触发按钮。
- [导出菜单](../specimen.html#demo-split-btn)把选格式和执行导出分开。进度、成功和失败在操作附近反馈。
- 文件示例与[第 05 节](../specimen.html#sec-space)共用本地队列。只读取文件名和大小，进度为演示。指标卡、键值卡、带插图的卡片和紧凑列表各自保留一个主要读数或操作。

### 日期范围

在[日历](../specimen.html#sample-calendar)里点选起点，再点选终点。移动指针可预览区间，移过相邻日期格的间隙时保留预览。两次点选同一天只取当天，先点较晚的日期也按时间先后显示。跨年时两端都写年份。按 `Esc` 取消未完成的选择，恢复上一次确认的日期。

| 按键 | 操作 |
| --- | --- |
| `Tab` | 进入或离开日期区，整月共用一个制表位 |
| `←` `→` · `↑` `↓` | 前后移动一天或一周 |
| `Home` · `End` | 移到本周一或周日 |
| `Page Up` · `Page Down` | 上月或下月，按住 `Shift` 切换年份 |
| `Enter` · 空格 | 选取当前日期 |

从 1 月 31 日连续翻两个月，平年先到 2 月 28 日，再回到 3 月 31 日。翻页时记住原先的日号。选中其他日期后，再以新日号为准。每月按实际周数排成四至六行，日期区总高度不变。

## 4. 工作台布局

[工作台](../specimen.html#sec-dock)的项目树、画布、检视器和日志共用外框和底色 `--surface`。分区之间用 `1px` 细线，选中行使用浅色底，当前标签加下划线。下表是桌面版起始尺寸，工作区缩窄时先折叠辅助信息。

| 区域 | 建议尺寸 | 调整方式 |
| --- | --- | --- |
| 左侧目录 | 展开 `196–240px`，窄栏 `44px` | 切换目录与图标，按需收起 |
| 画布 | 取剩余空间 | 单视图或分屏 |
| 检视器 | 宽 `240–280px` | 右侧、底部或独立浮窗 |
| 底部面板 | 高 `120–180px` | 拖动分隔线调整高度 |
| 状态条 | 高 `26px` | 显示当前任务和快捷键提示 |

拖动标签时，预览显示松手后的面板范围。把右栏最后一个面板移到底部，底部预览会延伸到原来的右栏。按 `Esc` 取消拖动。分隔线的操作区宽于可见细线，调整时显示尺寸，双击复位。用「重置布局」恢复初始布局。

三种工作台密度可从以下尺寸起步。展示页卡片有独立留白，嵌套轮廓读取当前间距。

| 密度 | 控件高度 | 内边距 | 栏距 |
| --- | --- | --- | --- |
| 紧凑 | `24px` | `10px` | `8px` |
| 标准 | `30px` | `14px` | `14px` |
| 宽松 | `36px` | `18px` | `20px` |

十二栏网格可用居中八栏排正文，三加九栏排目录与内容，二加七加三栏排目录、画布与检视器。

## 5. 命令与外观设置

命令面板按 `⌘ K` 或 `Ctrl K` 打开。用方向键移动，回车进入，`Esc` 关闭。对话框说明影响范围，涉及删除时先聚焦取消或名称输入框。右键菜单将命令放在左侧，快捷键或选中标记靠右。

外观设置宽度上限为 `364px`，窄屏两侧留空。首页保留八套配色和版面选择，下面四行分别进入圆角、排版、密度与动效、色彩与无障碍。返回时保留原来的选择与焦点。详情过长时滚动内容区，返回和关闭操作保持可见。
