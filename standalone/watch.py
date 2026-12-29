import argparse
from pathlib import Path
import subprocess
import time


def snapshot(app):
    config = app / 'plasma.json'
    files = [config, app / 'plasma.name']
    files.extend((app / 'src').rglob('*'))
    result = {}
    for path in files:
        try:
            if path.is_file():
                info = path.stat()
                result[path] = (info.st_ino, info.st_mtime_ns, info.st_size)
            elif path == config and (path.exists() or path.is_symlink()):
                result[path] = None
        except FileNotFoundError:
            continue
    return result


def watch(app, run, pause=time.sleep):
    built = snapshot(app)
    run()
    while True:
        pause(0.4)
        current = snapshot(app)
        if current == built:
            continue
        pause(0.25)
        if snapshot(app) == current:
            built = current
            run()


def main():
    parser = argparse.ArgumentParser(prog='plasma watch')
    parser.add_argument('platform', choices=['ios', 'android'])
    parser.add_argument('app', type=Path)
    parser.add_argument('device', nargs='?')
    args = parser.parse_args()
    app = args.app.resolve()
    if not (app / 'src/package.blood').is_file():
        parser.error(f'Missing {app}/src/package.blood')
    command = [Path(__file__).with_name('plasma'), 'run', args.platform, app]
    if args.device:
        command.append(args.device)

    def build():
        result = subprocess.run(command)
        if result.returncode:
            print('Build or launch failed. Save to retry.', flush=True)
        else:
            print('Watching for changes. Press Ctrl+C to stop.', flush=True)

    try:
        watch(app, build)
    except KeyboardInterrupt:
        return


if __name__ == '__main__':
    main()
