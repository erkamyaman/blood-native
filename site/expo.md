## Run it with Expo

Choose Expo if you want to preview a project in Expo Go or use Expo modules. During development Expo Go runs the app as JavaScript. For a standalone native build without Expo, use [Plasma](/guide/plasma/).

### Create a project

Install the [build tools](https://github.com/erkamyaman/blood-native#readme) first. Then run the following commands.

```sh
npx blood-native doctor
npx blood-native new my-app
cd my-app
npx expo start
```

### Open the app

Scan the QR code with Expo Go. Open `src/main.blood` to edit your screen. See [Expo modules](/guide/expo-modules/) to call platform services from your app.
