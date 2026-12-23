package com.companion.overlay

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.view.View
import android.view.ViewGroup
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/**
 * Draws every state of the floating window to build/overlay-pictures, so a change can be compared
 * with the version before it. Each app has a subclass with its own sample build.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34])
abstract class OverlayPicturesTest(private val app: OverlayApp, private val sampleBuild: String) {
    private val window by lazy { OverlayHarness(app) }

    private fun picture(name: String, wholeScreen: Boolean = false) {
        val root = window.root()
        val dm = window.service.resources.displayMetrics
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
        window.start(OverlayService.ACTION_SHOW_OR_UPDATE)
        picture("$screen-1-empty-orb")
        window.tap("⚡")
        picture("$screen-2-empty-bar")
        window.start(OverlayService.ACTION_SHOW_OR_UPDATE, sampleBuild)
        picture("$screen-3-items")
        window.visible().first { it.isLongClickable && it is ViewGroup }.performLongClick()
        window.settle()
        window.tap("2")
        picture("$screen-4-bought-and-tip")
        window.tap("+${app.words.runes}")
        window.tap("🔓")
        picture("$screen-5-full-locked")
        window.tap("─")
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
        window.start(OverlayService.ACTION_OPEN_DRAFT, sampleBuild)
        picture("draft-1", wholeScreen = true)
        window.tap("⤢ Mid")
        window.tap("👁")
        picture("draft-2-wide-and-see-through", wholeScreen = true)
    }
}
