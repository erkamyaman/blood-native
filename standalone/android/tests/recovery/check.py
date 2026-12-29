import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

app, scheme = sys.argv[1:]
component = app + '/dev.bloodnative.tour.MainActivity'
failure = 'The app stopped responding'

def adb(*args):
    return subprocess.check_output(['adb', *args], timeout=30).decode().strip()

def screen(*labels):
    deadline = time.monotonic() + 12
    while time.monotonic() < deadline:
        xml = adb('exec-out', 'uiautomator', 'dump', '/dev/tty')
        tree = ET.fromstring(xml[:xml.index('</hierarchy>') + 12])
        items = {node.get('text').lower(): node for node in tree.iter('node')
                 if node.get('package') == app and node.get('text')}
        if all(label.lower() in items for label in labels):
            return items
    raise AssertionError(f'Expected {labels}, found {list(items)}')

def tap(items, label):
    node = items[label.lower()]
    left, top, right, bottom = map(int, re.findall(r'-?\d+', node.get('bounds')))
    adb('shell', 'input', 'tap', str((left + right) // 2), str((top + bottom) // 2))
    time.sleep(0.5)

adb('shell', 'am', 'start', '-W', '-S', '-n', component, '-d', scheme + '://broken')
tap(screen('Listen'), 'Listen')
def relaunch():
    pid = adb('shell', 'pidof', app)
    items = screen(failure, 'Settings', 'Close')
    if 'restart' in items:
        raise AssertionError('Offered restart after cleanup failed')
    tap(items, 'Close')
    log = adb('logcat', '-d', '--pid=' + pid, 'Plasma:E', 'WindowManager:E', '*:S')
    if 'Blood trapped during step: trap: bounds_check' not in log or 'WindowLeaked' in log:
        raise AssertionError(log)
    adb('shell', 'am', 'start', '-W', '-S', '-n', component)
    if not pid or adb('shell', 'pidof', app) == pid:
        raise AssertionError('Expected a fresh process')
    tap(screen('Listen'), 'Listen')
    tap(screen('Count 0', 'More'), 'More')
    screen('Count 1')

relaunch()
tap(screen('Count 1', 'Ask'), 'Ask')
relaunch()
adb('shell', 'am', 'start', '-W', '-n', component, '-d', 'other://broken')
screen('Count 1', 'More')
for count in (2, 3):
    adb('shell', 'am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-d', scheme + '://more', '-p', app)
    screen(f'Count {count}', 'More')
adb('shell', 'am', 'start', '-W', '-S', '-n', component, '-d', scheme + '://more')
screen('Listen')
adb('shell', 'am', 'start', '-W', '-n', component, '-d', scheme + '://broken')
tap(screen('Listen'), 'Listen')
screen('Count 1')
print('Preserved the launch link and ignored a warm link before subscription')
print('Two warm links reached the active screen exactly once each')
print('Recovered in a fresh process after a launch link and a timer trap with an alert open')
