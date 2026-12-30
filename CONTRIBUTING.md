# Contributing

Thanks for looking inside. The project is young, so a short issue before a big change saves work for both of us.

## Setup

You need:

- Node 22.18, 24.3 or newer.
- [Blood](https://blood-lang.org) 0.0.27.
- A clang that can write WebAssembly: `brew install llvm lld` on a Mac, `sudo apt-get install clang lld` on Ubuntu, or the NDK from Android Studio.
- On Windows, also LLVM and the Visual Studio Build Tools for the tests. [The README](README.md#on-windows) says which parts, and has the installer for Blood. Use it instead of the first line below.
- `brew install binaryen`, if you want hot reload to be faster.
- Xcode or Android Studio, only to build an app for a phone.

```sh
(
set -e
installer=$(mktemp)
trap 'rm -f "$installer"' EXIT
curl -fsSL https://raw.githubusercontent.com/anomalyco/blood/aca318dd3399d2e5fd63f1c4ac201eb34419c615/tools/install/install.sh -o "$installer"
echo "2e2c0e901fda87443130bc45e69678974c581a466e645b441b3dc0d0dfe44ab8  $installer" | shasum -a 256 -c -
sh "$installer" --version 0.0.27
npm ci
node packages/blood-native/bin/blood-native.mjs doctor
npm test
npm run check
)
```

[The workflow](.github/workflows/test.yml) runs the same steps on Ubuntu for every push and pull request.

[Another one](.github/workflows/daily.yml) runs every day. It runs all tests with the newest Blood, and makes a new app with the newest Blood, the newest Expo and Expo's preview. Each app is built for Android and iOS, and opened on an iPhone simulator.

### Blood scanner findings

- `SHELL_WRAPPER` — The test and daily workflows download the installer from a fixed commit and check its SHA-256 before running it. When changing that commit, review the installer and update the checksum in both workflows and the instructions above.
- `TOOLCHAIN_UNPINNED` — The examples are members of generated workspaces. [The project tool](packages/blood-native/tools/project.mjs) checks the exact compiler version and writes it to `workspace.blood`. Regular CI tests Blood 0.0.27. The daily job deliberately tests the latest release to find compatibility problems early.


## Trying a change

```sh
cd examples/pint
npx expo start            # Expo Go, follows changes in src/ and in blood/native
npm run web               # the same app in a browser
npx expo run:ios          # your own build
npx expo run:android
```

If you change a `.ts` file while an example runs, Expo may add a `tsconfig.json` and `@types/react` to that example. They don't belong in a commit. `EXPO_NO_TYPESCRIPT_SETUP=1` turns that off.

`examples/speed` compares the time for one update with React Native. Run it before and after a change to the host or the diff. `examples/bench` does the same for a long list, a search and moving cells, and takes longer.

To see what a new app gets, make one from this folder. It packs the library as npm would:

```sh
node packages/blood-native/bin/blood-native.mjs new ../try-it
```

## Where tests live

- `blood/native/*_tests.blood` test the library in Blood with a small app and a fake screen. Most changes need one here.
- `packages/blood-native/tests` compile the template and the examples and run them in Node on a fake Fabric. They cover the host, hot reload, the tools and what npm gets.
- `examples/*/src/main_tests.blood` test each app the way its author would.
- `npm run test:docs` compiles the Blood examples in the README, the guide and the template's AGENTS.md.
- `npm run test:packages` packs the library, makes new apps from the package and installs them, on their own and in a workspace. It asks Expo which native packages each app links on iOS and Android. It downloads packages, so `npm test` leaves it out. Run it after a change to the dependencies of the library or the template.

None of them needs a phone. A change that is about looks or touch also needs a look on one: say in the pull request which system and version you used, and add a screenshot.

## Pull requests

- `npm test` and `npm run check` pass.
- Say why the change is needed. The diff already says what.
- One change per pull request.
- New behaviour comes with a line in [the guide](docs/GUIDE.md).

The rules the design depends on are in [the architecture page](docs/ARCHITECTURE.md#rules).
