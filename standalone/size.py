import argparse
import json
from pathlib import Path
import plistlib
from xml.parsers.expat import ExpatError
from zipfile import BadZipFile, ZipFile


def inspect(path):
    if path.suffix == '.apk':
        with ZipFile(path) as apk:
            if 'AndroidManifest.xml' not in apk.namelist():
                raise ValueError('Missing AndroidManifest.xml')
            files = [(f.filename, f.file_size) for f in apk.infolist() if not f.is_dir()]
        actual = path.stat().st_size
    elif path.suffix == '.app' and path.is_dir():
        info = plistlib.loads((path / 'Info.plist').read_bytes())
        if not isinstance(info, dict) or not info.get('CFBundleExecutable'):
            raise ValueError('Missing CFBundleExecutable')
        files = [(f.relative_to(path).as_posix(), f.stat().st_size)
                 for f in path.rglob('*') if f.is_file() and not f.is_symlink()]
        actual = sum(size for _, size in files)
    else:
        raise ValueError('Choose an Android .apk or an iOS .app directory')
    return dict(bytes=actual, unpacked=sum(size for _, size in files),
                largest=[dict(name=name, bytes=size) for name, size in sorted(files, key=lambda pair: (-pair[1], pair[0]))[:5]])


def main():
    parser = argparse.ArgumentParser(prog='plasma size')
    parser.add_argument('artifact', type=Path)
    parser.add_argument('--max-bytes', type=int)
    parser.add_argument('--json', action='store_true')
    args = parser.parse_args()
    if args.max_bytes is not None and args.max_bytes < 0:
        parser.error('Set a nonnegative byte budget')
    try:
        report = inspect(args.artifact)
    except (ValueError, OSError, ExpatError, BadZipFile, plistlib.InvalidFileException) as error:
        parser.error(str(error))
    if args.json:
        print(json.dumps(report))
    else:
        print(f"{report['bytes']:,} bytes   {args.artifact.name}")
        print(f"{report['unpacked']:,} bytes unpacked")
        for item in report['largest']:
            print(f"{item['bytes']:>12,}   {item['name']}")
    if args.max_bytes is not None and report['bytes'] > args.max_bytes:
        delta = report['bytes'] - args.max_bytes
        unit = 'byte' if delta == 1 else 'bytes'
        parser.exit(1, f"Over budget by {delta:,} {unit}\n")


if __name__ == '__main__':
    main()
