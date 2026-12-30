package com.samwalkietalkie.ptt

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.util.Base64
import android.widget.RemoteViews
import androidx.core.app.NotificationCompat
import com.samwalkietalkie.MainActivity
import com.samwalkietalkie.R

class SamPttForegroundService : Service() {

    companion object {
        const val CHANNEL_ID = "sam_ptt_live_channel"
        const val NOTIFICATION_ID = 7001

        const val ACTION_START = "com.samwalkietalkie.ACTION_START"
        const val ACTION_STOP = "com.samwalkietalkie.ACTION_STOP"
        const val ACTION_INCOMING_TX = "com.samwalkietalkie.ACTION_INCOMING_TX"
        const val ACTION_UPDATE_WAVEFORM = "com.samwalkietalkie.ACTION_UPDATE_WAVEFORM"
        const val ACTION_PLAY_TONE = "com.samwalkietalkie.ACTION_PLAY_TONE"
        const val ACTION_SET_SPEAKER = "com.samwalkietalkie.ACTION_SET_SPEAKER"
        const val ACTION_LOCKSCREEN_PTT_DOWN = "com.samwalkietalkie.ACTION_LOCKSCREEN_PTT_DOWN"
        const val ACTION_LOCKSCREEN_PTT_UP = "com.samwalkietalkie.ACTION_LOCKSCREEN_PTT_UP"
        const val BROADCAST_WAVEFORM_UI = "com.samwalkietalkie.BROADCAST_WAVEFORM_UI"

        @Volatile
        var currentChannelSummary: String = "AUTO-LINK · ALPHA-01"
    }

    private var wakeLock: PowerManager.WakeLock? = null
    private lateinit var audioManager: AudioManager
    private var focusRequest: AudioFocusRequest? = null

    private var activeCallsign = "SAM-UNIT"
    private var activeCoverage = "AUTO-LINK"
    private var activeChannel = "ALPHA-01"
    private var speakerCallsign: String? = null
    private var speakerAvatar: Bitmap? = null
    private var lastLevelPct = 10

    override fun onCreate() {
        super.onCreate()
        audioManager = getSystemService(Context.AUDIO_SERVICE) as AudioManager
        createNotificationChannel()
        acquirePartialWakeLock()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START -> {
                activeCallsign = intent.getStringExtra("callsign") ?: activeCallsign
                activeCoverage = intent.getStringExtra("coverageCode") ?: activeCoverage
                activeChannel = intent.getStringExtra("channelCode") ?: activeChannel
                currentChannelSummary = "$activeCoverage · $activeChannel"
                startForegroundSafe(buildNotification(false))
            }

            ACTION_STOP -> {
                abandonAudioFocus()
                releaseWakeLock()
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
            }

            ACTION_INCOMING_TX -> {
                val active = intent.getBooleanExtra("active", false)
                speakerCallsign = if (active) intent.getStringExtra("speakerCallsign") else null
                activeCoverage = intent.getStringExtra("coverageCode") ?: activeCoverage
                activeChannel = intent.getStringExtra("channelCode") ?: activeChannel
                val avatarUri = intent.getStringExtra("speakerAvatarDataUri")
                speakerAvatar = decodeDataUriBitmap(avatarUri)

                if (active) {
                    requestVoiceAudioFocus()
                    enableSpeakerphone(true)
                    startForegroundSafe(buildNotification(fullScreen = true))
                    launchLockScreenOverlay(intent)
                } else {
                    abandonAudioFocus()
                    lastLevelPct = 10
                    updateNotification(fullScreen = false)
                }
            }

            ACTION_UPDATE_WAVEFORM -> {
                val level = intent.getFloatExtra("level", 0.1f)
                val bins = intent.getFloatArrayExtra("bins") ?: floatArrayOf(0.1f)
                val isTx = intent.getBooleanExtra("isTransmitting", false)
                lastLevelPct = (level * 100f).toInt().coerceIn(8, 100)
                updateNotification(fullScreen = false)

                val uiBroadcast = Intent(BROADCAST_WAVEFORM_UI).apply {
                    setPackage(packageName)
                    putExtra("level", level)
                    putExtra("bins", bins)
                    putExtra("isTransmitting", isTx)
                    putExtra("speakerCallsign", intent.getStringExtra("speakerCallsign") ?: speakerCallsign)
                }
                sendBroadcast(uiBroadcast)
            }

            ACTION_PLAY_TONE -> {
                val b64 = intent.getStringExtra("wavBase64")
                if (!b64.isNullOrEmpty()) {
                    playWavBase64Async(b64)
                }
            }

            ACTION_SET_SPEAKER -> {
                val enabled = intent.getBooleanExtra("enabled", true)
                enableSpeakerphone(enabled)
            }

            ACTION_LOCKSCREEN_PTT_DOWN -> {
                requestVoiceAudioFocus()
                SamPttModule.emitLockScreenPttDown()
            }

            ACTION_LOCKSCREEN_PTT_UP -> {
                SamPttModule.emitLockScreenPttUp()
            }
        }

        return START_STICKY
    }

    override fun onDestroy() {
        abandonAudioFocus()
        releaseWakeLock()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun startForegroundSafe(notification: Notification) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE or
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun updateNotification(fullScreen: Boolean) {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(NOTIFICATION_ID, buildNotification(fullScreen))
    }

    private fun buildNotification(fullScreen: Boolean): Notification {
        val openConsoleIntent = PendingIntent.getActivity(
            this,
            10,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val lockScreenIntent = Intent(this, LockScreenPttActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            putExtra("speakerCallsign", speakerCallsign ?: activeCallsign)
            putExtra("coverageCode", activeCoverage)
            putExtra("channelCode", activeChannel)
        }
        val fullScreenPending = PendingIntent.getActivity(
            this,
            11,
            lockScreenIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val quickReplyPending = PendingIntent.getService(
            this,
            12,
            Intent(this, SamPttForegroundService::class.java).apply {
                action = ACTION_LOCKSCREEN_PTT_DOWN
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val remoteViews = RemoteViews(packageName, R.layout.notification_ptt_tactical).apply {
            val title = if (speakerCallsign != null) {
                "RX EN VIVO: $speakerCallsign"
            } else {
                "SAM PTT // $activeCallsign"
            }
            setTextViewText(R.id.notif_title, title)
            setTextViewText(R.id.notif_subtitle, "$activeCoverage · $activeChannel")
            setProgressBar(R.id.notif_waveform_bar, 100, lastLevelPct, false)
            if (speakerAvatar != null) {
                setImageViewBitmap(R.id.notif_avatar, speakerAvatar)
            }
            setOnClickPendingIntent(R.id.notif_btn_reply, quickReplyPending)
        }

        val builder = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setOngoing(true)
            .setOnlyAlertOnce(!fullScreen)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setCustomContentView(remoteViews)
            .setCustomBigContentView(remoteViews)
            .setContentIntent(openConsoleIntent)
            .setStyle(NotificationCompat.DecoratedCustomViewStyle())

        if (fullScreen) {
            builder.setFullScreenIntent(fullScreenPending, true)
        }

        return builder.build()
    }

    private fun launchLockScreenOverlay(sourceIntent: Intent) {
        val overlayIntent = Intent(this, LockScreenPttActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            putExtra("speakerCallsign", sourceIntent.getStringExtra("speakerCallsign"))
            putExtra("speakerAvatarDataUri", sourceIntent.getStringExtra("speakerAvatarDataUri"))
            putExtra("coverageCode", activeCoverage)
            putExtra("channelCode", activeChannel)
        }
        startActivity(overlayIntent)
    }

    private fun acquirePartialWakeLock() {
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "SamWalkieTalkie::PttCpuLock")
            .apply {
                setReferenceCounted(false)
                acquire(6 * 60 * 60 * 1000L)
            }
    }

    private fun releaseWakeLock() {
        try {
            if (wakeLock?.isHeld == true) {
                wakeLock?.release()
            }
        } catch (_: Throwable) {
        }
        wakeLock = null
    }

    private fun requestVoiceAudioFocus() {
        audioManager.mode = AudioManager.MODE_IN_COMMUNICATION
        val attrs = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
            .build()
        val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
            .setAudioAttributes(attrs)
            .setAcceptsDelayedFocusGain(true)
            .setOnAudioFocusChangeListener { }
            .build()
        focusRequest = req
        audioManager.requestAudioFocus(req)
    }

    private fun abandonAudioFocus() {
        focusRequest?.let { audioManager.abandonAudioFocusRequest(it) }
        focusRequest = null
    }

    private fun enableSpeakerphone(enabled: Boolean) {
        audioManager.mode = AudioManager.MODE_IN_COMMUNICATION
        @Suppress("DEPRECATION")
        audioManager.isSpeakerphoneOn = enabled
    }

    private fun playWavBase64Async(wavBase64: String) {
        Thread {
            try {
                val raw = Base64.decode(wavBase64, Base64.DEFAULT)
                if (raw.size <= 44) return@Thread
                val pcm = raw.copyOfRange(44, raw.size)
                val attrs = AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
                val fmt = AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(16_000)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                    .build()
                val track = AudioTrack.Builder()
                    .setAudioAttributes(attrs)
                    .setAudioFormat(fmt)
                    .setBufferSizeInBytes(pcm.size)
                    .setTransferMode(AudioTrack.MODE_STATIC)
                    .build()
                track.write(pcm, 0, pcm.size)
                track.play()
                Thread.sleep(180)
                track.stop()
                track.release()
            } catch (_: Throwable) {
            }
        }.start()
    }

    private fun decodeDataUriBitmap(dataUri: String?): Bitmap? {
        if (dataUri.isNullOrBlank()) return null
        return try {
            val comma = dataUri.indexOf(',')
            val b64 = if (comma >= 0) dataUri.substring(comma + 1) else dataUri
            val bytes = Base64.decode(b64, Base64.DEFAULT)
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        } catch (_: Throwable) {
            null
        }
    }

    private fun createNotificationChannel() {
        val channel = NotificationChannel(
            CHANNEL_ID,
            getString(R.string.ptt_channel_name),
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = getString(R.string.ptt_channel_desc)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            setSound(null, null)
        }
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.createNotificationChannel(channel)
    }
}
