# 拟合表

每份表保存一种构造所需的数值。[拟合与缓存](../../../docs/fitting.md)说明如何从这些参数还原控制点。角度列以度为单位。表中没有屏幕尺寸，也没有运行时的缓存内容。

| 文件 | 取值方式 | 使用位置 |
| --- | --- | --- |
| [ramp/exp-default.json](ramp/exp-default.json) 等七份表 | 文件名对应曲率函数标识。先选段数，再选分组和角度 | [缓和段](../fit-ramp.js) |
| [high-order.json](high-order.json) | 按曲率函数和接入角选取两段六次或两段七次的控制点，长度以圆弧半径为单位 | [高阶缓和段](../high-order.js) |
| [exp-default-27.json](exp-default-27.json) | 指数缓和 `exp-default` 在 $27^\circ$ 的专用结果，以圆弧半径为单位 | [缓和段](../fit-ramp.js) |
| [pure-double.json](pure-double.json) | 按曲率函数分组，覆盖 $4^\circ$ 到 $45^\circ$。每行五个参数决定半角的两段曲线 | [全三次曲线](../fit-pure.js) |
| [whole-peak.json](whole-peak.json) | 以峰值曲率为 1，从直边至对角线，按半角段数索引 | [整角单峰](../fit-whole.js) |
| [squircle-3c.json](squircle-3c.json) | 指数从 2.05 到 8，步长 0.05。每行记录第一接点的横坐标、纵坐标和斜率 | [超椭圆](../superellipse.js) |
| [squircle-4c-low.json](squircle-4c-low.json)、[squircle-4c.json](squircle-4c.json) | 两个区间的纵坐标、斜率采用不同的表达。按区间分别插值 | [超椭圆](../superellipse.js) |
| [squircle-high.json](squircle-high.json) | 键是半角段数 $m$。一行依次记录指数、$m-1$ 组三元接点参数和 $2m$ 个相对柄长。重复指数标记两支解的分界 | [超椭圆](../superellipse.js) |

## 缓和段的字段

- `cuts[n]` 记录各组交界处的弧长占比，省略 0 和 1。四段只需一组，八段两组，十六段四组。
- `blocks[n][i]` 是第 $i$ 组的角度表。每行形如 `[angle, parameters]`。每段依次写左右控制柄在局部横轴上的投影和右接点横坐标，均除以组宽。省去已知的最右横坐标。四段组再写中间接点的二阶导数，共 12 项。三段组共 8 项，用于全三次曲线构造。
- `splitAt` 指明插值的分界。四段组允许在分界处取值，插值时避免把两侧的解混在一起。三段组没有此限制。
- 两份直接给出控制点的表以段数为键。每行依次为 `[x1,y1,x2,y2,x3,y3]`。首段从原点开始，之后沿用上一段的终点。

## 超椭圆为什么另存四份

超椭圆的输入是 $|x|^n+|y|^n=1$ 中的指数 $n$。这里的段数按一个完整象限计。依据[计算代码](../superellipse.js)中记录的方法，四份表分成三种构造。

- **3C** 让曲线经过准确的对角点，内部接点两侧的曲率和曲率对弧长的导数相等。调节接点的位置与切向，让法向偏差的三个极值尽量均衡。
- **4C** 每半角用两段，联合调整接点、切向和控制柄，减小最大的径向偏差。指数接近 2 时，首段很短，分开存储可避免插值把两种接点位置混到一起。
- **更多段** 逐步用 $2,4,8,16$ 范数约束径向误差，让偏差较大的点逐渐占更大权重，保留半角曲率单调的结果。运行时根据当前指数恢复接点，再校正控制柄。

原始求解器没有随这四份表完整保留。下面的归档命令可还原数据。修改缓和曲线的曲率函数时，这四份表不参与重算。

## 生成与验证

**高阶曲线。** 六种曲率函数各有 $12^\circ$ 与 $27^\circ$ 两组数据。`poly-g3` 的其他角度由 [g3-hermite.js](../g3-hermite.js) 根据积分原式直接构造，无需写入表中。每组保存目标采样的摘要、误差权重、初始分段比例、圆心和两种次数的控制点。执行 `npm run fit:high -- --law poly-g3 --write` 可重算该函数已登记的所有角度，再运行 `npm run build:ui`。详见[计算方法与接入示例](../../../docs/rendering.md)。这份表单独生成，不计入下列 14 份归档表。

**还原旧数据。** [归档脚本](../../../scripts/fit/archive.mjs)读取提交 `26b0759` 中的数值常量。运行 `npm run fit:archive` 检查这里的 14 份表是否与其逐字节相同。附加 `-- --out tmp/original` 可提取到新目录。原版 `pure-double` 每度一行，共 42 行。缓和表按相邻四个角度插值。

**从函数重新生成。** 修改[曲线定义](../../algorithms/README.md)后运行 `npm run fit -- <id> --write`。新表会按需要插入角度，`pure` 每行显式记录 `[angle, fiveParameters]`，`ramp` 以 `interpolation: "linear"` 标明分段线性插值。新求解器覆盖前四类数据共十份。四份超椭圆表使用独立模型。详见[重算步骤与目标函数](../../../docs/fitting.md#重新拟合)。

**自定义曲线。** `profiles/<id>.json` 保存求解器版本、定义与数据的摘要以及 `variants`。每组参数由 `params` 和 `key` 标识，附带 `ramp` 与 `pure` 或 `whole`。构建器根据这些值生成[索引](../registered-fits.js)。内置函数的摘要见[来源记录](../../../scripts/fit/provenance.json)。

**检查当前版本。** `npm run fit -- --check` 核对定义、数据和生成文件。`npm test` 检查[表结构与缓存](../../../tests/geometry-modules.mjs)、[求解器](../../../tests/fit-generator.mjs)和[实际曲线](../../../tests/corner-fit.mjs)。`npm run test:fit` 在临时副本里验证从注册到发布的完整流程。
