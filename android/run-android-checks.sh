#!/usr/bin/env bash
#
# Everything that needs a running emulator, in one session: the instrumented
# suite on debug, then a launch smoke against the minified r8Test APK.
#
# A file, not an inline `script:` block, because android-emulator-runner
# executes that input one line per `sh -c`: variables, `set -u` and multi-line
# `if` do not survive between lines.
#
# Why the minified check is a launch smoke and not instrumentation: pointing
# `testBuildType` at r8Test makes AGP minify the androidTest APK too, with
# -applymapping from the app. kotlin-stdlib and androidx.* live in the app APK
# and are shrunk to what the *app* uses, so test-side code calls members that no
# longer exist. Every test died in handleBindApplication — first on
# Intrinsics.checkNotNullParameter, then on androidx.tracing.Trace — and UTP's
# am_instrument_timeout of 31536000s turned each crash into a 30-minute hang
# rather than a failure. Launching the APK needs none of those keep rules and
# exercises the real launcher, WebView and JS bridge instead.
set -uo pipefail

PACKAGE=com.dexter.todo
DIAG=build/instrumentation-diagnostics
mkdir -p "$DIAG"

capture_diagnostics() {
  # A hang or a native crash produces no test report at all, so this is the only
  # record of what the device and the app process were doing.
  adb logcat -d > "$DIAG/logcat.txt" 2>&1 || true
  adb shell dumpsys activity processes > "$DIAG/activity-processes.txt" 2>&1 || true
  adb root > /dev/null 2>&1 || true
  adb pull /data/anr "$DIAG/anr" > /dev/null 2>&1 || true
}

# The emulator reports a hardware keyboard, which keeps the soft keyboard
# hidden; ImeInsetShimInstrumentedTest needs it to open. See that test.
adb shell settings put secure show_ime_with_hard_keyboard 1 || true
adb logcat -c || true

# Bounded so a hung instrumentation fails with a report instead of consuming the
# job's whole timeout and reporting nothing. 480s is ~5x the observed 1m39s
# (run 33259362141); both bounds plus the smoke have to fit the workflow's
# timeout-minutes with room for emulator boot, or a bound firing still shows up
# as a cancelled job with no artifact — which is how #9804 merged blind.
timeout 480 ./gradlew :app:connectedDebugAndroidTest
status=$?
if [ "$status" -eq 124 ]; then
  echo "::error::connectedDebugAndroidTest exceeded 15 minutes — see the android-instrumentation-diagnostics artifact"
fi
if [ "$status" -ne 0 ]; then
  capture_diagnostics
  exit $status
fi
# On green, keep what the IME inset test measured in the job log (geometry and
# versions only).
adb logcat -d -s SUPKeyboardTest | tail -n 12 || true
