# Releasing the app

Every push to `main` publishes the current `versionName` on the
[Releases page](https://github.com/SirrAli/WildRiftFireCompanion/releases), signed with a
private key that exists only in GitHub Actions secrets and in your own backup.
If that version is already released, nothing happens.

To publish a new version, raise both `versionCode` and `versionName` in `app/build.gradle.kts`.

The APK under **Actions > Build Wild Rift Fire Companion APK** is a test build signed with a
temporary key. Install the one from Releases instead.

## One-time setup (Windows)

The previous key and its password were public in this repository, so it must not be reused.
Android only accepts updates signed with the same key, so **everyone uninstalls the old app
and installs the new one once**. Uninstalling clears the app's saved data on that phone.

1. Open PowerShell and install Java, which includes `keytool`:

   ```powershell
   winget install Microsoft.OpenJDK.17
   ```

2. Close PowerShell, open it again, and create the key. Choose a long new password when asked
   (typing shows nothing):

   ```powershell
   keytool -genkeypair -keystore "$HOME\wrf-release.jks" -storetype PKCS12 -alias wrf_release -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Wild Rift Fire Companion"
   ```

3. Back up `wrf-release.jks` (in your user folder) and its password somewhere private, such as a
   password manager. If you lose either one, everyone has to reinstall again. Never upload the
   file to GitHub.

4. Copy the key to the clipboard as text:

   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\wrf-release.jks")) | Set-Clipboard
   ```

5. Open [New secret](https://github.com/SirrAli/WildRiftFireCompanion/settings/secrets/actions/new)
   and add these two secrets:

   | Name | Value |
   | --- | --- |
   | `WRF_KEYSTORE_BASE64` | paste the clipboard |
   | `WRF_KEYSTORE_PASSWORD` | the password from step 2 |

6. Open [Publish release](https://github.com/SirrAli/WildRiftFireCompanion/actions/workflows/release.yml),
   choose **Run workflow** on `main`, and wait for it to finish.

7. On the phone, uninstall the old app, then install the APK from the Releases page.
