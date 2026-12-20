"""Build the portable, offline reader with optional host-specific additions."""
from __future__ import annotations

from hashlib import sha256
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent
SRC = ROOT / 'src'
SHARED = ('reader.css', 'reading-enhancements.css', 'v2-surface.css', 'theme.js',
          'design-shapes.js', 'v2-surface.js', 'v2-controls.js')
SLOT = re.compile(r'/\* @reader-slot ([a-z][\w-]*) \*/')


def compose(text: str, extension: str, name: str) -> str:
    """Insert only named extensions. Fail on missing or duplicate slots."""
    slots = SLOT.findall(text)
    if extension and not SLOT.search(extension) and len(slots) == 1:
        parts = {slots[0]: extension.strip('\n')}
    else:
        chunks = SLOT.split(extension)
        if chunks[0].strip() or len(set(chunks[1::2])) != len(chunks[1::2]):
            raise ValueError(f'{name}: invalid extension')
        parts = {key: body.strip('\n') for key, body in zip(chunks[1::2], chunks[2::2])}
    if len(slots) != len(set(slots)) or (extension and set(parts) != set(slots)):
        raise ValueError(f'{name}: check extension slots {slots} vs {list(parts)}')
    return SLOT.sub(lambda match: parts.get(match[1], ''), text)


def files(overrides: Path | None = None, generated: dict | None = None):
    """Yield the common sources and the selected host integration."""
    names = SHARED if overrides else (*SHARED, 'blog.js')
    generated = generated or {}
    for name in names:
        content = generated.get(name)
        if content is None:
            content = (SRC / name).read_text(encoding='utf-8')
        extra = ''
        if overrides and (overrides / name).is_file():
            extra = (overrides / name).read_text(encoding='utf-8')
        yield name, compose(content, extra, name)


def install(output: Path) -> str:
    """Write only the standalone asset set, returning its cache identifier."""
    folder = output / 'assets'
    folder.mkdir(parents=True, exist_ok=True)
    digest = sha256()
    for name, text in files():
        data = text.encode()
        digest.update(name.encode() + b'\0' + sha256(data).digest())
        dest = folder / name
        if dest.is_symlink():
            raise ValueError(f'Invalid asset destination {name}')
        if not dest.is_file() or dest.read_bytes() != data:
            dest.write_bytes(data)
    return digest.hexdigest()[:12]
