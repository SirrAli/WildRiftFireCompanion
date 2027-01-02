package com.wildriftfire.preview

import android.content.Intent
import android.os.ParcelFileDescriptor
import android.provider.Settings
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
@OptIn(ExperimentalTestApi::class)
class NativeHudTest {
    @get:Rule val rule = createAndroidComposeRule<PreviewActivity>()
    @Test fun interactiveOverlayRendersSharedDraftAndBothTeams() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val context = instrumentation.targetContext
        fun shell(cmd: String): String = ParcelFileDescriptor.AutoCloseInputStream(
            instrumentation.uiAutomation.executeShellCommand(cmd)).bufferedReader().use { it.readText() }
        val own = hasAnyAncestor(hasTestTag("hudDraftRoot"))
        fun node(matcher: SemanticsMatcher) = rule.onNode(matcher and own)
        try {
            rule.waitUntil(20000) { rule.onAllNodesWithTag("nativePager").fetchSemanticsNodes().isNotEmpty() }
            shell("appops set ${context.packageName} SYSTEM_ALERT_WINDOW allow")
            assertTrue(Settings.canDrawOverlays(context))
            rule.activityRule.scenario.onActivity {
                NativeDraftStore.reset(it)
                NativeDraftStore.setDraft(it) { d -> d.pickSelf("caitlyn") }
                assertEquals("HUD started", HudActions.draft(it))
            }
            rule.waitUntil(15000) { shell("dumpsys window windows").contains("WRF Draft HUD") }
            rule.waitUntil(15000) { rule.onAllNodes(hasText("Caitlyn",substring=false) and own).fetchSemanticsNodes().isNotEmpty() }
            node(hasText("Draft arena",substring=false)).assertIsDisplayed()
            node(hasText("Caitlyn",substring=false)).assertIsDisplayed()
            shell("screencap -p /data/local/tmp/wrf-hud.png")
            node(hasTestTag("draftScroll")).performScrollToNode(hasContentDescription("ally Baron empty"))
            node(hasContentDescription("ally Baron empty")).performClick()
            node(hasText("Ally Team",substring=false)).assertIsDisplayed()
            node(hasText("Enemy Team",substring=false)).performClick()
            node(hasText("0/5 selected",substring=false)).assertIsDisplayed()
            node(hasText("Done",substring=false)).performClick()
            node(hasText("Caitlyn",substring=false)).assertIsDisplayed()
        } finally {
            shell("screencap -p /data/local/tmp/wrf-hud.png")
            context.stopService(Intent(context,NativeHudService::class.java))
            rule.waitUntil(10000) { !shell("dumpsys window windows").contains("WRF Draft HUD") }
            shell("appops set ${context.packageName} SYSTEM_ALERT_WINDOW default")
            NativeDraftStore.reset(context)
        }
    }
}
