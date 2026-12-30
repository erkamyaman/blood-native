import re
import sys
import tomllib
from pathlib import Path
from urllib.parse import urlsplit


def generate(packs):
    lines = ['namespace app', '', 'priv fn extensions(mut rows: Vec<Command>, terms: Vec<str>, recent: str) {']
    seen = set()
    for pack in packs:
        slug = pack.get('slug', '')
        if pack.get('schema') != 1 or not re.fullmatch('[a-z0-9][a-z0-9_-]*', slug):
            raise ValueError('Expected a Switchblade schema 1 pack with a slug')
        for cmd in pack['commands']:
            name = cmd['name']
            title = cmd['title']
            url = cmd.get('url', '')
            if {'argv','applescript','prompt','arguments'} & cmd.keys():
                raise ValueError('Only URL commands with optional trailing {arg} are supported')
            if not re.fullmatch('[a-z0-9][a-z0-9_-]*', name) or not re.fullmatch(r'[\w .+()-]{1,40}', title) or not title.strip():
                raise ValueError('Invalid mobile command name or title')
            key = slug + '.' + name
            if key in seen:
                raise ValueError('Duplicate command ' + key)
            seen.add(key)
            arg = url.endswith('{arg}')
            if arg != bool(cmd.get('arg')):
                raise ValueError('Declare an arg for a trailing placeholder')
            prefix = url.removesuffix('{arg}')
            parts = urlsplit(prefix)
            if not re.fullmatch(r'https://[a-zA-Z0-9./_~?&%#=+-]+',prefix) or not parts.hostname or (arg and ('#' in prefix or not parts.query.endswith('='))):
                raise ValueError('Expected a literal HTTPS address with optional final query argument')
            kind = '?' if arg else '↗'
            lines.append(f'    offer(mut rows, terms, recent, "{key}", "{title}", "{parts.hostname}", "{kind}", "{prefix}")')
    if not seen:
        raise ValueError('No commands')
    return '\n'.join(lines + ['}', ''])


if __name__ == '__main__':
    root = Path(__file__).parent
    files = [root / 'switchblade.toml', *map(Path, sys.argv[1:])]
    source = generate([tomllib.loads(path.read_text(encoding='utf-8')) for path in files])
    (root / 'src/extensions.blood').write_text(source, encoding='utf-8')
