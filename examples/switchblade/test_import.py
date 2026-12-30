from import_pack import generate
import unittest


class ImportPack(unittest.TestCase):
    def source(self, **changes):
        command = dict(name="search", title="Find", url="https://example.org/")
        command.update(changes)
        return generate([dict(schema=1, slug="test", commands=[command])])

    def test_links(self):
        self.assertIn('"test.search"', self.source())
        self.assertIn('"?"', self.source(url="https://example.org/?q={arg}", arg="Query"))

    def test_rejects_unsafe_commands(self):
        for bad in [dict(url='https://example.org/?q=#{arg}', arg='Query'),
                    dict(url="file:///etc/hosts"), dict(title='$name'), dict(argv=['open']),
                    dict(url='https://example.org/{clipboard}'), dict(url='https://example.org/?q={arg}'),
                    dict(url='https://{arg}', arg='Host'), dict(url='https://example.org/"')]:
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                self.source(**bad)


if __name__ == "__main__":
    unittest.main()
