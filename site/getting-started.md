## Getting started

Blood Native is an open source framework for writing iOS and Android apps in [Blood](https://blood-lang.org/). The same code describes your screen on both platforms. Blood Native is in early alpha. Start with a small example before moving an existing app.

You can edit your project in [Blood Native Studio](/guide/studio/) or use your own editor and follow the terminal steps below.

### Choose a runtime

- **[Plasma](/guide/plasma/)** compiles your app to native code. It runs without JavaScript, React Native or Expo.
- **[Expo](/guide/expo/)** lets you use Expo Go and Expo modules. Choose this if you already have an Expo workflow.

### Run your first app

Follow the [Plasma setup instructions](/guide/plasma/) to install the tools, clone the repository and start a simulator or emulator. Then create a counter app from the repository root.

```sh
standalone/plasma create firstapp
```

On a Mac with one iPhone simulator running, run this command.

```sh
standalone/plasma run ios firstapp
```

On Android, replace the last argument with the serial from `adb devices`.

```sh
standalone/plasma run android firstapp emulator-5554
```

### Change the counter

Tap **More** twice and **Less** once. The counter should read **1**. Open `firstapp/src/main.blood`, change the initial count from `0` to `10` and run the same command again.

Read [The shape of an app](/guide/the-shape-of-an-app/) to see how state, messages and native views work together.
