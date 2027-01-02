# Continuity Reader

用于中文长文与系列文章的静态模板。文章只写标题、段落和注释。构建器生成目录、页内导航与相邻文章链接，阅读器负责排版、主题、字形和连续圆角。使用 Python 3.10 或更高版本，无需安装第三方包。

[版式与编校约定](SPEC.md) · [文章示例](examples/01-window.html) · [站点配置](examples/site.json)

## 建站

在文章项目中指定模板路径。若通过 Skill 使用，令 `READER` 指向该 Skill 下的 `templates/reader`。示例假定当前项目已经包含设计系统目录。

```sh
READER=continuity-design-system/templates/reader
python3 -B "$READER/site.py" init content
python3 -B "$READER/site.py" build content public
```

直接打开 `public/index.html` 即可阅读。也可以用本地静态服务器预览 `public/`，验证跨页偏好。浏览器可能为每个本地文件分配独立存储。

已有站点直接运行 `build`。`init` 检测到站点配置或 HTML 文章时会保留原目录，不会补回已删除的示例。

1. 编辑 `content/site.json`。修改 `title`、`mark` 和 `description`。首次初始化会生成独立的 `storageKey`，同一站点日后沿用这个值。修改它会让浏览器使用一组新的阅读偏好。
2. 将示例替换为自己的文章。每篇是内容根目录下的一份 UTF-8 HTML 片段。文件名前缀决定顺序，`data-slug` 固定公开地址。首个元素使用 `h1`，小节用 `h2`。小节可指定便于长期引用的唯一 `id`。
3. 重新执行 `build`。部署时只使用 `public/`。构建器会清理撤下的生成页，旧媒体文件需通过全新输出目录移除。只在内容目录放准备发布的文章和可信素材，草稿另存。HTML 与 SVG 会原样保留，程序不负责清除脚本或图片元数据。

## 一篇带注释的文章

```html
<article data-slug="maps" data-description="在两张街道图上找到同一座桥。">
  <h1>两张地图</h1>
  <h2 id="scale">图上的一厘米</h2>
  <p>比例尺为一比一万时，图上一厘米代表实地一百米。</p>
  <aside data-title="换算单位">
    <p>一万厘米除以一百，得到一百米。</p>
  </aside>
</article>
```

将 `aside` 放在它解释的内容之后，读者会看到同号上标。要把上标放在句中，可在原句中放入 `<span data-note-ref="scale-unit"></span>`，并在同一小节写 `<aside id="scale-unit" data-title="换算单位">…</aside>`。序号按照注释在每篇文章内出现的顺序生成。标题也可以写在注释的首个 `h3` 里。

同一篇文章里的 `h2` 和 `aside` 锚点共用一个命名空间，可用文字、数字、连字符和下划线。`h2` 的 `id` 用于章节定位，`lang` 等属性保留在标题上。相邻段落和列表项可以省略 `</p>`、`</li>`。其他成对标签请写全。注释里可以直接放表格或 `details`。

## 站点外观

| 配置 | 作用 |
| --- | --- |
| `locale` | 页面语言，默认 `zh-CN`。阅读菜单使用简体中文。 |
| `defaultFlow` | 默认 `margin` 启用宽边注释，`linear` 只显示正文。 |
| `defaultLaw` | 初始圆角曲线，默认 `poly-g3`。界面以 27° 接入，每侧两段七次。可用 `cubic-g3`、`exp-default`、`squircle-4` 等注册表中的值。 |
| `site.css` | 内容根目录中的可选样式表。最后加载，按内容更新缓存版本。 |
| `media/` | 使用相对路径引用 PNG、JPEG、WebP、GIF、AVIF 或 SVG。仅包含要公开的图片。 |

读者在「外观」中改过的项目优先于站点默认值。新站独立使用本机中文字体。公式编辑器、可执行实验和全文目录检索由需要它们的宿主提供。

## 维护者与自动化工具

写文章时只改内容目录。站点个性化写入 `site.css`。修改所有站点的公共规则时改 `src/` 并重新构建各站，生成目录中的文件会被覆盖。拷贝本包即可离线构建，也可以让多个站点共用同一份模板源。

- `site.py` 负责发现文章、检查结构、生成页面和分发素材。
- `reader_assets.py` 负责组合公共资源及可选的宿主扩展，计算缓存版本。已有站点可直接使用 `install(output)`，或从 `files(overrides)` 取回按文件名组织的资源。扩展只填充显式命名的位置，未知或重复的位置会中止构建。
- `src/theme.js` 在首帧前加载颜色与版式偏好。`src/v2-surface.js` 管理曲线、表面和注释。`src/v2-controls.js` 提供表单与外观菜单。`src/blog.js` 接入独立站点的导航、字体与阅读进度。
- `design_tokens.py` 负责从 Continuity Design System 刷新内置主题和曲线快照。维护者可执行 `python3 -B design_tokens.py`，随后用相同命令加 `--check` 校验。只用本包时无需原设计系统工程。曲线模块与阅读器采用同一许可。

## 许可

Continuity Reader 采用 [MIT + NO CLAUDE 许可（MITNC-1.0）](LICENSE)。构建独立站点时，`site.py` 会把阅读器许可写入 `assets/continuity-reader.LICENSE.txt`。发布站点时请保留该文件。单独集成阅读器资源时请随附同一份许可。文章与媒体的授权由各自权利人决定。

