import ctypes as c
import json
import struct
import time
from datetime import datetime


def pack(*values):
    return b"".join(
        struct.pack("<f", value)
        if isinstance(value, float)
        else struct.pack("<I", value & 0xFFFFFFFF)
        for value in values
    )


class Output:
    def __init__(self, data, names):
        self.data = data
        self.at = 0
        self.names = names

    def word(self, fmt="<I"):
        (value,) = struct.unpack_from(fmt, self.data, self.at)
        self.at += 4
        return value

    def string(self):
        n = self.word()
        start = self.at
        self.at += (n + 3) & ~3
        if self.at > len(self.data):
            raise ValueError("Truncated string")
        return self.data[start : start + n].decode()

    def value(self, kind):
        if kind in (0, 2, 3, 9, 16, 17):
            return {0: None, 2: True, 3: False, 9: "auto", 16: 0, 17: "currentColor"}[
                kind
            ]
        if kind in (1, 8):
            n = self.word("<f")
            return n if kind == 1 else f"{n}%"
        if kind in (4, 6, 14, 20, 21):
            return self.string()
        if kind in (5, 15, 18):
            return self.word()
        if kind == 7:
            return self.names[self.word()]
        if kind in (10, 11, 12):
            return [self.word() for _ in range(4 if kind == 10 else 3)]
        if kind == 13:
            return [self.names[self.word()] for _ in range(self.word())]
        raise ValueError(f"Unsupported property type {kind}")


class Runtime:
    def __init__(self, path):
        self.nodes = {}
        self.listeners = {}
        self.names = {}
        self.typed = 0
        self.timer_requests = []
        self.dirty = True
        self.focus_requests = []
        self.root = None
        self.measure = None
        self.lib = c.CDLL(path)
        word, buf, size = c.c_uint32, c.c_void_p, c.c_size_t
        for name, args in {
            "bn_open": [buf, size],
            "bn_step": [word, word, buf, size, buf, size],
            "bn_rest": [word, word, buf, size],
            "bn_close": [word, word],
        }.items():
            fn = getattr(self.lib, name)
            fn.argtypes, fn.restype = args, word
        handle = (word * 2)()
        if self.lib.bn_open(handle, 8) != 1:
            raise RuntimeError("Blood runtime did not open")
        self.handle = tuple(handle)
        self.buffer = c.create_string_buffer(131072)

    def close(self):
        if self.handle:
            self.lib.bn_close(*self.handle)
            self.handle = None

    def step(self, event):
        now = time.time_ns() // 1000000
        zone = int(datetime.now().astimezone().utcoffset().total_seconds() / 60)
        data = pack(now, now >> 32, zone) + event
        result = self.lib.bn_step(
            *self.handle, data, len(data), self.buffer, len(self.buffer)
        )
        if result > 64 * 1024 * 1024 + 1:
            raise RuntimeError("Blood output too large")
        if (result & ~1) > len(self.buffer):
            self.buffer = c.create_string_buffer(result & ~1)
            result = self.lib.bn_rest(*self.handle, self.buffer, len(self.buffer))
        if result % 4 != 1 or result > len(self.buffer) + 1:
            raise RuntimeError("Blood returned an invalid frame")
        out = Output(self.buffer[: result - 1], self.names)
        while out.at < len(out.data):
            op = out.word() & 255
            if op in (2, 3, 4, 5, 6, 7, 9, 19, 20):
                self.dirty = True
            if op == 1:
                base = out.word()
                self.names.update(enumerate(out.string().split("\n"), base))
            elif op in (2, 3, 4, 5, 19):
                i = out.word()
                if op in (2, 19):
                    self.nodes[i] = {"kind": self.names[out.word()], "props": {}}
                node = self.nodes[i]
                if op != 4:
                    for _ in range(out.word()):
                        head = out.word()
                        value = out.value(head >> 16)
                        key = self.names[head & 65535]
                        if value is None:
                            node["props"].pop(key, None)
                        else:
                            node["props"][key] = value
                if op != 3:
                    node["children"] = [out.word() for _ in range(out.word())]
            elif op == 6:
                self.root = out.word()
            elif op == 7:
                self.nodes.pop(out.word(), None)
            elif op == 8:
                key = out.word()
                self.listeners[self.names[key]] = (key, out.string().split())
            elif op in (14, 23):
                token, module, method = out.word(), out.string(), out.string()
                out.string()
                if token or module != "statusbar":
                    raise ValueError(f"Unsupported desktop service {module}.{method}")
            elif op == 16:
                self.measure = out.word()
            elif op in (15, 17):
                out.word()
            elif op in (9, 20):
                slot = out.word()
                command = self.names[out.word()] if op == 9 else out.string()
                args = json.loads(out.string())
                if command == "setTextAndSelection":
                    self.nodes[slot]["props"]["text"] = args[1]
                elif command in ("focus", "blur"):
                    self.focus_requests.append((command, slot))
                elif command == "setValue":
                    self.nodes[slot]["props"]["value"] = args[0]
                else:
                    raise ValueError(f"Unsupported desktop command {command}")
            elif op == 10:
                self.timer_requests.append((out.word(), out.word("<f")))
            elif op == 11:
                self.timer_requests.append((out.word(), None))
            elif op == 13:
                out.word()
                out.word()
            else:
                raise ValueError(
                    f"Operation {op} is unavailable in the desktop preview"
                )

    def resize(self, width, height, scale=1, dark=False):
        self.step(
            pack(
                1 if self.root is None else 2,
                0,
                float(width),
                float(height),
                float(scale),
                1.0,
                int(dark),
                0,
                0,
                0,
                0,
                0,
                1,
                0,
                0,
            )
        )

    def tap(self, i, x, y, width, height):
        for event in ("topTouchStart", "topTouchEnd"):
            key, paths = self.listeners[event]
            values = {
                "touches.length": int(event == "topTouchStart"),
                "changedTouches.0.identifier": 1,
                "changedTouches.0.pageX": x + width / 2,
                "changedTouches.0.pageY": y + height / 2,
            }
            self.step(
                pack(3, key, i, len(paths))
                + b"".join(pack(1, float(values.get(p, 0))) for p in paths)
            )
            if self.measure is not None:
                slot, self.measure = self.measure, None
                if slot == i:
                    self.step(
                        pack(6, slot, float(x), float(y), float(width), float(height))
                    )

    def field_event(self, i, name):
        if name in self.listeners and i in self.nodes:
            if (
                name == "topSubmitEditing"
                and self.nodes[i]["props"].get("submitBehavior") == "blurAndSubmit"
            ):
                self.focus_requests.append(("blur", i))
            key, _ = self.listeners[name]
            self.step(pack(3, key, i, 0))

    def change(self, i, value):
        if i not in self.nodes:
            return
        key, _ = self.listeners["topChange"]
        props = self.nodes[i]["props"]
        if isinstance(value, bool):
            props["value"] = value
            self.step(pack(3, key, i, 2, 0, 1, float(value)))
        else:
            self.typed += 1
            props["text"] = value
            data = value.encode()
            self.step(
                pack(3, key, i, 3, 1, float(self.typed), 0, 2, len(data))
                + data
                + bytes(-len(data) % 4)
            )
