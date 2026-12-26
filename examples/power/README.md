# Power

A standalone battery example using the generated `expo-battery` bindings in `src/battery.blood`.

## Run the simulated tests

From the repository root, with dependencies installed:

```sh
node packages/blood-native/bin/blood-native.mjs test --project examples/power
```

The tests cover an initial reading, a change event arriving before the first reading, a missing module, a failed read and an invalid payload.

## Run on a phone

Install workspace dependencies once from the repository root:

```sh
npm install
```

Then start the example from its own folder:

```sh
cd examples/power
npx expo start
```

Open the project in Expo Go, or use a development build with `expo-battery` installed. A negative or out-of-range battery level shows **Unknown**. If Expo Go does not include the battery module, the screen shows **Battery module unavailable** and you need a development build.
