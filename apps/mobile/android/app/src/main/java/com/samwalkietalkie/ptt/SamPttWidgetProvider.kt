package com.samwalkietalkie.ptt

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import com.samwalkietalkie.R

class SamPttWidgetProvider : AppWidgetProvider() {

    companion object {
        const val ACTION_WIDGET_PTT = "com.samwalkietalkie.ACTION_WIDGET_PTT"
        @Volatile
        private var widgetTxActive = false
    }

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        for (id in appWidgetIds) {
            val views = RemoteViews(context.packageName, R.layout.widget_sam_ptt)
            views.setTextViewText(R.id.widget_channel, SamPttForegroundService.currentChannelSummary)
            views.setTextViewText(
                R.id.widget_ptt_btn,
                if (widgetTxActive) "SOLTAR" else "PTT"
            )

            val toggleIntent = Intent(context, SamPttWidgetProvider::class.java).apply {
                action = ACTION_WIDGET_PTT
            }
            val pending = PendingIntent.getBroadcast(
                context,
                300,
                toggleIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            views.setOnClickPendingIntent(R.id.widget_ptt_btn, pending)
            appWidgetManager.updateAppWidget(id, views)
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action == ACTION_WIDGET_PTT) {
            widgetTxActive = !widgetTxActive
            val svcAction = if (widgetTxActive) {
                SamPttForegroundService.ACTION_LOCKSCREEN_PTT_DOWN
            } else {
                SamPttForegroundService.ACTION_LOCKSCREEN_PTT_UP
            }
            context.startService(
                Intent(context, SamPttForegroundService::class.java).apply { action = svcAction }
            )
            val mgr = AppWidgetManager.getInstance(context)
            val ids = mgr.getAppWidgetIds(
                android.content.ComponentName(context, SamPttWidgetProvider::class.java)
            )
            onUpdate(context, mgr, ids)
        }
    }
}
