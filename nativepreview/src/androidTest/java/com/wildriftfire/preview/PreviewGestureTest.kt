package com.wildriftfire.preview

import androidx.compose.ui.test.*
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import android.content.pm.ActivityInfo
import android.graphics.BitmapFactory
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
@OptIn(ExperimentalTestApi::class)
class PreviewGestureTest {
    @get:Rule val rule = createAndroidComposeRule<PreviewActivity>()

    @Before fun freshDraft() {
        rule.activityRule.scenario.onActivity { NativeDraftStore.reset(it) }
        rule.waitForIdle()
    }

    @Test fun screenFollowsSwipeFromInsideChampionListAndBack() {
        rule.waitUntil(20000) { rule.onAllNodesWithText("Champion library").fetchSemanticsNodes().isNotEmpty() }
        // A real touch gesture in the content, not a programmatic page switch.
        rule.onNodeWithTag("nativePager").performTouchInput {
            swipeLeft(startX = width * .84f, endX = width * .14f, durationMillis = 280)
        }
        rule.waitUntil(5000) { rule.onAllNodesWithText("Draft arena").fetchSemanticsNodes().isNotEmpty() }
        rule.onNodeWithText("Draft arena").assertIsDisplayed()
        rule.onNodeWithTag("nativePager").performTouchInput {
            swipeRight(startX = width * .16f, endX = width * .87f, durationMillis = 280)
        }
        rule.onNodeWithText("Champion library").assertIsDisplayed()
    }

    private fun dragFromCenter(dp: Int, duration: Long = 650) {
        val distance = dp * rule.activity.resources.displayMetrics.density
        rule.onNodeWithTag("nativePager").performTouchInput {
            swipe(center, center + Offset(distance, 0f), durationMillis = duration)
        }
    }

    @Test fun lightSlowSwipesAdvanceOnePageInBothDirections() {
        rule.waitUntil(20000) { rule.onAllNodesWithTag("nativePager").fetchSemanticsNodes().isNotEmpty() }
        dragFromCenter(-32)
        rule.onNodeWithText("Draft arena").assertIsDisplayed()
        dragFromCenter(-32)
        rule.onNodeWithText("Tier list").assertIsDisplayed()
        dragFromCenter(32)
        rule.onNodeWithText("Draft arena").assertIsDisplayed()
        dragFromCenter(32)
        rule.onNodeWithText("Champion library").assertIsDisplayed()
    }

    @Test fun shortFlickCommitsButSlowNudgeCancels() {
        rule.waitUntil(20000) { rule.onAllNodesWithTag("nativePager").fetchSemanticsNodes().isNotEmpty() }
        dragFromCenter(-36, 90)
        rule.onNodeWithText("Draft arena").assertIsDisplayed()
        dragFromCenter(14)
        rule.onNodeWithText("Draft").assertIsSelected()
        rule.onNodeWithText("Draft arena").assertIsDisplayed()
    }

    @Test fun diagonalVerticalScrollStaysInGuides() {
        rule.waitUntil(20000) { rule.onAllNodesWithText("Champion library").fetchSemanticsNodes().isNotEmpty() }
        rule.onNodeWithTag("nativePager").performTouchInput {
            swipe(Offset(width * .60f, height * .77f), Offset(width * .46f, height * .23f), 420)
        }
        rule.onNodeWithText("Guides").assertIsSelected()
        rule.onNodeWithText("Champion library").assertIsNotDisplayed()
    }

    @Test fun allNativeDestinationsOpen() {
        rule.waitUntil(20000) { rule.onAllNodesWithTag("nativePager").fetchSemanticsNodes().isNotEmpty() }
        for ((tab, title) in listOf("Items" to "Items library", "Runes" to "Runes & spells",
            "Stats" to "Champion stats", "Patch" to "Patch notes", "Guides" to "Champion library")) {
            rule.onNodeWithText(tab, substring = false).performClick()
            rule.onNodeWithText(title).assertIsDisplayed()
        }
    }

    @Test fun holdAndDragSwapsAnAllySlotWithoutNavigating() {
        rule.waitUntil(20000) { rule.onAllNodesWithTag("nativePager").fetchSemanticsNodes().isNotEmpty() }
        rule.onNodeWithText("Draft", substring = false).performClick()
        rule.onNodeWithTag("draftScroll").performScrollToNode(hasContentDescription("ally Baron empty"))
        rule.onNodeWithContentDescription("ally Baron empty").performClick()
        rule.onNodeWithTag("pickerSearch").performTextReplacement("Aatrox")
        rule.onNodeWithTag("pick-aatrox").performClick()
        rule.onNodeWithText("Done").performClick()
        val row = rule.onNodeWithTag("slots-ALLY")
        row.performTouchInput {
            down(Offset(width * .125f, height * .35f))
            advanceEventTime(850)
            moveTo(Offset(width * .375f, height * .35f), delayMillis = 150)
            up()
        }
        rule.onNodeWithContentDescription("ally Jungle Aatrox").assertIsDisplayed()
        rule.onNodeWithContentDescription("ally Baron empty").assertIsDisplayed()
        // The hold gesture must not advance the horizontal pager.
        rule.onNodeWithTag("draftScroll").assertIsDisplayed()
    }

    @Test fun preparedRemoteItemAssetsDecodeOffline() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        for (file in listOf("ddragon_3036.png", "ddragon_2501.png")) {
            context.assets.open("icons/$file").use {
                val bitmap = BitmapFactory.decodeStream(it)
                assertNotNull("Missing or invalid offline asset $file", bitmap)
                assertTrue(bitmap.width in 1..512 && bitmap.height in 1..512)
                bitmap.recycle()
            }
        }
    }

    @Test fun landscapePickerKeepsGridVisibleWhenTeamIsComplete() {
        rule.activityRule.scenario.onActivity { it.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE }
        rule.waitUntil(20000) {
            rule.onAllNodesWithTag("nativePager").fetchSemanticsNodes().isNotEmpty() &&
                rule.activity.resources.configuration.orientation == android.content.res.Configuration.ORIENTATION_LANDSCAPE
        }
        try {
            // Same short drag in the much wider landscape pager.
            dragFromCenter(-32)
            rule.onNodeWithText("Draft").assertIsSelected()
            rule.onNodeWithTag("draftScroll").performScrollToNode(hasContentDescription("ally Baron empty"))
            rule.onNodeWithContentDescription("ally Baron empty").performClick()
            val initial = rule.onNodeWithTag("pickerGrid").fetchSemanticsNode().boundsInRoot
            assertTrue("Landscape picker has insufficient height: $initial", initial.height > 100f)
            for (name in listOf("Aatrox", "Vi", "Yone", "Braum")) {
                rule.onNodeWithTag("pickerSearch").performTextReplacement(name)
                rule.onNodeWithTag("pick-${name.lowercase()}").performClick()
            }
            rule.onNodeWithText("4/4 selected").assertIsDisplayed()
            rule.onNodeWithTag("pickerSearch").assert(
                SemanticsMatcher.expectValue(androidx.compose.ui.semantics.SemanticsProperties.EditableText,
                    androidx.compose.ui.text.AnnotatedString(""))
            )
            rule.onNodeWithTag("picker-slot-Support").assertIsDisplayed()
            val filled = rule.onNodeWithTag("pickerGrid").fetchSemanticsNode().boundsInRoot
            assertEquals(initial.height, filled.height, 2f)
            // The file lives under the emulator shell, not the app sandbox,
            // so AGP's post-test uninstall cannot erase the visual evidence.
            rule.waitForIdle()
            android.os.ParcelFileDescriptor.AutoCloseInputStream(
                InstrumentationRegistry.getInstrumentation().uiAutomation.executeShellCommand(
                    "screencap -p /data/local/tmp/wrf-landscape-picker.png"
                )
            ).use { it.readBytes() }
            rule.onNodeWithText("Enemy Team", substring = false).performClick()
            rule.onNodeWithText("0/5 selected").assertIsDisplayed()
            rule.onNodeWithTag("picker-slot-Support").assertIsDisplayed()
            rule.onNodeWithText("Ally Team", substring = false).performClick()
            rule.onNodeWithText("4/4 selected").assertIsDisplayed()
            rule.onNodeWithText("Done").performClick()
            rule.onNodeWithTag("draftScroll").performScrollToNode(hasContentDescription("ally Baron Aatrox"))
            rule.onNodeWithContentDescription("ally Baron Aatrox").assertIsDisplayed()
        } finally {
            rule.activityRule.scenario.onActivity { it.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT }
        }
    }

    @Test fun switchTeamsWithoutClosingAndKeepSelections() {
        rule.waitUntil(20000) { rule.onAllNodesWithText("Champion library").fetchSemanticsNodes().isNotEmpty() }
        rule.onNodeWithText("Draft", substring = false).performClick()
        rule.onNodeWithContentDescription("ally Baron empty").performClick()
        rule.onNodeWithTag("pickerSearch").performTextInput("Aatrox")
        rule.onNodeWithTag("pick-aatrox").performClick()
        rule.onNodeWithText("Enemy Team", substring = false).performClick()
        rule.onNodeWithTag("pickerSearch").performTextClearance()
        rule.onNodeWithTag("pickerSearch").performTextInput("Garen")
        rule.onNodeWithTag("pick-garen").performClick()
        rule.onNodeWithText("Ally Team", substring = false).performClick()
        rule.onNodeWithText("1/4 selected").assertIsDisplayed()
        rule.onNodeWithText("Done").performClick()
        rule.onNodeWithContentDescription("ally Baron Aatrox").assertIsDisplayed()
    }

    @Test fun foregroundDraftHudCreatesNativeWindowAndCloses() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val context = instrumentation.targetContext
        fun shell(cmd: String): String = android.os.ParcelFileDescriptor.AutoCloseInputStream(
            instrumentation.uiAutomation.executeShellCommand(cmd)).bufferedReader().use { it.readText() }
        try {
            shell("appops set ${context.packageName} SYSTEM_ALERT_WINDOW allow")
            assertTrue(android.provider.Settings.canDrawOverlays(context))
            rule.activityRule.scenario.onActivity {
                NativeDraftStore.setDraft(it) { d -> d.pickSelf("caitlyn") }
                assertEquals("HUD started", HudActions.draft(it))
            }
            rule.waitUntil(15000) { shell("dumpsys window windows").contains("WRF Draft HUD") }
            // Give the native Compose view a chance to attach and render; a
            // foreground-service crash must not be mistaken for a pass.
            rule.waitUntil(15000) {
                instrumentation.uiAutomation.rootInActiveWindow?.findAccessibilityNodeInfosByText("Caitlyn")?.isNotEmpty() == true
            }
        } finally {
            context.stopService(android.content.Intent(context,NativeHudService::class.java))
            rule.waitUntil(10000) { !shell("dumpsys window windows").contains("WRF Draft HUD") }
            shell("appops set ${context.packageName} SYSTEM_ALERT_WINDOW default")
        }
    }
}
