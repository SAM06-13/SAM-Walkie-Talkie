package com.samwalkietalkie.ptt

import android.content.Context
import android.content.Intent
import android.os.PowerManager
import androidx.core.content.ContextCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/**
 * Receives high-priority data-only FCM wake messages when the device is locked or Doze-idle.
 * Immediately wakes CPU, launches foreground audio service on speakerphone, and pops LockScreenPttActivity.
 */
class SamFirebaseMessagingService : FirebaseMessagingService() {

    override fun onMessageReceived(message: RemoteMessage) {
        val data = message.data
        if (data["type"] != "SAM_PTT_WAKE") return

        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        val wake = pm.newWakeLock(
            PowerManager.PARTIAL_WAKE_LOCK,
            "SamWalkieTalkie::FcmWakeLock"
        )
        wake.acquire(10_000L)

        try {
            val intent = Intent(this, SamPttForegroundService::class.java).apply {
                action = SamPttForegroundService.ACTION_INCOMING_TX
                putExtra("active", true)
                putExtra("speakerPeerId", data["speakerPeerId"] ?: "")
                putExtra("speakerCallsign", data["speakerCallsign"] ?: "TRANSMISOR")
                putExtra("speakerAvatarDataUri", data["speakerAvatarPreview"] ?: "")
                putExtra("coverageCode", data["coverageId"] ?: "AUTO-LINK")
                putExtra("channelCode", data["channelId"] ?: "ALPHA-01")
            }
            ContextCompat.startForegroundService(this, intent)
            SamPttModule.emitPushWakeReceived(data)
        } finally {
            if (wake.isHeld) wake.release()
        }
    }

    override fun onNewToken(token: String) {
        // React Native Firebase JS listener forwards refreshed token on next auth:join
    }
}
