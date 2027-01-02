package com.wildriftfire.preview

import android.accessibilityservice.AccessibilityServiceInfo
import android.content.Intent
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.provider.Settings
import android.view.accessibility.AccessibilityNodeInfo
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class NativeHudTest {
    @Test fun interactiveOverlayRendersSharedDraftAndBothTeams() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val context = instrumentation.targetContext
        val automation = instrumentation.uiAutomation
        val info = automation.serviceInfo
        val previousFlags = info.flags
        info.flags = info.flags or AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS or AccessibilityServiceInfo.FLAG_INCLUDE_NOT_IMPORTANT_VIEWS
        automation.serviceInfo = info
        fun shell(cmd: String): String = ParcelFileDescriptor.AutoCloseInputStream(
            automation.executeShellCommand(cmd)).bufferedReader().use { it.readText() }
        fun find(root: AccessibilityNodeInfo?, predicate: (AccessibilityNodeInfo) -> Boolean): AccessibilityNodeInfo? {
            if (root == null) return null
            if (predicate(root)) return root
            for (i in 0 until root.childCount) find(root.getChild(i), predicate)?.let { return it }
            return null
        }
        fun root(): AccessibilityNodeInfo? = automation.windows.asSequence().mapNotNull { it.root }.firstOrNull { r ->
            find(r) { it.text?.toString() == "Draft HUD" } != null
        }
        fun await(message: String, predicate: () -> Boolean) {
            val deadline = SystemClock.uptimeMillis() + 20000
            while (SystemClock.uptimeMillis() < deadline) {
                if (predicate()) return
                SystemClock.sleep(200)
            }
            shell("screencap -p /data/local/tmp/wrf-hud.png")
            shell("uiautomator dump /data/local/tmp/wrf-hud.xml")
            fail(message + " · windows=" + automation.windows.map { it.title })
        }
        fun has(value: String) = find(root()) { it.text?.toString() == value || it.contentDescription?.toString() == value } != null
        fun tap(value: String) {
            val node = find(root()) { it.text?.toString() == value || it.contentDescription?.toString() == value }
            assertNotNull("Missing HUD control: $value",node)
            val bounds = android.graphics.Rect()
            node!!.getBoundsInScreen(bounds)
            shell("input tap ${bounds.centerX()} ${bounds.centerY()}")
        }
        ActivityScenario.launch(PreviewActivity::class.java).use { scene ->
            try {
                shell("appops set ${context.packageName} SYSTEM_ALERT_WINDOW allow")
                assertTrue(Settings.canDrawOverlays(context))
                scene.onActivity {
                    NativeDraftStore.reset(it)
                    NativeDraftStore.setDraft(it) { d -> d.pickSelf("caitlyn") }
                    assertEquals("HUD started", HudActions.draft(it))
                }
                await("Overlay window did not attach") { shell("dumpsys window windows").contains("WRF Draft HUD") }
                await("Overlay did not render shared draft") { has("Draft arena") && has("Caitlyn") }
                shell("screencap -p /data/local/tmp/wrf-hud.png")
                tap("ally Baron empty")
                await("Ally picker did not open") { has("Ally Team") && has("Done") }
                tap("Enemy Team")
                await("Enemy picker did not switch") { has("0/5 selected") && has("Done") }
                tap("Done")
                await("Done did not return to shared draft") { has("Draft arena") && has("Caitlyn") }
            } finally {
                context.stopService(Intent(context,NativeHudService::class.java))
                await("HUD window not removed") { !shell("dumpsys window windows").contains("WRF Draft HUD") }
                shell("appops set ${context.packageName} SYSTEM_ALERT_WINDOW default")
                NativeDraftStore.reset(context)
                info.flags = previousFlags
                automation.serviceInfo = info
            }
        }
    }
}
