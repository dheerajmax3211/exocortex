# The phone apps

The iPhone and Android apps are the same screens as the website (Memories, Ask, Timeline and a phone Settings), packed inside the app. They have no server and no account. Memories stay on the phone.

## Build

`npm run phone:build` makes the screens in `out/` and copies them into both projects. Run it after changing any screen.

- iPhone: open `ios/App/App.xcodeproj` in Xcode, choose a phone, press Run.
- Android: `cd android && ./gradlew assembleDebug`. It needs the Android SDK; put its place in `android/local.properties` as `sdk.dir=...`.

## How it fits together

- `scripts/build-phone.mjs` copies only the screens the phone uses into a separate folder and adds the ones in `phone/`. Briefs, web payments, server routes and `.env` files never reach the app.
- `NEXT_PUBLIC_PHONE_APP=1` (`src/lib/in-phone.ts`) hides sign-in and prices.
- `PhoneAi` (`ios/App/App/PhoneAi.swift`, `android/app/src/main/kotlin/.../PhoneAi.kt`) lets Ask read memories with the phone's own model: Apple's on iOS 26 and later, Gemini Nano on Android. `src/lib/native/phone-ai.ts` is the web side. Phones without one match words.
- `src/lib/native/phone-copy.ts` keeps a second copy of the memories in the app's own folder, because a phone may clear web storage when it runs low on space. The app restores from it by itself.

## Before the stores

- An Apple Developer account and a Google Play developer account.
- The app id `ai.exocortex.brain` can never be changed after the first release.
- Cloud AI on phones needs a hosted server, sign-in inside the app, and store purchases. The server side is `src/app/api/ask/read`. It is not switched on in the phone build.
- `native/macos` is a separate helper for running the web version on a Mac.
