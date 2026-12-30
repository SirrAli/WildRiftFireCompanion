package com.companion.overlay

import android.annotation.SuppressLint
import android.animation.ValueAnimator
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.service.quicksettings.TileService
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.IBinder
import android.text.TextUtils
import android.util.TypedValue
import android.view.ContextThemeWrapper
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.ViewOutlineProvider
import android.view.WindowInsets
import android.view.animation.DecelerateInterpolator
import android.view.View
import android.view.WindowManager
import android.view.inputmethod.InputMethodManager
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.core.app.NotificationCompat
import androidx.webkit.WebViewAssetLoader
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import org.json.JSONObject
import kotlin.math.abs

/**
 * The floating window: a small pill, the build bar and the draft drawer, drawn over the game.
 * Everything that differs between the two apps comes from [OverlayApp].
 */
abstract class OverlayService(private val app: OverlayApp) : Service() {

    enum class OverlayMode { ORB, BAR, DRAFT }
    enum class BarDisplayMode { ITEMS, FULL, RUNES }

    enum class DraftSizePreset(
        val key: String,
        val label: String,
        val landW: Float,
        val landH: Float,
        val portW: Float,
        val portH: Float
    ) {
        MID("mid", "⤢ Mid", 0.65f, 0.90f, 0.94f, 0.82f),
        WIDE("wide", "⤢ Wide", 0.86f, 0.94f, 0.96f, 0.90f),
        SLIM("slim", "⤢ Slim", 0.54f, 0.80f, 0.88f, 0.68f);

        fun next(): DraftSizePreset = when (this) {
            MID -> WIDE
            WIDE -> SLIM
            SLIM -> MID
        }

        companion object {
            fun fromKey(k: String?): DraftSizePreset =
                values().firstOrNull { it.key == k } ?: MID
        }
    }

    companion object {
        const val ACTION_SHOW_OR_UPDATE = "com.companion.overlay.ACTION_SHOW_OR_UPDATE"
        const val ACTION_OPEN_DRAFT = "com.companion.overlay.ACTION_OPEN_DRAFT"
        const val ACTION_SET_OPACITY = "com.companion.overlay.ACTION_SET_OPACITY"
        const val ACTION_CLEAR_HUD = "com.companion.overlay.ACTION_CLEAR_HUD"
        const val ACTION_REFRESH_LIVE_OVERLAY = "com.companion.overlay.ACTION_REFRESH_LIVE_OVERLAY"
        const val ACTION_STOP = "com.companion.overlay.ACTION_STOP"
        const val EXTRA_FULL_RELOAD = "extra_full_reload"
        const val EXTRA_PAYLOAD_JSON = "extra_payload_json"
        const val EXTRA_OPACITY = "extra_opacity"
        private const val NOTIF_ID = 7301
        private const val PREF_LAND_X = "hud_land_x_v2"
        private const val PREF_LAND_Y = "hud_land_y_v2"
        private const val PREF_PORT_X = "hud_port_x_v2"
        private const val PREF_PORT_Y = "hud_port_y_v2"
        private const val PREF_DRAFT_LAND_X = "draft_land_x_v1"
        private const val PREF_DRAFT_LAND_Y = "draft_land_y_v1"
        private const val PREF_DRAFT_PORT_X = "draft_port_x_v1"
        private const val PREF_DRAFT_PORT_Y = "draft_port_y_v1"

        @Volatile
        var isRunning: Boolean = false
            private set
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private lateinit var windowManager: WindowManager
    private var rootView: FrameLayout? = null
    private var layoutParams: WindowManager.LayoutParams? = null

    private var expandedBox: LinearLayout? = null
    private var orbBox: LinearLayout? = null
    private var draftBox: LinearLayout? = null
    private var draftWebView: WebView? = null
    private var itemTipView: TextView? = null
    private var itemViews: List<View> = emptyList()
    private var opacityBtnView: TextView? = null
    private var draftSizeBtnView: TextView? = null
    private var draftInGameBtnView: TextView? = null
    private var isDraftInGameFocus: Boolean = false
    private var draftPeekBtnView: TextView? = null
    private var isDraftPeekMode: Boolean = false

    private var currentPayload: HudPayload? = null
    private var currentOpacity: Int = 92
    private var currentMode: OverlayMode = OverlayMode.ORB
    private var draftSizePreset: DraftSizePreset = DraftSizePreset.MID
    private var savedCompactX: Int = 0
    private var savedCompactY: Int = 0
    private var barDisplayMode: BarDisplayMode = BarDisplayMode.ITEMS
    private var isPositionLocked: Boolean = false
    private var lastPurchasedChamp: String = ""
    private val purchasedSlots = mutableSetOf<Int>()
    private var selectedTipSlotIdx: Int? = null
    private var snapAnimator: ValueAnimator? = null
    private var isDraftWebReady: Boolean = false
    private var pendingOpenBasePicker: Boolean = false
    private var pendingEnterInGameFocus: Boolean = false
    private var pendingSwitchLane: Pair<String, String>? = null

    // Same colors as the app's page
    private val colObsidian = app.colors.background.withAlpha(0xF0)
    private val colCard = app.colors.card.withAlpha(0xF5)
    private val colCardLight = app.colors.cardLight
    private val colGold = app.colors.gold
    private val colChampagne = Color.parseColor("#FFF0E6D2")
    private val colAccent = app.colors.accent
    private val colGreen = Color.parseColor("#FF22C55E")
    private val colRed = Color.parseColor("#FFFF4B5C")
    private val colMuted = Color.parseColor("#FF94A3B8")

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        windowManager = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        val (initX, initY) = loadCompactPosForOrientation()
        savedCompactX = initX
        savedCompactY = initY
        val prefs = getSharedPreferences(app.prefsName, Context.MODE_PRIVATE)
        if (prefs.getInt("hud_schema_ver", 0) < 2) {
            prefs.edit().remove("last_payload").putInt("hud_schema_ver", 2).apply()
        }
        draftSizePreset = DraftSizePreset.fromKey(
            prefs.getString("draft_size_preset", DraftSizePreset.MID.key)
        )
        isPositionLocked = prefs.getBoolean("hud_pos_locked", false)
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                getSharedPreferences(app.prefsName, Context.MODE_PRIVATE)
                    .edit()
                    .remove("last_payload")
                    .remove(PREF_LAND_X)
                    .remove(PREF_LAND_Y)
                    .remove(PREF_PORT_X)
                    .remove(PREF_PORT_Y)
                    .apply()
                currentPayload = null
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_CLEAR_HUD -> {
                clearHudAndDraft(alsoResetWebView = true)
                return START_STICKY
            }
            ACTION_REFRESH_LIVE_OVERLAY -> {
                val fullReload = intent.getBooleanExtra(EXTRA_FULL_RELOAD, false)
                if (isRunning && draftWebView != null) {
                    draftWebView?.post {
                        try {
                            if (fullReload) {
                                isDraftWebReady = false
                                draftWebView?.reload()
                            } else if (isDraftWebReady) {
                                draftWebView?.evaluateJavascript(
                                    "if(window.syncUserPrefsFromStorage){window.syncUserPrefsFromStorage(true);}",
                                    null
                                )
                            }
                        } catch (_: Exception) {
                        }
                    }
                }
                return START_STICKY
            }
            ACTION_SET_OPACITY -> {
                currentOpacity = intent.getIntExtra(EXTRA_OPACITY, currentOpacity).coerceIn(40, 100)
                applyOpacity()
                return START_STICKY
            }
            ACTION_OPEN_DRAFT -> {
                val json = intent.getStringExtra(EXTRA_PAYLOAD_JSON).orEmpty()
                val parsed = HudPayload.fromJson(json, app.shortName)
                if (parsed != null) {
                    currentPayload = parsed
                    currentOpacity = parsed.opacity
                } else if (currentPayload == null) {
                    currentPayload = HudPayload.empty(currentOpacity)
                }
                val titleChamp = currentPayload?.takeIf { !it.isEmpty }?.champion ?: "Draft Coach"
                startForegroundSafe(titleChamp)
                isRunning = true
                notifyQuickTile()
                if (rootView == null) attachOverlayWindow()
                renderOverlayContent()
                switchMode(OverlayMode.DRAFT)
            }
            else -> {
                // Without an intent, Android is bringing the window back after stopping the app to free memory.
                val json = if (intent == null) savedPayload() else intent.getStringExtra(EXTRA_PAYLOAD_JSON).orEmpty()
                val parsed = HudPayload.fromJson(json, app.shortName)
                if (parsed != null) {
                    currentPayload = parsed
                    currentOpacity = parsed.opacity
                    barDisplayMode = if (parsed.preferFullLoadout && (parsed.runes.isNotEmpty() || parsed.spells.isNotEmpty())) {
                        BarDisplayMode.FULL
                    } else {
                        BarDisplayMode.ITEMS
                    }
                } else {
                    // Explicit empty launch (Play button, Draft HUD, Quick Tile) -> ALWAYS start clean & at pinned default position!
                    getSharedPreferences(app.prefsName, Context.MODE_PRIVATE)
                        .edit()
                        .remove("last_payload")
                        .remove(PREF_LAND_X)
                        .remove(PREF_LAND_Y)
                        .remove(PREF_PORT_X)
                        .remove(PREF_PORT_Y)
                        .apply()
                    snapAnimator?.cancel()
                    purchasedSlots.clear()
                    lastPurchasedChamp = ""
                    selectedTipSlotIdx = null
                    barDisplayMode = BarDisplayMode.ITEMS
                    currentPayload = HudPayload.empty(currentOpacity)
                }
                val isEmptyLaunch = currentPayload == null || currentPayload!!.isEmpty
                val titleChamp = currentPayload?.takeIf { !it.isEmpty }?.champion ?: "Ready for Draft"
                startForegroundSafe(titleChamp)
                isRunning = true
                notifyQuickTile()
                val (cx, cy) = if (isEmptyLaunch) {
                    getDefaultCompactPos(resolveIsLandscape())
                } else {
                    loadCompactPosForOrientation()
                }
                savedCompactX = cx
                savedCompactY = cy
                if (rootView == null) attachOverlayWindow()
                renderOverlayContent()
                switchMode(if (isEmptyLaunch) OverlayMode.ORB else OverlayMode.BAR)
            }
        }
        return START_STICKY
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        try {
            rootView?.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
        } catch (_: Exception) {
        }
        val (cx, cy) = loadCompactPosForOrientation(newConfig.orientation)
        savedCompactX = cx
        savedCompactY = cy
        if (currentMode == OverlayMode.DRAFT) {
            applyDraftWindowBounds(newConfig.orientation)
            draftBox?.apply {
                animate().cancel()
                scaleX = 0.96f
                scaleY = 0.96f
                animate().scaleX(1f).scaleY(1f).setDuration(160L).setInterpolator(DecelerateInterpolator()).start()
            }
        } else {
            applyCompactPosForOrientation(newConfig.orientation)
            if (rootView != null) {
                renderOverlayContent(newConfig.orientation)
                rootView?.post {
                    if (currentMode != OverlayMode.DRAFT) {
                        applyCompactPosForOrientation(newConfig.orientation)
                        clampPositionToScreen()
                    }
                }
            } else {
                clampPositionToScreen()
            }
        }
    }

    override fun onDestroy() {
        isRunning = false
        notifyQuickTile()
        snapAnimator?.cancel()
        snapAnimator = null
        scope.cancel()
        try {
            draftWebView?.apply {
                stopLoading()
                removeAllViews()
                destroy()
            }
        } catch (_: Exception) {
        }
        draftWebView = null
        draftInGameBtnView = null
        isDraftInGameFocus = false
        draftPeekBtnView = null
        isDraftPeekMode = false
        isDraftWebReady = false
        pendingOpenBasePicker = false
        pendingEnterInGameFocus = false
        pendingSwitchLane = null
        rootView?.let { v ->
            try {
                windowManager.removeView(v)
            } catch (_: Exception) {
            }
        }
        rootView = null
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE)
            } else {
                @Suppress("DEPRECATION")
                stopForeground(true)
            }
        } catch (_: Exception) {
        }
        super.onDestroy()
    }

    /** The build that was last pinned. Closing or clearing the window removes it. */
    private fun savedPayload(): String =
        getSharedPreferences(app.prefsName, Context.MODE_PRIVATE).getString("last_payload", "").orEmpty()

    /** Android can end the page's own process while a game needs the memory. The next ⚡ Draft tap makes a new page. */
    private fun dropDraftPage() {
        val page = draftWebView ?: return
        val wasOpen = currentMode == OverlayMode.DRAFT
        draftWebView = null
        isDraftWebReady = false
        draftBox?.let { rootView?.removeView(it) }
        draftBox = null
        updateDraftInGameBtnUi(false)
        draftInGameBtnView = null
        draftPeekBtnView = null
        draftSizeBtnView = null
        isDraftPeekMode = false
        page.destroy()
        if (wasOpen) switchMode(if (currentPayload?.isEmpty != false) OverlayMode.ORB else OverlayMode.BAR)
    }

    private fun clearHudAndDraft(alsoResetWebView: Boolean = true) {
        getSharedPreferences(app.prefsName, Context.MODE_PRIVATE)
            .edit()
            .remove("last_payload")
            .apply()
        purchasedSlots.clear()
        lastPurchasedChamp = ""
        selectedTipSlotIdx = null
        barDisplayMode = BarDisplayMode.ITEMS
        updateDraftInGameBtnUi(false)
        currentPayload = HudPayload.empty(currentOpacity)
        if (isRunning) {
            startForegroundSafe("Ready for Draft")
            if (rootView != null) {
                renderOverlayContent()
                if (currentMode == OverlayMode.BAR) {
                    switchMode(OverlayMode.ORB)
                }
            }
        }
        if (alsoResetWebView) {
            draftWebView?.evaluateJavascript(
                "if(window.resetDraftFromOverlay){window.resetDraftFromOverlay();}",
                null
            )
        }
    }

    private fun notifyQuickTile() {
        try {
            TileService.requestListeningState(
                this,
                ComponentName(this, app.tile)
            )
        } catch (_: Exception) {
        }
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val ch = NotificationChannel(
                app.channelId,
                app.channelName,
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = app.channelDescription
                setShowBadge(false)
            }
            nm.createNotificationChannel(ch)
        }
    }

    private fun startForegroundSafe(champName: String) {
        val openIntent = Intent(this, app.mainActivity).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        val openPi = PendingIntent.getActivity(
            this, 1, openIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val draftIntent = Intent(this, app.service).apply {
            action = ACTION_OPEN_DRAFT
        }
        val draftPi = PendingIntent.getService(
            this, 3, draftIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val stopIntent = Intent(this, app.service).apply {
            action = ACTION_STOP
        }
        val stopPi = PendingIntent.getService(
            this, 2, stopIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notif: Notification = NotificationCompat.Builder(this, app.channelId)
            .setSmallIcon(app.notificationIcon)
            .setContentTitle("${app.draftHudName} • $champName")
            .setContentText("Tap ⚡ Draft on overlay during Champ Select to counter-pick live.")
            .setOngoing(true)
            .setContentIntent(openPi)
            .addAction(0, "⚡ Draft", draftPi)
            .addAction(0, "Hide HUD", stopPi)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(NOTIF_ID, notif)
        }
    }

    private fun attachOverlayWindow() {
        val container = FrameLayout(this).apply {
            setOnTouchListener { _, event ->
                if (event.action == MotionEvent.ACTION_OUTSIDE && currentMode == OverlayMode.DRAFT) {
                    hideSoftKeyboard(forceDetach = true)
                }
                false
            }
        }
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            type,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = savedCompactX
            y = savedCompactY
        }

        rootView = container
        layoutParams = params
        try {
            windowManager.addView(container, params)
        } catch (_: Exception) {
            rootView = null
            layoutParams = null
            stopSelf()
            return
        }
    }

    private fun openBaseBuildPicker() {
        switchMode(OverlayMode.DRAFT, autoInGame = false)
        if (isDraftWebReady) {
            draftWebView?.evaluateJavascript(
                "if(window.openBaseBuildPickerFromOverlay){window.openBaseBuildPickerFromOverlay();}",
                null
            )
        } else {
            pendingOpenBasePicker = true
        }
    }

    private fun switchOverlayBaseLane(champName: String, targetLane: String) {
        val qChamp = JSONObject.quote(champName)
        val qLane = JSONObject.quote(targetLane)
        if (isDraftWebReady && draftWebView != null) {
            draftWebView?.evaluateJavascript(
                "if(window.pinBaseBuildForLaneFromOverlay){window.pinBaseBuildForLaneFromOverlay($qChamp,$qLane);}",
                null
            )
        } else {
            pendingSwitchLane = champName to targetLane
            ensureDraftDrawerCreated()
        }
    }

    private fun renderOverlayContent(orientationOverride: Int = Configuration.ORIENTATION_UNDEFINED) {
        val container = rootView ?: return
        val isLandscapeBar = resolveIsLandscape(orientationOverride)
        val payload = currentPayload ?: HudPayload.empty(currentOpacity)
        val isEmptyState = payload.isEmpty || payload.champion.isBlank() || payload.slots.isEmpty()

        // Reset purchased item marks whenever switching to a different champion
        if (!isEmptyState && payload.champion != lastPurchasedChamp) {
            purchasedSlots.clear()
            selectedTipSlotIdx = null
            lastPurchasedChamp = payload.champion
        }
        val hasRunesData = !isEmptyState && (payload.runes.isNotEmpty() || payload.spells.isNotEmpty())
        if (!hasRunesData) barDisplayMode = BarDisplayMode.ITEMS

        // Preserve existing Draft WebView container if already created so state stays alive across minimizes!
        val existingDraft = draftBox
        container.removeAllViews()

        // === 1. EXPANDED 6-ITEM / FULL LOADOUT / RUNES HEXTECH BUILD BAR ===
        val expanded = DraggableLinearLayout(this, respectLock = true, snapOnRelease = false).apply {
            orientation = LinearLayout.VERTICAL
            background = roundedBox(colObsidian, colAccent, dp(14), dp(1.5f))
            setPadding(dp(10), dp(8), dp(10), dp(8))
            visibility = if (currentMode == OverlayMode.BAR) View.VISIBLE else View.GONE
        }

        val headerRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }

        val dragZone = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, 0, dp(6), 0)
        }

        val grip = TextView(this).apply {
            text = if (isPositionLocked) "🔒" else "⋮⋮"
            setTextColor(if (isPositionLocked) colGold else colMuted)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, if (isPositionLocked) 10f else 12f)
            typeface = Typeface.DEFAULT_BOLD
            setPadding(0, 0, dp(5), 0)
        }
        dragZone.addView(grip)

        dragZone.addView(
            buildIconBox(
                url = if (isEmptyState) "" else payload.champUrl,
                fallbackUrl = if (isEmptyState) "" else payload.champFallbackUrl,
                initials = if (isEmptyState) "⚡" else payload.champInitials,
                tier = "",
                isWr = isEmptyState || payload.champUrl.isBlank(),
                borderColor = if (isEmptyState) colAccent else colGold,
                sizeDp = 30,
                cornerBadge = null
            )
        )

        val titleCol = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(7), 0, dp(4), 0)
        }
        val nameLine = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        nameLine.addView(TextView(this).apply {
            text = if (isEmptyState) "Ready for Draft" else payload.champion
            setTextColor(colChampagne)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
            typeface = Typeface.DEFAULT_BOLD
            maxLines = 1
        })
        val canSwitchLane = !isEmptyState && payload.availableLanes.size > 1
        val pillLabel = when {
            isEmptyState -> "EMPTY"
            canSwitchLane -> "${payload.tag.uppercase()} ⇄"
            else -> payload.tag.uppercase()
        }
        val tagPill = TextView(this).apply {
            text = pillLabel
            setTextColor(if (isEmptyState) colGold else colAccent)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 8.5f)
            typeface = Typeface.DEFAULT_BOLD
            background = roundedBox(
                if (isEmptyState) colGold.withAlpha(0x26) else colAccent.withAlpha(0x33),
                if (isEmptyState) colGold else colAccent,
                dp(5),
                dp(1f)
            )
            setPadding(dp(6), dp(2), dp(6), dp(2))
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply { leftMargin = dp(5) }
            if (canSwitchLane) {
                setOnClickListener {
                    try { rootView?.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK) } catch (_: Exception) {}
                    val lanes = payload.availableLanes
                    val curIdx = lanes.indexOfFirst { it.equals(payload.activeLane, ignoreCase = true) }
                    val nextLane = lanes[(if (curIdx >= 0) curIdx + 1 else 1) % lanes.size]
                    switchOverlayBaseLane(payload.champion, nextLane)
                }
            }
        }
        nameLine.addView(tagPill)
        titleCol.addView(
            nameLine,
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        )

        val subLineText = if (isEmptyState) "Tap ⚡ Draft or 📖 Base" else payload.sustainShort
        if (subLineText.isNotBlank()) {
            titleCol.addView(
                TextView(this).apply {
                    text = if (isEmptyState) subLineText else "♥ $subLineText"
                    setTextColor(if (isEmptyState) colMuted else colGreen)
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, 9.5f)
                    typeface = Typeface.DEFAULT_BOLD
                    maxLines = 1
                    maxWidth = dp(188)
                    ellipsize = TextUtils.TruncateAt.END
                },
                LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                )
            )
        }
        dragZone.addView(titleCol)
        dragZone.setOnClickListener {
            try { rootView?.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK) } catch (_: Exception) {}
            switchMode(OverlayMode.ORB)
        }
        headerRow.addView(
            dragZone,
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
                if (isLandscapeBar) 0f else 1f
            ).apply { rightMargin = dp(8) }
        )

        // Portrait uses a clean 2-row header (Row 1: Hero + ─ + ✕, Row 2: Actions); Landscape stays 1 single row!
        val actionRow = if (isLandscapeBar) headerRow else LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }

        // ⚡ DRAFT button -> opens Interactive Draft Overlay directly over the game!
        val draftBtn = makeMiniBtn("⚡ Draft", app.colors.background, colAccent, colAccent) {
            switchMode(OverlayMode.DRAFT)
        }.apply {
            if (!isLandscapeBar) {
                (layoutParams as? LinearLayout.LayoutParams)?.leftMargin = 0
            }
        }
        actionRow.addView(draftBtn)

        // 📖 BASE button -> 1-Tap Champion Base Build (6 Items + Runes + Spells) for updating in-game loadouts!
        val baseBtn = makeMiniBtn("📖 Base", colGold, colGold.withAlpha(0x26), colGold.withAlpha(0xAA)) {
            try { rootView?.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK) } catch (_: Exception) {}
            openBaseBuildPicker()
        }
        actionRow.addView(baseBtn)

        // 3-Mode Display Cycle: ITEMS -> FULL (Items + Runes together!) -> RUNES
        if (hasRunesData) {
            val modeLabel = when (barDisplayMode) {
                BarDisplayMode.ITEMS -> "+${app.words.runes}"
                BarDisplayMode.FULL -> "-${app.words.runes}"
                BarDisplayMode.RUNES -> "Items"
            }
            val modeTextCol = when (barDisplayMode) {
                BarDisplayMode.ITEMS -> colAccent
                BarDisplayMode.FULL -> colGreen
                BarDisplayMode.RUNES -> colGold
            }
            val modeStroke = when (barDisplayMode) {
                BarDisplayMode.ITEMS -> colAccent.withAlpha(0x66)
                BarDisplayMode.FULL -> Color.parseColor("#8822C55E")
                BarDisplayMode.RUNES -> colGold.withAlpha(0x66)
            }
            val flipBtn = makeMiniBtn(modeLabel, modeTextCol, colCardLight, modeStroke) {
                try { rootView?.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK) } catch (_: Exception) {}
                barDisplayMode = when (barDisplayMode) {
                    BarDisplayMode.ITEMS -> BarDisplayMode.FULL
                    BarDisplayMode.FULL -> BarDisplayMode.ITEMS
                    BarDisplayMode.RUNES -> BarDisplayMode.ITEMS
                }
                selectedTipSlotIdx = null
                renderOverlayContent()
            }
            actionRow.addView(flipBtn)
        }

        // ↻ CLEAR / NEW MATCH button -> wipes HUD + Draft Coach clean between matches!
        if (!isEmptyState) {
            val resetBtn = makeMiniBtn("↻", colGold, colCardLight, colGold.withAlpha(0x66)) {
                try { rootView?.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP) } catch (_: Exception) {}
                clearHudAndDraft(alsoResetWebView = true)
            }.apply { minWidth = dp(26) }
            actionRow.addView(resetBtn)
        }

        // 🔒 Position Lock button (prevents accidental drags during teamfights)
        val lockBtn = makeMiniBtn(
            if (isPositionLocked) "🔒" else "🔓",
            if (isPositionLocked) colGold else colMuted,
            colCardLight,
            if (isPositionLocked) colGold.withAlpha(0x88) else Color.parseColor("#4494A3B8")
        ) {
            try { rootView?.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK) } catch (_: Exception) {}
            isPositionLocked = !isPositionLocked
            getSharedPreferences(app.prefsName, Context.MODE_PRIVATE)
                .edit()
                .putBoolean("hud_pos_locked", isPositionLocked)
                .apply()
            renderOverlayContent()
        }.apply { minWidth = dp(26) }
        actionRow.addView(lockBtn)

        val opBtn = makeMiniBtn("${currentOpacity}%", colChampagne, colCardLight, colGold.withAlpha(0x44)) {
            currentOpacity = when {
                currentOpacity >= 95 -> 75
                currentOpacity >= 70 -> 55
                else -> 95
            }
            applyOpacity()
        }
        opacityBtnView = opBtn
        actionRow.addView(opBtn)

        val minBtn = makeMiniBtn("─", colGold, colCardLight, colGold.withAlpha(0x66)) {
            switchMode(OverlayMode.ORB)
        }.apply { minWidth = dp(28) }
        headerRow.addView(minBtn)

        val closeBtn = makeMiniBtn("✕", colRed, Color.parseColor("#33FF4B5C"), Color.parseColor("#88FF4B5C")) {
            getSharedPreferences(app.prefsName, Context.MODE_PRIVATE).edit().remove("last_payload").apply()
            stopSelf()
        }.apply { minWidth = dp(28) }
        headerRow.addView(closeBtn)

        expanded.addView(
            headerRow,
            LinearLayout.LayoutParams(
                if (isLandscapeBar) LinearLayout.LayoutParams.WRAP_CONTENT else LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        )
        if (!isLandscapeBar) {
            expanded.addView(
                actionRow,
                LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply { topMargin = dp(6) }
            )
        }

        val screenWidthDp = (resources.displayMetrics.widthPixels / resources.displayMetrics.density).toInt()
        val showItemsRow = isEmptyState || barDisplayMode == BarDisplayMode.ITEMS || barDisplayMode == BarDisplayMode.FULL
        val showRunesRow = !isEmptyState && (barDisplayMode == BarDisplayMode.RUNES || barDisplayMode == BarDisplayMode.FULL)

        val resolvedSkillSlots: List<HudSlot> = if (isEmptyState) {
            emptyList()
        } else if (payload.skills.isNotEmpty()) {
            payload.skills.take(3)
        } else {
            payload.skillOrder
                .uppercase()
                .split(">")
                .map { it.trim() }
                .filter { it in app.skillKeys }
                .take(3)
                .map { k ->
                    HudSlot(
                        name = "Ability $k",
                        url = "",
                        fallbackUrl = "",
                        initials = k,
                        tier = "",
                        isWr = false,
                        isBoot = false
                    )
                }
        }
        val showRightSkillCard = !isEmptyState && barDisplayMode == BarDisplayMode.FULL && resolvedSkillSlots.isNotEmpty()

        // Left content stack (Items row + optional divider + Runes/Spells row)
        val leftBuildCol = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }

        // === ROW 2: 6-ITEM BUILD ROW (or 6 clean empty slots) ===
        if (showItemsRow) {
            val itemsRow = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(0, if (showRightSkillCard) 0 else dp(7), 0, 0)
            }
            if (isEmptyState) {
                val emptyLabels = listOf("#1", "#2", "#3", "#4", "#5", app.words.lastEmptySlot)
                emptyLabels.forEachIndexed { idx, lbl ->
                    val emptyBox = FrameLayout(this).apply {
                        layoutParams = LinearLayout.LayoutParams(dp(38), dp(38)).apply {
                            if (idx > 0) leftMargin = dp(6)
                        }
                        background = roundedBox(
                            Color.parseColor("#CC0A1322"),
                            if (idx == 5) colAccent.withAlpha(0x55) else colGold.withAlpha(0x44),
                            dp(8),
                            dp(1.2f)
                        )
                        setOnClickListener { openBaseBuildPicker() }
                    }
                    emptyBox.addView(TextView(this).apply {
                        text = "+"
                        setTextColor(Color.parseColor("#6694A3B8"))
                        setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
                        typeface = Typeface.DEFAULT_BOLD
                        gravity = Gravity.CENTER
                        layoutParams = FrameLayout.LayoutParams(
                            FrameLayout.LayoutParams.MATCH_PARENT,
                            FrameLayout.LayoutParams.MATCH_PARENT
                        )
                    })
                    emptyBox.addView(TextView(this).apply {
                        text = lbl
                        setTextColor(if (idx == 5) colAccent else colMuted)
                        setTextSize(TypedValue.COMPLEX_UNIT_SP, 7.5f)
                        typeface = Typeface.DEFAULT_BOLD
                        setPadding(dp(3), dp(1), dp(3), dp(1))
                        layoutParams = FrameLayout.LayoutParams(
                            FrameLayout.LayoutParams.WRAP_CONTENT,
                            FrameLayout.LayoutParams.WRAP_CONTENT,
                            Gravity.BOTTOM or Gravity.END
                        )
                    })
                    itemsRow.addView(emptyBox)
                }
            } else {
                val slotSz = if (barDisplayMode == BarDisplayMode.FULL) 36 else 38
                val slotViews = mutableListOf<View>()
                payload.slots.forEachIndexed { idx, slot ->
                    val isBought = purchasedSlots.contains(idx)
                    val badgeText = when {
                        isBought -> "✓"
                        slot.isBoot && slot.isSwapped -> app.words.swappedBootsBadge
                        slot.isBoot -> app.words.bootsBadge
                        slot.isSwapped -> "SWAP"
                        else -> "${idx + 1}"
                    }
                    val borderCol = when {
                        isBought -> colGreen
                        slot.isSwapped -> colAccent
                        else -> colGold
                    }
                    val slotView = buildIconBox(
                        url = slot.url,
                        fallbackUrl = slot.fallbackUrl,
                        initials = slot.initials,
                        tier = slot.tier,
                        isWr = slot.isWr,
                        borderColor = borderCol,
                        sizeDp = slotSz,
                        cornerBadge = badgeText
                    ).apply {
                        layoutParams = LinearLayout.LayoutParams(dp(slotSz), dp(slotSz)).apply {
                            if (idx > 0) leftMargin = dp(6)
                        }
                        if (isBought) {
                            alpha = 0.48f
                            val checkOverlay = TextView(this@OverlayService).apply {
                                text = "✓"
                                setTextColor(colGreen)
                                setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
                                typeface = Typeface.DEFAULT_BOLD
                                gravity = Gravity.CENTER
                                setBackgroundColor(app.colors.background.withAlpha(0x66))
                                layoutParams = FrameLayout.LayoutParams(
                                    FrameLayout.LayoutParams.MATCH_PARENT,
                                    FrameLayout.LayoutParams.MATCH_PARENT
                                )
                            }
                            addView(checkOverlay)
                        }
                        setOnClickListener {
                            selectedTipSlotIdx = idx
                            val swapPrefix = if (slot.isSwapped) "SWAP • " else ""
                            val baseLabel = if (slot.isBoot) "${swapPrefix}${app.words.boots} • ${slot.name}" else "${swapPrefix}#${idx + 1} • ${slot.name}"
                            val rushSuffix = if (slot.rushTip.isNotBlank() && !isBought) "  •  ⚡ ${slot.rushTip}" else ""
                            val boughtTag = if (isBought) "  [✓ Bought • tap to undo]" else "  [tap to mark ✓]"
                            showTip("$baseLabel$rushSuffix$boughtTag")
                        }
                        setOnLongClickListener {
                            try { performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP) } catch (_: Exception) {}
                            if (purchasedSlots.contains(idx)) purchasedSlots.remove(idx) else purchasedSlots.add(idx)
                            selectedTipSlotIdx = null
                            renderOverlayContent()
                            true
                        }
                    }
                    itemsRow.addView(slotView)
                    slotViews.add(slotView)
                }
                itemViews = slotViews
                // A narrow screen has room for two next to the items, and for one next to the skills as well.
                val room = when {
                    screenWidthDp >= 520 -> app.sparesShown
                    barDisplayMode == BarDisplayMode.FULL -> 1
                    else -> 2
                }
                payload.spareSlots.take(minOf(room, app.sparesShown)).forEachIndexed { idx, spare ->
                    if (idx == 0) {
                        itemsRow.addView(View(this).apply {
                            setBackgroundColor(Color.parseColor("#66F59E0B"))
                            layoutParams = LinearLayout.LayoutParams(dp(1), dp(slotSz - 10)).apply {
                                leftMargin = dp(6)
                                rightMargin = dp(6)
                                gravity = Gravity.CENTER_VERTICAL
                            }
                        })
                    }
                    val badge = spare.badge.ifBlank { "FLEX" }
                    val spareView = buildIconBox(
                        url = spare.url,
                        fallbackUrl = spare.fallbackUrl,
                        initials = spare.initials,
                        tier = spare.tier,
                        isWr = spare.isWr,
                        borderColor = Color.parseColor("#F59E0B"),
                        sizeDp = slotSz - 2,
                        cornerBadge = badge
                    ).apply {
                        layoutParams = LinearLayout.LayoutParams(dp(slotSz - 2), dp(slotSz - 2)).apply {
                            gravity = Gravity.CENTER_VERTICAL
                            if (idx > 0) leftMargin = dp(6)
                        }
                        setOnClickListener {
                            selectedTipSlotIdx = null
                            val tipBody = if (spare.rushTip.isNotBlank()) "  •  ⚡ ${spare.rushTip}" else ""
                            showTip("$badge SPARE • ${spare.name}$tipBody", spare.swapSlot)
                        }
                    }
                    itemsRow.addView(spareView)
                }
            }
            leftBuildCol.addView(
                itemsRow,
                LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                )
            )
        }

        // === ROW 3: RUNES + SPELLS ROW (Visible in FULL & RUNES modes!) ===
        if (showRunesRow) {
            if (showItemsRow) {
                val rowDivider = View(this).apply {
                    setBackgroundColor(colGold.withAlpha(0x33))
                    layoutParams = LinearLayout.LayoutParams(
                        dp(246),
                        dp(1)
                    ).apply { topMargin = dp(6) }
                }
                leftBuildCol.addView(rowDivider)
            }
            val runesRow = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(0, dp(6), 0, 0)
            }
            val isFull = barDisplayMode == BarDisplayMode.FULL
            val spellSz = if (isFull) app.spellSizeWithItems else app.spellSizeAlone
            payload.runes.forEachIndexed { idx, rune ->
                val look = app.runeLook(idx, rune)
                val sz = if (isFull) look.sizeWithItems else look.sizeAlone
                val rBox = buildIconBox(
                    url = rune.url,
                    fallbackUrl = rune.fallbackUrl,
                    initials = rune.initials,
                    tier = "",
                    isWr = rune.isWr,
                    borderColor = if (rune.isSwapped) colAccent else look.borderColor,
                    sizeDp = sz,
                    cornerBadge = if (rune.isSwapped) "SW" else look.badge
                ).apply {
                    layoutParams = LinearLayout.LayoutParams(dp(sz), dp(sz)).apply {
                        if (idx > 0) leftMargin = dp(5)
                    }
                    setOnClickListener {
                        selectedTipSlotIdx = null
                        val sw = if (rune.isSwapped) "SWAP • " else ""
                        showTip("$sw${look.title} • ${rune.name}")
                    }
                }
                runesRow.addView(rBox)
            }
            if (payload.spells.isNotEmpty()) {
                val sep = View(this).apply {
                    setBackgroundColor(colGold.withAlpha(0x55))
                    layoutParams = LinearLayout.LayoutParams(dp(1), dp(22)).apply {
                        leftMargin = dp(7)
                        rightMargin = dp(7)
                    }
                }
                runesRow.addView(sep)
                payload.spells.forEachIndexed { idx, sp ->
                    val borderCol = if (sp.isSwapped) colAccent else colGold
                    val sBox = buildIconBox(
                        url = sp.url,
                        fallbackUrl = sp.fallbackUrl,
                        initials = sp.initials,
                        tier = "",
                        isWr = sp.isWr,
                        borderColor = borderCol,
                        sizeDp = spellSz,
                        cornerBadge = if (sp.isSwapped) "SW" else null
                    ).apply {
                        layoutParams = LinearLayout.LayoutParams(dp(spellSz), dp(spellSz)).apply {
                            if (idx > 0) leftMargin = dp(5)
                        }
                        setOnClickListener {
                            selectedTipSlotIdx = null
                            val sw = if (sp.isSwapped) "SWAP • " else ""
                            showTip("${sw}${app.words.spell} • ${sp.name}")
                        }
                    }
                    runesRow.addView(sBox)
                }
            }
            // In RUNES-only mode (no right card), show sleek inline circular skill icons!
            if (!showRightSkillCard && resolvedSkillSlots.isNotEmpty()) {
                val skSep = View(this).apply {
                    setBackgroundColor(Color.parseColor("#669B7CF8"))
                    layoutParams = LinearLayout.LayoutParams(dp(1), dp(22)).apply {
                        leftMargin = dp(8)
                        rightMargin = dp(8)
                    }
                }
                runesRow.addView(skSep)
                resolvedSkillSlots.forEachIndexed { idx, sk ->
                    val skKey = sk.initials.take(app.skillKeyLength).uppercase()
                    runesRow.addView(
                        buildCircularSkillColumn(
                            rank = idx + 1,
                            skillKey = skKey,
                            initialName = sk.name,
                            initialUrl = sk.url,
                            fallbackUrl = sk.fallbackUrl,
                            ddragonId = payload.champDdragonId,
                            ddVer = payload.ddVer,
                            ddLegacyVer = payload.ddLegacyVer,
                            isWrExclusive = sk.isWr,
                            circleDp = 30,
                            showLabel = false
                        )
                    )
                    if (idx < resolvedSkillSlots.lastIndex) {
                        runesRow.addView(buildSkillArrowPill(15))
                    }
                }
            }
            leftBuildCol.addView(
                runesRow,
                LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                )
            )
        }

        if (showRightSkillCard) {
            // === 2-COLUMN BASE BUILD BODY: [Left: 6 Items + Runes/Spells] | [Right: Visual QUICK SKILL ORDER Card] ===
            val isWideScreen = screenWidthDp >= 520

            val splitBody = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(0, dp(7), 0, 0)
            }
            splitBody.addView(
                leftBuildCol,
                LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                )
            )

            val skillCard = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER_HORIZONTAL
                background = roundedBox(
                    Color.parseColor("#CC0A1326"),
                    Color.parseColor("#779B7CF8"),
                    dp(10),
                    dp(1.2f)
                )
                setPadding(
                    dp(if (isWideScreen) 10 else 6),
                    dp(5),
                    dp(if (isWideScreen) 10 else 6),
                    dp(5)
                )
            }

            val skHeaderRow = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
            }
            if (isWideScreen) {
                skHeaderRow.addView(
                    TextView(this).apply {
                        text = "QUICK SKILL ORDER"
                        setTextColor(Color.parseColor("#FFA5B4FC"))
                        setTextSize(TypedValue.COMPLEX_UNIT_SP, 7.5f)
                        typeface = Typeface.DEFAULT_BOLD
                        maxLines = 1
                    }
                )
            }
            val maxStr = payload.skillOrder.ifBlank {
                resolvedSkillSlots.joinToString(" > ") { it.initials.take(app.skillKeyLength).uppercase() }
            }
            skHeaderRow.addView(
                TextView(this).apply {
                    text = "Max: $maxStr"
                    setTextColor(colAccent)
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, 8f)
                    typeface = Typeface.DEFAULT_BOLD
                    maxLines = 1
                    if (isWideScreen) setPadding(dp(10), 0, 0, 0)
                }
            )
            skillCard.addView(
                skHeaderRow,
                LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                )
            )

            val skIconsRow = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER
                setPadding(0, dp(4), 0, 0)
            }
            val skCircleDp = if (isWideScreen) 36 else 28
            val skArrowDp = if (isWideScreen) 16 else 13
            resolvedSkillSlots.forEachIndexed { idx, sk ->
                val skKey = sk.initials.take(app.skillKeyLength).uppercase()
                skIconsRow.addView(
                    buildCircularSkillColumn(
                        rank = idx + 1,
                        skillKey = skKey,
                        initialName = sk.name,
                        initialUrl = sk.url,
                        fallbackUrl = sk.fallbackUrl,
                        ddragonId = payload.champDdragonId,
                        ddVer = payload.ddVer,
                        ddLegacyVer = payload.ddLegacyVer,
                        isWrExclusive = sk.isWr,
                        circleDp = skCircleDp,
                        showLabel = isWideScreen
                    )
                )
                if (idx < resolvedSkillSlots.lastIndex) {
                    skIconsRow.addView(
                        buildSkillArrowPill(skArrowDp).apply {
                            val arrowLp = layoutParams as LinearLayout.LayoutParams
                            if (isWideScreen) {
                                arrowLp.bottomMargin = dp(11)
                            } else {
                                arrowLp.leftMargin = dp(2)
                                arrowLp.rightMargin = dp(2)
                            }
                        }
                    )
                }
            }
            skillCard.addView(
                skIconsRow,
                LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                )
            )

            splitBody.addView(
                skillCard,
                LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply { leftMargin = dp(if (isWideScreen) 10 else 6) }
            )
            expanded.addView(
                splitBody,
                LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                )
            )
        } else {
            expanded.addView(
                leftBuildCol,
                LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                )
            )
        }

        val tip = TextView(this).apply {
            setTextColor(colChampagne)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 10f)
            typeface = Typeface.DEFAULT_BOLD
            setPadding(dp(6), dp(4), dp(6), 0)
            maxWidth = dp(460)
            maxLines = 2
            ellipsize = TextUtils.TruncateAt.END
            visibility = View.GONE
            setOnClickListener {
                markSlotToDrop(-1)
                val sIdx = selectedTipSlotIdx
                if (sIdx != null && showItemsRow && !isEmptyState) {
                    try { performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP) } catch (_: Exception) {}
                    if (purchasedSlots.contains(sIdx)) purchasedSlots.remove(sIdx) else purchasedSlots.add(sIdx)
                    selectedTipSlotIdx = null
                    renderOverlayContent()
                } else {
                    visibility = View.GONE
                }
            }
        }
        itemTipView = tip
        expanded.addView(
            tip,
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        )

        // === 2. MINIMIZED FLOATING CORNER PILL (Build Orb + 1-Tap ⚡ Draft!) ===
        val orb = DraggableLinearLayout(this, respectLock = true, snapOnRelease = true).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            background = roundedBox(colObsidian, colAccent, dp(22), dp(1.8f))
            setPadding(dp(6), dp(5), dp(6), dp(5))
            visibility = if (currentMode == OverlayMode.ORB) View.VISIBLE else View.GONE
        }

        val orbLeft = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, 0, dp(8), 0)
        }
        val orbIconBox = buildIconBox(
            url = if (isEmptyState) "" else payload.champUrl,
            fallbackUrl = if (isEmptyState) "" else payload.champFallbackUrl,
            initials = if (isEmptyState) "⚡" else payload.champInitials,
            tier = "",
            isWr = isEmptyState || payload.champUrl.isBlank(),
            borderColor = if (isEmptyState) colAccent else colGold,
            sizeDp = 26,
            cornerBadge = null
        ).apply {
            setOnClickListener {
                try { rootView?.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK) } catch (_: Exception) {}
                switchMode(OverlayMode.BAR)
            }
            setOnLongClickListener {
                resetCompactPosToDefault()
                true
            }
        }
        orbLeft.addView(orbIconBox)
        orbLeft.addView(TextView(this).apply {
            text = if (isEmptyState) app.hudName else payload.champion
            setTextColor(colChampagne)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f)
            typeface = Typeface.DEFAULT_BOLD
            setPadding(dp(6), 0, 0, 0)
            maxLines = 1
        })
        orbLeft.setOnClickListener {
            try { rootView?.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK) } catch (_: Exception) {}
            switchMode(OverlayMode.BAR)
        }
        orbLeft.setOnLongClickListener {
            resetCompactPosToDefault()
            true
        }
        orb.addView(orbLeft)

        val orbDraftBtn = TextView(this).apply {
            text = "⚡ Draft"
            setTextColor(app.colors.background)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.5f)
            typeface = Typeface.DEFAULT_BOLD
            background = roundedBox(colAccent, colAccent, dp(14), 0)
            setPadding(dp(9), dp(4), dp(9), dp(4))
            setOnClickListener { switchMode(OverlayMode.DRAFT) }
        }
        orb.addView(orbDraftBtn)

        val orbCloseBtn = TextView(this).apply {
            text = "✕"
            setTextColor(colRed)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.5f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            background = roundedBox(Color.parseColor("#33FF4B5C"), Color.parseColor("#88FF4B5C"), dp(12), dp(1f))
            layoutParams = LinearLayout.LayoutParams(dp(24), dp(24)).apply { leftMargin = dp(5) }
            setOnClickListener {
                try { rootView?.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK) } catch (_: Exception) {}
                getSharedPreferences(app.prefsName, Context.MODE_PRIVATE).edit().remove("last_payload").apply()
                stopSelf()
            }
        }
        orb.addView(orbCloseBtn)

        expandedBox = expanded
        orbBox = orb
        container.addView(
            expanded,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT
            )
        )
        container.addView(
            orb,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT
            )
        )

        if (existingDraft != null) {
            existingDraft.visibility = if (currentMode == OverlayMode.DRAFT) View.VISIBLE else View.GONE
            container.addView(
                existingDraft,
                FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT
                )
            )
        }
        applyOpacity()
        if (currentMode != OverlayMode.DRAFT) {
            layoutParams?.let { lp ->
                lp.width = WindowManager.LayoutParams.WRAP_CONTENT
                lp.height = WindowManager.LayoutParams.WRAP_CONTENT
                try {
                    windowManager.updateViewLayout(container, lp)
                } catch (_: Exception) {
                }
            }
            clampPositionToScreen()
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun ensureDraftDrawerCreated(): Boolean {
        if (draftBox != null) return true
        val container = rootView ?: return false
        return try {
            val themedCtx = ContextThemeWrapper(this, app.theme)
            val assetLoader = WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
                .build()

            val panel = object : LinearLayout(this) {
                override fun dispatchKeyEvent(event: KeyEvent): Boolean {
                    if (event.keyCode == KeyEvent.KEYCODE_BACK && event.action == KeyEvent.ACTION_UP) {
                        hideSoftKeyboard(forceDetach = true)
                        return true
                    }
                    return super.dispatchKeyEvent(event)
                }
            }.apply {
                orientation = LinearLayout.VERTICAL
                background = roundedBox(app.colors.background.withAlpha(0xFA), colAccent, dp(16), dp(2f))
                clipToOutline = true
                visibility = View.GONE
            }

            // Sleek Floating Draft Header (Draggable from anywhere + Build Bar + Orb + Close)
            val topBar = DraggableLinearLayout(this, respectLock = false, snapOnRelease = false).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setBackgroundColor(app.colors.card)
                setPadding(dp(10), dp(7), dp(8), dp(7))
            }

            val dragTitle = TextView(this).apply {
                text = "⋮⋮ ⚡ DRAFT COACH"
                setTextColor(colAccent)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
                typeface = Typeface.DEFAULT_BOLD
                maxLines = 1
                ellipsize = TextUtils.TruncateAt.END
            }
            dragTitle.setOnClickListener { hideSoftKeyboard(forceDetach = true) }
            topBar.addView(dragTitle, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))

            // Centered Quick Actions (Always Sticky While Scrolling): [▴ In-Game / ▾ Show All] + [📌 Pin]
            val inGameBtn = makeMiniBtn("▴ In-Game", colAccent, colCardLight, colAccent.withAlpha(0x88)) {
                try {
                    rootView?.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                } catch (_: Exception) {
                }
                hideSoftKeyboard()
                if (isDraftWebReady) {
                    draftWebView?.evaluateJavascript(
                        "if(window.toggleInGameFocusFromOverlay){window.toggleInGameFocusFromOverlay();}",
                        null
                    )
                }
            }
            draftInGameBtnView = inGameBtn
            updateDraftInGameBtnUi(isDraftInGameFocus)
            topBar.addView(inGameBtn)

            val pinBtn = makeMiniBtn("📌 Pin", app.colors.background, colGold, colGold) {
                try {
                    rootView?.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
                } catch (_: Exception) {
                }
                hideSoftKeyboard()
                if (isDraftWebReady) {
                    draftWebView?.evaluateJavascript(
                        "if(window.pinFromOverlayHeader){window.pinFromOverlayHeader();}",
                        null
                    )
                } else {
                    val isEmpty = currentPayload == null || currentPayload!!.isEmpty
                    switchMode(if (isEmpty) OverlayMode.ORB else OverlayMode.BAR)
                }
            }
            topBar.addView(pinBtn)

            topBar.addView(View(this), LinearLayout.LayoutParams(0, 1, 0.7f))

            val peekBtn = makeMiniBtn("👁", colMuted, colCardLight, Color.parseColor("#5594A3B8")) {
                try {
                    rootView?.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                } catch (_: Exception) {
                }
                isDraftPeekMode = !isDraftPeekMode
                updateDraftPeekBtnUi(isDraftPeekMode)
                applyOpacity()
            }
            draftPeekBtnView = peekBtn
            updateDraftPeekBtnUi(isDraftPeekMode)
            topBar.addView(peekBtn)

            val sizeBtn = makeMiniBtn(draftSizePreset.label, colGold, colCardLight, colGold.withAlpha(0x66)) {
                cycleDraftSizePreset()
            }.apply {
                setOnLongClickListener {
                    resetDraftWindowPosition()
                    true
                }
            }
            draftSizeBtnView = sizeBtn
            topBar.addView(sizeBtn)
            topBar.addView(makeMiniBtn("⌨✕", colAccent, colCardLight, colAccent.withAlpha(0x66)) {
                hideSoftKeyboard(forceDetach = true)
            })
            topBar.addView(makeMiniBtn("↻", colGold, colCardLight, colGold.withAlpha(0x66)) {
                try {
                    rootView?.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
                } catch (_: Exception) {
                }
                hideSoftKeyboard()
                clearHudAndDraft(alsoResetWebView = true)
            })
            topBar.addView(makeMiniBtn("📖 Base", colGold, colGold.withAlpha(0x26), colGold.withAlpha(0xAA)) {
                openBaseBuildPicker()
            })
            topBar.addView(makeMiniBtn("─", colChampagne, colCardLight, colAccent.withAlpha(0x66)) {
                switchMode(OverlayMode.ORB)
            })
            val maxBtn = FrameLayout(this).apply {
                background = roundedBox(colCardLight, colAccent.withAlpha(0x88), dp(7), dp(1f))
                contentDescription = "Open Full App"
                layoutParams = LinearLayout.LayoutParams(dp(26), dp(26)).apply { leftMargin = dp(4) }
                val squareIcon = View(this@OverlayService).apply {
                    background = GradientDrawable().apply {
                        shape = GradientDrawable.RECTANGLE
                        setColor(Color.TRANSPARENT)
                        setStroke(dp(1.6f), colAccent)
                        cornerRadius = dp(2f).toFloat()
                    }
                }
                addView(
                    squareIcon,
                    FrameLayout.LayoutParams(dp(10), dp(10), Gravity.CENTER)
                )
                setOnClickListener {
                    try {
                        rootView?.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
                    } catch (_: Exception) {
                    }
                    hideSoftKeyboard(forceDetach = true)
                    switchMode(OverlayMode.ORB)
                    try {
                        val openAppIntent = Intent(this@OverlayService, app.mainActivity).apply {
                            flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                                Intent.FLAG_ACTIVITY_SINGLE_TOP or
                                Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
                        }
                        startActivity(openAppIntent)
                    } catch (_: Exception) {
                    }
                }
            }
            topBar.addView(maxBtn)
            topBar.addView(makeMiniBtn("✕", colRed, Color.parseColor("#33FF4B5C"), Color.parseColor("#88FF4B5C")) {
                hideSoftKeyboard(forceDetach = true)
                getSharedPreferences(app.prefsName, Context.MODE_PRIVATE).edit().remove("last_payload").apply()
                stopSelf()
            })

            panel.addView(topBar)

            val wv = WebView(themedCtx).apply {
                setBackgroundColor(app.colors.background)
                isFocusable = true
                isFocusableInTouchMode = true
                settings.apply {
                    javaScriptEnabled = true
                    domStorageEnabled = true
                    databaseEnabled = true
                    loadsImagesAutomatically = true
                    cacheMode = WebSettings.LOAD_DEFAULT
                    mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                    allowFileAccess = false
                    allowContentAccess = false
                    useWideViewPort = true
                    loadWithOverviewMode = true
                    setSupportZoom(false)
                    textZoom = 90
                }
                addJavascriptInterface(OverlayJsBridge(), "AndroidBridge")
                webChromeClient = WebChromeClient()
                webViewClient = object : WebViewClient() {
                    override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail?): Boolean {
                        dropDraftPage()
                        return true
                    }

                    override fun shouldInterceptRequest(
                        view: WebView,
                        request: WebResourceRequest
                    ): WebResourceResponse? {
                        val uri = request.url
                        if (uri.scheme == "https" && uri.encodedAuthority == "appassets.androidplatform.net") {
                            val path = uri.encodedPath.orEmpty()
                            if (path.startsWith("/assets/") && !path.removePrefix("/assets/").contains('/')) {
                                app.openLiveFile(this@OverlayService, path)?.let { return it }
                            }
                        }
                        return assetLoader.shouldInterceptRequest(request.url)
                    }

                    override fun shouldOverrideUrlLoading(
                        view: WebView,
                        request: WebResourceRequest
                    ): Boolean {
                        val uri = request.url ?: return true
                        if (uri.scheme == "https" && uri.encodedAuthority == "appassets.androidplatform.net" &&
                            uri.encodedPath == "/assets/${app.page}") return false
                        if (request.isForMainFrame && uri.host != "appassets.androidplatform.net") openExternalBrowser(uri.toString())
                        return true
                    }
                }
                loadUrl("https://appassets.androidplatform.net/assets/${app.page}?mode=overlay")
            }

            panel.addView(
                wv,
                LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    0,
                    1f
                )
            )

            draftWebView = wv
            draftBox = panel
            container.addView(
                panel,
                FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT
                )
            )
            true
        } catch (_: Exception) {
            // Safe fallback if OEM restricts Service WebView: open MainActivity Analyzer directly
            val i = Intent(this, app.mainActivity).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            }
            startActivity(i)
            false
        }
    }

    private fun switchMode(next: OverlayMode, autoInGame: Boolean = true) {
        val v = rootView ?: return
        val lp = layoutParams ?: return

        if (currentMode != OverlayMode.DRAFT && next == OverlayMode.DRAFT) {
            // Save compact Orb/Bar coordinates before expanding Draft Drawer
            savedCompactX = lp.x
            savedCompactY = lp.y
            if (!ensureDraftDrawerCreated()) return
        }

        if (currentMode == OverlayMode.DRAFT && next != OverlayMode.DRAFT) {
            hideSoftKeyboard()
            if (isDraftPeekMode) {
                isDraftPeekMode = false
                updateDraftPeekBtnUi(false)
            }
        }

        val modeChanged = currentMode != next
        currentMode = next
        expandedBox?.visibility = if (next == OverlayMode.BAR) View.VISIBLE else View.GONE
        orbBox?.visibility = if (next == OverlayMode.ORB) View.VISIBLE else View.GONE
        draftBox?.visibility = if (next == OverlayMode.DRAFT) View.VISIBLE else View.GONE

        if (modeChanged) {
            val activeView: View? = when (next) {
                OverlayMode.BAR -> expandedBox
                OverlayMode.ORB -> orbBox
                OverlayMode.DRAFT -> draftBox
            }
            activeView?.apply {
                animate().cancel()
                alpha = 0f
                scaleX = 0.93f
                scaleY = 0.93f
                animate()
                    .alpha(1f)
                    .scaleX(1f)
                    .scaleY(1f)
                    .setDuration(190L)
                    .setInterpolator(DecelerateInterpolator(1.6f))
                    .start()
            }
        }

        if (next == OverlayMode.DRAFT) {
            applyDraftWindowBounds()
            // Only once a build is pinned: before that the player still has to pick heroes.
            val shouldAutoInGame = autoInGame && currentPayload != null && !currentPayload!!.isEmpty
            if (isDraftWebReady) {
                draftWebView?.evaluateJavascript(
                    "if(window.syncUserPrefsFromStorage){window.syncUserPrefsFromStorage();}",
                    null
                )
                if (shouldAutoInGame) {
                    draftWebView?.evaluateJavascript(
                        "if(window.enterInGameFocusFromOverlay){window.enterInGameFocusFromOverlay();}",
                        null
                    )
                }
            } else if (shouldAutoInGame) {
                pendingEnterInGameFocus = true
            }
        } else {
            lp.width = WindowManager.LayoutParams.WRAP_CONTENT
            lp.height = WindowManager.LayoutParams.WRAP_CONTENT
            lp.flags = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
            lp.softInputMode = WindowManager.LayoutParams.SOFT_INPUT_STATE_UNCHANGED
            lp.x = savedCompactX
            lp.y = savedCompactY
            try {
                windowManager.updateViewLayout(v, lp)
            } catch (_: Exception) {
            }
            clampPositionToScreen()
        }
        applyOpacity()
    }

    private fun updateDraftInGameBtnUi(active: Boolean) {
        isDraftInGameFocus = active
        draftInGameBtnView?.apply {
            if (active) {
                text = "▾ Show All"
                setTextColor(colGold)
                background = roundedBox(colGold.withAlpha(0x33), colGold, dp(7), dp(1.2f))
            } else {
                text = "▴ In-Game"
                setTextColor(colAccent)
                background = roundedBox(colCardLight, colAccent.withAlpha(0x88), dp(7), dp(1f))
            }
        }
    }

    private fun updateDraftPeekBtnUi(active: Boolean) {
        draftPeekBtnView?.apply {
            if (active) {
                setTextColor(colAccent)
                background = roundedBox(colAccent.withAlpha(0x33), colAccent, dp(7), dp(1.2f))
            } else {
                setTextColor(colMuted)
                background = roundedBox(colCardLight, Color.parseColor("#5594A3B8"), dp(7), dp(1f))
            }
        }
    }

    private fun cycleDraftSizePreset() {
        draftSizePreset = draftSizePreset.next()
        draftSizeBtnView?.text = draftSizePreset.label
        getSharedPreferences(app.prefsName, Context.MODE_PRIVATE)
            .edit()
            .putString("draft_size_preset", draftSizePreset.key)
            .apply()
        if (currentMode == OverlayMode.DRAFT) {
            applyDraftWindowBounds()
        }
    }

    private fun resetDraftWindowPosition() {
        try {
            rootView?.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
        } catch (_: Exception) {
        }
        val isLand = resolveIsLandscape()
        val keyX = if (isLand) PREF_DRAFT_LAND_X else PREF_DRAFT_PORT_X
        val keyY = if (isLand) PREF_DRAFT_LAND_Y else PREF_DRAFT_PORT_Y
        draftSizePreset = DraftSizePreset.MID
        getSharedPreferences(app.prefsName, Context.MODE_PRIVATE)
            .edit()
            .remove(keyX)
            .remove(keyY)
            .putString("draft_size_preset", draftSizePreset.key)
            .apply()
        if (currentMode == OverlayMode.DRAFT) {
            applyDraftWindowBounds()
            draftBox?.apply {
                animate().cancel()
                scaleX = 0.96f
                scaleY = 0.96f
                animate().scaleX(1f).scaleY(1f).setDuration(150L).setInterpolator(DecelerateInterpolator()).start()
            }
        }
        draftSizeBtnView?.let { btn ->
            btn.text = "↺ Reset"
            btn.setTextColor(colAccent)
            btn.background = roundedBox(colAccent.withAlpha(0x26), colAccent, dp(7), dp(1.2f))
            btn.postDelayed({
                if (draftSizeBtnView === btn) {
                    btn.text = draftSizePreset.label
                    btn.setTextColor(colGold)
                    btn.background = roundedBox(colCardLight, colGold.withAlpha(0x66), dp(7), dp(1f))
                }
            }, 900L)
        }
    }

    private fun getDefaultDraftPos(isLandscape: Boolean, screenW: Int, screenH: Int, targetW: Int, targetH: Int): Pair<Int, Int> {
        return if (isLandscape) {
            // Exact Champ Select sweet spot: clears Ally swap arrows (⇄ ~22%) on left & Enemy picks (~89%) on right
            val maxX = (screenW - targetW - dp(4)).coerceAtLeast(dp(4))
            val maxY = (screenH - targetH - dp(4)).coerceAtLeast(dp(4))
            val defX = (screenW * 0.232f).toInt().coerceIn(dp(4), maxX)
            val defY = dp(6).coerceIn(dp(2), maxY)
            Pair(defX, defY)
        } else {
            Pair(
                ((screenW - targetW) / 2).coerceAtLeast(dp(4)),
                ((screenH - targetH) / 2).coerceAtLeast(dp(6))
            )
        }
    }

    private fun loadDraftPosForOrientation(
        isLandscape: Boolean,
        screenW: Int,
        screenH: Int,
        targetW: Int,
        targetH: Int
    ): Pair<Int, Int> {
        val prefs = getSharedPreferences(app.prefsName, Context.MODE_PRIVATE)
        val keyX = if (isLandscape) PREF_DRAFT_LAND_X else PREF_DRAFT_PORT_X
        val keyY = if (isLandscape) PREF_DRAFT_LAND_Y else PREF_DRAFT_PORT_Y
        val def = getDefaultDraftPos(isLandscape, screenW, screenH, targetW, targetH)
        val rawX = if (prefs.contains(keyX)) prefs.getInt(keyX, def.first) else def.first
        val rawY = if (prefs.contains(keyY)) prefs.getInt(keyY, def.second) else def.second
        val maxX = (screenW - targetW).coerceAtLeast(0)
        val maxY = (screenH - targetH).coerceAtLeast(0)
        return Pair(rawX.coerceIn(0, maxX), rawY.coerceIn(0, maxY))
    }

    private fun saveDraftPosForCurrentOrientation(x: Int, y: Int) {
        val isLand = resolveIsLandscape()
        val keyX = if (isLand) PREF_DRAFT_LAND_X else PREF_DRAFT_PORT_X
        val keyY = if (isLand) PREF_DRAFT_LAND_Y else PREF_DRAFT_PORT_Y
        getSharedPreferences(app.prefsName, Context.MODE_PRIVATE)
            .edit()
            .putInt(keyX, x)
            .putInt(keyY, y)
            .apply()
    }

    private fun applyDraftWindowBounds(orientationOverride: Int = Configuration.ORIENTATION_UNDEFINED) {
        val v = rootView ?: return
        val lp = layoutParams ?: return
        val dm = resources.displayMetrics
        val isLandscape = resolveIsLandscape(orientationOverride)
        val screenW = if (isLandscape) maxOf(dm.widthPixels, dm.heightPixels) else minOf(dm.widthPixels, dm.heightPixels)
        val screenH = if (isLandscape) minOf(dm.widthPixels, dm.heightPixels) else maxOf(dm.widthPixels, dm.heightPixels)
        val wFrac = if (isLandscape) draftSizePreset.landW else draftSizePreset.portW
        val hFrac = if (isLandscape) draftSizePreset.landH else draftSizePreset.portH
        val targetW = (screenW * wFrac).toInt()
        val targetH = (screenH * hFrac).toInt()
        val (dx, dy) = loadDraftPosForOrientation(isLandscape, screenW, screenH, targetW, targetH)

        lp.width = targetW
        lp.height = targetH
        lp.x = dx
        lp.y = dy
        // Focusable + NOT_TOUCH_MODAL + WATCH_OUTSIDE_TOUCH so typing works AND tapping outside dismisses IME!
        lp.flags = WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
            WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH or
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
        lp.softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE
        try {
            windowManager.updateViewLayout(v, lp)
        } catch (_: Exception) {
        }
    }

    private fun hideSoftKeyboard(forceDetach: Boolean = false) {
        try {
            draftWebView?.evaluateJavascript(
                "(function(){try{var a=document.activeElement;if(a&&a.blur)a.blur();var p=document.getElementById('picker-search');if(p){p.readOnly=true;p.blur();setTimeout(function(){p.readOnly=false;},300);}}catch(e){}})();",
                null
            )
            draftWebView?.clearFocus()
            rootView?.clearFocus()
            val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
            draftWebView?.windowToken?.let { imm.hideSoftInputFromWindow(it, 0) }
            rootView?.windowToken?.let { imm.hideSoftInputFromWindow(it, 0) }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                try {
                    draftWebView?.windowInsetsController?.hide(WindowInsets.Type.ime())
                    rootView?.windowInsetsController?.hide(WindowInsets.Type.ime())
                } catch (_: Exception) {
                }
            }
            if (forceDetach && currentMode == OverlayMode.DRAFT) {
                val v = rootView
                val lp = layoutParams
                val wv = draftWebView
                if (v != null && lp != null) {
                    // Temporarily revoke WebView focusability + window focusable flag so Android IME force-closes cleanly!
                    wv?.isFocusable = false
                    wv?.isFocusableInTouchMode = false
                    lp.flags = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                        WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
                    try {
                        if (v.isAttachedToWindow) windowManager.updateViewLayout(v, lp)
                    } catch (_: Exception) {
                    }
                    v.postDelayed({
                        if (currentMode == OverlayMode.DRAFT) {
                            lp.flags = WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
                                WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH or
                                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
                            try {
                                if (v.isAttachedToWindow) windowManager.updateViewLayout(v, lp)
                            } catch (_: Exception) {
                            }
                            wv?.isFocusable = true
                            wv?.isFocusableInTouchMode = true
                        }
                    }, 340L)
                }
            }
        } catch (_: Exception) {
        }
    }

    private fun openExternalBrowser(url: String) {
        try {
            val parsed = Uri.parse(url.trim())
            val scheme = parsed.scheme?.lowercase().orEmpty()
            if (scheme != "https" && scheme != "http") return
            val i = Intent(Intent.ACTION_VIEW, parsed).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(i)
        } catch (_: Exception) {
        }
    }

    inner class OverlayJsBridge {
        @JavascriptInterface
        fun openExternalUrl(url: String) {
            scope.launch {
                switchMode(OverlayMode.ORB)
                openExternalBrowser(url)
            }
        }

        @JavascriptInterface
        fun onOverlayWebReady() {
            scope.launch {
                isDraftWebReady = true
                if (pendingOpenBasePicker) {
                    pendingOpenBasePicker = false
                    pendingEnterInGameFocus = false
                    draftWebView?.evaluateJavascript(
                        "if(window.openBaseBuildPickerFromOverlay){window.openBaseBuildPickerFromOverlay();}",
                        null
                    )
                } else if (pendingEnterInGameFocus) {
                    pendingEnterInGameFocus = false
                    draftWebView?.evaluateJavascript(
                        "if(window.enterInGameFocusFromOverlay){window.enterInGameFocusFromOverlay();}",
                        null
                    )
                }
                pendingSwitchLane?.let { (champNm, targetLn) ->
                    pendingSwitchLane = null
                    val qChamp = JSONObject.quote(champNm)
                    val qLane = JSONObject.quote(targetLn)
                    draftWebView?.evaluateJavascript(
                        "if(window.pinBaseBuildForLaneFromOverlay){window.pinBaseBuildForLaneFromOverlay($qChamp,$qLane);}",
                        null
                    )
                }
            }
        }

        @JavascriptInterface
        fun syncDraftInGameState(active: Boolean) {
            scope.launch {
                updateDraftInGameBtnUi(active)
            }
        }

        @JavascriptInterface
        fun returnToOverlayBar() {
            scope.launch {
                hideSoftKeyboard()
                val isEmpty = currentPayload == null || currentPayload!!.isEmpty
                switchMode(if (isEmpty) OverlayMode.ORB else OverlayMode.BAR)
            }
        }

        @JavascriptInterface
        fun pinToOverlay(payloadJson: String) {
            scope.launch {
                hideSoftKeyboard()
                val parsed = HudPayload.fromJson(payloadJson, app.shortName) ?: return@launch
                currentPayload = parsed
                barDisplayMode = if (parsed.preferFullLoadout && (parsed.runes.isNotEmpty() || parsed.spells.isNotEmpty())) {
                    BarDisplayMode.FULL
                } else {
                    BarDisplayMode.ITEMS
                }
                getSharedPreferences(app.prefsName, Context.MODE_PRIVATE)
                    .edit()
                    .putString("last_payload", payloadJson)
                    .apply()
                startForegroundSafe(parsed.champion)
                renderOverlayContent()
                switchMode(OverlayMode.BAR)
            }
        }

        @JavascriptInterface
        fun updateOverlayPayload(payloadJson: String) {
            scope.launch {
                val parsed = HudPayload.fromJson(payloadJson, app.shortName) ?: return@launch
                currentPayload = parsed
                getSharedPreferences(app.prefsName, Context.MODE_PRIVATE)
                    .edit()
                    .putString("last_payload", payloadJson)
                    .apply()
                startForegroundSafe(parsed.champion)
                renderOverlayContent()
            }
        }

        @JavascriptInterface
        fun toggleSystemOverlay(payloadJson: String) {
            scope.launch { switchMode(OverlayMode.BAR) }
        }

        @JavascriptInterface
        fun setOverlayOpacity(percent: Int) {
            scope.launch {
                currentOpacity = percent.coerceIn(40, 100)
                applyOpacity()
            }
        }

        @JavascriptInterface
        fun haptic(style: String) {
            scope.launch {
                try {
                    val code = when (style) {
                        "heavy" -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                            HapticFeedbackConstants.CONFIRM
                        } else {
                            HapticFeedbackConstants.LONG_PRESS
                        }
                        "medium" -> HapticFeedbackConstants.KEYBOARD_TAP
                        else -> HapticFeedbackConstants.CLOCK_TICK
                    }
                    (draftWebView ?: rootView)?.performHapticFeedback(code)
                } catch (_: Exception) {
                }
            }
        }

        @JavascriptInterface
        fun clearOverlayHud() {
            scope.launch {
                clearHudAndDraft(alsoResetWebView = false)
            }
        }

        @JavascriptInterface
        fun hideKeyboard() {
            scope.launch {
                hideSoftKeyboard(forceDetach = true)
            }
        }
    }

    /** Shows a line under the bar. For a spare item, [dropSlot] is the item of the build it takes the place of. */
    private fun showTip(words: String, dropSlot: Int = -1) {
        markSlotToDrop(dropSlot)
        itemTipView?.apply {
            maxLines = if (dropSlot >= 0) 3 else 2
            text = words
            visibility = View.VISIBLE
        }
    }

    private fun markSlotToDrop(slot: Int) {
        itemViews.forEachIndexed { idx, view ->
            view.foreground = if (idx == slot) {
                roundedBox(Color.parseColor("#73F43F5E"), Color.parseColor("#F43F5E"), dp(8), dp(2.5f))
            } else {
                null
            }
        }
    }

    private fun buildIconBox(
        url: String,
        fallbackUrl: String = "",
        initials: String,
        tier: String,
        isWr: Boolean,
        borderColor: Int,
        sizeDp: Int,
        cornerBadge: String?
    ): FrameLayout {
        val sizePx = dp(sizeDp)
        val box = FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(sizePx, sizePx)
            background = roundedBox(colCard, borderColor, dp(8), dp(1.5f))
            clipToOutline = true
        }

        val monoTv = TextView(this).apply {
            text = initials.take(2).uppercase()
            setTextColor(colGold)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, if (sizeDp >= 36) 11.5f else 9.5f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }
        box.addView(monoTv)

        if (url.isNotBlank() && !isWr) {
            val iv = ImageView(this).apply {
                scaleType = ImageView.ScaleType.CENTER_CROP
                setPadding(dp(1.5f), dp(1.5f), dp(1.5f), dp(1.5f))
                layoutParams = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT
                )
            }
            box.addView(iv)
            scope.launch {
                val bmp = IconCache.load(this@OverlayService, app.userAgent, url, fallbackUrl)
                if (bmp != null) {
                    iv.setImageBitmap(bmp)
                    monoTv.visibility = View.GONE
                }
            }
        }

        val badgeText = cornerBadge ?: tier.takeIf { it.isNotBlank() }
        if (!badgeText.isNullOrBlank()) {
            val badge = TextView(this).apply {
                text = badgeText
                setTextColor(colAccent)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 7.5f)
                typeface = Typeface.DEFAULT_BOLD
                background = roundedBox(app.colors.background.withAlpha(0xE6), Color.TRANSPARENT, dp(3), 0)
                setPadding(dp(3), 0, dp(3), 0)
                layoutParams = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    Gravity.BOTTOM or Gravity.END
                ).apply {
                    rightMargin = dp(2)
                    bottomMargin = dp(2)
                }
            }
            box.addView(badge)
        }

        return box
    }

    private fun buildSkillArrowPill(sizeDp: Int): TextView {
        return TextView(this).apply {
            text = "›"
            setTextColor(Color.parseColor("#FFE2D9FF"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, if (sizeDp >= 17) 11f else 10f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            background = circleBox(Color.parseColor("#339B7CF8"), Color.parseColor("#999B7CF8"), dp(1f))
            layoutParams = LinearLayout.LayoutParams(dp(sizeDp), dp(sizeDp)).apply {
                leftMargin = dp(4)
                rightMargin = dp(4)
            }
        }
    }

    private fun buildCircularSkillColumn(
        rank: Int,
        skillKey: String,
        initialName: String,
        initialUrl: String,
        fallbackUrl: String,
        ddragonId: String,
        ddVer: String,
        ddLegacyVer: String,
        isWrExclusive: Boolean,
        circleDp: Int,
        showLabel: Boolean
    ): LinearLayout {
        val col = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        }

        val sizePx = dp(circleDp)
        val ringCol = when (rank) {
            1 -> colAccent
            2 -> Color.parseColor("#FF9B7CF8")
            else -> colGold
        }
        val outerRing = FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(sizePx, sizePx)
            background = circleBox(colCard, ringCol, dp(1.8f))
        }

        val innerCircle = FrameLayout(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            ).apply {
                setMargins(dp(2), dp(2), dp(2), dp(2))
            }
            background = circleBox(colCard, Color.TRANSPARENT, 0)
            outlineProvider = ViewOutlineProvider.BACKGROUND
            clipToOutline = true
        }

        val monoTv = TextView(this).apply {
            text = skillKey
            setTextColor(Color.parseColor("#FFE2D9FF"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, if (circleDp >= 34) 12f else 10.5f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }
        innerCircle.addView(monoTv)

        val iv = ImageView(this).apply {
            scaleType = ImageView.ScaleType.CENTER_CROP
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        }
        innerCircle.addView(iv)
        outerRing.addView(innerCircle)

        val keyBadge = TextView(this).apply {
            text = skillKey
            setTextColor(colGold)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 7.5f)
            typeface = Typeface.DEFAULT_BOLD
            background = roundedBox(app.colors.background.withAlpha(0xF0), colGold.withAlpha(0x66), dp(4), dp(0.7f))
            setPadding(dp(3), 0, dp(3), 0)
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM or Gravity.END
            )
        }
        outerRing.addView(keyBadge)
        col.addView(outerRing)

        var resolvedName = initialName.ifBlank { "Ability $skillKey" }
        var nameTv: TextView? = null
        if (showLabel) {
            val lbl = TextView(this).apply {
                text = if (resolvedName.startsWith("Ability ")) skillKey else resolvedName
                setTextColor(Color.parseColor("#FFCBD5E1"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 7.5f)
                typeface = Typeface.DEFAULT_BOLD
                gravity = Gravity.CENTER
                maxLines = 1
                maxWidth = dp(54)
                ellipsize = TextUtils.TruncateAt.END
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply { topMargin = dp(2) }
            }
            nameTv = lbl
            col.addView(lbl)
        }

        if (!isWrExclusive) {
            scope.launch {
                var targetUrl = initialUrl
                if ((targetUrl.isBlank() || resolvedName.startsWith("Ability ")) && ddragonId.isNotBlank()) {
                    val metaMap = IconCache.loadSkillMeta(app.userAgent, ddragonId, ddVer, ddLegacyVer)
                    val meta = metaMap?.get(skillKey)
                    if (meta != null) {
                        if (meta.name.isNotBlank()) {
                            resolvedName = meta.name
                            nameTv?.text = meta.name
                        }
                        if (targetUrl.isBlank()) targetUrl = meta.iconUrl
                    }
                }
                if (targetUrl.isNotBlank()) {
                    val bmp = IconCache.load(this@OverlayService, app.userAgent, targetUrl, fallbackUrl)
                    if (bmp != null) {
                        iv.setImageBitmap(bmp)
                        monoTv.visibility = View.GONE
                    }
                }
            }
        }

        col.setOnClickListener {
            selectedTipSlotIdx = null
            showTip("Max #$rank ($skillKey) • $resolvedName")
        }
        return col
    }

    private fun circleBox(fill: Int, stroke: Int, strokePx: Int): GradientDrawable {
        return GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(fill)
            if (strokePx > 0) setStroke(strokePx, stroke)
        }
    }

    private fun makeMiniBtn(
        label: String,
        textColor: Int,
        bgColor: Int,
        strokeColor: Int,
        onClick: () -> Unit
    ): TextView {
        return TextView(this).apply {
            text = label
            setTextColor(textColor)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 10f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            background = roundedBox(bgColor, strokeColor, dp(7), dp(1f))
            setPadding(dp(7), dp(4), dp(7), dp(4))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                dp(26)
            ).apply { leftMargin = dp(4) }
            setOnClickListener { onClick() }
        }
    }

    private inner class DraggableLinearLayout(
        context: Context,
        private val respectLock: Boolean = true,
        private val snapOnRelease: Boolean = false
    ) : LinearLayout(context) {
        private var startX = 0
        private var startY = 0
        private var startRawX = 0f
        private var startRawY = 0f
        private var isDragging = false
        private val slopPx by lazy { dp(8) }

        private fun moveOverlayTo(rawX: Float, rawY: Float) {
            val lp = this@OverlayService.layoutParams ?: return
            val v = rootView ?: return
            val dm = resources.displayMetrics
            val dx = (rawX - startRawX).toInt()
            val dy = (rawY - startRawY).toInt()
            val maxX = (dm.widthPixels - v.width).coerceAtLeast(0)
            val maxY = (dm.heightPixels - v.height).coerceAtLeast(0)
            lp.x = (startX + dx).coerceIn(0, maxX)
            lp.y = (startY + dy).coerceIn(0, maxY)
            if (currentMode != OverlayMode.DRAFT) {
                savedCompactX = lp.x
                savedCompactY = lp.y
            }
            try {
                windowManager.updateViewLayout(v, lp)
            } catch (_: Exception) {
            }
        }

        override fun onInterceptTouchEvent(ev: MotionEvent): Boolean {
            val lp = this@OverlayService.layoutParams ?: return false
            when (ev.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    snapAnimator?.cancel()
                    startX = lp.x
                    startY = lp.y
                    startRawX = ev.rawX
                    startRawY = ev.rawY
                    isDragging = false
                    return false
                }
                MotionEvent.ACTION_MOVE -> {
                    if (respectLock && isPositionLocked && currentMode != OverlayMode.DRAFT) {
                        return false
                    }
                    if (abs(ev.rawX - startRawX) > slopPx || abs(ev.rawY - startRawY) > slopPx) {
                        isDragging = true
                        moveOverlayTo(ev.rawX, ev.rawY)
                        return true
                    }
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    isDragging = false
                }
            }
            return false
        }

        @SuppressLint("ClickableViewAccessibility")
        override fun onTouchEvent(ev: MotionEvent): Boolean {
            val lp = this@OverlayService.layoutParams ?: return false
            when (ev.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    snapAnimator?.cancel()
                    startX = lp.x
                    startY = lp.y
                    startRawX = ev.rawX
                    startRawY = ev.rawY
                    isDragging = false
                    return true
                }
                MotionEvent.ACTION_MOVE -> {
                    if (respectLock && isPositionLocked && currentMode != OverlayMode.DRAFT) {
                        return true
                    }
                    if (!isDragging && (abs(ev.rawX - startRawX) > slopPx || abs(ev.rawY - startRawY) > slopPx)) {
                        isDragging = true
                    }
                    if (isDragging) {
                        moveOverlayTo(ev.rawX, ev.rawY)
                    }
                    return true
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    val wasDragging = isDragging
                    isDragging = false
                    if (wasDragging && snapOnRelease && currentMode == OverlayMode.ORB && !isPositionLocked) {
                        snapOrbToNearestEdge()
                    } else if (wasDragging && currentMode == OverlayMode.DRAFT) {
                        saveDraftPosForCurrentOrientation(lp.x, lp.y)
                    } else if (wasDragging && currentMode != OverlayMode.DRAFT && !isPositionLocked) {
                        savedCompactX = lp.x
                        savedCompactY = lp.y
                        saveCompactPosForCurrentOrientation(lp.x, lp.y)
                    }
                    return true
                }
            }
            return super.onTouchEvent(ev)
        }
    }

    private fun snapOrbToNearestEdge() {
        val v = rootView ?: return
        val lp = layoutParams ?: return
        val dm = resources.displayMetrics
        val maxX = (dm.widthPixels - v.width).coerceAtLeast(0)
        val maxY = (dm.heightPixels - v.height).coerceAtLeast(0)
        val margin = dp(6)
        val minX = margin.coerceAtMost(maxX / 2)
        val maxEdgeX = (maxX - minX).coerceAtLeast(minX)
        val minY = margin.coerceAtMost(maxY / 2)
        val maxEdgeY = (maxY - minY).coerceAtLeast(minY)

        val distLeft = lp.x.coerceAtLeast(0)
        val distRight = (maxX - lp.x).coerceAtLeast(0)
        val distTop = lp.y.coerceAtLeast(0)
        val distBottom = (maxY - lp.y).coerceAtLeast(0)
        val minDist = minOf(distLeft, distRight, distTop, distBottom)

        val targetX: Int
        val targetY: Int
        when (minDist) {
            distTop -> {
                targetX = lp.x.coerceIn(minX, maxEdgeX)
                targetY = minY
            }
            distBottom -> {
                targetX = lp.x.coerceIn(minX, maxEdgeX)
                targetY = maxEdgeY
            }
            distLeft -> {
                targetX = minX
                targetY = lp.y.coerceIn(minY, maxEdgeY)
            }
            else -> {
                targetX = maxEdgeX
                targetY = lp.y.coerceIn(minY, maxEdgeY)
            }
        }

        val startX = lp.x
        val startY = lp.y
        savedCompactX = targetX
        savedCompactY = targetY
        saveCompactPosForCurrentOrientation(targetX, targetY)
        if (startX == targetX && startY == targetY) return
        snapAnimator?.cancel()
        snapAnimator = ValueAnimator.ofFloat(0f, 1f).apply {
            duration = 180L
            interpolator = DecelerateInterpolator(1.6f)
            addUpdateListener { anim ->
                val f = anim.animatedValue as Float
                val curX = (startX + (targetX - startX) * f).toInt()
                val curY = (startY + (targetY - startY) * f).toInt()
                lp.x = curX
                lp.y = curY
                try {
                    if (rootView != null && currentMode == OverlayMode.ORB) {
                        windowManager.updateViewLayout(v, lp)
                    }
                } catch (_: Exception) {
                }
            }
            start()
        }
    }

    private fun resolveIsLandscape(orientationOverride: Int = Configuration.ORIENTATION_UNDEFINED): Boolean {
        return when (orientationOverride) {
            Configuration.ORIENTATION_LANDSCAPE -> true
            Configuration.ORIENTATION_PORTRAIT -> false
            else -> resources.displayMetrics.widthPixels > resources.displayMetrics.heightPixels
        }
    }

    private fun getDefaultCompactPos(isLandscape: Boolean): Pair<Int, Int> {
        val dm = resources.displayMetrics
        val screenW = if (isLandscape) {
            maxOf(dm.widthPixels, dm.heightPixels)
        } else {
            minOf(dm.widthPixels, dm.heightPixels)
        }
        return if (isLandscape) {
            // Exact top-edge left-of-center spot (between ally portraits & RANKED/scoreboard)
            Pair((screenW * 0.295f).toInt(), dp(6))
        } else {
            Pair((screenW * 0.295f).toInt(), dp(42))
        }
    }

    private fun loadCompactPosForOrientation(
        orientationOverride: Int = Configuration.ORIENTATION_UNDEFINED
    ): Pair<Int, Int> {
        val isLand = resolveIsLandscape(orientationOverride)
        val prefs = getSharedPreferences(app.prefsName, Context.MODE_PRIVATE)
        val keyX = if (isLand) PREF_LAND_X else PREF_PORT_X
        val keyY = if (isLand) PREF_LAND_Y else PREF_PORT_Y
        val def = getDefaultCompactPos(isLand)
        return Pair(prefs.getInt(keyX, def.first), prefs.getInt(keyY, def.second))
    }

    private fun saveCompactPosForCurrentOrientation(x: Int, y: Int) {
        val isLand = resolveIsLandscape()
        val keyX = if (isLand) PREF_LAND_X else PREF_PORT_X
        val keyY = if (isLand) PREF_LAND_Y else PREF_PORT_Y
        getSharedPreferences(app.prefsName, Context.MODE_PRIVATE)
            .edit()
            .putInt(keyX, x)
            .putInt(keyY, y)
            .apply()
    }

    private fun resetCompactPosToDefault() {
        val v = rootView ?: return
        val lp = layoutParams ?: return
        if (currentMode == OverlayMode.DRAFT) return
        val isLand = resolveIsLandscape()
        val dm = resources.displayMetrics
        val (defX, defY) = getDefaultCompactPos(isLand)
        val maxX = (dm.widthPixels - v.width).coerceAtLeast(0)
        val maxY = (dm.heightPixels - v.height).coerceAtLeast(0)
        val targetX = defX.coerceIn(0, maxX)
        val targetY = defY.coerceIn(0, maxY)

        try { v.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS) } catch (_: Exception) {}
        savedCompactX = targetX
        savedCompactY = targetY
        saveCompactPosForCurrentOrientation(targetX, targetY)

        val startX = lp.x
        val startY = lp.y
        snapAnimator?.cancel()
        if (startX == targetX && startY == targetY) {
            Toast.makeText(this, "↺ HUD already at pinned position", Toast.LENGTH_SHORT).show()
            return
        }
        snapAnimator = ValueAnimator.ofFloat(0f, 1f).apply {
            duration = 180L
            interpolator = DecelerateInterpolator(1.6f)
            addUpdateListener { anim ->
                val f = anim.animatedValue as Float
                lp.x = (startX + (targetX - startX) * f).toInt()
                lp.y = (startY + (targetY - startY) * f).toInt()
                try {
                    if (rootView != null && currentMode != OverlayMode.DRAFT) {
                        windowManager.updateViewLayout(v, lp)
                    }
                } catch (_: Exception) {
                }
            }
            start()
        }
        Toast.makeText(this, "↺ HUD position reset", Toast.LENGTH_SHORT).show()
    }

    private fun applyCompactPosForOrientation(
        orientationOverride: Int = Configuration.ORIENTATION_UNDEFINED
    ) {
        val (cx, cy) = loadCompactPosForOrientation(orientationOverride)
        savedCompactX = cx
        savedCompactY = cy
        val v = rootView ?: return
        val lp = layoutParams ?: return
        if (currentMode != OverlayMode.DRAFT) {
            lp.x = cx
            lp.y = cy
            try {
                windowManager.updateViewLayout(v, lp)
            } catch (_: Exception) {
            }
        }
    }

    private fun clampPositionToScreen() {
        val v = rootView ?: return
        val lp = layoutParams ?: return
        v.post {
            if (currentMode == OverlayMode.DRAFT) return@post
            val dm = resources.displayMetrics
            val maxX = (dm.widthPixels - v.width).coerceAtLeast(0)
            val maxY = (dm.heightPixels - v.height).coerceAtLeast(0)
            lp.x = savedCompactX.coerceIn(0, maxX)
            lp.y = savedCompactY.coerceIn(0, maxY)
            try {
                windowManager.updateViewLayout(v, lp)
            } catch (_: Exception) {
            }
        }
    }

    private fun applyOpacity() {
        rootView?.alpha = when {
            currentMode == OverlayMode.DRAFT && isDraftPeekMode -> 0.28f
            currentMode == OverlayMode.DRAFT -> 0.97f
            else -> (currentOpacity / 100f)
        }
        opacityBtnView?.text = "${currentOpacity}%"
    }

    private fun roundedBox(fill: Int, stroke: Int, radiusPx: Int, strokePx: Int): GradientDrawable {
        return GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            setColor(fill)
            cornerRadius = radiusPx.toFloat()
            if (strokePx > 0) setStroke(strokePx, stroke)
        }
    }

    private fun dp(v: Int): Int =
        TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt()

    private fun dp(v: Float): Int =
        TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, resources.displayMetrics).toInt()
}
