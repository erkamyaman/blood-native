# Build a Blood app with Expo Application Services

Use this with a Blood Native Expo app. Plasma uses a separate build command. The setup command writes local configuration only. It never logs in, uploads a project, signs an app or submits a build.

## Prepare the project

From the app directory, review the plan and apply it.

```sh
npx blood-native eas
npx blood-native eas --apply
```

Review the two files before committing them. The command preserves unrelated package scripts and refuses to replace custom profiles or a different post-install script. If your app already has a configuration, keep it and add the settings below by hand.

| Profile | Android | iOS |
| --- | --- | --- |
| preview | Internal APK | Simulator app |
| production | Store app bundle | Store build |

Both [profiles](https://docs.expo.dev/build/eas-json/) set `env.BLOOD_ENGINE` to `native`. Set `ios.simulator` to true in the preview profile only. Android uses `android.buildType` values `apk` and `app-bundle` respectively. The Blood library targets arm64.

Set the [post-install hook](https://docs.expo.dev/build-reference/npm-hooks/) in package.json to `"eas-build-post-install": "blood-native eas --worker"`. If you have an existing hook, run both commands in the order your build requires. This requires a version of the Blood Native package that includes the worker command. The worker checks Blood 0.0.28 before the native build. On a clean worker it downloads the pinned installer, checks its SHA-256 and installs the compiler. Allow access to GitHub releases. Configure the Android NDK on custom Android workers.

## Build when ready

Confirm your bundle ID, Android package name, project ownership and permissions. Run `eas init` if you still need to link your project. The following commands upload your project and can use paid build minutes.

```sh
eas build --profile preview --platform android
eas build --profile preview --platform ios
```

Use the production profile only after configuring distribution credentials. The native build contains compiled Blood code. Rebuild to change it. These profiles do not implement executable over-the-air updates.

The configuration and installer have been exercised locally. Hosted builds, store signing and submissions still need validation with a linked project.
