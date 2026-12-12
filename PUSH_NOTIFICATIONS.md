# Nearby rider alerts (push notifications)

How "Alert Riders" reaches other riders, and the one-time setup it needs.

## How it works

1. A rider turns on **Settings → Rider safety → Nearby rider alerts**. Only then does the app
   ask for notification permission. It turns on location sharing, gets the phone's Expo push
   token, and registers it with `POST /api/emergency/push-token/{emergency_device_id}`
   (authenticated with the existing `X-Device-Token` emergency secret).
2. The rider's stored location is refreshed when the app opens or comes back to the
   foreground (at most every 10 minutes) and when Pocket Mode starts, as long as sharing is on.
   It never prompts for permission in the background.
3. When a rider sends an alert from the Crash screen, the backend finds opted-in riders
   (sharing on, alerts on, push token present) whose location is within **5 miles**
   (haversine) and was refreshed in the last **24 hours**, skips the sender, and sends via the
   Expo Push API in batches of up to 100.
4. The response's `alerted_count` is the number of riders Expo accepted the alert for. The app
   shows that real number, or "No riders nearby right now — call 911 if hurt."
5. Tokens Expo reports as `DeviceNotRegistered` (in the send ticket, or in the receipt read
   15+ minutes later) are cleared.
6. Tapping the notification opens the Rider Alert screen: severity, approximate distance,
   time, and **Open in Maps** (coordinates rounded to about 100 m).

## One-time setup

1. **EAS project id.** From `frontend/`, run `npx eas-cli login` and then `npx eas-cli init`.
   This writes `expo.extra.eas.projectId` to `app.json`. Commit that change. Without it,
   turning on the toggle shows "Push alerts are not set up in this build yet".
2. **Android (FCM).** Create a Firebase project and add an Android app with package
   `com.joshandheather.wrecklessjumpcalculator`. Download `google-services.json` into
   `frontend/` and add `"googleServicesFile": "./google-services.json"` under `expo.android`
   in `app.json`. In Firebase, go to Project settings → Service accounts → Generate new private
   key. Upload that JSON with `npx eas-cli credentials` (Android → production → Google Service
   Account → FCM V1). Then rebuild the APK. Push alerts do not work in Expo Go.
3. **iOS (if you ship it).** You need a paid Apple Developer account. `eas build -p ios` creates
   the APNs key for you.
4. **Backend.** Deploy `backend/` somewhere public with `MONGO_URL` and `DB_NAME` set. If you
   turn on "enhanced push security" for the Expo project, also set `EXPO_ACCESS_TOKEN`
   (optional). Set `EXPO_PUBLIC_BACKEND_URL` to that URL for the frontend build, for example in
   the `env` of the EAS build profile. Without it the toggle reads "Rider alerts need the
   Wreck-Less alert server".
