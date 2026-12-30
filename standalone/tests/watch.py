from pathlib import Path
import runpy
import tempfile
import unittest

module = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'watch.py'))


class WatchTest(unittest.TestCase):
    def test_removing_invalid_config_retries_build(self):
        for kind in ('directory', 'dangling link'):
            with self.subTest(kind=kind), tempfile.TemporaryDirectory() as directory:
                app = Path(directory)
                config = app / 'plasma.json'
                if kind == 'directory':
                    config.mkdir()
                else:
                    config.symlink_to('missing')
                builds = []

                def run():
                    invalid = config.is_dir() or config.is_symlink()
                    builds.append(invalid)
                    return 2 if invalid else 0

                def edits():
                    if config.is_symlink():
                        config.unlink()
                    else:
                        config.rmdir()
                    yield
                    yield
                    yield

                steps = edits()
                with self.assertRaises(StopIteration):
                    module['watch'](app, run, lambda _: next(steps))
                self.assertEqual(builds, [True, False])

    def test_config_link_tracks_target(self):
        with tempfile.TemporaryDirectory() as directory:
            app = Path(directory)
            target = app / 'config'
            target.write_text('{}')
            (app / 'plasma.json').symlink_to(target)
            before = module['snapshot'](app)
            target.write_text('{"name":"new"}')
            self.assertNotEqual(before, module['snapshot'](app))

    def test_batch_and_retry(self):
        with tempfile.TemporaryDirectory() as directory:
            app = Path(directory)
            src = app / 'src'
            src.mkdir()
            source = src / 'main.blood'
            source.write_text('a')
            builds = []

            def run():
                builds.append(source.read_text())
                if len(builds) == 1:
                    source.write_text('bad edit')
                return 1 if len(builds) == 1 else 0

            def edits():
                yield
                source.write_text('fixed')
                yield
                yield
                yield
                (app / 'unrelated').touch()
                yield
                (app / 'plasma.json').write_text('{}')
                yield
                yield
                source.rename(src / 'other.blood')
                source.write_text('new')
                yield
                yield

            steps = edits()
            with self.assertRaises(StopIteration):
                module['watch'](app, run, lambda _: next(steps))
            self.assertEqual(builds, ['a', 'fixed', 'fixed', 'new'])


if __name__ == '__main__':
    unittest.main()
