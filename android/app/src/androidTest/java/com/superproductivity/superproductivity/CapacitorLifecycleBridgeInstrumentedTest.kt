package com.superproductivity.superproductivity

import android.os.SystemClock
import android.webkit.WebView
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.AndroidJUnit4
import com.capacitorjs.plugins.app.AppPlugin
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Native smoke for the Capacitor shell.
 *
 * Serves controlled HTML through Capacitor's real local server so the production
 * JavaScript injection, plugin bridge, and activity lifecycle all participate.
 *
 * Run: ./gradlew :app:connectedDebugAndroidTest (emulator/device required).
 */
@RunWith(AndroidJUnit4::class)
class CapacitorLifecycleBridgeInstrumentedTest {

    @Test
    fun capacitorPluginBridgeSurvivesBackgroundResume() {
        val scenario = ActivityScenario.launch(CapacitorMainActivity::class.java)
        lateinit var webView: WebView
        var webRoot: File? = null

        try {
            scenario.onActivity { activity ->
                val bridge = activity.bridge
                assertNotNull("Capacitor bridge should be created", bridge)
                assertNotNull("Capacitor WebView should be created", bridge.webView)
                assertEquals(AppPlugin::class.java, bridge.getPlugin("App").pluginClass)

                webView = bridge.webView
                val testWebRoot = File(activity.cacheDir, "capacitor-lifecycle-bridge-smoke")
                check(testWebRoot.mkdirs() || testWebRoot.isDirectory)
                File(testWebRoot, "index.html").writeText(TEST_PAGE)
                webRoot = testWebRoot
                bridge.setServerBasePath(testWebRoot.absolutePath)
            }

            awaitJavaScript(webView, "window.__capacitorSmoke?.ready === true")
            val readyState = readSmokeState(webView)
            assertEquals("android", readyState.getString("platform"))
            assertTrue(readyState.getBoolean("hasAndroidBridge"))
            assertTrue(readyState.getBoolean("hasSupAndroid"))
            assertTrue(readyState.getBoolean("hasAppPlugin"))
            assertTrue(readyState.getBoolean("hasLocalNotificationsPlugin"))
            assertTrue(
                "Capacitor plugin initialization should not reject: ${readyState.optString("readyError")}",
                !readyState.has("readyError"),
            )

            scenario.moveToState(Lifecycle.State.CREATED)
            assertEquals(Lifecycle.State.CREATED, scenario.state)

            scenario.moveToState(Lifecycle.State.RESUMED)
            assertEquals(Lifecycle.State.RESUMED, scenario.state)
            awaitJavaScript(
                webView,
                """
                    window.__capacitorSmoke?.supPause >= 1 &&
                    window.__capacitorSmoke?.supResume >= 1 &&
                    window.__capacitorSmoke?.appStates.includes(false) &&
                    window.__capacitorSmoke?.appStates.includes(true)
                """.trimIndent(),
            )

            val resumedState = readSmokeState(webView)
            assertTrue(resumedState.getInt("supPause") >= 1)
            assertTrue(resumedState.getInt("supResume") >= 1)
            assertInactiveThenActive(resumedState.getJSONArray("appStates"))
        } finally {
            scenario.close()
            webRoot?.deleteRecursively()
        }
    }

    private fun awaitJavaScript(
        webView: WebView,
        predicate: String,
        timeoutSeconds: Long = 10,
    ) {
        val deadline = SystemClock.elapsedRealtime() + TimeUnit.SECONDS.toMillis(timeoutSeconds)
        var lastResult = "not evaluated"
        while (SystemClock.elapsedRealtime() < deadline) {
            lastResult = evaluateJavaScript(webView, "Boolean($predicate)")
            if (lastResult == "true") {
                return
            }
            SystemClock.sleep(50)
        }
        fail("Timed out waiting for JavaScript predicate `$predicate`; last result: $lastResult")
    }

    private fun evaluateJavaScript(webView: WebView, script: String): String {
        val completed = CountDownLatch(1)
        val result = AtomicReference<String>()
        InstrumentationRegistry.getInstrumentation().runOnMainSync {
            webView.evaluateJavascript(script) {
                result.set(it)
                completed.countDown()
            }
        }
        assertTrue(
            "JavaScript evaluation should complete",
            completed.await(10, TimeUnit.SECONDS),
        )
        return requireNotNull(result.get())
    }

    private fun readSmokeState(webView: WebView): JSONObject {
        val encoded = evaluateJavaScript(
            webView,
            "JSON.stringify(window.__capacitorSmoke)",
        )
        val json = JSONTokener(encoded).nextValue() as String
        return JSONObject(json)
    }

    private fun assertInactiveThenActive(appStates: JSONArray) {
        val values = (0 until appStates.length()).map(appStates::getBoolean)
        val inactiveIndex = values.indexOf(false)
        assertTrue("Capacitor App should report the background state", inactiveIndex >= 0)
        assertTrue(
            "Capacitor App should report active after the background state",
            values.drop(inactiveIndex + 1).contains(true),
        )
    }

    private companion object {
        val TEST_PAGE = """
            <!doctype html>
            <html>
              <head><meta charset="utf-8"></head>
              <body>
                <script>
                  const smoke = window.__capacitorSmoke = {
                    ready: false,
                    platform: window.Capacitor?.getPlatform?.(),
                    hasAndroidBridge: typeof window.androidBridge !== 'undefined',
                    hasSupAndroid:
                      typeof window.SUPAndroid !== 'undefined' &&
                      typeof window.SUPAndroid.getVersion === 'function',
                    hasAppPlugin:
                      typeof window.Capacitor?.Plugins?.App?.addListener === 'function',
                    hasLocalNotificationsPlugin:
                      typeof window.Capacitor?.Plugins?.LocalNotifications?.checkPermissions ===
                      'function',
                    supPause: 0,
                    supResume: 0,
                    appStates: [],
                  };

                  window.SUPAndroid['onPause$'] = {
                    next: () => smoke.supPause++,
                  };
                  window.SUPAndroid['onResume$'] = {
                    next: () => smoke.supResume++,
                  };
                  window.Capacitor.Plugins.App.addListener(
                    'appStateChange',
                    ({ isActive }) => smoke.appStates.push(isActive),
                  );

                  window.Capacitor.Plugins.App.getState()
                    .then(() => smoke.ready = true)
                    .catch((error) => {
                      smoke.readyError = String(error?.message || error);
                      smoke.ready = true;
                    });
                </script>
              </body>
            </html>
        """.trimIndent()
    }
}
