# Menu

A list where holding a row offers Copy and Share. The chosen one comes back to Blood with the row's id, so it stays right after the rows reorder.

On Android the menu is the Jetpack Compose `DropdownMenu` of `@expo/ui`, drawn with `v.native`. It is open because `src/main.blood` draws it, and Back or a tap outside sends a message that stops drawing it. On iOS and in the browser, holding a row asks with the same choices in `cmds.ask`.

Browsers without Web Share try to copy the text to the clipboard instead. The status confirms the request, since the app cannot tell whether you shared or cancelled.

Each row also has both choices as `v.action`, for TalkBack and VoiceOver to use without the menu. The browser does not offer these actions. There, focus a row and hold Enter to get the question.

## Run the tests

From the repository root, with dependencies and [Blood](../../README.md#start) installed:

```sh
node packages/blood-native/bin/blood-native.mjs test --project examples/menu
```

## Run on a phone

Install workspace dependencies once from the repository root:

```sh
npm install
```

Then start the example from its own folder:

```sh
cd examples/menu
npx expo start
```

Open the project in Expo Go, or use a development build. It was tried in Expo Go on an Android 16 emulator, not on iOS and not on a real phone. TalkBack was not tried.
