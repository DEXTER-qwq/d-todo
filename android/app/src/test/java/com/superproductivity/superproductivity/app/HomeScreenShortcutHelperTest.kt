package com.superproductivity.superproductivity.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class HomeScreenShortcutHelperTest {
    @Test
    fun normalizeRoute_acceptsValidRoutesAndStripsQueryAndFragment() {
        assertEquals("/tag/TODAY/tasks", HomeScreenShortcutHelper.normalizeRoute("/tag/TODAY/tasks"))
        assertEquals(
            "/project/INBOX_PROJECT/tasks",
            HomeScreenShortcutHelper.normalizeRoute("project/INBOX_PROJECT/tasks?foo=1#bar"),
        )
        assertEquals("/planner", HomeScreenShortcutHelper.normalizeRoute("  /planner  "))
        assertEquals("/scheduled-list", HomeScreenShortcutHelper.normalizeRoute("/scheduled-list"))
    }

    @Test
    fun normalizeRoute_rejectsEmptyTraversalAndUnsafeCharacters() {
        assertNull(HomeScreenShortcutHelper.normalizeRoute(null))
        assertNull(HomeScreenShortcutHelper.normalizeRoute("   "))
        assertNull(HomeScreenShortcutHelper.normalizeRoute("/project/../config"))
        assertNull(HomeScreenShortcutHelper.normalizeRoute("/project/abc';alert(1)"))
        assertNull(HomeScreenShortcutHelper.normalizeRoute("javascript:alert(1)"))
    }

    @Test
    fun normalizeLabel_trimsAndCapsLength() {
        assertNull(HomeScreenShortcutHelper.normalizeLabel("   "))
        assertEquals("今天", HomeScreenShortcutHelper.normalizeLabel("  今天  "))
        val longLabel = "a".repeat(60)
        assertEquals(40, HomeScreenShortcutHelper.normalizeLabel(longLabel)?.length)
    }

    @Test
    fun buildShortcutId_sanitizesAndPrefixesDeterministically() {
        assertEquals(
            "dtodo_project_abc-123",
            HomeScreenShortcutHelper.buildShortcutId("project/abc-123", "/project/abc-123/tasks"),
        )
        assertEquals(
            "dtodo_route:_planner",
            HomeScreenShortcutHelper.buildShortcutId("", "/planner"),
        )
    }

    @Test
    fun extractDisplaySymbol_prefersGlyphThenLabelFirstChar() {
        assertEquals("🎻", HomeScreenShortcutHelper.extractDisplaySymbol("🎻", "小提琴"))
        assertEquals("☀\uFE0F", HomeScreenShortcutHelper.extractDisplaySymbol("☀️", "今天"))
        assertEquals("小", HomeScreenShortcutHelper.extractDisplaySymbol("", "小提琴"))
        assertEquals("P", HomeScreenShortcutHelper.extractDisplaySymbol("", "planner"))
    }

    @Test
    fun isRouteOpenRequestFresh_enforcesWindow() {
        val now = 1_000_000L
        assertTrue(HomeScreenShortcutHelper.isRouteOpenRequestFresh(now, now))
        assertTrue(HomeScreenShortcutHelper.isRouteOpenRequestFresh(now - 30_000L, now))
        assertFalse(HomeScreenShortcutHelper.isRouteOpenRequestFresh(now - 61_000L, now))
        assertFalse(HomeScreenShortcutHelper.isRouteOpenRequestFresh(now + 1_000L, now))
        assertFalse(HomeScreenShortcutHelper.isRouteOpenRequestFresh(0L, now))
    }
}
