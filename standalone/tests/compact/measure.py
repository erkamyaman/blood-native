from pathlib import Path
from zipfile import ZipFile
import sys

def size(path):
    if path.is_dir():
        return sum(f.stat().st_size for f in path.rglob('*') if f.is_file())
    return path.stat().st_size

def measure(path, minimal=False):
    if path.suffix == '.apk':
        with ZipFile(path) as package:
            names = set(package.namelist())
            for library in ('bloodapp', 'bloodnative', 'layout'):
                assert f'lib/arm64-v8a/lib{library}.so' in names, library
            assert 'res/xml/plasma_widget.xml' not in names
            dex = package.read('classes.dex')
            assert b'Landroid/bluetooth/le/ScanCallback;' not in dex
            assert b'Landroid/nfc/NfcAdapter;' not in dex
            if minimal:
                for radio in ('BluetoothLE', 'TagReader', 'Renderer$SystemPlayback'):
                    assert f'Ldev/bloodnative/tour/{radio};'.encode() not in dex, radio
            assert ('assets/ZXing-LICENSE.txt' in names) != minimal
            assert (b'QRCodeReader;' in dex) != minimal
            for component in ('Services', 'Audio', 'Biometrics', 'ImageOps', 'Pickers', 'DeviceServices',
                              'Database', 'Compose', 'Renderer$Film', 'Renderer$Vector', 'LiquidView', 'CameraView'):
                assert (f'Ldev/bloodnative/tour/{component};'.encode() in dex) != minimal, component
            return size(path), sum(f.file_size for f in package.infolist())
    assert not (path / 'PlugIns/PlasmaWidget.appex').exists()
    assert (b'blood.native.storage' in (path / 'Tour').read_bytes()) != minimal
    assert (path / 'Info.plist').is_file()
    return (size(path),)

if __name__ == '__main__':
    before = measure(Path(sys.argv[1]))
    after = measure(Path(sys.argv[2]), sys.argv[3:] == ['--minimal'])
    assert len(before) == len(after)
    for base, compact in zip(before, after):
        print(f'{base} to {compact} bytes ({100 * (1 - compact / base):.1f}% smaller)')
        assert compact < base * 0.85, 'Expected at least 15% less than the default Counter build'
