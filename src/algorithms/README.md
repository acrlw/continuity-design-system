# 定义曲率函数

每条曲线在这个目录下放一份 `.mjs` 文件。用独立的 `id` 注册。下面的示例可以保存为 `quadratic.mjs`。

```js
export default {
  id: 'quadratic',
  label: '二次缓和',
  kind: 'ramp',
  F(u) {
    return u * u;
  }
};
```

从仓库根目录运行 `npm run fit -- quadratic --write`，再运行 `npm run fit -- --check`。打开样本第 04 节，选择「二次缓和」。修改函数后重复这两条命令。

`ramp` 接收沿缓和段走过的弧长占比，曲率从 0 单调升到 1。若要整个角只有一个曲率峰，改用 `kind: 'whole'` 和 `F(u) { return 4 * u * (1 - u); }`，两端为 0，中点为 1。

如果还需要每侧一至三段、四至七次的高阶拟合，选择两端斜率为零的 `ramp`。先运行 `npm run fit:high -- --law 你的函数标识 --angle 27,12 --write`，再生成三次拟合。修改后省略角度即可重算所有已登记的角度。上面的二次函数在终点斜率为 2，只适合原有三次拟合。参见[高阶拟合与屏幕绘制](../../docs/rendering.md)。

带滑杆的写法见[混合缓和](../../examples/blend.mjs)。参数范围与可用表达式见[接口说明](../../docs/api.md#custom-profiles)。试算、生成和误差检查见[拟合文档](../../docs/fitting.md#重新拟合)。
