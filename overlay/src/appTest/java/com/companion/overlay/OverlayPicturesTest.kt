package com.companion.overlay

import android.app.Service
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import java.time.Duration

/**
 * Draws every state of the floating window to build/overlay-pictures, so a change can be compared
 * with the version before it. Each app has a subclass with its own service and sample build.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34])
abstract class OverlayPicturesTest(
    private val serviceClass: Class<out Service>,
    private val actionPrefix: String,
    private val runesOnLabel: String,
    private val sampleBuild: String
) {
    private lateinit var service: Service

    private fun start(action: String, payload: String? = null) {
        val intent = Intent(RuntimeEnvironment.getApplication(), serviceClass).setAction("$actionPrefix.$action")
        if (payload != null) intent.putExtra("extra_payload_json", payload)
        if (!::service.isInitialized) service = Robolectric.buildService(serviceClass, intent).create().get()
        service.onStartCommand(intent, 0, 1)
        settle()
    }

    private fun settle() = shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(2))

    private fun root(): ViewGroup {
        var type: Class<*>? = service.javaClass
        while (type != null) {
            type.declaredFields.firstOrNull { it.name == "rootView" }?.let {
                it.isAccessible = true
                return it.get(service) as ViewGroup
            }
            type = type.superclass
        }
        error("The service has no rootView")
    }

    private fun views(v: View): List<View> =
        if (v.visibility != View.VISIBLE) emptyList()
        else listOf(v) + if (v is ViewGroup) (0 until v.childCount).flatMap { views(v.getChildAt(it)) } else emptyList()

    private fun button(text: String): View =
        views(root()).first { it is TextView && it.text.toString() == text && it.hasOnClickListeners() }

    private fun tap(text: String) {
        button(text).performClick()
        settle()
    }

    private fun picture(name: String, wholeScreen: Boolean = false) {
        val root = root()
        val dm = service.resources.displayMetrics
        val mode = if (wholeScreen) View.MeasureSpec.EXACTLY else View.MeasureSpec.AT_MOST
        root.measure(
            View.MeasureSpec.makeMeasureSpec(dm.widthPixels, mode),
            View.MeasureSpec.makeMeasureSpec(dm.heightPixels, mode)
        )
        root.layout(0, 0, root.measuredWidth, root.measuredHeight)
        val bitmap = Bitmap.createBitmap(root.width, root.height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        canvas.drawColor(Color.DKGRAY)
        root.draw(canvas)
        val folder = File("build/overlay-pictures").apply { mkdirs() }
        File(folder, "$name.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    private fun compactStates(screen: String) {
        start("ACTION_SHOW_OR_UPDATE")
        picture("$screen-1-empty-orb")
        views(root()).first { it is TextView && it.text.toString() == "⚡" }.let { (it.parent as View).performClick() }
        settle()
        picture("$screen-2-empty-bar")
        start("ACTION_SHOW_OR_UPDATE", sampleBuild)
        picture("$screen-3-items")
        views(root()).filter { it.isLongClickable && it is ViewGroup }.let { slots ->
            slots.first().performLongClick()
            settle()
        }
        views(root()).first { it is TextView && it.text.toString() == "2" }.let { (it.parent as View).performClick() }
        settle()
        picture("$screen-4-bought-and-tip")
        tap(runesOnLabel)
        tap("🔓")
        picture("$screen-5-full-locked")
        tap("─")
        picture("$screen-6-orb")
    }

    @Test
    @Config(qualifiers = "w891dp-h411dp-land-420dpi")
    fun landscape() = compactStates("landscape")

    @Test
    @Config(qualifiers = "w411dp-h891dp-port-420dpi")
    fun portrait() = compactStates("portrait")

    @Test
    @Config(qualifiers = "w891dp-h411dp-land-420dpi")
    fun draft() {
        start("ACTION_OPEN_DRAFT", sampleBuild)
        picture("draft-1", wholeScreen = true)
        tap("⤢ Mid")
        tap("👁")
        picture("draft-2-wide-and-see-through", wholeScreen = true)
    }
}
