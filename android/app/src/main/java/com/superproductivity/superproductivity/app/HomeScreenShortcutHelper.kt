package com.superproductivity.superproductivity.app

import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.Typeface
import android.util.Log
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import com.superproductivity.superproductivity.CapacitorMainActivity

/**
 * Pins Android home-screen shortcuts that deep-link into a specific Angular
 * route (Today, Inbox, Project, Tag, Planner, Habits, etc.), and queues the
 * target route across cold/warm launches so the WebView navigates once store
 * hydration finishes.
 */
object HomeScreenShortcutHelper {
    private const val TAG = "SP_SHORTCUT"
    const val ACTION_OPEN_SHORTCUT = "com.dexter.todo.ACTION_OPEN_SHORTCUT"
    const val EXTRA_SHORTCUT_ROUTE = "SHORTCUT_OPEN_ROUTE"
    const val ACTION_SHORTCUT_ROUTE_DRAIN =
        "com.superproductivity.superproductivity.SHORTCUT_ROUTE_DRAIN"

    const val RESULT_REQUESTED = "requested"
    const val RESULT_UNSUPPORTED = "unsupported"
    const val RESULT_FAILED = "failed"

    private const val PREFERENCES_NAME = "home_screen_shortcut"
    private const val PENDING_ROUTE_KEY = "pending_route"
    private const val PENDING_ROUTE_AT_KEY = "pending_route_at"
    internal const val ROUTE_REQUEST_FRESHNESS_MS = 60_000L

    private const val DEFAULT_ACCENT_COLOR = 0xFF2E7D6F.toInt()
    private const val ICON_SIZE_PX = 192
    private const val MAX_ROUTE_LENGTH = 256
    private const val MAX_LABEL_LENGTH = 40
    private val SAFE_ROUTE_REGEX = Regex("^/[a-zA-Z0-9/_-]+$")

    fun isSupported(context: Context): Boolean =
        ShortcutManagerCompat.isRequestPinShortcutSupported(context)

    fun requestPinShortcut(
        context: Context,
        rawId: String,
        rawLabel: String,
        rawRoute: String,
        colorHex: String,
        glyph: String,
    ): String {
        val route = normalizeRoute(rawRoute) ?: return RESULT_FAILED
        val label = normalizeLabel(rawLabel) ?: return RESULT_FAILED
        if (!isSupported(context)) {
            return RESULT_UNSUPPORTED
        }

        return try {
            val shortcutId = buildShortcutId(rawId, route)
            val launchIntent = Intent(context, CapacitorMainActivity::class.java).apply {
                action = ACTION_OPEN_SHORTCUT
                putExtra(EXTRA_SHORTCUT_ROUTE, route)
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            val icon = buildAdaptiveIcon(colorHex, glyph, label)
            val shortcutInfo = ShortcutInfoCompat.Builder(context, shortcutId)
                .setShortLabel(label)
                .setLongLabel(label)
                .setIcon(icon)
                .setIntent(launchIntent)
                .build()

            val requested = ShortcutManagerCompat.requestPinShortcut(context, shortcutInfo, null)
            if (requested) RESULT_REQUESTED else RESULT_FAILED
        } catch (e: Exception) {
            Log.e(TAG, "Failed to request pinned shortcut", e)
            RESULT_FAILED
        }
    }

    /**
     * Validates and normalizes an Angular route path for shortcut intents.
     * Only allows safe leading-slash relative paths without query/fragment/traversal.
     */
    fun normalizeRoute(raw: String?): String? {
        val trimmed = raw?.trim().orEmpty()
        if (trimmed.isEmpty() || trimmed.length > MAX_ROUTE_LENGTH) return null
        val pathOnly = trimmed.substringBefore('?').substringBefore('#')
        val withLeadingSlash = if (pathOnly.startsWith('/')) pathOnly else "/$pathOnly"
        if (withLeadingSlash.contains("..")) return null
        return withLeadingSlash.takeIf { SAFE_ROUTE_REGEX.matches(it) }
    }

    fun normalizeLabel(raw: String?): String? {
        val trimmed = raw?.trim().orEmpty()
        if (trimmed.isEmpty()) return null
        return if (trimmed.length > MAX_LABEL_LENGTH) {
            trimmed.substring(0, MAX_LABEL_LENGTH)
        } else {
            trimmed
        }
    }

    fun buildShortcutId(rawId: String?, normalizedRoute: String): String {
        val candidate = rawId?.trim().takeUnless { it.isNullOrEmpty() } ?: "route:$normalizedRoute"
        val sanitized = candidate.replace(Regex("[^a-zA-Z0-9._:-]"), "_")
        return "dtodo_${sanitized.take(80)}"
    }

    fun parseColorOrDefault(colorHex: String?): Int {
        val trimmed = colorHex?.trim().orEmpty()
        if (trimmed.isEmpty()) return DEFAULT_ACCENT_COLOR
        val normalized = if (trimmed.startsWith('#')) trimmed else "#$trimmed"
        return try {
            Color.parseColor(normalized)
        } catch (_: IllegalArgumentException) {
            DEFAULT_ACCENT_COLOR
        }
    }

    fun extractDisplaySymbol(glyph: String?, label: String): String {
        val cleanedGlyph = glyph?.trim().orEmpty()
        if (cleanedGlyph.isNotEmpty()) {
            return firstGrapheme(cleanedGlyph)
        }
        val cleanedLabel = label.trim()
        if (cleanedLabel.isEmpty()) return "D"
        return firstGrapheme(cleanedLabel).uppercase()
    }

    private fun firstGrapheme(text: String): String {
        val firstCodePoint = text.codePointAt(0)
        val firstLen = Character.charCount(firstCodePoint)
        // Preserve trailing variation selector (e.g. U+FE0F) for emoji glyphs.
        if (firstLen < text.length && text[firstLen] == '\uFE0F') {
            return text.substring(0, firstLen + 1)
        }
        return text.substring(0, firstLen)
    }

    private fun buildAdaptiveIcon(colorHex: String, glyph: String, label: String): IconCompat {
        val bgColor = parseColorOrDefault(colorHex)
        val bitmap = Bitmap.createBitmap(ICON_SIZE_PX, ICON_SIZE_PX, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)

        // Fill the entire 108dp adaptive canvas with the list's accent color so
        // every launcher mask (circle, squircle, rounded square) stays seamless.
        canvas.drawColor(bgColor)

        val center = ICON_SIZE_PX / 2f
        val symbol = extractDisplaySymbol(glyph, label)
        val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = contrastForegroundFor(bgColor)
            textAlign = Paint.Align.CENTER
            textSize = ICON_SIZE_PX * 0.36f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
        val bounds = Rect()
        textPaint.getTextBounds(symbol, 0, symbol.length, bounds)
        val baseline = center - bounds.exactCenterY()
        canvas.drawText(symbol, center, baseline, textPaint)

        return IconCompat.createWithAdaptiveBitmap(bitmap)
    }

    private fun contrastForegroundFor(color: Int): Int {
        val r = Color.red(color) / 255.0
        val g = Color.green(color) / 255.0
        val b = Color.blue(color) / 255.0
        val luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
        return if (luminance > 0.65) Color.parseColor("#1A1C1E") else Color.WHITE
    }

    fun isRouteOpenRequestFresh(queuedAtMs: Long, nowMs: Long): Boolean {
        if (queuedAtMs <= 0L) return false
        val ageMs = nowMs - queuedAtMs
        return ageMs in 0L..ROUTE_REQUEST_FRESHNESS_MS
    }

    private fun prefs(context: Context): SharedPreferences =
        context.applicationContext.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE)

    @Synchronized
    fun queueRouteToOpen(context: Context, rawRoute: String): Boolean {
        val normalized = normalizeRoute(rawRoute) ?: return false
        prefs(context).edit()
            .putString(PENDING_ROUTE_KEY, normalized)
            .putLong(PENDING_ROUTE_AT_KEY, System.currentTimeMillis())
            .commit()
        return true
    }

    @Synchronized
    fun getAndClearRouteToOpen(context: Context): String? {
        val prefs = prefs(context)
        val route = prefs.getString(PENDING_ROUTE_KEY, null) ?: return null
        val queuedAtMs = prefs.getLong(PENDING_ROUTE_AT_KEY, 0L)
        clearPendingRouteToOpen(context)
        return route.takeIf { isRouteOpenRequestFresh(queuedAtMs, System.currentTimeMillis()) }
    }

    @Synchronized
    fun clearPendingRouteToOpen(context: Context) {
        prefs(context).edit()
            .remove(PENDING_ROUTE_KEY)
            .remove(PENDING_ROUTE_AT_KEY)
            .commit()
    }
}
