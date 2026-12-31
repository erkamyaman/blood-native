from pathlib import Path
import plistlib
import sys

out = Path(sys.argv[1])
app = out / 'Tour.app'
info = plistlib.loads((app / 'Info.plist').read_bytes())
identifier = info['CFBundleIdentifier']
group = 'group.' + identifier
info['PlasmaWidgetGroup'] = group
(app / 'Info.plist').write_bytes(plistlib.dumps(info))
widget = {k: info[k] for k in ('CFBundleVersion','CFBundleShortVersionString','MinimumOSVersion','PlasmaWidgetGroup','CFBundleName')}
widget.update(CFBundleIdentifier=identifier+'.widget', CFBundleDisplayName=info['CFBundleName'],
              CFBundleExecutable='PlasmaWidget', CFBundlePackageType='XPC!',
              NSExtension={'NSExtensionPointIdentifier':'com.apple.widgetkit-extension'})
for key in ('CFBundleSupportedPlatforms','UIDeviceFamily'):
    if key in info:
        widget[key] = info[key]
(app / 'PlugIns/PlasmaWidget.appex/Info.plist').write_bytes(plistlib.dumps(widget))
for name, bundle in [('identifier', info), ('widget', widget)]:
    entitlements = {'application-identifier':bundle['CFBundleIdentifier'], 'com.apple.security.application-groups':[group]}
    (out / (name+'.plist')).write_bytes(plistlib.dumps(entitlements))
