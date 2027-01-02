#!/usr/bin/env bash
# Runs on an Android SDK host with hardware virtualization, keeping the preview
# independent from the signed stable app. Emulators do not validate real 144 Hz performance.
set -euo pipefail
test -e /dev/kvm || { echo 'No hardware virtualization on this runner'; exit 1; }
if [ ! -w /dev/kvm ]; then
  sudo chown "$(id -u):$(id -g)" /dev/kvm
fi
export ANDROID_HOME="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/usr/local/lib/android/sdk}}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
tools_bin="$ANDROID_HOME/cmdline-tools/latest/bin"
if [ ! -x "$tools_bin/sdkmanager" ]; then
  sdk_manager=$(find "$ANDROID_HOME/cmdline-tools" -path '*/bin/sdkmanager' -type f | sort -V | tail -1)
  test -n "$sdk_manager" || { echo "Android command-line tools missing in $ANDROID_HOME"; exit 1; }
  tools_bin=$(dirname "$sdk_manager")
fi
export PATH="$tools_bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
sdkmanager --sdk_root="$ANDROID_HOME" --install "platform-tools" "emulator" "system-images;android-34;google_apis;x86_64"
# avdmanager and emulator previously resolved different home directories
# on the runner. Use one explicit, fresh AVD location for both tools.
export ANDROID_USER_HOME="${RUNNER_TEMP:-/tmp}/wrf-android-home"
export ANDROID_EMULATOR_HOME="$ANDROID_USER_HOME"
export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
unset ANDROID_SDK_HOME || true
mkdir -p "$ANDROID_AVD_HOME"
echo no | avdmanager create avd --force --name wrf_preview \
  --path "$ANDROID_AVD_HOME/wrf_preview.avd" --package "system-images;android-34;google_apis;x86_64"
emulator -list-avds | grep -Fx wrf_preview
log="${RUNNER_TEMP:-/tmp}/wrf-preview-emulator.log"
emulator -avd wrf_preview -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect > "$log" 2>&1 &
pid=$!
cleanup() {
  status=$?
  if [ "$status" -ne 0 ]; then tail -100 "$log" || true; adb devices || true; fi
  mkdir -p nativepreview/build/device-qa
  adb pull /data/local/tmp/wrf-hud.png nativepreview/build/device-qa/hud.png >/dev/null 2>&1 || true
  adb pull /data/local/tmp/wrf-hud.xml nativepreview/build/device-qa/hud.xml >/dev/null 2>&1 || true
  adb emu kill >/dev/null 2>&1 || true
  kill "$pid" 2>/dev/null || true
  exit "$status"
}
trap cleanup EXIT
deadline=$((SECONDS + 300))
until [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; do
  kill -0 "$pid" 2>/dev/null || { echo 'Emulator exited before boot'; exit 1; }
  [ "$SECONDS" -lt "$deadline" ] || { echo 'Emulator boot timed out'; exit 1; }
  sleep 3
done
adb shell input keyevent 82
adb shell settings put global window_animation_scale 1
adb shell settings put global transition_animation_scale 1
adb shell settings put global animator_duration_scale 1
gradle :nativepreview:connectedDebugAndroidTest --stacktrace
mkdir -p nativepreview/build/device-qa
# connectedDebugAndroidTest uninstalls the application and its test APK when
# finished. Reinstall the verified build before taking visual QA screenshots.
adb pull /data/local/tmp/wrf-landscape-picker.png nativepreview/build/device-qa/landscape-picker.png
adb install -r nativepreview/build/outputs/apk/debug/nativepreview-debug.apk | tee /tmp/wrf-preview-install.log
grep -Fx Success /tmp/wrf-preview-install.log
adb shell settings put system accelerometer_rotation 0
adb shell settings put system user_rotation 0
adb shell wm size 1080x2400
adb shell wm density 420
adb shell am force-stop com.wildriftfire.companion.preview
adb shell am start -W -n com.wildriftfire.companion.preview/com.wildriftfire.preview.PreviewActivity | tee /tmp/wrf-preview-start.log
grep -F 'Status: ok' /tmp/wrf-preview-start.log
snapshot() {
  local name="$1" expected="$2"
  # Confirm the expected screen is really foregrounded before any screenshot.
  # A launcher screenshot, crash or failed swipe must make the job fail.
  for _ in $(seq 1 8); do
    if adb shell uiautomator dump /data/local/tmp/wrf-qa.xml >/dev/null 2>&1 &&
       adb shell cat /data/local/tmp/wrf-qa.xml | grep -F "$expected" >/dev/null; then
      adb exec-out screencap -p > "nativepreview/build/device-qa/$name.png"
      return 0
    fi
    sleep 1
  done
  echo "Expected screen not visible: $expected"
  adb shell dumpsys activity activities | grep -E 'ResumedActivity|topResumedActivity' || true
  return 1
}
sleep 3
snapshot guides 'Champion library'
# Touch starts inside the champion content and away from the system back edge.
adb shell input swipe 864 1296 162 1296 320
sleep 1
snapshot draft 'Draft arena'
adb shell input swipe 864 1296 162 1296 320
sleep 1
snapshot tiers 'Tier list'
