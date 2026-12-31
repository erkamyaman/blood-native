import argparse
import json
from pathlib import Path
import re

parser = argparse.ArgumentParser(prog='plasma content')
parser.add_argument('directory', type=Path)
parser.add_argument('--version', type=int, required=True)
parser.add_argument('--title', required=True)
parser.add_argument('--text', required=True)
args = parser.parse_args()
try:
    app = (args.directory / 'plasma.name').read_text(encoding='utf8').strip()
except OSError as error:
    parser.error(str(error))
if not re.fullmatch('[a-z][a-z0-9]{0,39}', app):
    parser.error('Invalid plasma.name')
if not 1 <= args.version <= 2100000000:
    parser.error('Choose a version between 1 and 2100000000')
for name, value, limit in [('title',args.title,96),('text',args.text,1024)]:
    if not value.strip() or len(value.encode('utf8')) > limit:
        parser.error(f'Provide a nonempty {name} up to {limit} UTF-8 bytes')
print(json.dumps(dict(app=app, schema=1, version=args.version, title=args.title, text=args.text), ensure_ascii=False))
