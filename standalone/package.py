import json
from pathlib import Path
import plistlib
import re
import sys
import xml.etree.ElementTree as ET

root = Path(__file__).resolve().parent
modules = {
    'camera': ('ExpoCamera', 'NSCameraUsageDescription'),
    'microphone': ('audio', 'NSMicrophoneUsageDescription'),
    'location': ('location', 'NSLocationWhenInUseUsageDescription'),
    'biometrics': ('biometrics', 'NSFaceIDUsageDescription'),
    'motion': ('sensors', 'NSMotionUsageDescription'),
    'notifications': ('notifications', None),
}
android = 'http://schemas.android.com/apk/res/android'
ET.register_namespace('android', android)
prefix = '{' + android + '}'

def read_profile(path):
    profile = json.loads(path.read_text(encoding='utf8'))
    if not isinstance(profile, dict) or profile.keys() - {'permissions', 'version', 'build', 'shortcuts'}:
        raise ValueError('Expected an object with optional permissions, version, build and shortcuts')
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
    return permissions, version, str(build), shortcuts

def package(platform, app, out):
    permissions, version, build, shortcuts = read_profile(app / 'plasma.json')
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
    required = {'CAMERA':'camera', 'RECORD_AUDIO':'microphone', 'USE_BIOMETRIC':'biometrics',
                'ACCESS_COARSE_LOCATION':'location', 'ACCESS_FINE_LOCATION':'location', 'POST_NOTIFICATIONS':'notifications'}
    for entry in manifest.findall('uses-permission'):
        name = entry.get(prefix+'name').split('.')[-1]
        if name not in ('INTERNET','ACCESS_NETWORK_STATE') and required[name] not in permissions:
            manifest.remove(entry)
    for feature in manifest.findall('uses-feature'):
        if feature.get(prefix+'name').split('.')[2] not in permissions:
            manifest.remove(feature)
    tree.write(out / 'AndroidManifest.xml', encoding='utf-8')

if __name__ == '__main__':
    try:
        package(sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3]))
    except (OSError, ValueError) as error:
        print('Cannot package plasma.json.', error, file=sys.stderr)
        sys.exit(2)
