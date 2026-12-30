## Blood Native Studio

Studio is a desktop editor for Plasma apps. Open a screen, change its Blood code and run the tests from the same window.

### Download Studio

Choose the computer you develop on. These are early alpha builds.

- [macOS · Apple silicon](https://github.com/erkamyaman/blood-native-studio/releases/download/v0.1.0-alpha.1/Studio-macOS-arm64.zip)
- [Windows · x64](https://github.com/erkamyaman/blood-native-studio/releases/download/v0.1.0-alpha.4/Studio-Windows-x64.zip)
- [Linux · x86_64](https://github.com/erkamyaman/blood-native-studio/releases/download/v0.1.0-alpha.4/Studio-Linux-x86_64.AppImage)

[Release notes](https://github.com/erkamyaman/blood-native-studio/releases/tag/v0.1.0-alpha.4) · [Source and build instructions](https://github.com/erkamyaman/blood-native-studio)

### Try a screen on macOS

Use macOS 15 or later on Apple silicon. Unzip the app and move it to Applications. The build is ad hoc signed. If macOS blocks it, you can build Studio locally from the source above.

The Mac download includes the Blood Native runtime. Install [Blood 0.0.27](https://github.com/anomalyco/blood/releases/tag/v0.0.27) in `~/.blood/bin`, Node.js 24 and Python 3. For an iPhone preview, install Xcode and start an iPhone simulator. For Android, follow the [emulator setup](https://github.com/erkamyaman/blood-native-studio#android-setup).

1. Select the target and click **Doctor** to check your tools.
2. Click **+** to create a project named `firstapp`. Open `src/main.blood`.
3. Click **Design**, edit the title and choose **Use screen**. This replaces the editor contents. Review the generated code and save it.
4. Click **Run**. Tap a control in the simulator or emulator and watch the preview update.

![The Focus mode screen running in an iPhone simulator beside its Blood code in Studio on macOS](/screens/studio-ios.png)

### Edit on Windows or Linux

Unzip the Windows archive and launch `Studio.exe` from the extracted folder. On Linux, make the AppImage executable and run it from your download folder.

```sh
chmod +x Studio-Linux-x86_64.AppImage
./Studio-Linux-x86_64.AppImage
```

Open `src/main.blood` in a [Plasma project](/guide/plasma/). Change a label and save the file. **Check** and **Test** need a Blood workspace and [Blood 0.0.28](https://github.com/anomalyco/blood/releases/tag/v0.0.28) on your PATH. **Verify** also needs Node.js and the `BLOOD_NATIVE` environment variable set to the path of your Blood Native checkout.

The Windows and Linux editor includes a project sidebar, syntax highlighting, Find and a starter screen designer. The Linux AppImage was tested on Ubuntu 24.04 with `--appimage-extract-and-run`. Choose **Compact** and **Text 200%** in the designer to see how labels wrap. The amber line marks the scroll boundary in the mockup. For a native preview, install Android SDK platform-tools and start an emulator. Press **Ctrl+D**, choose the emulator and click **Preview**. **Logcat** shows the last 500 entries across apps on that emulator. Filter by severity or text before sharing logs and remove private information.

### How Studio works

Blood defines the editor commands, generates screen code and decides when saving would overwrite another edit. Swift connects the Mac workspace to AppKit. Windows and Linux use a Python/Tk host for desktop controls. The Mac app also includes a [Blood MCP server](https://github.com/erkamyaman/blood-native-studio#ai-and-mcp) so a coding agent can run tests and inspect Verify results. Only run code from projects you trust.
