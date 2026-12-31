import struct
import sys
from pathlib import Path

from PySide6.QtCore import Qt
from PySide6.QtWidgets import (
    QApplication,
    QCheckBox,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QPushButton,
    QVBoxLayout,
    QWidget,
)
from runtime import Runtime


def px(props, key, default=0):
    n = props.get(key, default)
    return max(0, int(n)) if isinstance(n, (int, float)) else default


def color(n):
    return f"rgba({n >> 16 & 255},{n >> 8 & 255},{n & 255},{n >> 24})"


class Window(QWidget):
    def __init__(self, runtime, title):
        super().__init__()
        self.runtime = runtime
        self.body = None
        self.error = None
        self.setWindowTitle(title)
        self.resize(680, 500)
        self.setMinimumSize(320, 260)
        self.layoutBox = QVBoxLayout(self)
        self.layoutBox.setContentsMargins(0, 0, 0, 0)

    def text(self, i):
        node = self.runtime.nodes[i]
        return node["props"].get("text", "") + "".join(
            self.text(child) for child in node["children"]
        )

    def build(self, i):
        node = self.runtime.nodes[i]
        props, children = node["props"], node["children"]
        style = dict(props)
        if props.get("accessibilityRole") == "button":
            w = QPushButton(self.text(i))
            w.clicked.connect(lambda: self.redraw(i))
            if children:
                style.update(self.runtime.nodes[children[0]]["props"])
            w.setEnabled(not props.get("disabled", False))
        elif node["kind"] == "TextInput":
            w = QLineEdit(props.get("text", ""))
            w.setPlaceholderText(props.get("placeholder", ""))
            w.setEnabled(props.get("editable", True))
            if props.get("secureTextEntry"):
                w.setEchoMode(QLineEdit.Password)
            w.textEdited.connect(lambda text: self.redraw(i, text))
        elif node["kind"] == "Switch":
            w = QCheckBox()
            w.setFixedWidth(w.sizeHint().width())
            w.setChecked(props.get("value", False))
            w.setEnabled(not props.get("disabled", False))
            w.clicked.connect(lambda checked: self.redraw(i, checked))
        elif node["kind"] == "Paragraph":
            w = QLabel()
            w.setTextFormat(Qt.PlainText)
            w.setText(self.text(i))
        elif node["kind"] in ("View", "RNCSafeAreaProvider"):
            w = QWidget()
            row = props.get("flexDirection") == "row"
            layout = QHBoxLayout(w) if row else QVBoxLayout(w)
            h = px(props, "paddingHorizontal", px(props, "padding"))
            v = px(props, "paddingVertical", px(props, "padding"))
            layout.setContentsMargins(
                px(props, "paddingLeft", h),
                px(props, "paddingTop", v),
                px(props, "paddingRight", h),
                px(props, "paddingBottom", v),
            )
            layout.setSpacing(px(props, "gap"))
            center = props.get("justifyContent") == "center"
            if center:
                layout.addStretch()
            for child in children:
                widget = self.build(child)
                layout.addWidget(widget, px(self.runtime.nodes[child]["props"], "flex"))
                if props.get("alignItems") == "center":
                    layout.setAlignment(
                        widget, Qt.AlignVCenter if row else Qt.AlignHCenter
                    )
            if center:
                layout.addStretch()
        else:
            raise ValueError("Unsupported desktop view " + node["kind"])
        w.setObjectName(f"node{i}")
        rules = []
        if isinstance(w, QLineEdit):
            rules.extend(
                [
                    "background-color:#f7f7f8",
                    "color:#212124",
                    "placeholder-text-color:#606068",
                    "padding:0 12px",
                    "border:1px solid #bdbdc6",
                    "border-radius:8px",
                ]
            )
        for key, css in [("backgroundColor", "background-color"), ("color", "color")]:
            if isinstance(style.get(key), int):
                rules.append(f"{css}:{color(style[key])}")
        for key, css in [("fontSize", "font-size"), ("borderRadius", "border-radius")]:
            if key in style:
                rules.append(f"{css}:{px(style, key)}px")
        if "fontWeight" in style and str(style["fontWeight"]).isdigit():
            rules.append(f"font-weight:{int(style['fontWeight'])}")
        if isinstance(w, QPushButton):
            rules.extend(
                [
                    "border:1px solid transparent",
                    f"padding:{px(props, 'paddingVertical')}px {px(props, 'paddingHorizontal')}px",
                ]
            )
        ident = "#" + w.objectName()
        w.setStyleSheet(
            ident
            + "{"
            + ";".join(rules)
            + "}"
            + ident
            + ":focus{border:1px solid #888}"
            + ident
            + ":pressed{background:#6f1625}"
        )
        w.setAttribute(Qt.WA_StyledBackground)
        if px(props, "width"):
            w.setFixedWidth(px(props, "width"))
        if px(props, "height"):
            w.setFixedHeight(px(props, "height"))
        return w

    def resizeEvent(self, event):
        self.redraw()

    def redraw(self, target=None, value=None):
        if self.error:
            return
        try:
            current = self.focusWidget()
            focus_name = current.objectName() if current else ""
            cursor = (
                current.cursorPosition() if isinstance(current, QLineEdit) else None
            )
            if value is not None:
                self.runtime.change(target, value)
            elif target is not None:
                button = self.body.findChild(QPushButton, f"node{target}")
                point = button.mapTo(self, button.rect().topLeft())
                self.runtime.tap(
                    target, point.x(), point.y(), button.width(), button.height()
                )
            else:
                self.runtime.resize(
                    self.width(), self.height(), self.devicePixelRatioF()
                )
            fresh = self.build(self.runtime.root)
        except (
            ValueError,
            KeyError,
            IndexError,
            RuntimeError,
            TypeError,
            struct.error,
        ) as exc:
            self.error = str(exc)
            fresh = QLabel(self.error)
            fresh.setTextFormat(Qt.PlainText)
        if self.body:
            self.layoutBox.removeWidget(self.body)
            self.body.hide()
            self.body.deleteLater()
        self.body = fresh
        self.layoutBox.addWidget(fresh)
        if target is not None or focus_name:
            focus = fresh.findChild(
                QWidget, f"node{target}" if target is not None else focus_name
            )
            if focus:
                focus.setFocus()
                if isinstance(focus, QLineEdit) and cursor is not None:
                    focus.setCursorPosition(
                        min(cursor, len(focus.text().encode("utf-16-le")) // 2)
                    )


def main():
    app = QApplication([])
    app.styleHints().setColorScheme(Qt.ColorScheme.Light)
    if getattr(sys, "frozen", False):
        ext = {"win32": ".dll", "darwin": ".dylib"}.get(sys.platform, ".so")
        library = str(Path(sys._MEIPASS) / ("app" + ext))
        title = Path(sys.executable).stem
    else:
        library, title = sys.argv[1:3]
    runtime = Runtime(library)
    try:
        window = Window(runtime, title)
        window.show()
        if "--smoke" in sys.argv:
            app.processEvents()
            from PySide6.QtTest import QTest

            if title.lower() == "form":
                if window.error:
                    raise RuntimeError(window.error)
                for letter in "Ada":
                    QTest.keyClicks(window.body.findChild(QLineEdit), letter)
                    app.processEvents()
                assert window.body.findChild(QLabel).text() == "Welcome, Ada"
                window.body.findChild(QCheckBox).click()
                app.processEvents()
                assert "Notifications paused" in [
                    w.text() for w in window.body.findChildren(QLabel)
                ]
                window.body.findChild(QPushButton).click()
                app.processEvents()
                assert not window.body.findChild(QCheckBox).isChecked()
                assert not window.body.findChild(QLineEdit).text()

                window.close()
                print("Passed desktop input, switch and reset checks")
                return 0
            for label, value in [("More", "1"), ("More", "2"), ("Less", "1")]:
                if window.error:
                    raise RuntimeError(window.error)
                button = next(
                    b
                    for b in window.body.findChildren(QPushButton)
                    if b.text() == label
                )
                QTest.mouseClick(button, Qt.LeftButton)
                app.processEvents()
                if value not in [w.text() for w in window.body.findChildren(QLabel)]:
                    raise RuntimeError(window.error or "Unexpected counter state")
            window.resize(840, 560)
            app.processEvents()
            assert window.body.findChild(QLabel).text() == "1"
            print("Passed desktop button, redraw and resize checks")
            window.close()
            return 0
        return app.exec()
    finally:
        runtime.close()


if __name__ == "__main__":
    sys.exit(main())
