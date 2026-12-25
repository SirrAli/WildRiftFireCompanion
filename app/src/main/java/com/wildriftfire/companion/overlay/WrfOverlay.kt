package com.wildriftfire.companion.overlay

import android.content.Context
import android.graphics.Color
import android.webkit.WebResourceResponse
import com.companion.overlay.HudSlot
import com.companion.overlay.OverlayApp
import com.companion.overlay.OverlayColors
import com.companion.overlay.OverlayService
import com.companion.overlay.OverlayTileService
import com.companion.overlay.OverlayWords
import com.companion.overlay.RuneLook
import com.wildriftfire.companion.MainActivity
import com.wildriftfire.companion.OtaDbHelper
import com.wildriftfire.companion.R

// Android remembers these two by class name: renaming the tile removes it from Quick Settings.
class WrfOverlayService : OverlayService(WrfOverlay)
class WrfQuickTileService : OverlayTileService(WrfOverlay)

/** The floating window as Wild Rift shows it. The window itself is in the shared overlay folder. */
object WrfOverlay : OverlayApp {
    override val service = WrfOverlayService::class.java
    override val tile = WrfQuickTileService::class.java
    override val mainActivity = MainActivity::class.java
    override val theme = R.style.Theme_WRFCompanion
    override val notificationIcon = R.drawable.ic_notif_hud

    override val prefsName = "wrf_prefs"
    override val channelId = "wrf_floating_hud_channel"
    override val channelName = "Wild Rift Fire Floating HUD"
    override val channelDescription = "Keeps your in-game Draft Overlay & build pinned over Wild Rift"
    override val shortName = "WR"
    override val hudName = "WRF HUD"
    override val draftHudName = "WRF Draft HUD"
    override val userAgent = "WildRiftFireCompanion/3.0"

    override val colors = OverlayColors(
        background = Color.parseColor("#060B14"),
        card = Color.parseColor("#0E1726"),
        cardLight = Color.parseColor("#152238"),
        gold = Color.parseColor("#C8AA6E"),
        accent = Color.parseColor("#0AC8B9")
    )
    override val words = OverlayWords(
        runes = "Runes",
        spell = "Spell",
        boots = "T3 Boot",
        bootsBadge = "T3",
        swappedBootsBadge = "T3⚡",
        lastEmptySlot = "T3"
    )

    override val skillKeys = setOf("Q", "W", "E")
    override val skillKeyLength = 1
    override val sparesShown = 3

    override val spellSizeWithItems = 28
    override val spellSizeAlone = 32

    override fun runeLook(index: Int, rune: HudSlot) = if (index == 0) {
        RuneLook("Keystone", colors.gold, sizeWithItems = 31, sizeAlone = 36)
    } else {
        RuneLook(
            title = if (index == 4) "Secondary" else "Rune",
            borderColor = Color.parseColor("#8894A3B8"),
            sizeWithItems = 28,
            sizeAlone = 32
        )
    }

    override val page = "wrf_companion.html"

    override fun openLiveFile(context: Context, path: String): WebResourceResponse? = when {
        path.endsWith("/$page") -> OtaDbHelper.openPreferredLiveHtml(context)
        path.endsWith("/master_wr_7.3g.json") -> OtaDbHelper.openPreferredLiveDatabase(context)
        path.endsWith("/wrf_live_overlay.json") -> OtaDbHelper.openLiveOverlayJson(context)
        else -> null
    }
}
