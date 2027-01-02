"""Update bundled colors, metrics and the curve registry from Continuity Design System."""
from pathlib import Path
import argparse
import hashlib
import json
import re


ASSETS = Path(__file__).resolve().parent / 'src'
MODES = ("light", "dark")
# The reader keeps the last day paper when following system appearance.
# Documentation titles are deliberately shortened for the 320px popover.
SCHEMES = {
    "apple-porcelain": "瓷白清透", "swiss-editorial": "纸感出版",
    "muted-stone": "石膏浅灰", "botanical-moss": "松烟青苔",
    "humanist-ink": "宣纸黛青", "tech-humanist": "钛灰青蓝",
    "studio-dark": "深空暗色", "vivid-bauhaus": "克莱因锐白",
}
BUILTIN = {"light": "apple-porcelain", "dark": "studio-dark"}


def identity(theme):
    return BUILTIN.get(theme, theme)


def mode(theme):
    return "dark" if identity(theme) == BUILTIN["dark"] else "light"


def read(file):
    return file.read_text(encoding="utf-8")


def inline(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


def replace(src, block, value):
    start = f"/* design-system {block} */"
    stop = f"/* end {block} */"
    if src.count(start) != 1 or src.count(stop) != 1:
        raise ValueError(f"Expected exactly one {block} block")
    return src[:src.index(start)] + start + "\n" + value + "\n" + src[src.index(stop):]


def scroll_colors(ds):
    base = read(ds / "templates/base.css")
    scroll = re.findall(r"--scroll-thumb(-hover)?:\s*(rgba\([^)]+\))", base)
    result = {}
    for scheme in SCHEMES:
        # Match the theme's own block, skipping the shared palette selector.
        start = re.escape(f'[data-theme="{scheme}"]')
        block = re.search(start + r"\s*\{([^}]*)}", base)
        section = block[1] if block else ""
        override = re.findall(r"--scroll-thumb(-hover)?:\s*(rgba\([^)]+\))", section)
        result[scheme] = override if len(override) == 2 else scroll[:2]
    return result


def blend(foreground, opacity, background):
    """Emit a solid sRGB color. Canvas labels add their own alpha suffix."""
    def rgb(col):
        return [int(col[i:i+2], 16) for i in (1, 3, 5)]
    return '#' + ''.join(f'{round(a * opacity + b * (1-opacity)):02x}'
                         for a, b in zip(rgb(foreground), rgb(background)))


def variables(ds, colors, series, lines, motion):
    thumbs = scroll_colors(ds)
    # --accent is a foreground in the reader. A filled button uses --fill + --on-fill.
    mapping = {
        "sheet": "bgPage", "paper": "surface", "wash": "surfaceSubtle", "soft": "surfaceSoft",
        "reading-panel": "readingPanel",
        "hover": "surfaceHover", "ink": "inkPrimary", "muted": "inkSecondary", "faint": "inkNote",
        "hair": "borderHairline", "line": "borderStrong", "fill": "accent", "on-fill": "accentInk",
        "accent": "accentFg", "tint": "accentSoft", "fill-hover": "accentHover", "fill-press": "accentPress",
        "success-fg": "successFg", "warning-fg": "warningFg", "danger-fg": "dangerFg"
    }
    lines_css = []
    for theme, c in colors.items():
        scheme = identity(theme)
        if theme in MODES:
            lines_css.append((':root, ' if theme == "light" else '') +
                             f':root[data-theme="{theme}"], .notes-formula-editor[data-theme="{theme}"] {{')
        else:
            lines_css.append(f':root[data-theme=light][data-paper="{theme}"], '
                             f':root[data-paper="{theme}"] .notes-formula-editor[data-theme=light] {{')
        for key, name in mapping.items():
            lines_css.append(f'  --{key}:{c[name]};')
        if mode(theme) == 'light':
            lines_css.append(f'  --warning-soft:{c["warningSoft"]};')
        if theme in MODES:
            for slot, item in enumerate(series, 1):
                lines_css.append(f'  --viz-{slot}:{item[theme]};')
        for state, value in thumbs[identity(theme)]:
            lines_css.append(f'  --scroll-thumb{state}:{value};')
        lines_css.append("}")
        mini = {"page": "surface", "bar": "surfaceSubtle", "side": "surfaceSoft",
                "active": "accent", "ink": "inkPrimary", "text": "inkTertiary"}
        sel = '.note-mini-half' if theme == 'light' else (
            '[data-value=dark] .note-mini-half,[data-value=system] .note-mini-half.right')
        if theme not in MODES:
            sel = (f':root[data-paper="{theme}"] [data-value=light] .note-mini-half,'
                   f':root[data-paper="{theme}"] [data-value=system] .note-mini-half.left')
        lines_css.append(sel + " {")
        lines_css.append('  ' + ' '.join(f'--mini-{key}:{c[val]};' for key, val in mini.items()))
        lines_css.append("}")
        lines_css.append(f'.note-palette[data-scheme="{scheme}"] {{ '
                         f'--sample-paper:{c["surface"]}; --sample-ink:{c["inkPrimary"]}; '
                         f'--sample-fill:{c["accent"]}; --sample-soft:{c["surfaceSoft"]}; }}')
    lines_css.append(":root {")
    for key, ms in motion["motion"]["duration"].items():
        lines_css.append(f"  --dur-{key}:{ms};")
    lines_css.append('  --ease:' + motion['motion']['easing']['default'] + ';')
    for name, z in motion['zIndex'].items():
        lines_css.append(f'  --z-{name}:{z};')
    for key, pretty in (('thinGlass', 'thin'), ('controlGlass', 'control')):
        g = motion["materials"][key]
        lines_css.append(f'  --{pretty}-opacity:{g["opacity"] * 100:g}%; '
                         f'--{pretty}-filter:blur({g["blur"]}) saturate({g["saturate"]});')
    for key, val in lines.items():
        lines_css.append(f'  --plot-{key}-width:{val["width"]}px; --plot-{key}-opacity:{val["opacity"]};')
        if "dash" in val:
            lines_css.append(f'  --plot-{key}-dash:{" ".join(map(str, val["dash"]))};')
    for i, s in enumerate(series, 1):
        lines_css.append(f'  --viz-{i}-dash:{" ".join(map(str, s["dash"])) or "none"};')
    lines_css.append("}")
    return "\n".join(lines_css)


def reader_geometry(template):
    """All selectable profiles share the upstream solver and its calibrated fit tables."""
    return re.sub(r'^export ', '', template, flags=re.M)


def outputs(ds, extra=None):
    def token(filename):
        return json.loads(read(ds / 'tokens' / (filename + '.json')))
    main, dataviz, motion = map(token, ('design-settings', 'dataviz', 'motion-and-layers'))
    colors = {mode: {key: obj['$value'] for key, obj in main['color'][mode].items()} for mode in MODES}

    # The default token file and the two built-in theme files must agree.
    for scheme in SCHEMES:
        item = token('themes/' + scheme)
        if item['id'] != scheme or item['mode'] != mode(scheme):
            raise ValueError(f'Unexpected theme metadata for {scheme}')
        values = item['color']
        if scheme in BUILTIN.values():
            conflicts = [k for k, v in colors[mode(scheme)].items() if values[k] != v]
            if conflicts:
                raise ValueError(f'Default tokens and {scheme} differ on {conflicts}')
            # The compact settings file omits the optional background colors.
            if scheme == BUILTIN["light"]:
                colors["light"]["warningSoft"] = values["warningSoft"]
        else:
            colors[scheme] = values
    # The panel, its canvas and the gridlines must agree on the same paper.
    # Some daylight palettes only specify warning ink. In those themes, tint
    # the note paper with the default warm fill instead of the brown text.
    for theme, c in colors.items():
        c["readingPanel"] = c["surfaceSubtle"]
        if mode(theme) == "light":
            c["readingPanel"] = blend(c["surfaceSubtle"], 0.60, c["surface"])
            if "warningSoft" not in c:
                c["warningSoft"] = blend(colors["light"]["warningSoft"], 0.60, c["surface"])
    # These tokens affect measured geometry in both CSS and JS. Reject an
    # unreviewed upstream change instead of silently stretching existing masks.
    geometry = {
        'architecture': dict(default='craft', maxBorderNesting=1, buttonGradients=False),
        'controls': dict(toolbarInset='4px', rowInset='4px', rowGap='2px',
                         rowMinHeight='34px', touchRowMinHeight='42px'),
        'smoothCorner': dict(law='poly-g3', displayDegree=7, displayPiecesPerRamp=2,
                             lightweightLaw='cubic-g3', alphaDeg=27, capsuleAlphaDeg=27,
                             segmentsPerRamp=4, concentricMode='normal-equidistant'),
        'accessibility': dict(focusRingWidth='2px', focusRingOffset='2px'),
    }
    for kind, tokens in geometry.items():
        for key, expected in tokens.items():
            if main[kind][key]['$value'] != expected:
                raise ValueError(f'Review {kind}.{key} in the reader and editor')
    if {item.stem for item in (ds / 'tokens/themes').glob('*.json') if not item.name.startswith('_')} != set(SCHEMES):
        raise ValueError('Review the set of reading palettes')

    def dash(value):
        return [] if value == "none" else list(map(int, value.split()))

    series = [dict(light=s["hex"].lower(), dark=s["dark"].lower(), dash=dash(s["dash"]), marker=s["marker"])
              for s in dataviz["categorical"]["okabeItoSafe"]]
    strokes = {}
    for name, values in dataviz['strokeHierarchy'].items():
        strokes[name] = {"width": float(values["width"].removesuffix("px")), "opacity": values["opacity"]}
        if "dash" in values:
            strokes[name]["dash"] = dash(values["dash"])

    # The first four historical names are also used in Chinese captions. Map by
    # semantic series, never by the set of curves visible in a particular frame.
    palette = {}
    for theme, colorset in colors.items():
        name = identity(theme)
        palette[name] = dict(ink=colorset['inkPrimary'], muted=colorset['inkSecondary'],
                             paper=colorset['readingPanel'])
        for index, key in enumerate(('blue', 'copper', 'teal', 'rose', 'amber', 'sky')):
            palette[name][key] = series[index][mode(theme)]
        # Preblend the fine grid for renderers that append hex opacity suffixes.
        for kind, layer in [('grid', 'gridline'), ('gridAxis', 'axis')]:
            palette[name][kind] = blend(palette[name]['ink'], strokes[layer]['opacity'], palette[name]['paper'])
    theme_data = '\n'.join(('  const schemes = ' + inline(list(SCHEMES.items())) + ';',
                            '  const palettes = {\n' + ',\n'.join(
                                f'    "{name}":{inline(data)}' for name, data in palette.items()) + '\n  };',
                            '  const series = ' + inline(series) + ';',
                            '  const strokes = ' + inline(strokes) + ';'))
    for file, block, content in [
        ('v2-surface.css', 'reader', variables(ds, colors, series, strokes, motion)),
        ('theme.js', 'charts', theme_data),
    ]:
        dest = ASSETS / file
        yield dest, replace(read(dest), block, content)

    if extra:
        yield from extra(ds, colors, motion)
    # A classic script works with offline files, sandboxed previews and the static web
    # server. Preserve the reference implementation, including DPR-aware masks.
    template = read(ds / "standalone/smooth-corner.js")
    if re.search(r'^(?:import |export (?!const |function ))', template, re.M):
        raise ValueError("Design template module format changed")
    digest = hashlib.sha256(template.encode()).hexdigest()[:16]
    body = reader_geometry(template)
    yield ASSETS / 'design-shapes.js', (
        f"/* Generated by design_tokens.py from standalone/smooth-corner.js ({digest}). */\n"
        "(() => {\n'use strict';\n" + body.rstrip() +
        "\nwindow.NoteDesignShapes = Object.freeze({ DEFAULT_CORNER_PROFILE, alignCornerOrigin, bindSmoothGroup, applyAnalyticSmoothMask,\n"
        "  findHighOrderFit, fitHighOrderCap, getCapsuleAngleLimit, resolveHighOrderCapsule,\n"
        "  highOrderSurface, eachHighOrderPoint,\n"
        "  controlSurfacePath, resolveSmoothCapsule, smoothBoxSize, SMOOTH_LAWS, getUnit4C1A4C });\n})();\n")



def main():
    parser = argparse.ArgumentParser(description=__doc__)
    project = ASSETS.parents[2] if ASSETS.parents[1].name == 'templates' else ASSETS.parents[1] / 'design-system'
    parser.add_argument('--source', type=Path, default=project)
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    changes = {file: data for file, data in outputs(args.source)
               if not file.is_file() or read(file) != data}
    if args.check and changes:
        raise SystemExit('Design sync needed: ' + ', '.join(x.name for x in changes))
    for file, data in changes.items():
        file.write_text(data, encoding='utf-8')
        print('Updated', file.name)
    if not changes:
        print('Reader matches design source.')


if __name__ == '__main__':
    main()
