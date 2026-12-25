package com.companion.overlay

import android.app.NotificationManager
import android.content.Context
import android.view.ViewGroup
import android.widget.TextView
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** What the floating window must do in both apps. Each app has a subclass with its own [OverlayApp]. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w891dp-h411dp-land-420dpi")
abstract class OverlayBehaviorTest(private val app: OverlayApp) {
    private val window by lazy { OverlayHarness(app) }
    private val build = """{"champion": "Sample", "slots": [{"name": "First", "initials": "FI"}]}"""

    @Test
    fun `an empty draft opens with every pick in view`() {
        window.start(OverlayService.ACTION_OPEN_DRAFT)
        window.bridge().onOverlayWebReady()
        window.settle()
        assertFalse(window.lastScript(), window.lastScript().contains("enterInGameFocusFromOverlay"))

        window.tap("─")
        window.start(OverlayService.ACTION_OPEN_DRAFT)
        assertFalse(window.lastScript(), window.lastScript().contains("enterInGameFocusFromOverlay"))
    }

    @Test
    fun `a pinned build opens the draft on the game plan`() {
        window.start(OverlayService.ACTION_OPEN_DRAFT, build)
        window.bridge().onOverlayWebReady()
        window.settle()
        assertTrue(window.lastScript(), window.lastScript().contains("enterInGameFocusFromOverlay"))
    }

    @Test
    fun `the page cannot read files on the phone`() {
        window.start(OverlayService.ACTION_OPEN_DRAFT)
        assertFalse(window.page().settings.allowFileAccess)
        assertFalse(window.page().settings.allowContentAccess)
        assertEquals(
            "https://appassets.androidplatform.net/assets/${app.page}?mode=overlay",
            shadowOf(window.page()).lastLoadedUrl
        )
    }

    @Test
    fun `a build pinned from the page shows in the bar and is saved for the app`() {
        window.start(OverlayService.ACTION_OPEN_DRAFT)
        window.bridge().pinToOverlay(build)
        window.settle()
        assertTrue("Sample" in window.texts())
        val prefs = window.service.getSharedPreferences(app.prefsName, Context.MODE_PRIVATE)
        assertEquals(build, prefs.getString("last_payload", null))
    }

    @Test
    fun `after Android stops the app to free memory, the pinned build comes back`() {
        window.start(OverlayService.ACTION_OPEN_DRAFT)
        window.bridge().pinToOverlay(build)
        window.settle()
        val restarted = OverlayHarness(app)
        restarted.service.onStartCommand(null, 0, 1)
        restarted.settle()
        assertTrue("Sample" in restarted.texts())
    }

    @Test
    fun `losing the page's process closes the draft and keeps the bar`() {
        window.start(OverlayService.ACTION_OPEN_DRAFT)
        window.bridge().pinToOverlay(build)
        window.settle()
        window.start(OverlayService.ACTION_OPEN_DRAFT)
        val lost = window.page()
        assertTrue(shadowOf(lost).webViewClient.onRenderProcessGone(lost, null))
        window.settle()
        assertTrue("Sample" in window.texts())
        window.start(OverlayService.ACTION_OPEN_DRAFT)
        assertFalse(window.page() === lost)
    }

    @Test
    fun `the notification carries the app's name`() {
        window.start(OverlayService.ACTION_SHOW_OR_UPDATE)
        val title = shadowOf(window.service).lastForegroundNotification.extras.getString("android.title")
        assertEquals("${app.draftHudName} • Ready for Draft", title)
        val manager = window.service.getSystemService(NotificationManager::class.java)
        assertEquals(app.channelName, manager.getNotificationChannel(app.channelId).name)
        assertTrue(OverlayService.isRunning)
    }

    @Test
    fun `hiding the window stops it`() {
        window.start(OverlayService.ACTION_SHOW_OR_UPDATE)
        window.start(OverlayService.ACTION_STOP)
        assertTrue(shadowOf(window.service).isStoppedBySelf)
    }

    @Test
    fun `spares say what they are for, and a tap marks the item that makes room`() {
        val spares = listOf("HEAL" to 1, "MAGIC" to 0, "TANKS" to 1, "BOOTS" to 0, "FLEX" to 0)
        window.start(
            OverlayService.ACTION_SHOW_OR_UPDATE,
            """{"champion": "Sample",
                "slots": [{"name": "First", "initials": "FI"}, {"name": "Second", "initials": "SE"}],
                "spareSlots": [${spares.joinToString { (badge, slot) ->
                """{"name": "Spare $badge", "initials": "SP", "badge": "$badge", "swapSlot": $slot, "rushTip": "Swap out"}"""
            }}]}"""
        )
        if ("⚡" in window.texts()) window.tap("⚡")
        assertEquals(spares.take(app.sparesShown).map { it.first }, window.texts().filter { it in spares.toMap() })

        window.tap("HEAL")
        assertTrue(window.texts().any { it == "HEAL SPARE • Spare HEAL  •  ⚡ Swap out" })
        fun marked() = window.visible().filterIsInstance<ViewGroup>()
            .filter { box -> box.foreground != null && box.isLongClickable }
            .map { box -> window.visible(box).filterIsInstance<TextView>().first().text.toString() }
        assertEquals(listOf("SE"), marked())
        window.tap("SE")
        assertTrue(marked().isEmpty())
    }
}
