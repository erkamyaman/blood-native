import json
from pathlib import Path
import plistlib
import re
import sys
import xml.etree.ElementTree as ET

root = Path(__file__).resolve().parent
modules = {
    'bluetooth': ('bluetooth', 'NSBluetoothAlwaysUsageDescription'),
    'nfc': ('nfc', 'NFCReaderUsageDescription'),
    'camera': ('ExpoCamera', 'NSCameraUsageDescription'),
    'microphone': ('audio', 'NSMicrophoneUsageDescription'),
    'location': ('location', 'NSLocationWhenInUseUsageDescription'),
    'biometrics': ('biometrics', 'NSFaceIDUsageDescription'),
    'motion': ('sensors', 'NSMotionUsageDescription'),
    'notifications': ('notifications', None),
}
kits = {
    'services': 'Services', 'database': 'Database', 'devices': 'DeviceServices', 'pickers': 'Pickers',
    'audio': 'Audio', 'imageOps': 'ImageOps', 'compose': 'Compose',
    'biometrics': 'Biometrics', 'camera': 'Camera',
    'video': 'FilmView', 'vector': 'VectorView', 'liquid': 'LiquidView',
}
permission_kits = {
    'microphone': 'audio', 'camera': 'camera', 'biometrics': 'biometrics',
    'motion': 'devices', 'location': 'devices', 'notifications': 'devices',
}

android = 'http://schemas.android.com/apk/res/android'
ET.register_namespace('android', android)
prefix = '{' + android + '}'

def read_profile(path):
    profile = json.loads(path.read_text(encoding='utf8'))
    if not isinstance(profile, dict) or profile.keys() - {'permissions', 'version', 'build', 'shortcuts', 'kits', 'widget'}:
        raise ValueError('Expected an object with optional permissions, version, build, shortcuts, kits and widget')
    permissions = profile.get('permissions', {})
    if not isinstance(permissions, dict) or permissions.keys() - modules.keys():
        raise ValueError('Allowed permissions are ' + ', '.join(modules))
    for name, message in permissions.items():
        if not isinstance(message, str) or not message.strip():
            raise ValueError('Provide a purpose for ' + name)
    version = profile.get('version', '0.1.0')
    build = profile.get('build', 1)
    if not isinstance(version, str) or not re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+', version):
        raise ValueError('Use a version like 1.0.0')
    if type(build) is not int or not 1 <= build <= 2100000000:
        raise ValueError('Use a positive build number up to 2100000000')
    shortcuts = profile.get('shortcuts', {})
    if not isinstance(shortcuts, dict) or any(not re.fullmatch('[a-z]', key) or not isinstance(label, str) or not label.strip() for key, label in shortcuts.items()):
        raise ValueError('Use lowercase shortcut letters with a title')
    widget = profile.get('widget', False)
    if not isinstance(widget, bool):
        raise ValueError('Set widget to true or false')
    selected = profile.get('kits', list(kits))
    if not isinstance(selected, list) or any(not isinstance(k, str) or k not in kits for k in selected):
        raise ValueError('Choose kits from ' + ', '.join(kits))
    if len(selected) != len(set(selected)):
        raise ValueError('Remove duplicate kits')
    active = set(selected) | {permission_kits[name] for name in permissions if name in permission_kits}
    if 'devices' in active:
        active.add('services')
    return permissions, version, str(build), shortcuts, active, widget


def plan(app):
    profile = app / 'plasma.json'
    return read_profile(profile)[4] if profile.is_file() else set(kits)


def build_kits(app, out, platform):
    profile = app / 'plasma.json'
    permissions, _, _, _, active, widget = read_profile(profile) if profile.is_file() else ({}, None, None, {}, set(kits), False)
    radios = {'bluetooth':'BluetoothLE', 'nfc':'TagReader'}
    (out / 'radios.txt').write_text(''.join(name+'\n' for key, name in radios.items() if key in permissions))
    (out / 'widget.txt').write_text('enabled' if widget else 'disabled')
    disabled = sorted(kits[k] for k in kits.keys() - active)
    (out / 'disabled.txt').write_text(''.join(name + '\n' for name in disabled))
    if platform == 'ios':
        return
    classes = {
        'Camera': ['CameraView*', 'QR'],
        'FilmView': ['Renderer$Film*', 'Renderer$Playback', 'Renderer$SystemPlayback*'],
        'VectorView': ['Renderer$Vector*'],
    }
    prefix = 'dev.bloodnative.tour.'
    omitted = [prefix + c for name in disabled for c in classes.get(name, [name+'*'])]
    omitted.extend(prefix + name + '*' for key, name in radios.items() if key not in permissions)
    keep = ['!' + name for name in omitted] + ['!' + prefix + 'MainActivity', prefix + '**']
    rules = ['-keep class ' + ','.join(keep) + ' { *; }',
             '-keep class ' + prefix + 'MainActivity { <methods>; }']
    (out / 'services.pro').write_text('\n'.join(rules)+'\n')
    flags = ['package dev.bloodnative.tour;', 'final class Kits {']
    flags.append('    static final boolean LOCATION = ' + str('location' in permissions).lower() + ';')
    for key, name in radios.items():
        flags.append(f'    static final boolean {name.upper()} = {str(key in permissions).lower()};')
    for name in kits.values():
        flags.append(f'    static final boolean {name.upper()} = {str(name not in disabled).lower()};')
    (out / 'Kits.java').write_text('\n'.join(flags + ['}', '']))


def package(platform, app, out):
    permissions, version, build, shortcuts, _, widget = read_profile(app / 'plasma.json')
    enabled = sorted(modules[name][0] for name in permissions)
    if platform == 'ios':
        info = plistlib.loads((root / 'ios/Info.plist').read_bytes())
        info.pop('UIAppFonts', None)
        if shortcuts:
            info['PlasmaShortcuts'] = shortcuts
        info.update(CFBundleVersion=build, CFBundleShortVersionString=version, PlasmaModules=enabled)
        for name, (_, key) in modules.items():
            if key and name in permissions:
                info[key] = permissions[name]
            elif key:
                info.pop(key, None)
        (out / 'Info.plist').write_bytes(plistlib.dumps(info))
        return
    if platform != 'android':
        raise ValueError('Expected ios or android')
    tree = ET.parse(root / 'android/AndroidManifest.xml')
    manifest = tree.getroot()
    manifest.set(prefix + 'versionName', version)
    manifest.set(prefix + 'versionCode', build)
    application = manifest.find('application')
    ET.SubElement(application, 'meta-data', {prefix+'name':'plasma.modules', prefix+'value':'enabled,' + ','.join(enabled)})
    if shortcuts:
        ET.SubElement(application, 'meta-data', {prefix+'name':'plasma.shortcuts', prefix+'value':','.join(shortcuts)})
    if 'notifications' not in permissions:
        application.remove(application.find('receiver'))
    if widget:
        receiver = ET.SubElement(application, 'receiver', {prefix+'name':'.PlasmaWidget', prefix+'exported':'false'})
        events = ET.SubElement(receiver, 'intent-filter')
        ET.SubElement(events, 'action', {prefix+'name':'android.appwidget.action.APPWIDGET_UPDATE'})
        ET.SubElement(receiver, 'meta-data', {prefix+'name':'android.appwidget.provider', prefix+'resource':'@xml/plasma_widget'})
    required = {'CAMERA':'camera', 'RECORD_AUDIO':'microphone', 'USE_BIOMETRIC':'biometrics',
                'ACCESS_COARSE_LOCATION':'location', 'ACCESS_FINE_LOCATION':'location', 'POST_NOTIFICATIONS':'notifications'}
    for entry in manifest.findall('uses-permission'):
        name = entry.get(prefix+'name').split('.')[-1]
        if name not in ('INTERNET','ACCESS_NETWORK_STATE') and required[name] not in permissions:
            manifest.remove(entry)
    for feature in manifest.findall('uses-feature'):
        if feature.get(prefix+'name').split('.')[2] not in permissions:
            manifest.remove(feature)
    if 'bluetooth' in permissions:
        for name in ('BLUETOOTH', 'BLUETOOTH_ADMIN', 'ACCESS_FINE_LOCATION'):
            if name == 'ACCESS_FINE_LOCATION' and 'location' in permissions:
                continue
            ET.SubElement(manifest, 'uses-permission', {prefix+'name':'android.permission.'+name, prefix+'maxSdkVersion':'30'})
        scan = ET.SubElement(manifest, 'uses-permission', {prefix+'name':'android.permission.BLUETOOTH_SCAN'})
        if 'location' not in permissions:
            scan.set(prefix+'usesPermissionFlags', 'neverForLocation')
        ET.SubElement(manifest, 'uses-permission', {prefix+'name':'android.permission.BLUETOOTH_CONNECT'})
        ET.SubElement(manifest, 'uses-feature', {prefix+'name':'android.hardware.bluetooth_le', prefix+'required':'false'})
    if 'nfc' in permissions:
        ET.SubElement(manifest, 'uses-permission', {prefix+'name':'android.permission.NFC'})
        ET.SubElement(manifest, 'uses-feature', {prefix+'name':'android.hardware.nfc', prefix+'required':'false'})
    tree.write(out / 'AndroidManifest.xml', encoding='utf-8')

if __name__ == '__main__':
    try:
        app = Path(sys.argv[2])
        if sys.argv[1] == 'kits':
            active = plan(app)
            print('Included kits  ' + (', '.join(sorted(active)) or 'none'))
            print('Excluded kits  ' + (', '.join(sorted(kits.keys() - active)) or 'none'))
        elif sys.argv[1] == 'build-kits':
            build_kits(app, Path(sys.argv[3]), sys.argv[4])
        else:
            package(sys.argv[1], app, Path(sys.argv[3]))
    except (OSError, ValueError) as error:
        print('Cannot package plasma.json.', error, file=sys.stderr)
        sys.exit(2)
