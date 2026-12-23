package com.wildriftfire.companion.overlay

import android.app.PendingIntent
import android.content.Intent
import android.os.Build
import android.provider.Settings
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import androidx.core.content.ContextCompat
import com.wildriftfire.companion.MainActivity

class WrfQuickTileService : TileService() {

    override fun onStartListening() {
        super.onStartListening()
        syncTileState()
    }

    override fun onTileAdded() {
        super.onTileAdded()
        syncTileState()
    }

    override fun onClick() {
        super.onClick()
        if (WrfOverlayService.isRunning) {
            val stopIntent = Intent(this, WrfOverlayService::class.java).apply {
                action = WrfOverlayService.ACTION_STOP
            }
            startService(stopIntent)
            updateTileUi(active = false)
            return
        }

        if (!Settings.canDrawOverlays(this)) {
            val openMain = Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                val pi = PendingIntent.getActivity(
                    this,
                    7310,
                    openMain,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
                startActivityAndCollapse(pi)
            } else {
                @Suppress("DEPRECATION")
                startActivityAndCollapse(openMain)
            }
            return
        }

        val startIntent = Intent(this, WrfOverlayService::class.java).apply {
            action = WrfOverlayService.ACTION_SHOW_OR_UPDATE
        }
        ContextCompat.startForegroundService(this, startIntent)
        updateTileUi(active = true)
    }

    private fun syncTileState() {
        updateTileUi(active = WrfOverlayService.isRunning)
    }

    private fun updateTileUi(active: Boolean) {
        val tile = qsTile ?: return
        tile.label = "WRF Draft HUD"
        tile.state = if (active) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            tile.subtitle = if (active) "Active" else "Tap to Float"
        }
        tile.updateTile()
    }
}
