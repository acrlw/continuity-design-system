// 在 templates/ 中编译，保留与 tokens/、assets/ 的相对位置。
// typst compile --root .. doc-a4.typ report.pdf
#let palette = json("../tokens/themes/swiss-editorial.json").color
#let fit = json("../assets/corner-fit.json")
#let ink = rgb(palette.inkPrimary)
#let muted = rgb(palette.inkSecondary)
#let note = rgb(palette.inkNote)
#let accent = rgb(palette.accentFg)
#let hair = rgb(palette.surfaceSoft).darken(9%)
#let px(x, n: 2) = str(calc.round(x, digits: n)) + " px"
#let percent(x) = str(calc.round(x, digits: 5)) + "%"
#set document(title: "分段数与曲率误差")
#set text(font: ("Fira Sans", "MiSans", "Noto Sans CJK SC", "PingFang SC", "Microsoft YaHei", "Libertinus Serif"), lang: "zh", size: 10pt, fill: ink, top-edge: .8em, bottom-edge: -.2em)
#show math.equation: set text(font: ("Fira Math", "New Computer Modern Math"))
#show raw: set text(font: ("IBM Plex Mono", "DejaVu Sans Mono"), features: ("ss04",))
#set par(leading: 5pt, spacing: 5pt, justify: true, first-line-indent: 0pt)
#set page(
  paper: "a4",
  margin: (top: 22mm, bottom: 26mm, left: 22mm, right: 20mm),
  header: [
    #set text(size: 8pt, fill: note)
    Continuity 设计系统 #h(8pt) / #h(8pt) 连续圆角 #h(1fr) 几何笔记 #h(8pt) 02
  ],
  footer: context [
    #set text(size: 8pt, fill: note)
    A4 #h(8pt) / #h(8pt) 版心 168 mm #h(1fr) #counter(page).display()
  ],
)
#counter(page).update(int(sys.inputs.at("first-page", default: "1")))
#set heading(numbering: "1")
#show math.equation.where(block: true): set block(above: 10pt, below: 10pt)
#show heading.where(level: 1): it => context {
  block(sticky: true, above: 18pt, below: 10pt)[
    #set text(size: 14pt, weight: "semibold")
    #text(fill: accent)[#(if counter(heading).get().first() < 10 { "0" })#counter(heading).display("1")]
    #h(6pt)#it.body
  ]
}
#set table(
  stroke: none,
  inset: (x: 5pt, y: 6pt),
  align: (x,y) => if x == 0 { left } else { right },
)
#let label(body) = text(size: 9pt, fill: note, body)
#let title(body) = block(above: 0pt, below: 9pt, text(size: 23pt, weight: "semibold", body))

#title[分段数与曲率误差]
#text(fill: muted)[用 4 段、8 段和 16 段三次 Bézier 分别拟合同一段缓和曲线，曲率误差会怎样变化？]
#v(1pt)
#line(length: 100%, stroke: .6pt + hair)

= 在同一弧长处比较

从直线接点量起，沿原曲线和拟合曲线各走一段弧长 $s$，两处的曲率分别为 $kappa(s)$ 和 $kappa_B(s)$。把差值除以原曲线的峰值 $1\/R$，得到误差 $e(s)$。结果为正，表示拟合曲线在该处弯得更急。

#math.equation(block: true, numbering: "(1)")[
  $ e(s) = (kappa_B(s) - kappa(s)) / (1\/R) times 100% $
]

起弯距离 $d = #fit.distance thin "px"$，单侧接入角 $alpha = #fit.angle degree$。原式采用 $G^infinity$ 指数缓和，形状参数 $a = sqrt(3)/2$。圆弧半径 $R approx #px(fit.radius)$，单侧缓和段长 $ell approx #px(fit.length)$。

// 三幅图共用弧长轴。右侧的数字同时决定绘图范围和标注。
#let tracks(data) = layout(area => {
  let w = area.width - 84pt
  let height = 50pt
  let step = 65pt
  let limits = ("0.30", "0.06", "0.01")
  let tick-labels = range(5).map(i => str(calc.round(fit.length*i/4, digits: 2)))
  block(width: 100%, height: step * 3 + 13pt, above: 16pt, below: 4pt)[
    #for (j, row) in data.enumerate() {
      let y = j * step
      let pts = row.curve.enumerate().map(pair => (
        w * (pair.at(0)/(row.curve.len()-1)),
        height * (.5 - pair.at(1)/(2*float(limits.at(j)))),
      ))
      place(left+top, dy:y+height/2-5pt, text(size:10pt,weight:"semibold")[#row.side#h(1pt)C])
      place(left+top, dx:30pt, dy:y, block(width:w,height:height)[
        #for i in range(5) {
          place(left+top, dx:w*i/4, line(end:(0pt,height),stroke: .4pt + hair))
        }
        #place(left+top,dy:height/2,line(length:w,stroke:.6pt+note))
        #place(left+top,curve(curve.move(pts.first()),..pts.slice(1).map(p=>curve.line(p)),fill:none,stroke: .95pt+accent))
        #place(left+top,dx:w*(row.at / fit.length) - 1.7pt,dy:height*(.5-row.signed/(2*float(limits.at(j)))) - 1.7pt,
          circle(radius:1.7pt,fill:accent))
      ])
      place(right+top,dy:y+height/2-4.5pt, label[±#(limits.at(j))%])
    }
    #for (i, tick) in tick-labels.enumerate() {
      place(left+top,dx:30pt+w*i/4-14pt,dy:step*3,box(width:28pt, align(center, label(tick))))
    }
    #place(right+top,dy:step*3,label[$s$（px）])
  ]
})
#v(4pt)
#tracks(fit.series)
#label[图 1　横轴为弧长。水平线代表零误差，圆点标出绝对误差最大处。右侧为各图的纵轴范围。]

= 增加分段能减小多少误差

单侧用 $n$ 段三次 Bézier，中央的 $36 degree$ 圆弧直接保留。一个圆角共用 $2n+1$ 条 SVG 指令，其中 C 表示三次曲线，A 表示圆弧。拟合时约束接点的位置、切向与曲率，接点满足 $G^2$。

#block(above: 9pt, below: 7pt)[
  #table(
    columns: (1.2fr, .68fr, 1fr, 1fr, .94fr),
    table.hline(stroke: 1pt + ink),
    table.header([*单个圆角*], [*指令数*], [*最大绝对误差*], [*均方根误差*], [*最大值位置*]),
    table.hline(stroke: 0.5pt + muted),
    ..fit.series.map(row => (
      [#row.side#h(1pt)C + 1#h(1pt)A + #row.side#h(1pt)C],
      [#(2*row.side+1)],
      [#percent(row.max)],
      [#percent(row.rms)],
      [#px(row.at)],
    )).flatten(),
    table.hline(stroke: 1pt + ink),
  )
]
#label[表 1　单侧缓和段等弧长取 #fit.samples 个点，包含两端。表中按原曲线峰值计算百分比。]

#v(5pt)
每侧从 4 段增至 8 段，最大绝对误差降至先前的约六分之一，最大值仍在距起点约 5 px 处。增至 16 段后，误差最大的位置移到了靠近圆弧的一端。
