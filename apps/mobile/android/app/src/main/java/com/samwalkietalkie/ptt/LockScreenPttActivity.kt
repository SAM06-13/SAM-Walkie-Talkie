package com.samwalkietalkie.ptt

import android.annotation.SuppressLint
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Typeface
import android.os.Build
import android.os.Bundle
import android.util.Base64
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat

/**
 * Native Lock-Screen Tactical Overlay Activity.
 * Renders directly above the lock screen (`showWhenLocked` + `turnScreenOn`) so the operator
 * sees the sender's photo, callsign, live voice amplitude tracker bars, and can Hold-to-Reply
 * without unlocking the handset.
 */
class LockScreenPttActivity : AppCompatActivity() {

    private lateinit var senderNameView: TextView
    private lateinit var channelView: TextView
    private lateinit var avatarView: ImageView
    private lateinit var trackerBars: List<ProgressBar>
    private lateinit var replyPttButton: Button

    private val waveformReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent == null) return
            val bins = intent.getFloatArrayExtra("bins") ?: return
            val isTx = intent.getBooleanExtra("isTransmitting", false)
            val speaker = intent.getStringExtra("speakerCallsign")
            if (!speaker.isNullOrBlank()) {
                senderNameView.text = speaker
            }
            trackerBars.forEachIndexed { idx, bar ->
                val v = bins[idx % bins.size]
                bar.progress = (v * 100f).toInt().coerceIn(8, 100)
                bar.progressTintList = android.content.res.ColorStateList.valueOf(
                    Color.parseColor(if (isTx) "#E63946" else "#FFB000")
                )
            }
        }
    }

    @SuppressLint("ClickableViewAccessibility")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
                    WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
            )
        }

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#070907"))
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(48, 84, 48, 64)
        }

        val headerTag = TextView(this).apply {
            text = "SAM WALKIE TALKIE // CANAL ACTIVO EN BLOQUEO"
            typeface = Typeface.MONOSPACE
            textSize = 12f
            setTextColor(Color.parseColor("#FFB000"))
            gravity = Gravity.CENTER
        }
        root.addView(headerTag)

        avatarView = ImageView(this).apply {
            layoutParams = LinearLayout.LayoutParams(240, 240).apply {
                topMargin = 42
            }
            scaleType = ImageView.ScaleType.CENTER_CROP
            setBackgroundColor(Color.parseColor("#1C221B"))
        }
        root.addView(avatarView)

        senderNameView = TextView(this).apply {
            textSize = 24f
            typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
            setTextColor(Color.parseColor("#EEF2E9"))
            gravity = Gravity.CENTER
            setPadding(0, 28, 0, 8)
        }
        root.addView(senderNameView)

        channelView = TextView(this).apply {
            textSize = 13f
            typeface = Typeface.MONOSPACE
            setTextColor(Color.parseColor("#8CB830"))
            gravity = Gravity.CENTER
        }
        root.addView(channelView)

        val barsContainer = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                160
            ).apply {
                topMargin = 38
                bottomMargin = 48
            }
            setBackgroundColor(Color.parseColor("#101410"))
            setPadding(24, 24, 24, 24)
        }

        val bars = mutableListOf<ProgressBar>()
        repeat(12) {
            val bar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
                max = 100
                progress = 14
                rotation = -90f
                layoutParams = LinearLayout.LayoutParams(0, 96, 1f).apply {
                    marginStart = 4
                    marginEnd = 4
                }
                progressTintList = android.content.res.ColorStateList.valueOf(
                    Color.parseColor("#FFB000")
                )
            }
            bars.add(bar)
            barsContainer.addView(bar)
        }
        trackerBars = bars
        root.addView(barsContainer)

        replyPttButton = Button(this).apply {
            text = "MANTENER PARA RESPONDER\n(MICRÓFONO PTT)"
            textSize = 15f
            typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
            setTextColor(Color.parseColor("#EEF2E9"))
            setBackgroundColor(Color.parseColor("#2A3B14"))
            layoutParams = LinearLayout.LayoutParams(540, 240)
        }

        replyPttButton.setOnTouchListener { v, event ->
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    v.setBackgroundColor(Color.parseColor("#8E1C24"))
                    replyPttButton.text = "(( TRANSMITIENDO EN VIVO ))"
                    startService(Intent(this, SamPttForegroundService::class.java).apply {
                        action = SamPttForegroundService.ACTION_LOCKSCREEN_PTT_DOWN
                    })
                    true
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    v.setBackgroundColor(Color.parseColor("#2A3B14"))
                    replyPttButton.text = "MANTENER PARA RESPONDER\n(MICRÓFONO PTT)"
                    startService(Intent(this, SamPttForegroundService::class.java).apply {
                        action = SamPttForegroundService.ACTION_LOCKSCREEN_PTT_UP
                    })
                    true
                }
                else -> false
            }
        }
        root.addView(replyPttButton)

        val closeBtn = Button(this).apply {
            text = "OCULTAR"
            typeface = Typeface.MONOSPACE
            setTextColor(Color.parseColor("#A8B3A2"))
            setBackgroundColor(Color.TRANSPARENT)
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                topMargin = 32
            }
            setOnClickListener { finish() }
        }
        root.addView(closeBtn)

        setContentView(root)
        applyIntentData(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        applyIntentData(intent)
    }

    override fun onStart() {
        super.onStart()
        ContextCompat.registerReceiver(
            this,
            waveformReceiver,
            IntentFilter(SamPttForegroundService.BROADCAST_WAVEFORM_UI),
            ContextCompat.RECEIVER_NOT_EXPORTED
        )
    }

    override fun onStop() {
        super.onStop()
        unregisterReceiver(waveformReceiver)
    }

    private fun applyIntentData(intent: Intent?) {
        val callsign = intent?.getStringExtra("speakerCallsign") ?: "OPERADOR ACTIVO"
        val coverage = intent?.getStringExtra("coverageCode") ?: "AUTO-LINK"
        val channel = intent?.getStringExtra("channelCode") ?: "ALPHA-01"
        senderNameView.text = callsign
        channelView.text = "$coverage // $channel · DTLS-SRTP"

        val uri = intent?.getStringExtra("speakerAvatarDataUri")
        if (!uri.isNullOrBlank()) {
            try {
                val b64 = if (uri.contains(",")) uri.substringAfter(",") else uri
                val bytes = Base64.decode(b64, Base64.DEFAULT)
                avatarView.setImageBitmap(BitmapFactory.decodeByteArray(bytes, 0, bytes.size))
                avatarView.visibility = View.VISIBLE
            } catch (_: Throwable) {
            }
        }
    }
}
