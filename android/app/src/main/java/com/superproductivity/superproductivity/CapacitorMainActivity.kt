package com.superproductivity.superproductivity

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Rect
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import android.window.SplashScreenView
import android.widget.Toast
import androidx.localbroadcastmanager.content.LocalBroadcastManager
import com.anggrayudi.storage.SimpleStorageHelper
import com.getcapacitor.BridgeActivity
import com.getcapacitor.WebViewListener
import com.superproductivity.superproductivity.app.HomeScreenShortcutHelper
import com.superproductivity.superproductivity.app.LaunchUrlReplayGuard
import com.superproductivity.superproductivity.plugins.NavigationBarPlugin
import com.superproductivity.superproductivity.plugins.SafBridgePlugin
import com.superproductivity.superproductivity.util.printWebViewVersion
import com.superproductivity.superproductivity.webview.ImeWebViewHeight
import com.superproductivity.superproductivity.webview.JavaScriptInterface
import com.superproductivity.superproductivity.webview.NativeInsetShimGate
import com.superproductivity.superproductivity.webview.WebHelper
import com.superproductivity.superproductivity.webview.WebViewBlockActivity
import com.superproductivity.superproductivity.webview.WebViewCompatibilityChecker
import com.superproductivity.superproductivity.webview.WebViewRecovery
import com.superproductivity.superproductivity.widget.TaskListWidgetProvider

/**
 * Main Capacitor activity supporting offline use of the application.
 */
class CapacitorMainActivity : BridgeActivity() {
    private lateinit var javaScriptInterface: JavaScriptInterface
    private var webViewCompatibility: WebViewCompatibilityChecker.Result? = null
    private var webViewBlocked = false
    private var webViewRecoveryScheduled = false

    // Soft-keyboard workaround: the WebView's resting layout height
    // (e.g. MATCH_PARENT), captured so it can be restored when the keyboard hides.
    // See adjustWebViewHeightForKeyboard.
    private var webViewLayoutHeightDefault: Int? = null

    // Reused scratch for getLocationOnScreen in the keyboard layout listener (hot
    // path) to avoid allocating an IntArray on every pass while the IME is up.
    private val webViewLocationOnScreen = IntArray(2)

    // Status-bar overlap workaround: last value pushed to JS, to dedupe the
    // per-layout-pass listener. -1 = nothing pushed yet.
    // See pushStatusBarOverlap.
    private var lastStatusBarOverlapCssPx: Int = -1

    // Last IME state the geometry diagnostic logged, so the per-layout-pass
    // listener logs once per transition instead of every pass. null = nothing yet.
    // See logImeGeometryOnTransition.
    private var lastLoggedKeyboardOpen: Boolean? = null

    private var isWidgetDoneDrainReceiverRegistered = false
    private var isWidgetProjectOpenDrainReceiverRegistered = false
    private var isShortcutRouteOpenDrainReceiverRegistered = false

    private val storageHelper =
        SimpleStorageHelper(this) // for scoped storage permission management on Android 10+

    private val widgetDoneDrainReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action == TaskListWidgetProvider.ACTION_WIDGET_DONE_DRAIN) {
                // Contentless drain signal: Angular pulls the queued IDs itself via
                // getWidgetDoneQueue(), so there is a single delivery path and no
                // task data crosses the string-interpolated JS bridge.
                callJSInterfaceFunctionIfExists("next", "onWidgetDoneDrainRequest$")
            }
        }
    }

    private val widgetProjectOpenDrainReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action == TaskListWidgetProvider.ACTION_WIDGET_PROJECT_OPEN_DRAIN) {
                // The project ID remains in the native queue so cold and warm starts
                // use the same pull-based Angular delivery path.
                callJSInterfaceFunctionIfExists("next", "onWidgetProjectOpenDrainRequest$")
            }
        }
    }

    private val shortcutRouteOpenDrainReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action == HomeScreenShortcutHelper.ACTION_SHORTCUT_ROUTE_DRAIN) {
                callJSInterfaceFunctionIfExists("next", "onShortcutRouteOpenDrainRequest$")
            }
        }
    }

    override fun load() {
        val result = try {
            WebViewCompatibilityChecker.evaluate(this)
        } catch (e: Throwable) {
            showWebViewInitFailureOrThrow("WebView compatibility check failed", e)
            return
        }
        webViewCompatibility = result
        if (result.isBlocked) {
            webViewBlocked = true
            WebViewBlockActivity.present(this, result)
            finish()
            return
        }
        try {
            super.load()
        } catch (e: Throwable) {
            showWebViewInitFailureOrThrow("BridgeActivity.load() failed to initialize WebView", e)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        // Register plugins before calling super.onCreate()
        registerPlugin(SafBridgePlugin::class.java)
        registerPlugin(NavigationBarPlugin::class.java)

        // On Activity recreation (config change / process death) getIntent() still
        // holds the original launch intent and BridgeActivity.load() replays it
        // through onNewIntent during super.onCreate() — without the
        // LAUNCHED_FROM_HISTORY flag, so the recents guards in onNewIntent don't
        // catch it. A stale VIEW data URI would re-fire appUrlOpen and duplicate the
        // URL scheme task action, and a stale widget project extra would reopen that
        // project unasked; strip both before load() runs (mirrors the
        // savedInstanceState guard for handleIntent below).
        if (savedInstanceState != null) {
            intent?.data = null
            intent?.removeExtra(TaskListWidgetProvider.EXTRA_OPEN_PROJECT_ID)
            intent?.removeExtra(HomeScreenShortcutHelper.EXTRA_SHORTCUT_ROUTE)
        } else if (intent != null &&
            !LaunchUrlReplayGuard.shouldDispatchFreshLaunch(this)
        ) {
            // The system relaunched the task after a package update (#11153).
            intent.data = null
            intent.removeExtra(TaskListWidgetProvider.EXTRA_OPEN_PROJECT_ID)
            intent.removeExtra(HomeScreenShortcutHelper.EXTRA_SHORTCUT_ROUTE)
        }
        try {
            super.onCreate(savedInstanceState)
        } catch (e: Throwable) {
            showWebViewInitFailureOrThrow("BridgeActivity.onCreate() failed to initialize WebView", e)
            return
        }
        // A recovery relaunch was scheduled during super.onCreate()/load(); don't
        // fall through to the (now-doomed) bridge.webView null check and re-handle it.
        if (webViewBlocked || webViewRecoveryScheduled) {
            return
        }

        val webView = bridge?.webView
        if (webView == null) {
            showWebViewInitFailure("Bridge or WebView is null after onCreate")
            return
        }
        holdSystemSplashUntilPageVisible()

        try {
            printWebViewVersion(webView)

            // DEBUG ONLY
            if (BuildConfig.DEBUG) {
                Handler(Looper.getMainLooper()).postDelayed({
                    val debugToast = Toast.makeText(this, "DEBUG", Toast.LENGTH_SHORT)
                    debugToast.show()
                    Handler(Looper.getMainLooper()).postDelayed({ debugToast.cancel() }, 100)
                }, 10_000)
                WebView.setWebContentsDebuggingEnabled(true)
            }

            webViewCompatibility?.let {
                if (it.status == WebViewCompatibilityChecker.Status.WARN) {
                    Log.w(
                        "SP-WebView",
                        "WebView version ${it.majorVersion ?: "unknown"} below recommended ${WebViewCompatibilityChecker.RECOMMENDED_CHROMIUM_VERSION}",
                    )
                }
            }

            // Hide the action bar
            supportActionBar?.hide()

            // Initialize JavaScriptInterface
            javaScriptInterface = JavaScriptInterface(this, webView)

            // Initialize WebView
            WebHelper().setupView(webView, false)

            // Inject JavaScriptInterface into Capacitor's WebView
            webView.addJavascriptInterface(
                javaScriptInterface,
                WINDOW_INTERFACE_PROPERTY
            )
        } catch (e: Throwable) {
            showWebViewInitFailureOrThrow("WebView setup failed", e)
            return
        }

        // We made it past the pre-flight version check and the WebView setup.
        // Persist the detected version so a transient mis-read on a later launch
        // can't lock the user out, and clear any prior user override if healthy.
        WebViewCompatibilityChecker.recordSuccessfulLoad(this, webViewCompatibility?.majorVersion)

        // Remember the WebView's resting layout height (e.g. MATCH_PARENT) so the
        // keyboard workaround can restore it on hide. See
        // adjustWebViewHeightForKeyboard.
        webViewLayoutHeightDefault = bridge?.webView?.layoutParams?.height

        // Handle keyboard visibility changes
        val rootView = findViewById<View>(android.R.id.content)
        rootView.viewTreeObserver.addOnGlobalLayoutListener {
            val rect = Rect()
            rootView.getWindowVisibleDisplayFrame(rect)
            val screenHeight = rootView.rootView.height

            val keypadHeight = screenHeight - rect.bottom
            val isKeyboardOpen = keypadHeight > screenHeight * 0.15
            callJSInterfaceFunctionIfExists(
                "next",
                "isKeyboardShown$",
                if (isKeyboardOpen) "true" else "false"
            )
            adjustWebViewHeightForKeyboard(rect, isKeyboardOpen)
            pushStatusBarOverlap(rect)
            // After the shim, so the log shows the height it applied. See
            // logImeGeometryOnTransition.
            logImeGeometryOnTransition(rect, isKeyboardOpen)
        }

        LocalBroadcastManager.getInstance(this).registerReceiver(
            widgetDoneDrainReceiver,
            IntentFilter(TaskListWidgetProvider.ACTION_WIDGET_DONE_DRAIN)
        )
        isWidgetDoneDrainReceiverRegistered = true
        LocalBroadcastManager.getInstance(this).registerReceiver(
            widgetProjectOpenDrainReceiver,
            IntentFilter(TaskListWidgetProvider.ACTION_WIDGET_PROJECT_OPEN_DRAIN)
        )
        isWidgetProjectOpenDrainReceiverRegistered = true
        LocalBroadcastManager.getInstance(this).registerReceiver(
            shortcutRouteOpenDrainReceiver,
            IntentFilter(HomeScreenShortcutHelper.ACTION_SHORTCUT_ROUTE_DRAIN)
        )
        isShortcutRouteOpenDrainReceiverRegistered = true

        // Handle initial intent (cold start) only on a fresh launch.
        // On Activity recreation (config change) savedInstanceState is non-null
        // and getIntent() still holds the original reminder/notification Intent —
        // re-running handleIntent() there would replay the same action.
        if (savedInstanceState == null) {
            handleShortcutOpenIntent(intent)
            handleIntent(intent)
        }
    }

    private fun showWebViewInitFailureOrThrow(message: String, error: Throwable) {
        if (!WebViewCompatibilityChecker.isLikelyWebViewInitFailure(error)) {
            throw error
        }
        recoverOrShowWebViewInitFailure(message, error)
    }

    private fun showWebViewInitFailure(message: String, error: Throwable? = null) {
        recoverOrShowWebViewInitFailure(message, error)
    }

    /**
     * WebView init failures are usually transient, and the user's own workaround is
     * to relaunch the app — so attempt that automatically once (via [WebViewRecovery])
     * before surfacing the terminal block screen. [WebViewCompatibilityChecker] caps
     * this at one relaunch per window so a genuinely broken provider still reaches
     * the block screen instead of boot-looping. The [webViewRecoveryScheduled] flag
     * stops Capacitor's multiple onCreate/load() failure checkpoints from each
     * scheduling a relaunch. → issue #7518.
     */
    private fun recoverOrShowWebViewInitFailure(message: String, error: Throwable?) {
        if (webViewBlocked || webViewRecoveryScheduled) {
            return
        }
        if (WebViewCompatibilityChecker.canRetryInitFailure(this)) {
            webViewRecoveryScheduled = true
            Log.w("CapacitorMainActivity", "$message - scheduling one-shot WebView recovery relaunch")
            WebViewRecovery.scheduleRelaunch(this)
            return
        }
        blockForWebViewInitFailure(message, error)
    }

    private fun blockForWebViewInitFailure(message: String, error: Throwable?) {
        if (error == null) {
            Log.e("CapacitorMainActivity", "$message - finishing activity")
        } else {
            Log.e("CapacitorMainActivity", "$message - finishing activity", error)
        }
        // The block screen no longer shows the pre-flight version (it is misleading on
        // this path), so log it — otherwise a user report carries no trace of it at all.
        Log.w("CapacitorMainActivity", "WebView init failure preflight: $webViewCompatibility")
        webViewBlocked = true
        WebViewBlockActivity.present(
            this,
            WebViewCompatibilityChecker.initFailureResult(webViewCompatibility),
        )
        finish()
    }

    override fun onNewIntent(intent: Intent) {
        // A relaunch from recents redelivers the task's base intent. Replaying a
        // VIEW data URI would re-fire Capacitor's appUrlOpen and repeat the URL
        // scheme task action (create-task would add the same task again, syncing
        // a duplicate to all devices), so strip the stale URI. OAuth callback
        // replays are equally unwanted.
        if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) {
            intent.data = null
        }
        super.onNewIntent(intent)
        handleWidgetProjectOpenIntent(intent)
        handleShortcutOpenIntent(intent)
        handleIntent(intent)
    }

    private fun handleShortcutOpenIntent(intent: Intent?) {
        if (intent == null) return
        val route = intent.getStringExtra(HomeScreenShortcutHelper.EXTRA_SHORTCUT_ROUTE)
            ?: return
        intent.removeExtra(HomeScreenShortcutHelper.EXTRA_SHORTCUT_ROUTE)
        if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) {
            return
        }
        if (HomeScreenShortcutHelper.queueRouteToOpen(this, route)) {
            LocalBroadcastManager.getInstance(this)
                .sendBroadcast(Intent(HomeScreenShortcutHelper.ACTION_SHORTCUT_ROUTE_DRAIN))
        }
    }

    private fun handleWidgetProjectOpenIntent(intent: Intent) {
        val projectId = intent.getStringExtra(TaskListWidgetProvider.EXTRA_OPEN_PROJECT_ID)
            ?: return
        intent.removeExtra(TaskListWidgetProvider.EXTRA_OPEN_PROJECT_ID)
        // Reopening from recents re-delivers the task's base intent (after a reboot
        // even into a fresh activity) with the widget tap's extra still on it, since
        // removeExtra only changes this process's copy. That is not a new tap.
        if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) {
            return
        }
        TaskListWidgetProvider.queueProjectToOpen(this, projectId)
        LocalBroadcastManager.getInstance(this)
            .sendBroadcast(Intent(TaskListWidgetProvider.ACTION_WIDGET_PROJECT_OPEN_DRAIN))
    }

    /** Called by the web app once its bundle has initialised, including after a reload. */
    fun onFrontendReady() {
        // A web-side reload (e.g. language change, PWA update, sync-conflict
        // recovery — all do window.location.reload()) re-runs the bundle and
        // re-enters here, but it also wipes the inline --android-status-bar-overlap
        // off the fresh document. Re-arm the dedupe so the next layout pass
        // re-publishes it; otherwise the unchanged value is skipped and the
        // header overlaps the status bar again on the WebView < 140 / API < 35
        // tail. See pushStatusBarOverlap.
        lastStatusBarOverlapCssPx = -1
    }

    private fun handleIntent(intent: Intent) {
        Log.d("SP_INTENT", "handleIntent action: ${intent.action} type: ${intent.type}")

        // Handle reminder notification tap
        val reminderTaskId = intent.getStringExtra("REMINDER_TASK_ID")
        if (reminderTaskId != null) {
            // Sanitize to prevent JS injection (only allow alphanumeric, dash, underscore)
            val sanitizedId = reminderTaskId.replace(Regex("[^a-zA-Z0-9_-]"), "")
            Log.d("SP_REMINDER", "Reminder tap: taskId=$sanitizedId")
            // Deadline taps carry their type so the frontend clears the deadline
            // reminder, not the task reminder. Other taps stay a plain id, which
            // keeps them working for a JS bundle that predates the typed form.
            val isDeadline = intent.getStringExtra("REMINDER_TYPE") == "DEADLINE"
            val tapPayload = if (isDeadline) {
                org.json.JSONObject()
                    .put("taskId", sanitizedId)
                    .put("reminderType", "DEADLINE")
                    .toString()
            } else {
                sanitizedId
            }
            // Persist for pull-based retrieval (WebView may not be ready on cold start)
            com.superproductivity.superproductivity.widget.ReminderTapQueue.setTaskId(this, tapPayload)
            // Also try push-based delivery (works on warm start). Both forms only
            // contain the sanitized id and a constant, so they are safe to inline.
            val jsArg = if (isDeadline) tapPayload else "'$sanitizedId'"
            callJSInterfaceFunctionIfExists("next", "onReminderTap$", jsArg)
            intent.removeExtra("REMINDER_TASK_ID")
            intent.removeExtra("REMINDER_TYPE")
            return
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        // Save scoped storage permission on Android 10+
        storageHelper.onSaveInstanceState(outState)
        bridge?.webView?.saveState(outState)
    }

    override fun onRestoreInstanceState(savedInstanceState: Bundle) {
        super.onRestoreInstanceState(savedInstanceState)
        // Restore scoped storage permission on Android 10+
        storageHelper.onRestoreInstanceState(savedInstanceState)
        bridge?.webView?.restoreState(savedInstanceState)
    }

    /**
     * Keeps the Android 12+ system splash up until the WebView shows index.html's
     * boot splash, which looks the same. By default the system removes its splash
     * on the activity's first frame, before the WebView has painted the page, so
     * a few frames of blank background (no logo) showed before the web splash.
     */
    private fun holdSystemSplashUntilPageVisible() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
        var isPageVisible = false
        var splashView: SplashScreenView? = null
        val handler = Handler(Looper.getMainLooper())
        val release = {
            if (!isPageVisible) {
                isPageVisible = true
                handler.removeCallbacksAndMessages(SPLASH_HOLD_TOKEN)
                splashView?.remove()
                splashView = null
            }
        }
        splashScreen.setOnExitAnimationListener { view ->
            if (isPageVisible) {
                view.remove()
            } else {
                splashView = view
            }
        }
        handler.postAtTime(
            release,
            SPLASH_HOLD_TOKEN,
            SystemClock.uptimeMillis() + SPLASH_HOLD_MAX_MS,
        )
        bridge?.addWebViewListener(object : WebViewListener() {
            override fun onPageCommitVisible(view: WebView?, url: String?) = release()
            override fun onPageLoaded(webView: WebView?) = release()
            override fun onReceivedError(webView: WebView?) = release()
        })
    }

    override fun onPause() {
        super.onPause()
        Log.v("TW", "CapacitorMainActivity: onPause")
        callJSInterfaceFunctionIfExists("next", "onPause$")
    }

    override fun onResume() {
        super.onResume()
        Log.v("TW", "CapacitorMainActivity: onResume")
        callJSInterfaceFunctionIfExists("next", "onResume$")
    }

    /**
     * Whether Capacitor's SystemBars leaves the insets unowned on this device, so
     * our native shims below have to step in. See [NativeInsetShimGate].
     */
    private fun shouldRunNativeInsetShim(): Boolean =
        NativeInsetShimGate.shouldRunShim(
            sdkInt = android.os.Build.VERSION.SDK_INT,
            webViewMajor = NativeInsetShimGate.activeProviderMajor(webViewCompatibility),
        )

    private fun logImeGeometryOnTransition(rect: Rect, isKeyboardOpen: Boolean) {
        if (lastLoggedKeyboardOpen == isKeyboardOpen) return
        lastLoggedKeyboardOpen = isKeyboardOpen
        if (!Log.isLoggable("SUPKeyboard", Log.DEBUG)) return
        val webView = bridge?.webView ?: return
        webView.getLocationOnScreen(webViewLocationOnScreen)
        Log.d(
            "SUPKeyboard",
            "ime=$isKeyboardOpen shim=${shouldRunNativeInsetShim()} " +
                "sdk=${android.os.Build.VERSION.SDK_INT} " +
                "wvMajor=${NativeInsetShimGate.activeProviderMajor(webViewCompatibility)} " +
                "(raw=${webViewCompatibility?.majorVersion} src=${webViewCompatibility?.source}) " +
                "rectBottom=${rect.bottom} webViewTop=${webViewLocationOnScreen[1]} " +
                "target=${
                    ImeWebViewHeight.targetHeight(rect.bottom, webViewLocationOnScreen[1])
                } " +
                "webViewHeight=${webView.height} paramsHeight=${webView.layoutParams?.height}"
        )
    }

    private fun adjustWebViewHeightForKeyboard(rect: Rect, isKeyboardOpen: Boolean) {
        if (!shouldRunNativeInsetShim()) return
        val webView = bridge?.webView ?: return
        val params = webView.layoutParams ?: return
        // Ignore stale/pre-layout geometry so the height is not set from a bad frame.
        if (isKeyboardOpen && webView.height == 0) return

        val targetHeight: Int
        if (isKeyboardOpen) {
            webView.getLocationOnScreen(webViewLocationOnScreen)
            targetHeight = ImeWebViewHeight.targetHeight(
                rectBottom = rect.bottom,
                webViewTop = webViewLocationOnScreen[1],
            ) ?: return
        } else {
            targetHeight = webViewLayoutHeightDefault ?: ViewGroup.LayoutParams.MATCH_PARENT
        }

        if (params.height == targetHeight) return
        params.height = targetHeight
        webView.layoutParams = params
    }

    private fun pushStatusBarOverlap(rect: Rect) {
        if (!shouldRunNativeInsetShim()) return
        if (!::javaScriptInterface.isInitialized) return
        val webView = bridge?.webView ?: return
        webView.getLocationOnScreen(webViewLocationOnScreen)
        val overlapPx = (rect.top - webViewLocationOnScreen[1]).coerceAtLeast(0)
        val density = resources.displayMetrics.density
        val overlapCssPx = if (density > 0f) Math.round(overlapPx / density) else overlapPx
        if (overlapCssPx == lastStatusBarOverlapCssPx) return
        lastStatusBarOverlapCssPx = overlapCssPx
        javaScriptInterface.callJavaScriptFunction(
            "document.documentElement.style.setProperty(" +
                "'--android-status-bar-overlap','${overlapCssPx}px')"
        )
        if (BuildConfig.DEBUG) {
            Log.d(
                "SUPKeyboard",
                "statusBarOverlap -> ${overlapCssPx}px (rectTop=${rect.top} wvTop=${webViewLocationOnScreen[1]})"
            )
        }
    }

    private fun callJSInterfaceFunctionIfExists(
        fnName: String,
        objectPath: String,
        fnParam: String = ""
    ) {
        if (!::javaScriptInterface.isInitialized) {
            Log.w("CapacitorMainActivity", "javaScriptInterface not initialized yet. Skipping JS call.")
            return
        }
        val fnFullName = "window.$WINDOW_INTERFACE_PROPERTY.$objectPath.$fnName"
        val fullObjectPath = "window.$WINDOW_INTERFACE_PROPERTY.$objectPath"
        javaScriptInterface.callJavaScriptFunction("if($fullObjectPath && $fnFullName)$fnFullName($fnParam)")
    }

    override fun onDestroy() {
        if (isWidgetDoneDrainReceiverRegistered) {
            LocalBroadcastManager.getInstance(this).unregisterReceiver(widgetDoneDrainReceiver)
            isWidgetDoneDrainReceiverRegistered = false
        }
        if (isWidgetProjectOpenDrainReceiverRegistered) {
            LocalBroadcastManager.getInstance(this).unregisterReceiver(
                widgetProjectOpenDrainReceiver
            )
            isWidgetProjectOpenDrainReceiverRegistered = false
        }
        if (isShortcutRouteOpenDrainReceiverRegistered) {
            LocalBroadcastManager.getInstance(this).unregisterReceiver(
                shortcutRouteOpenDrainReceiver
            )
            isShortcutRouteOpenDrainReceiverRegistered = false
        }
        super.onDestroy()
    }

    companion object {
        const val WINDOW_INTERFACE_PROPERTY: String = "SUPAndroid"
        private const val SPLASH_HOLD_MAX_MS = 2_000L
        private val SPLASH_HOLD_TOKEN = Any()
    }
}
