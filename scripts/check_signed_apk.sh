#!/usr/bin/env bash
# Usage: WRF_KEYSTORE_FILE=... WRF_KEYSTORE_PASSWORD=... check_signed_apk.sh app.apk
# Fails unless the APK is signed by the given keystore's wrf_release key, and that
# key is not the old one that was published in this repository.
set -euo pipefail

apk=$1
# Certificate fingerprint (public information) of the exposed key.
exposed=b2e20a56151bccfef99a5c3b9e726d7715578fe03bad794e3bb5dab29074c231

apksigner=$(find "$ANDROID_HOME/build-tools" -name apksigner -type f | sort -V | tail -n 1)
expected=$(keytool -exportcert -alias wrf_release -keystore "$WRF_KEYSTORE_FILE" \
  -storepass:env WRF_KEYSTORE_PASSWORD | sha256sum | cut -d' ' -f1)
certs=$("$apksigner" verify --print-certs "$apk")
actual=$(sed -nE 's/^.*certificate SHA-256 digest: ([0-9a-f]{64})$/\1/p' <<<"$certs" | sort -u)

if [ "$actual" != "$expected" ]; then
  echo "::error::The APK is not signed with the supplied key."
  exit 1
fi
if [ "$actual" = "$exposed" ]; then
  echo "::error::This is the old signing key that was public in this repository. Create a new one (RELEASING.md)."
  exit 1
fi
echo "Signed with certificate $actual"
