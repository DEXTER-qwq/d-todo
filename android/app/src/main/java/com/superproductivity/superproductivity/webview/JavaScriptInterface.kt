package com.superproductivity.superproductivity.webview

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Log
import android.view.HapticFeedbackConstants
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.widget.Toast
import com.superproductivity.superproductivity.App
import com.superproductivity.superproductivity.BuildConfig
import com.superproductivity.superproductivity.CapacitorMainActivity
import com.superproductivity.superproductivity.CapacitorMainActivity.Companion.WINDOW_INTERFACE_PROPERTY
import com.superproductivity.superproductivity.app.HomeScreenShortcutHelper
import com.superproductivity.superproductivity.service.BackgroundReminderSettingsStore
import com.superproductivity.superproductivity.service.ReminderNotificationHelper
import com.superproductivity.superproductivity.widget.CaptureInbox
import com.superproductivity.superproductivity.widget.ReminderDoneQueue
import com.superproductivity.superproductivity.widget.ReminderSnoozeQueue
import com.superproductivity.superproductivity.widget.ReminderTapQueue
import com.superproductivity.superproductivity.widget.ShareIntentQueue
import com.superproductivity.superproductivity.widget.TaskListWidgetProvider
import com.superproductivity.superproductivity.widget.WidgetDoneQueue
import com.superproductivity.superproductivity.widget.WidgetTaskQueue
import org.json.JSONObject


class JavaScriptInterface(
    private val activity: Activity,
    private val webView: WebView,
) {

    private inline fun safeCall(
        errorMsg: String,
        block: () -> Unit
    ) {
        try {
            block()
        } catch (e: Exception) {
            Log.e(TAG, errorMsg, e)
        }
    }

    @Suppress("unused")
    @JavascriptInterface
    fun getVersion(): String = BuildConfig.VERSION_NAME

    // Tells the web bundle that snooze/tap events carry the reminder type, so it
    // may schedule native deadline alarms.
    @Suppress("unused")
    @JavascriptInterface
    fun supportsTypedReminderActions(): Boolean = true

    @Suppress("unused")
    @JavascriptInterface
    fun getTextZoom(): Int {
        // Chromium initializes WebView text zoom from this system font scale.
        // Reading WebSettings directly here would cross WebView's UI-thread boundary.
        return (100 * activity.resources.configuration.fontScale).toInt()
    }

    // Tactile confirmation for touch gestures. performHapticFeedback follows the
    // system "touch feedback" setting and needs no VIBRATE permission. Unknown
    // types are ignored so a newer bundle can't crash an older shell's mapping.
    @Suppress("unused")
    @JavascriptInterface
    fun performHapticFeedback(type: String) {
        val constant = when (type) {
            "confirm" -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                HapticFeedbackConstants.CONFIRM
            } else {
                HapticFeedbackConstants.VIRTUAL_KEY
            }
            "threshold" -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                HapticFeedbackConstants.GESTURE_THRESHOLD_ACTIVATE
            } else {
                HapticFeedbackConstants.CLOCK_TICK
            }
            "longPress" -> HapticFeedbackConstants.LONG_PRESS
            else -> return
        }
        // JavascriptInterface calls arrive on a background thread.
        webView.post { webView.performHapticFeedback(constant) }
    }

    @Suppress("unused")
    @JavascriptInterface
    fun showToast(toast: String) {
        Toast.makeText(activity, toast, Toast.LENGTH_SHORT).show()
    }

    @Suppress("unused")
    @JavascriptInterface
    fun saveToDb(requestId: String, key: String, value: String) {
        (activity.application as App).keyValStore.set(key, value)
        callJavaScriptFunction(FN_PREFIX + "saveToDbCallback(" + JSONObject.quote(requestId) + ")")
    }

    // #7925: quote every arg so a stored value with ' / \ / newlines / </script>
    // can't break out of the JS literal. (JSON.stringify does not escape
    // apostrophes — pre-fix, a backup blob with one silently corrupted the load.)
    @Suppress("unused")
    @JavascriptInterface
    fun loadFromDb(requestId: String, key: String) {
        val r = (activity.application as App).keyValStore.get(key, "")
        callJavaScriptFunction(
            FN_PREFIX + "loadFromDbCallback(" +
                JSONObject.quote(requestId) + ", " +
                JSONObject.quote(key) + ", " +
                JSONObject.quote(r) + ")"
        )
    }

    @Suppress("unused")
    @JavascriptInterface
    fun removeFromDb(requestId: String, key: String) {
        (activity.application as App).keyValStore.set(key, null)
        callJavaScriptFunction(FN_PREFIX + "removeFromDbCallback(" + JSONObject.quote(requestId) + ")")
    }

    @Suppress("unused")
    @JavascriptInterface
    fun clearDb(requestId: String) {
        (activity.application as App).keyValStore.clearAll(activity)
        callJavaScriptFunction(FN_PREFIX + "clearDbCallback(" + JSONObject.quote(requestId) + ")")
    }

    /** The web app finished initialising, including after a reload. */
    @Suppress("unused")
    @JavascriptInterface
    fun notifyFrontendReady() {
        if (activity is CapacitorMainActivity) {
            activity.runOnUiThread {
                activity.onFrontendReady()
            }
        }
    }

    /** The former name of [notifyFrontendReady], still called by older web bundles. */
    @Suppress("unused")
    @JavascriptInterface
    fun triggerGetShareData() {
        notifyFrontendReady()
    }

    @Suppress("unused")
    @JavascriptInterface
    fun scheduleNativeReminder(
        notificationId: Int,
        reminderId: String,
        relatedId: String,
        title: String,
        reminderType: String,
        triggerAtMs: Long,
        useAlarmStyle: Boolean,
        isOngoing: Boolean
    ) {
        safeCall("Failed to schedule native reminder") {
            ReminderNotificationHelper.scheduleReminder(
                activity,
                notificationId,
                reminderId,
                relatedId,
                title,
                reminderType,
                triggerAtMs,
                useAlarmStyle,
                isOngoing
            )
        }
    }

    @Suppress("unused")
    @JavascriptInterface
    fun cancelNativeReminder(notificationId: Int) {
        safeCall("Failed to cancel native reminder") {
            ReminderNotificationHelper.cancelReminder(activity, notificationId)
        }
    }

    /**
     * Non-destructive read of natively captured tasks as a JSON array, oldest first.
     * Returns null if the inbox could not be read. Entries stay until acknowledged.
     */
    @Suppress("unused")
    @JavascriptInterface
    fun getPendingCaptures(): String? {
        return try {
            val inbox = CaptureInbox.forContext(activity)
            WidgetTaskQueue.migrateInto(activity, inbox)
            inbox.pendingJson()
        } catch (e: Exception) {
            Log.e(TAG, "Failed to read capture inbox", e)
            null
        }
    }

    /**
     * Non-destructive read of the shares the app may import, as a JSON array of
     * v1 capture payloads with their `id`, oldest first. Moves any share queued
     * by an older app version into the inbox first. Returns null if the inbox
     * could not be read.
     */
    @Suppress("unused")
    @JavascriptInterface
    fun getPendingShares(): String? {
        return try {
            val inbox = CaptureInbox.forContext(activity)
            ShareIntentQueue.migrateInto(activity, inbox)
            inbox.pendingSharesJson()
        } catch (e: Exception) {
            Log.e(TAG, "Failed to read shares from the capture inbox", e)
            null
        }
    }

    /** Delete one capture after the app has persisted its task. */
    @Suppress("unused")
    @JavascriptInterface
    fun acknowledgeCapture(id: String): Boolean {
        val isAcknowledged = try {
            CaptureInbox.forContext(activity).acknowledge(id)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to acknowledge capture", e)
            false
        }
        // The widget lists unacknowledged quick adds as pending. Its snapshot
        // push may run before this and is skipped when unchanged (a quick add
        // short-syntaxed off Today), so redraw here or the pending row lingers.
        // Separate try: a failed redraw must not report the ack as failed.
        if (isAcknowledged) {
            try {
                TaskListWidgetProvider.refreshAll(activity)
            } catch (e: Exception) {
                Log.e(TAG, "Failed to refresh widget after acknowledge", e)
            }
        }
        return isAcknowledged
    }

    /**
     * Get pending done-state changes from the home screen widget and clear the
     * queue. Returns a JSON object string `{taskId: targetIsDone}` or null if empty.
     */
    @Suppress("unused")
    @JavascriptInterface
    fun getWidgetDoneQueue(): String? {
        return WidgetDoneQueue.getAndClear(activity)
    }

    /** Get the project selected by the most recent widget row tap and clear it. */
    @Suppress("unused")
    @JavascriptInterface
    fun getWidgetProjectToOpen(): String? {
        return TaskListWidgetProvider.getAndClearProjectToOpen(activity)
    }

    /**
     * Request pinning a home-screen shortcut for the given Angular route.
     * Returns "requested", "unsupported", or "failed".
     */
    @Suppress("unused")
    @JavascriptInterface
    fun pinHomeScreenShortcut(
        id: String,
        label: String,
        route: String,
        colorHex: String,
        glyph: String,
    ): String {
        return HomeScreenShortcutHelper.requestPinShortcut(
            context = activity,
            rawId = id,
            rawLabel = label,
            rawRoute = route,
            colorHex = colorHex,
            glyph = glyph,
        )
    }

    /** Get the route requested by the most recent home-screen shortcut tap and clear it. */
    @Suppress("unused")
    @JavascriptInterface
    fun getShortcutRouteToOpen(): String? {
        return HomeScreenShortcutHelper.getAndClearRouteToOpen(activity)
    }

    /**
     * Re-render the home screen widget from the current `widget_data` KeyValStore
     * snapshot. Called by Angular after each snapshot push.
     */
    @Suppress("unused")
    @JavascriptInterface
    fun updateWidget() {
        TaskListWidgetProvider.refreshAll(activity)
    }

    @Suppress("unused")
    @JavascriptInterface
    fun getReminderTapQueue(): String? {
        return ReminderTapQueue.getAndClear(activity)
    }

    @Suppress("unused")
    @JavascriptInterface
    fun getReminderDoneQueue(): String? {
        return ReminderDoneQueue.getAndClear(activity)
    }

    @Suppress("unused")
    @JavascriptInterface
    fun getReminderSnoozeQueue(): String? {
        return ReminderSnoozeQueue.getAndClear(activity)
    }

    /** Mirrors the reminder disable/alarm-style settings for native alarm delivery. */
    @Suppress("unused")
    @JavascriptInterface
    fun setBackgroundReminderSettings(isDisabled: Boolean, useAlarmStyle: Boolean) {
        safeCall("Failed to set background reminder settings") {
            BackgroundReminderSettingsStore.save(activity, isDisabled, useAlarmStyle)
        }
    }

    @Suppress("unused")
    @JavascriptInterface
    fun openAppNotificationSettings() {
        safeCall("Failed to open notification settings") {
            val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                    putExtra(Settings.EXTRA_APP_PACKAGE, activity.packageName)
                }
            } else {
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                    data = Uri.parse("package:${activity.packageName}")
                }
            }
            activity.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
    }

    fun callJavaScriptFunction(script: String) {
        webView.post { webView.evaluateJavascript(script) { } }
    }

    companion object {
        private const val TAG = "JavaScriptInterface"
        const val FN_PREFIX: String = "window.$WINDOW_INTERFACE_PROPERTY."
    }
}
