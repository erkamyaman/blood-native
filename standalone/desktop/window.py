import sys
import tkinter as tk
from pathlib import Path

from runtime import Runtime, pack


def px(props, key, default=0):
    n = props.get(key, default)
    return max(0, int(n)) if isinstance(n, (int, float)) else default


def color(value, fallback):
    return (
        f"#{value & 0xFFFFFF:06x}"
        if isinstance(value, int) and value >> 24
        else fallback
    )


class Window:
    def __init__(self, root, runtime):
        self.root = root
        self.runtime = runtime
        self.widgets = {}
        self.pending = None
        self.field = None
        self.size = None
        self.timers = {}
        self.error = None
        root.geometry("680x500")
        root.minsize(320, 260)
        root.bind("<Configure>", self.resize)
        root.report_callback_exception = self.failed

    def failed(self, kind, error, trace):
        self.error = error
        self.root.quit()

    def resize(self, event):
        if event.widget is self.root and self.size != (event.width, event.height):
            self.size = event.width, event.height
            self.runtime.resize(*self.size)
            self.schedule()

    def fire(self, token):
        self.timers.pop(token)
        self.runtime.step(pack(4, token))
        self.schedule()

    def schedule(self):
        for token, delay in self.runtime.timer_requests:
            if token in self.timers:
                self.root.after_cancel(self.timers.pop(token))
            if delay is not None:
                self.timers[token] = self.root.after(
                    max(0, round(delay)), self.fire, token
                )
        self.runtime.timer_requests.clear()
        if self.pending is None and (self.runtime.dirty or self.runtime.focus_requests):
            self.pending = self.root.after_idle(self.render)

    def tap(self, i):
        button = self.widgets[i]
        self.runtime.tap(
            i,
            button.winfo_rootx() - self.root.winfo_rootx(),
            button.winfo_rooty() - self.root.winfo_rooty(),
            button.winfo_width(),
            button.winfo_height(),
        )
        self.schedule()

    def change(self, i, value):
        self.runtime.change(i, value)
        self.schedule()

    def field_event(self, i, name):
        if name == "topFocus":
            if self.field == i:
                return
            self.field = i
        elif name == "topBlur":
            if self.field != i:
                return
            self.field = None
        self.runtime.field_event(i, name)
        self.schedule()

    def text(self, i):
        node = self.runtime.nodes[i]
        return node["props"].get("text", "") + "".join(
            self.text(child) for child in node["children"]
        )

    def build(self, parent, i):
        node = self.runtime.nodes[i]
        props, children = node["props"], node["children"]
        style = dict(props)
        button = props.get("accessibilityRole") == "button"
        if button and children:
            style.update(self.runtime.nodes[children[0]]["props"])
        bg = color(props.get("backgroundColor"), parent.cget("bg"))
        fg = color(style.get("color"), "#202125")
        weight = (
            "bold"
            if str(style.get("fontWeight")) in ("600", "700", "800", "900", "bold")
            else "normal"
        )
        font = ("Helvetica", -max(1, px(style, "fontSize", 16)), weight)
        state = "disabled" if props.get("disabled") else "normal"
        frame = tk.Frame(parent, bg=bg)
        if button:
            w = tk.Button(
                frame,
                text=self.text(i),
                command=lambda: self.tap(i),
                font=font,
                state=state,
                bg=bg,
                fg=fg,
                relief="flat",
                borderwidth=0,
                padx=px(props, "paddingHorizontal"),
                pady=px(props, "paddingVertical"),
            )
            if sys.platform == "darwin":
                w.configure(fg="#202125")
        elif node["kind"] == "Paragraph":
            w = tk.Label(
                frame, text=self.text(i), bg=bg, fg=fg, font=font, padx=0, pady=0
            )
        elif node["kind"] == "TextInput":
            value = tk.StringVar(frame, props.get("text", ""))
            w = tk.Entry(
                frame,
                textvariable=value,
                font=font,
                show="*" if props.get("secureTextEntry") else "",
                state="normal" if props.get("editable", True) else "disabled",
            )
            w.value = value
            w.bind("<FocusIn>", lambda _: self.field_event(i, "topFocus"))
            w.bind("<FocusOut>", lambda _: self.field_event(i, "topBlur"))
            w.bind("<Return>", lambda _: self.field_event(i, "topSubmitEditing"))
            value.trace_add(
                "write", lambda name, *_: self.change(i, self.root.getvar(name))
            )
        elif node["kind"] == "Switch":
            value = tk.BooleanVar(frame, props.get("value", False))
            w = tk.Checkbutton(
                frame,
                variable=value,
                bg=bg,
                state=state,
                command=lambda: self.change(i, value.get()),
            )
            w.value = value
        elif node["kind"] in ("View", "RNCSafeAreaProvider"):
            w = tk.Frame(frame, bg=bg)
            row = props.get("flexDirection") == "row"
            h = px(props, "paddingHorizontal", px(props, "padding"))
            v = px(props, "paddingVertical", px(props, "padding"))
            box = tk.Frame(w, bg=bg)
            center = props.get("justifyContent") == "center"
            box.pack(
                expand=True,
                anchor="center" if center else ("w" if row else "n"),
                fill=("y" if row else "x") if center else "both",
                padx=(px(props, "paddingLeft", h), px(props, "paddingRight", h)),
                pady=(px(props, "paddingTop", v), px(props, "paddingBottom", v)),
            )
            for index, child in enumerate(children):
                item = self.build(box, child)
                gap = (px(props, "gap") if index else 0, 0)
                flex = px(self.runtime.nodes[child]["props"], "flex")
                fill = (
                    "none"
                    if props.get("alignItems") == "center"
                    else ("y" if row else "x")
                )
                item.pack(
                    side="left" if row else "top",
                    expand=bool(flex),
                    fill="both" if flex else fill,
                    padx=gap if row else 0,
                    pady=0 if row else gap,
                )
        else:
            raise ValueError("Unsupported desktop view " + node["kind"])
        self.widgets[i] = w
        w.pack(fill="both", expand=True)
        if px(props, "width") or px(props, "height"):
            frame.pack_propagate(False)
            frame.configure(
                width=px(props, "width", w.winfo_reqwidth()),
                height=px(props, "height", w.winfo_reqheight()),
            )
        return frame

    def render(self):
        self.pending = None
        self.runtime.dirty = False
        focused = self.root.focus_get() or self.root.focus_lastfor()
        key = next((i for i, w in self.widgets.items() if focused is w), None)
        cursor = focused.index("insert") if isinstance(focused, tk.Entry) else None
        selection = None
        if isinstance(focused, tk.Entry):
            if focused.selection_present():
                selection = focused.index("sel.first"), focused.index("sel.last")
            focused.unbind("<FocusOut>")
        for child in self.root.winfo_children():
            child.destroy()
        self.widgets.clear()
        self.build(self.root, self.runtime.root).pack(fill="both", expand=True)
        target = key
        for command, slot in self.runtime.focus_requests:
            if command == "focus" and isinstance(self.widgets.get(slot), tk.Entry):
                target = slot
            elif command == "blur" and target == slot:
                target = None
        self.runtime.focus_requests.clear()
        if self.field is not None and self.field != target:
            self.field_event(self.field, "topBlur")
        if target != key:
            if target in self.widgets:
                self.widgets[target].bind(
                    "<Map>", lambda event: event.widget.focus_set()
                )
            else:
                self.root.focus_set()
            return
        if key in self.widgets:
            widget = self.widgets[key]
            widget.focus_set()
            if cursor is not None and isinstance(widget, tk.Entry):
                widget.icursor(cursor)
                if selection:
                    widget.selection_range(*selection)
        if self.field not in self.widgets:
            self.field = None


def smoke(window, title):
    def find(kind, text=None):
        window.root.update()
        if window.error:
            raise window.error
        return next(
            w
            for w in window.widgets.values()
            if isinstance(w, kind)
            and w.winfo_ismapped()
            and (text is None or w.cget("text") == text)
        )

    if title.lower() == "form":
        window.root.after(500, window.root.quit)
        window.root.mainloop()
        for letter in "Ada":
            find(tk.Entry).insert("end", letter)
        find(tk.Label, "Welcome, Ada")
        field = find(tk.Entry)
        for _ in range(40):
            field.focus_force()
            window.root.after(50, window.root.quit)
            window.root.mainloop()
            field = find(tk.Entry)
            if window.root.focus_get() is field and window.field is not None:
                break
        else:
            raise RuntimeError("Field never received focus")
        field.selection_range(0, 2)
        window.root.geometry("740x530")
        window.root.after(200, window.root.quit)
        window.root.mainloop()
        field = find(tk.Entry)
        if not field.selection_present() or field.index("sel.last") != 2:
            raise RuntimeError("Resize lost text selection")
        field.focus_force()
        field.event_generate("<Return>")
        find(tk.Label, "Welcome, Ada")
        if window.field is not None:
            raise RuntimeError("Submit did not dismiss focus")
        find(tk.Label, "Notifications paused")
        find(tk.Checkbutton).invoke()
        find(tk.Label, "Pause notifications")
        find(tk.Checkbutton).invoke()
        find(tk.Label, "Notifications paused")
        find(tk.Button, "Reset").invoke()
        find(tk.Label, "Welcome")
        window.root.after(150, window.root.quit)
        window.root.mainloop()
        field = find(tk.Entry)
        if window.root.focus_lastfor() is not field:
            raise RuntimeError("Reset did not focus name")
        if find(tk.Checkbutton).value.get() or find(tk.Entry).get():
            raise RuntimeError("Reset did not clear the form")
    else:
        for label, value in [("More", "1"), ("More", "2"), ("Less", "1")]:
            find(tk.Button, label).invoke()
            find(tk.Label, value)
        window.root.geometry("840x560")
        window.root.after(200, window.root.quit)
        window.root.mainloop()
        find(tk.Label, "1")
        if window.size != (840, 560):
            raise RuntimeError(f"Resize failed: {window.size}")
    print("Desktop smoke passed", title)


def main():
    if getattr(sys, "frozen", False):
        ext = {"win32": ".dll", "darwin": ".dylib"}.get(sys.platform, ".so")
        library = str(Path(sys._MEIPASS) / ("app" + ext))
        title = Path(sys.executable).stem
    else:
        library, title = sys.argv[1:3]
    root = tk.Tk()
    root.title(title)
    root.configure(bg="#fafafa")
    runtime = Runtime(library)
    try:
        window = Window(root, runtime)
        if "--smoke" in sys.argv:
            smoke(window, title)
        else:
            root.mainloop()
        if window.error:
            raise window.error
    finally:
        runtime.close()


if __name__ == "__main__":
    main()
