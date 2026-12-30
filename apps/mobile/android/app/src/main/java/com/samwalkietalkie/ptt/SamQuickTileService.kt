package com.samwalkietalkie.ptt

import android.content.Intent
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import androidx.core.content.ContextCompat

class SamQuickTileService : TileService() {

    override fun onStartListening() {
        super.onStartListening()
        qsTile?.apply {
            state = Tile.STATE_ACTIVE
            subtitle = SamPttForegroundService.currentChannelSummary
            updateTile()
        }
    }

    override fun onClick() {
        super.onClick()
        val intent = Intent(this, LockScreenPttActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            putExtra("speakerCallsign", "ACCESO RÁPIDO SAM")
        }
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            val pending = android.app.PendingIntent.getActivity(
                this,
                401,
                intent,
                android.app.PendingIntent.FLAG_IMMUTABLE
            )
            startActivityAndCollapse(pending)
        } else {
            @Suppress("DEPRECATION")
            startActivityAndCollapse(intent)
        }
        ContextCompat.startForegroundService(
            this,
            Intent(this, SamPttForegroundService::class.java).apply {
                action = SamPttForegroundService.ACTION_START
            }
        )
    }
}
