import argparse
import json
from pathlib import Path

features = {
    'application': ('services', 'app.info'),
    'asset': (None, 'Build-time resources as in Tour'),
    'audio': ('audio', 'Playback and recording. Recording needs microphone permission.'),
    'battery': ('services', 'battery.state and battery.lowPower'),
    'brightness': ('services', 'screen.brightness reads the current level'),
    'calendar': ('compose', 'calendar.compose opens an event draft. Calendar reads still need Expo.'),
    'linking': (None, 'linking.url and linking.openURL'),
    'print': ('compose', 'print.text opens the system print dialog for plain text'),
    'web-browser': ('compose', 'browser.open hands an HTTPS link to the browser. No auth sessions.'),
    'camera': ('camera', 'Camera preview and capture with camera permission'),
    'clipboard': ('services', 'clipboard.hasText, clipboard.copy and clipboard.read for text'),
    'crypto': ('services', 'crypto.randomUUID and crypto.digest'),
    'device': ('services', 'device.info'),
    'document-picker': ('pickers', 'System document picker'),
    'file-system': ('services', 'Sandboxed text files via files.write, read, remove and list'),
    'font': (None, 'Bundled fonts as in Tour'),
    'haptics': (None, 'Selection, impact and notification feedback'),
    'image-manipulator': ('imageOps', 'Local image operations'),
    'image-picker': ('pickers', 'System image picker'),
    'keep-awake': ('services', 'screen.keepAwake'),
    'local-authentication': ('biometrics', 'Device authentication with biometrics permission'),
    'localization': ('services', 'locale.current, locale.preferences and locale.calendar'),
    'location': ('devices', 'Foreground location with location permission'),
    'mail-composer': ('compose', 'Open a mail composer'),
    'network': ('services', 'network.state'),
    'notifications': ('devices', 'Local notifications with notifications permission'),
    'screen-orientation': ('services', 'screen.orientation reads the current layout'),
    'secure-store': ('services', 'Secure key and value storage'),
    'sensors': ('devices', 'sensors.available and single acceleration, gyroscope and magnetometer samples with motion permission'),
    'sms': ('compose', 'Open an SMS composer'),
    'speech': ('services', 'speech.speak and speech.stop'),
    'sqlite': ('database', 'Local SQLite database'),
    'updates': ('services', 'Text content example only. Keep Expo for executable updates.'),
    'video': ('video', 'Video playback'),
    'widgets': (None, 'Home screen snapshot with widget enabled'),
}


review_permissions = {
    'expo-audio': ['microphone'],
    'expo-camera': ['camera', 'microphone'],
    'expo-local-authentication': ['biometrics'],
    'expo-location': ['location'],
    'expo-notifications': ['notifications'],
    'expo-sensors': ['motion'],
}


def inspect_manifest(manifest):
    if not isinstance(manifest, dict):
        raise ValueError('Expected a package.json object')
    packages = set()
    for key in ('dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'):
        deps = manifest.get(key, {})
        if not isinstance(deps, dict):
            raise ValueError(f'Expected an object for {key}')
        packages.update(name for name in deps if name == 'expo' or name.startswith(('expo-', '@expo/')))
    rows = []
    for name in sorted(packages):
        feature = features.get(name[5:]) if name.startswith('expo-') else None
        kit, note = feature or (None, 'Check manually or keep the Expo host')
        rows.append(dict(package=name, status='partial' if feature else 'unmapped', kit=kit, note=note, reviewPermissions=review_permissions.get(name, [])))
    kits = {row['kit'] for row in rows if row['kit']}
    if 'devices' in kits:
        kits.add('services')
    review = sorted({permission for row in rows for permission in row['reviewPermissions']})
    return dict(kits=sorted(kits), packages=rows, reviewPermissions=review)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Compare direct Expo dependencies with Plasma features')
    parser.add_argument('directory', type=Path)
    parser.add_argument('--json', action='store_true')
    args = parser.parse_args()
    try:
        report = inspect_manifest(json.loads((args.directory / 'package.json').read_text(encoding='utf-8')))
    except (OSError, ValueError) as error:
        parser.error(str(error))
    if args.json:
        print(json.dumps(report, indent=2))
    else:
        print('Direct Expo dependencies. Partial matches require porting and permission review.')
        for row in report['packages']:
            print(f"{row['status']:9} {row['package']}  {row['note']}")
        print('Suggested kits:', json.dumps(report['kits']))
        if report['reviewPermissions']:
            print('Review permissions for features you use:', ', '.join(report['reviewPermissions']))
