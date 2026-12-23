# The floating window

This folder is the same, file for file, in
[WildRiftFireCompanion](https://github.com/SirrAli/WildRiftFireCompanion) and
[MLBBHubCompanion](https://github.com/SirrAli/MLBBHubCompanion).

**Change it in WildRiftFireCompanion only.** MLBBHubCompanion copies it from there every day,
after building and testing its own app with the new version, and its tests refuse any other change.

- `OverlayApp` lists everything that differs between the apps: names, colors, words and file names.
  Each app fills it in next to its `MainActivity`, in the `overlay` package.
- `src/appTest` holds the tests. Each app runs them against its own window, and every run on GitHub
  attaches pictures of all the window's states (`overlay-pictures`).
- A change here is Kotlin code, so phones get it only with a new APK of each app: raise
  `versionCode` and `versionName` in both.
