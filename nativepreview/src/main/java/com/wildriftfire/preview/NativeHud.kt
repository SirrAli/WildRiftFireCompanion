package com.wildriftfire.preview

import android.app.*
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.IBinder
import android.content.res.Configuration
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.ui.platform.ComposeView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleRegistry
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.setViewTreeLifecycleOwner
import androidx.savedstate.SavedStateRegistry
import androidx.savedstate.SavedStateRegistryController
import androidx.savedstate.SavedStateRegistryOwner
import androidx.savedstate.setViewTreeSavedStateRegistryOwner
import android.provider.Settings
import android.view.*
import android.widget.*
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.roundToInt

internal object HudActions {
    fun play(context: Context): Boolean {
        val intent = listOf("com.riotgames.league.wildrift", "com.riotgames.league.wildrifttw", "com.riotgames.league.wildriftvn")
            .firstNotNullOfOrNull { context.packageManager.getLaunchIntentForPackage(it) } ?: return false
        return runCatching { context.startActivity(intent); true }.getOrDefault(false)
    }

    fun draft(context: Context): String = start(context, JSONObject().put("title", "Draft HUD").put("draft", true))

    fun pin(context: Context, title: String, items: List<String>, runes: List<String>, spells: List<String>): String =
        start(context, JSONObject().put("title", title.take(100)).put("items", JSONArray(items))
            .put("runes", JSONArray(runes)).put("spells", JSONArray(spells)))

    private fun start(context: Context, payload: JSONObject): String {
        if (!Settings.canDrawOverlays(context)) {
            return runCatching {
                context.startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${context.packageName}")))
                "Allow display over other apps, return, then tap HUD again."
            }.getOrDefault("Overlay permission unavailable.")
        }
        return runCatching {
            context.startForegroundService(Intent(context, NativeHudService::class.java).putExtra("payload", payload.toString()))
            "HUD started"
        }.getOrDefault("Unable to start HUD.")
    }
}

/** A native, user-started draft and reference overlay. It never reads the game or captures the screen. */
class NativeHudService : Service(), LifecycleOwner, SavedStateRegistryOwner {
    private val life = LifecycleRegistry(this)
    override val lifecycle: Lifecycle get() = life
    private val saved = SavedStateRegistryController.create(this)
    override val savedStateRegistry: SavedStateRegistry get() = saved.savedStateRegistry
    private var compose: ComposeView? = null
    private var showingDraft = false
    private var expanded = true
        private lateinit var windows: WindowManager
    private var panel: LinearLayout? = null
    private var params: WindowManager.LayoutParams? = null
    private val channel = "wrf_native_reference"
    private fun dp(x: Int) = (x * resources.displayMetrics.density).roundToInt()
    override fun onBind(intent: Intent?): IBinder? = null
    override fun onCreate() {
        super.onCreate()
        saved.performAttach()
        saved.performRestore(null)
        life.handleLifecycleEvent(Lifecycle.Event.ON_CREATE)
        life.handleLifecycleEvent(Lifecycle.Event.ON_START)
        life.handleLifecycleEvent(Lifecycle.Event.ON_RESUME)
        windows = getSystemService(WINDOW_SERVICE) as WindowManager
        getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(channel, "WRF floating HUD", NotificationManager.IMPORTANCE_LOW))
    }
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == "stop") { stopSelf(); return START_NOT_STICKY }
        if (!Settings.canDrawOverlays(this)) { stopSelf(); return START_NOT_STICKY }
        val raw = intent?.getStringExtra("payload")
        val payload = raw?.takeIf { it.length <= 32_000 }?.let { runCatching { JSONObject(it) }.getOrNull() }
        if (payload == null) { stopSelf(); return START_NOT_STICKY }
        val close = PendingIntent.getService(this, 1, Intent(this, NativeHudService::class.java).setAction("stop"),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val open = PendingIntent.getActivity(this, 2, Intent(this, PreviewActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val notification = Notification.Builder(this, channel).setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("WRF floating HUD").setContentText(payload.optString("title")).setOngoing(true)
            .setContentIntent(open).addAction(Notification.Action.Builder(null, "Close HUD", close).build()).build()
        try {
            startForeground(510, notification)
            show(payload)
        } catch (_: Exception) { stopSelf() }
        return START_NOT_STICKY
    }
    private fun label(value: String, size: Float, color: Int) = TextView(this).apply {
        text = value; textSize = size; setTextColor(color); setPadding(dp(6), dp(4), dp(6), dp(4))
    }
    private fun show(payload: JSONObject) {
        compose?.disposeComposition()
        compose = null
        panel?.let { runCatching { windows.removeView(it) } }
        panel = null
        showingDraft = payload.optBoolean("draft")
        expanded = true
        val bg = GradientDrawable().apply {
            setColor(Color.rgb(17, 31, 49)); cornerRadius = dp(15).toFloat()
            setStroke(dp(1), Color.rgb(243, 206, 131))
        }
        val layout = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; background = bg; setPadding(dp(8), dp(5), dp(8), dp(7)) }
        layout.setViewTreeLifecycleOwner(this)
        layout.setViewTreeSavedStateRegistryOwner(this)
        val header = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        val title = label(payload.optString("title").take(100), 13f, Color.rgb(243, 206, 131))
        header.addView(title, LinearLayout.LayoutParams(0, -2, 1f))
        val toggle = label("−", 18f, Color.WHITE).apply { contentDescription = "Minimize HUD"; isClickable = true }
        val dismiss = label("×", 18f, Color.WHITE).apply { contentDescription = "Close HUD"; setOnClickListener { stopSelf() } }
        if (!showingDraft) header.addView(label("Draft", 12f, Color.rgb(96,229,206)).apply {
            contentDescription = "Open Draft HUD"; setOnClickListener { runCatching { show(JSONObject().put("title","Draft HUD").put("draft",true)) }.onFailure { stopSelf() } }
        })
        header.addView(toggle); header.addView(dismiss)
        layout.addView(header)
        val content = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        if (showingDraft) {
            val view = ComposeView(this).apply {
                id = View.generateViewId()
                setViewTreeLifecycleOwner(this@NativeHudService)
                setViewTreeSavedStateRegistryOwner(this@NativeHudService)
                setContent {
                    MaterialTheme(colorScheme = darkColorScheme(
                        primary = Mint, onPrimary = Night, secondary = Gold, background = Night,
                        surface = Panel, onSurface = Ink, onBackground = Ink, outline = Edge,
                        error = Rose, onSurfaceVariant = Muted
                    )) { HudDraftContent() }
                }
            }
            compose = view
            content.addView(view, LinearLayout.LayoutParams(-1, draftHeight()))
        } else for ((key, heading) in listOf("items" to "Items", "runes" to "Runes", "spells" to "Spells")) {
            val names = payload.optJSONArray(key).texts().take(8)
            if (names.isNotEmpty()) {
                content.addView(label(heading, 10f, Color.rgb(96, 229, 206)))
                content.addView(label(names.joinToString(" · "), 11f, Color.WHITE))
            }
        }
        layout.addView(content)
        val p = WindowManager.LayoutParams(if (showingDraft) draftWidth() else dp(254), WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
                (if (showingDraft) 0 else WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE),
            PixelFormat.TRANSLUCENT).apply {
                gravity = Gravity.TOP or Gravity.START; x = dp(8); y = dp(30)
                softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE
                setTitle(if (showingDraft) "WRF Draft HUD" else "WRF Reference HUD")
            }
        toggle.setOnClickListener {
            expanded = !expanded
            content.visibility = if (expanded) View.VISIBLE else View.GONE
            toggle.text = if (expanded) "−" else "+"
            toggle.contentDescription = if (expanded) "Minimize HUD" else "Expand HUD"
            if (!expanded) {
                (getSystemService(INPUT_METHOD_SERVICE) as android.view.inputmethod.InputMethodManager)
                    .hideSoftInputFromWindow(layout.windowToken, 0)
            }
            p.flags = WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
                (if (expanded && showingDraft) 0 else WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE)
            p.width = if (showingDraft && expanded) draftWidth() else dp(254)
            p.x = p.x.coerceIn(0,maxOf(0,resources.displayMetrics.widthPixels-p.width))
            runCatching { windows.updateViewLayout(layout,p) }
        }
        title.setOnTouchListener(object : View.OnTouchListener {
            private var x = 0f; private var y = 0f; private var px = 0; private var py = 0
            override fun onTouch(v: View, e: MotionEvent): Boolean {
                when (e.actionMasked) {
                    MotionEvent.ACTION_DOWN -> { x = e.rawX; y = e.rawY; px = p.x; py = p.y; return true }
                    MotionEvent.ACTION_MOVE -> {
                        val metrics = resources.displayMetrics
                        p.x = (px + e.rawX - x).roundToInt().coerceIn(0, maxOf(0, metrics.widthPixels - layout.width))
                        p.y = (py + e.rawY - y).roundToInt().coerceIn(0, maxOf(0, metrics.heightPixels - layout.height))
                        runCatching { windows.updateViewLayout(layout, p) }; return true
                    }
                    MotionEvent.ACTION_UP -> { v.performClick(); return true }
                }
                return false
            }
        })
        windows.addView(layout, p)
        panel = layout; params = p
    }
    private fun draftWidth() = minOf(dp(520), resources.displayMetrics.widthPixels - dp(16)).coerceAtLeast(dp(220))
    private fun draftHeight() = (resources.displayMetrics.heightPixels * .77f).roundToInt().coerceAtLeast(dp(180))
    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        val p = params ?: return
        val layout = panel ?: return
        if (showingDraft) {
            compose?.layoutParams = LinearLayout.LayoutParams(-1,draftHeight())
            p.width = if (expanded) draftWidth() else dp(254)
        }
        p.x = p.x.coerceIn(0,maxOf(0,resources.displayMetrics.widthPixels-p.width))
        p.y = 0
        runCatching { windows.updateViewLayout(layout,p) }
    }
    override fun onDestroy() {
        life.handleLifecycleEvent(Lifecycle.Event.ON_PAUSE)
        life.handleLifecycleEvent(Lifecycle.Event.ON_STOP)
        compose?.disposeComposition()
        compose = null
        life.handleLifecycleEvent(Lifecycle.Event.ON_DESTROY)
        panel?.let { runCatching { windows.removeView(it) } }
        panel = null
        stopForeground(STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }
}
