package com.samwalkietalkie.ptt

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.BatteryManager
import android.os.PowerManager
import android.provider.Settings
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.modules.core.DeviceEventManagerModule

class SamPttModule(private val reactCtx: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactCtx) {

    init {
        activeInstance = this
    }

    override fun getName(): String = "SamPttModule"

    @ReactMethod
    fun startForegroundSession(params: ReadableMap, promise: Promise) {
        try {
            val intent = Intent(reactCtx, SamPttForegroundService::class.java).apply {
                action = SamPttForegroundService.ACTION_START
                putExtra("callsign", params.getString("callsign") ?: "SAM-UNIT")
                putExtra("coverageCode", params.getString("coverageCode") ?: "AUTO-LINK")
                putExtra("channelCode", params.getString("channelCode") ?: "ALPHA-01")
            }
            ContextCompat.startForegroundService(reactCtx, intent)
            promise.resolve(null)
        } catch (t: Throwable) {
            promise.reject("SAM_FG_START_ERR", t)
        }
    }

    @ReactMethod
    fun stopForegroundSession(promise: Promise) {
        val intent = Intent(reactCtx, SamPttForegroundService::class.java).apply {
            action = SamPttForegroundService.ACTION_STOP
        }
        reactCtx.startService(intent)
        promise.resolve(null)
    }

    @ReactMethod
    fun updateIncomingTransmission(params: ReadableMap, promise: Promise) {
        val intent = Intent(reactCtx, SamPttForegroundService::class.java).apply {
            action = SamPttForegroundService.ACTION_INCOMING_TX
            putExtra("active", params.getBoolean("active"))
            putExtra("speakerPeerId", params.getString("speakerPeerId"))
            putExtra("speakerCallsign", params.getString("speakerCallsign"))
            putExtra("speakerAvatarDataUri", params.getString("speakerAvatarDataUri"))
            putExtra("coverageCode", params.getString("coverageCode"))
            putExtra("channelCode", params.getString("channelCode"))
        }
        ContextCompat.startForegroundService(reactCtx, intent)
        promise.resolve(null)
    }

    @ReactMethod
    fun updateLiveWaveform(params: ReadableMap, promise: Promise) {
        val arr = params.getArray("waveformBins")
        val bins = FloatArray(arr?.size() ?: 0) { idx ->
            arr?.getDouble(idx)?.toFloat() ?: 0.1f
        }
        val intent = Intent(reactCtx, SamPttForegroundService::class.java).apply {
            action = SamPttForegroundService.ACTION_UPDATE_WAVEFORM
            putExtra("level", params.getDouble("level").toFloat())
            putExtra("bins", bins)
            putExtra("isTransmitting", params.getBoolean("isTransmitting"))
            if (params.hasKey("speakerCallsign")) {
                putExtra("speakerCallsign", params.getString("speakerCallsign"))
            }
        }
        reactCtx.startService(intent)
        promise.resolve(null)
    }

    @ReactMethod
    fun playTacticalToneBase64(wavBase64: String, promise: Promise) {
        val intent = Intent(reactCtx, SamPttForegroundService::class.java).apply {
            action = SamPttForegroundService.ACTION_PLAY_TONE
            putExtra("wavBase64", wavBase64)
        }
        reactCtx.startService(intent)
        promise.resolve(null)
    }

    @ReactMethod
    fun setSpeakerphoneRoute(enabled: Boolean, promise: Promise) {
        val intent = Intent(reactCtx, SamPttForegroundService::class.java).apply {
            action = SamPttForegroundService.ACTION_SET_SPEAKER
            putExtra("enabled", enabled)
        }
        reactCtx.startService(intent)
        promise.resolve(null)
    }

    @ReactMethod
    fun getBatteryLevel(promise: Promise) {
        val bm = reactCtx.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
        val pct = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
        promise.resolve(if (pct in 0..100) pct else 100)
    }

    @ReactMethod
    fun requestBatteryOptimizationExemption(promise: Promise) {
        val pm = reactCtx.getSystemService(Context.POWER_SERVICE) as PowerManager
        if (!pm.isIgnoringBatteryOptimizations(reactCtx.packageName)) {
            val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                data = Uri.parse("package:${reactCtx.packageName}")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            reactCtx.startActivity(intent)
        }
        promise.resolve(null)
    }

    @ReactMethod
    fun addListener(@Suppress("UNUSED_PARAMETER") eventName: String) {}

    @ReactMethod
    fun removeListeners(@Suppress("UNUSED_PARAMETER") count: Int) {}

    private fun sendEvent(eventName: String, params: Map<String, String>?) {
        if (!reactCtx.hasActiveReactInstance()) return
        val map = Arguments.createMap()
        params?.forEach { (k, v) -> map.putString(k, v) }
        reactCtx
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit(eventName, map)
    }

    companion object {
        @Volatile
        private var activeInstance: SamPttModule? = null

        fun emitLockScreenPttDown() {
            activeInstance?.sendEvent("SamLockScreenPttDown", null)
        }

        fun emitLockScreenPttUp() {
            activeInstance?.sendEvent("SamLockScreenPttUp", null)
        }

        fun emitPushWakeReceived(data: Map<String, String>) {
            activeInstance?.sendEvent("SamPushWakeReceived", data)
        }
    }
}
