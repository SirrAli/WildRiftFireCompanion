package com.companion.overlay

import android.content.Intent
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import android.widget.TextView
import org.robolectric.Robolectric
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import java.time.Duration

/** Runs an app's floating window without a phone, and finds what it shows. */
class OverlayHarness(private val app: OverlayApp) {
    val service: OverlayService = Robolectric.buildService(app.service).create().get()

    fun start(action: String, payload: String? = null) {
        val intent = Intent(RuntimeEnvironment.getApplication(), app.service).setAction(action)
        if (payload != null) intent.putExtra(OverlayService.EXTRA_PAYLOAD_JSON, payload)
        service.onStartCommand(intent, 0, 1)
        settle()
    }

    fun settle() = shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(2))

    fun root(): ViewGroup = OverlayService::class.java.getDeclaredField("rootView").run {
        isAccessible = true
        get(service) as ViewGroup
    }

    fun visible(view: View = root()): List<View> = when {
        view.visibility != View.VISIBLE -> emptyList()
        view is ViewGroup -> listOf(view) + (0 until view.childCount).flatMap { visible(view.getChildAt(it)) }
        else -> listOf(view)
    }

    fun texts(): List<String> = visible().filterIsInstance<TextView>().map { it.text.toString() }

    fun tap(text: String) {
        val view = visible().first { it is TextView && it.text.toString() == text }
        generateSequence(view) { it.parent as? View }.first { it.hasOnClickListeners() }.performClick()
        settle()
    }

    fun page(): WebView = visible().filterIsInstance<WebView>().single()

    fun bridge() = shadowOf(page()).getJavascriptInterface("AndroidBridge") as OverlayService.OverlayJsBridge

    fun lastScript(): String = shadowOf(page()).lastEvaluatedJavascript.orEmpty()
}
