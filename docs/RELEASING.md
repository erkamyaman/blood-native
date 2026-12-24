# Releasing

Two packages belong to a release, with one version number:

| Package | From | What it is | On npm |
| --- | --- | --- | --- |
| `blood-native` | `packages/blood-native` | The library: Blood sources, the host, the Expo module and the `blood-native` command | Since 24 December 2026 |
| `@blood-native/template` | `template` | The app `create-expo-app --template` copies | Not yet. It needs the `@blood-native` organization. |

`npx blood-native new` doesn't need the second one: the template is inside the library's package too.

`npm pack` in `packages/blood-native` copies the Blood sources, the template, the licence and the README into the package and removes them again. `scripts/pack.mjs` does it.

## Once

1. Make the repository public, so that the links on npm work. Then its settings also have private vulnerability reporting, which `SECURITY.md` points to, and the social preview: upload `assets/social.png`.
2. Make the `@blood-native` organization on npm and publish the template.
3. Set up trusted publishing for both packages, so that no npm token is stored anywhere.

## Each release

1. `npm test` and `npm run check` pass.
2. Set the version in both `package.json` files, in the template's dependency on `blood-native`, and in `android/build.gradle`.
3. Build Pint for release on both systems and use it: `npx expo run:ios --configuration Release` and `npx expo run:android --variant release` in `examples/pint`.
4. `npm pack --dry-run` in both folders, and read the file list.
5. `npm publish --access public` in both folders.
6. Make an app from npm in an empty folder with `npx create-expo-app@latest my-app --template @blood-native/template`, run its tests, and open it in Expo Go.
7. Tag the commit and write the release notes: what changed for someone with an app, and what they have to do.

## Moving to a newer Blood

1. `BLOOD_TOOLCHAIN=X.Y.Z npm test` runs everything with that version, whatever is written elsewhere. Read the `UPGRADE.md` of [each Blood release](https://github.com/anomalyco/blood/releases) in between.
2. Set `TESTED_BLOOD` in `packages/blood-native/tools/toolchain.mjs`. New builds of every app then use it, unless its `package.json` names another one.
3. Set the version in `README.md` (the badge and "Start") and in `packages/blood-native/README.md`.
4. Do "Each release" from the start, with a build for both phones.

## Versions

Below 1.0 a breaking change raises the middle number. Say which Blood version a release was tested with, because Blood itself still changes without notice.
