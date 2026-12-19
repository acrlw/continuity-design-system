# 参与开发

几何模块在 [src/smooth-corner.js](src/smooth-corner.js)，类型声明与实现同目录。完整样本 [specimen.html](specimen.html) 为支持本地双击打开，内置了同一算法的浏览器版本。修改算法时同步两处，运行路径一致性测试。精简演示、手册和 README 图直接调用模块。

改动几何模块或 [界面适配器](src/continuous-ui.js) 后执行 `npm run build:ui`，将供离线样板使用的脚本一并提交。`npm test` 会核对它与模块源码是否一致。

## 本地检查

```sh
npm ci
npm test
npm run test:types
npm run test:dense
npm run test:ui
```

- 使用 Node.js 22.12 或更高版本。UI 测试默认通过 Playwright 启动本机 Chrome。可用 `CHANNEL=chromium` 配合 `npx playwright install chromium`。
- 测试 WebKit 时安装 `npx playwright install webkit`，再运行 `WEBKIT=1 node tests/specimen-ui.cjs` 和 `WEBKIT=1 node tests/continuous-ui.cjs`。后者检查标签切换、焦点、减少动效、动态插入和卸载。
- `node tests/outline-width.cjs` 检查不同像素倍率下的线宽。`WEBKIT=1 SQUIRCLE=1 FULL_RECT=1 ONLY_16C=1 node tests/angle-drag.cjs` 记录在完整矩形视图下拖动指数的帧间隔。对比性能时一并记录环境、视口、像素倍率和参数。
- 路径改动需说明适用范围、接点连续性及偏差。请区分目标函数、实际控制点和栅格化显示。附带截图时先移除私人数据。

需要 GitHub Actions 时，可将[只读测试配置示例](docs/ci.yml)放入 `.github/workflows/`。

## 生成文档

`npm run capture` 从独立样本采集默认设置、主题和字体，结合 [rules/media.json](rules/media.json) 写出 `spec.json`。修改用途、控制参数或默认值后检查差异。

```sh
npm run capture
npm run art
npm run handbook
python3 scripts/prepare-pdf.py
```

最后一步需要 Python 3 和支持 `PdfWriter.metadata` 的 pypdf 6.x。它替换浏览器写入的文档信息，并检查 20 张 A4 页面和 19 个内部目标。使用装有中文字体的环境，导出后逐页核对文本与图形。手册源稿在 [scripts/build-handbook.mjs](scripts/build-handbook.mjs)，编辑生成的 HTML 不会回写源稿。

## 提交前

用干净目录运行测试。检查是否意外带入了导出快照、私有路径、个人邮箱、令牌或未经授权的字体与图片。改动请遵循 [MIT](LICENSE) 许可。
