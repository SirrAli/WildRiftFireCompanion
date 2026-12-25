package com.companion.overlay

import android.app.Activity
import android.content.Context
import android.webkit.WebResourceResponse
import androidx.annotation.ColorInt
import androidx.annotation.DrawableRes
import androidx.annotation.StyleRes

/** What the floating window needs to know about the app it runs in: its classes, names, colors and words. */
interface OverlayApp {
    val service: Class<out OverlayService>
    val tile: Class<out OverlayTileService>
    val mainActivity: Class<out Activity>

    @get:StyleRes
    val theme: Int

    @get:DrawableRes
    val notificationIcon: Int

    /** Holds the window's saved position and size, so changing it resets them on every phone. */
    val prefsName: String
    val channelId: String
    val channelName: String
    val channelDescription: String

    /** Stands in for missing initials and tags. */
    val shortName: String
    val hudName: String
    val draftHudName: String

    /** Sent when the window downloads a picture. */
    val userAgent: String

    val colors: OverlayColors
    val words: OverlayWords

    /** Skill names the page uses in a build's skill order, such as Q or S1. */
    val skillKeys: Set<String>
    val skillKeyLength: Int

    /** Sizes in dp, next to the items and in a row of their own. */
    val spellSizeWithItems: Int
    val spellSizeAlone: Int
    fun runeLook(index: Int, rune: HudSlot): RuneLook

    /** How many spare items stand next to the build, if the page sends that many and the screen is wide enough. */
    val sparesShown: Int
        get() = 1

    /** File name of the app's page in the assets folder. */
    val page: String

    /** A newer downloaded copy of the page or its data, or null to use the one inside the app. */
    fun openLiveFile(context: Context, path: String): WebResourceResponse?
}

data class OverlayColors(
    @ColorInt val background: Int,
    @ColorInt val card: Int,
    @ColorInt val cardLight: Int,
    @ColorInt val gold: Int,
    @ColorInt val accent: Int
)

data class OverlayWords(
    val runes: String,
    val spell: String,
    val boots: String,
    val bootsBadge: String,
    val swappedBootsBadge: String,
    val lastEmptySlot: String
)

data class RuneLook(
    val title: String,
    @ColorInt val borderColor: Int,
    val sizeWithItems: Int,
    val sizeAlone: Int,
    val badge: String? = null
)

@ColorInt
internal fun Int.withAlpha(alpha: Int): Int = (this and 0x00FFFFFF) or (alpha shl 24)
