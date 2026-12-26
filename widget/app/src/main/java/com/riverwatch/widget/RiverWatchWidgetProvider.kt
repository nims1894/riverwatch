package com.riverwatch.widget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.IntentFilter
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Typeface
import android.os.Build
import android.app.KeyguardManager
import android.os.PowerManager
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import java.util.UUID
import android.util.Log
import android.widget.RemoteViews
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.concurrent.Executors

class RiverWatchWidgetProvider : AppWidgetProvider() {

    override fun onEnabled(context: Context) {
        super.onEnabled(context)
        ensureRepeatingSchedule(context)
    }

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        appWidgetIds.forEach { widgetId ->
            appWidgetManager.updateAppWidget(widgetId, buildViews(context, widgetId))
        }

        // 최초 자동 실행 전에는 1분 repeating으로 실행 기회를 확보하고,
        // 한 번이라도 실제 갱신 트리거가 들어온 뒤에는 10분 repeating을 유지한다.
        ensureRepeatingSchedule(context)
    }

    override fun onAppWidgetOptionsChanged(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int,
        newOptions: android.os.Bundle
    ) {
        super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions)
        appWidgetManager.updateAppWidget(appWidgetId, buildViews(context, appWidgetId))
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)

        if (intent.action in listOf(ACTION_USER_PRESENT_FALLBACK, ACTION_MANUAL_SYNC, ACTION_AUTO_RETRY) && !WidgetAuth.hasSession(context)) {
            cancelSchedule(context)
            renderAll(context)
            return
        }
        when (intent.action) {

            ACTION_USER_PRESENT_FALLBACK -> {
                Log.i(DIAG_TAG, "RW_ALARM RECEIVED")

                // repeating Alarm Broadcast가 실제 RiverWatch까지 도착한 순간
                // bootstrap 1분 반복을 종료하고 다음 10분 벽시계 슬롯부터 다시 반복 예약한다.
                enterSteadyRepeatingMode(context)

                Log.i(DIAG_TAG, "RW_ALARM ACTIVE=${isDeviceInActiveUse(context)}")
                // Keep an unfinished failure-recovery cycle instead of resetting its count.
                if (!resumePendingRetry(context)) {
                    manualRefreshAsync(context, beginAutoCycle(context), 0)
                }
            }

            ACTION_AUTO_RETRY -> {
                val cycle = intent.getStringExtra(EXTRA_RETRY_CYCLE) ?: return
                val retry = intent.getIntExtra(EXTRA_RETRY_NUMBER, -1)
                if (claimRetry(context, cycle, retry)) {
                    Log.i(DIAG_TAG, "RW_FAILURE RECOVERY via manual refresh retry=$retry")
                    manualRefreshAsync(context, cycle, retry)
                }
            }

            ACTION_MANUAL_SYNC -> {
                invalidateAutoCycle(context)
                Log.i(DIAG_TAG, "RW_MANUAL RECEIVED")
                // 수동 REFRESH도 RiverWatch가 실제 실행된 것이므로
                // 기존 자동 스케줄을 지우고 다음 10분 벽시계 슬롯부터 반복 예약한다.
                enterSteadyRepeatingMode(context)
                manualRefreshAsync(context)
            }

            Intent.ACTION_BOOT_COMPLETED -> {
                ensureRepeatingSchedule(context)
            }
        }
    }

    /**
     * All attempts, including physical REFRESH and failure recovery, use this
     * exact path. Automatic attempts have a cycle ID; manual presses do not.
     * The same persisted flag that draws ! drives the retry decision.
     */
    private fun manualRefreshAsync(context: Context, cycle: String? = null, retry: Int = 0) {
        val appContext = context.applicationContext
        val pendingResult = goAsync()
        EXECUTOR.execute {
            try {
                if (cycle != null && !isCurrentAutoCycle(appContext, cycle)) return@execute
                Log.i(DIAG_TAG, "RW_API START source=${if (cycle == null) "manual" else "automatic"} retry=$retry")
                // No automatic-only connectivity precheck: try the same API as REFRESH.
                val snapshot = fetchSnapshot(appContext)
                synchronized(RETRY_LOCK) {
                    if (cycle != null && !isCurrentAutoCycle(appContext, cycle)) return@synchronized
                    saveSnapshot(appContext, snapshot)
                    markAutoAttempt(appContext, success = true)
                    if (cycle != null) invalidateAutoCycle(appContext)
                    renderAll(appContext)
                    Log.i(DIAG_TAG, "RW_API SUCCESS")
                }
            } catch (_: WidgetAuth.LoginRequired) {
                synchronized(RETRY_LOCK) {
                    if (cycle == null || isCurrentAutoCycle(appContext, cycle)) clearSession(appContext)
                }
            } catch (error: Exception) {
                synchronized(RETRY_LOCK) {
                    if (cycle != null && !isCurrentAutoCycle(appContext, cycle)) return@synchronized
                    Log.w(DIAG_TAG, "RW_API FAIL retry=$retry type=${error.javaClass.simpleName}")
                    // Publish the ! status immediately; check the same state at retry time.
                    markAutoAttempt(appContext, success = false)
                    if (cycle != null) {
                        if (retry < MAX_AUTO_RETRIES && hasRefreshFailure(appContext)) {
                            scheduleAutoRetry(appContext, cycle, retry + 1)
                        } else {
                            invalidateAutoCycle(appContext)
                        }
                    }
                    renderAll(appContext)
                }
            } finally {
                pendingResult.finish()
            }
        }
    }

    private fun hasRefreshFailure(context: Context): Boolean {
        val p = prefs(context)
        return p.getLong(KEY_LAST_AUTO_ATTEMPT_AT, 0L) > 0L &&
            !p.getBoolean(KEY_LAST_AUTO_ATTEMPT_OK, true)
    }

    private fun beginAutoCycle(context: Context): String = synchronized(RETRY_LOCK) {
        invalidateAutoCycle(context)
        val cycle = UUID.randomUUID().toString()
        prefs(context).edit().putString(KEY_RETRY_CYCLE, cycle).apply()
        cycle
    }

    private fun isCurrentAutoCycle(context: Context, cycle: String): Boolean =
        prefs(context).getString(KEY_RETRY_CYCLE, null) == cycle

    private fun retryIntent(context: Context, cycle: String, retry: Int) =
        Intent(context, RiverWatchWidgetProvider::class.java).apply {
            action = ACTION_AUTO_RETRY
            putExtra(EXTRA_RETRY_CYCLE, cycle)
            putExtra(EXTRA_RETRY_NUMBER, retry)
        }

    private fun scheduleAutoRetry(context: Context, cycle: String, retry: Int) {
        prefs(context).edit().putInt(KEY_RETRY_PENDING, retry).apply()
        registerUnlockReceiver(context)
        armRetry(context, cycle, retry)
    }

    // While locked, preserve the attempt without polling the network. The
    // non-wakeup alarm is a backup for process death; USER_PRESENT resumes
    // the pending failure after unlock when our process is still resident.
    private fun armRetry(context: Context, cycle: String, retry: Int) {
        RETRY_RUNNABLE?.let { MAIN_HANDLER.removeCallbacks(it) }
        RETRY_RUNNABLE = null
        val intent = retryIntent(context, cycle, retry)
        val active = isDeviceInActiveUse(context)
        val manager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val pending = PendingIntent.getBroadcast(context, REQUEST_RETRY, intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val delay = if (active) RETRY_DELAY_MS else LOCKED_RETRY_FALLBACK_MS
        manager.set(AlarmManager.ELAPSED_REALTIME, SystemClock.elapsedRealtime() + delay, pending)
        if (active) {
            val task = Runnable {
                if (isCurrentAutoCycle(context, cycle) && hasRefreshFailure(context)) {
                    context.sendBroadcast(intent)
                }
            }
            RETRY_RUNNABLE = task
            MAIN_HANDLER.postDelayed(task, RETRY_DELAY_MS)
        }
    }

    private fun resumePendingRetry(context: Context): Boolean = synchronized(RETRY_LOCK) {
        val appContext = context.applicationContext
        val cycle = prefs(appContext).getString(KEY_RETRY_CYCLE, null) ?: return@synchronized false
        val retry = prefs(appContext).getInt(KEY_RETRY_PENDING, 0)
        if (!WidgetAuth.hasSession(appContext) || !hasRefreshFailure(appContext) ||
            retry !in 1..MAX_AUTO_RETRIES) return@synchronized false
        registerUnlockReceiver(appContext)
        armRetry(appContext, cycle, retry)
        true
    }

    private fun claimRetry(context: Context, cycle: String, retry: Int): Boolean = synchronized(RETRY_LOCK) {
        if (retry !in 1..MAX_AUTO_RETRIES || !isCurrentAutoCycle(context, cycle) ||
            prefs(context).getInt(KEY_RETRY_PENDING, 0) != retry ||
            !hasRefreshFailure(context)) return@synchronized false
        if (!isDeviceInActiveUse(context)) {
            // Do not consume an attempt while the display is off or the keyguard is locked.
            registerUnlockReceiver(context)
            armRetry(context.applicationContext, cycle, retry)
            return@synchronized false
        }
        prefs(context).edit().remove(KEY_RETRY_PENDING).apply()
        RETRY_RUNNABLE?.let { MAIN_HANDLER.removeCallbacks(it) }
        RETRY_RUNNABLE = null
        (context.getSystemService(Context.ALARM_SERVICE) as AlarmManager)
            .cancel(alarmPendingIntent(context, ACTION_AUTO_RETRY, REQUEST_RETRY))
        true
    }

    private fun registerUnlockReceiver(context: Context) {
        if (UNLOCK_REGISTERED) return
        val app = context.applicationContext
        val filter = IntentFilter(Intent.ACTION_USER_PRESENT)
        try {
            if (Build.VERSION.SDK_INT >= 33) {
                app.registerReceiver(UNLOCK_RECEIVER, filter, Context.RECEIVER_NOT_EXPORTED)
            } else {
                app.registerReceiver(UNLOCK_RECEIVER, filter)
            }
            UNLOCK_REGISTERED = true
        } catch (error: Exception) {
            Log.w(DIAG_TAG, "RW_UNLOCK registration failed type=${error.javaClass.simpleName}")
        }
    }

    private fun invalidateAutoCycle(context: Context) = synchronized(RETRY_LOCK) {
        prefs(context).edit().remove(KEY_RETRY_CYCLE).remove(KEY_RETRY_PENDING).apply()
        RETRY_RUNNABLE?.let { MAIN_HANDLER.removeCallbacks(it) }
        RETRY_RUNNABLE = null
        (context.getSystemService(Context.ALARM_SERVICE) as AlarmManager)
            .cancel(alarmPendingIntent(context, ACTION_AUTO_RETRY, REQUEST_RETRY))
        if (UNLOCK_REGISTERED) {
            try { context.applicationContext.unregisterReceiver(UNLOCK_RECEIVER) } catch (_: Exception) {}
            UNLOCK_REGISTERED = false
        }
    }

    private fun fetchSnapshot(context: Context): Snapshot = parseSnapshot(WidgetAuth.snapshot(context))

    private fun parseSnapshot(json: JSONObject): Snapshot {
        return Snapshot(
            snapshotDate = json.optString("snapshotDate", ""),
            voyageLogDate = json.optString("voyageLogDate", ""),
            dDay = json.getInt("dDay"),
            etaDays = if (json.has("etaDays") && !json.isNull("etaDays")) json.getInt("etaDays") else null,
            etaGapDays = json.getInt("etaGapDays"),
            state = json.getString("state"),
            trend = json.getString("trend"),
            dailyTrendPct = readDailyTrendPct(json),
            etaDate = json.optString("etaDate", "")
        )
    }

    private fun clearSession(context: Context) {
        WidgetAuth.clear(context)
        prefs(context).edit().clear().commit()
        cancelSchedule(context)
        renderAll(context)
    }

    private fun saveSnapshot(context: Context, snapshot: Snapshot) {
        val editor = prefs(context).edit()
            .putBoolean(KEY_HAS_DATA, true)
            .putString(KEY_SNAPSHOT_DATE, snapshot.snapshotDate)
            .putString(KEY_VOYAGE_LOG_DATE, snapshot.voyageLogDate)
            .putInt(KEY_DDAY, snapshot.dDay)
            .putInt(KEY_ETA_GAP, snapshot.etaGapDays)
            .putString(KEY_STATE, snapshot.state)
            .putString(KEY_TREND, snapshot.trend)
            .putString(KEY_ETA_DATE, snapshot.etaDate)
            .putLong(KEY_LAST_GOOD_AT, System.currentTimeMillis())

        if (snapshot.dailyTrendPct != null) {
            editor.putString(KEY_DAILY_TREND_PCT, snapshot.dailyTrendPct.toString())
        } else editor.remove(KEY_DAILY_TREND_PCT)

        editor.apply()
    }

    private fun markAutoAttempt(context: Context, success: Boolean) {
        prefs(context).edit()
            .putLong(KEY_LAST_AUTO_ATTEMPT_AT, System.currentTimeMillis())
            .putBoolean(KEY_LAST_AUTO_ATTEMPT_OK, success)
            .apply()
    }

    private fun buildViews(context: Context, appWidgetId: Int): RemoteViews {
        val p = prefs(context)
        val authenticated = WidgetAuth.hasSession(context)
        val hasData = authenticated && p.getBoolean(KEY_HAS_DATA, false)

        val dDay = if (hasData) p.getInt(KEY_DDAY, 0) else null
        val etaGap = if (hasData) p.getInt(KEY_ETA_GAP, 0) else null
        val etaDate = if (hasData) p.getString(KEY_ETA_DATE, null) else null
        val state = if (hasData) p.getString(KEY_STATE, null) else null
        val trend = if (hasData) p.getString(KEY_TREND, null) else null
        val dailyTrendPct = if (hasData) {
            p.getString(KEY_DAILY_TREND_PCT, null)?.toDoubleOrNull()
        } else {
            null
        }
        val lastGoodAt = if (hasData) p.getLong(KEY_LAST_GOOD_AT, 0L) else 0L
        val lastAutoAttemptAt = p.getLong(KEY_LAST_AUTO_ATTEMPT_AT, 0L)
        val lastAutoAttemptOk = p.getBoolean(KEY_LAST_AUTO_ATTEMPT_OK, true)

        val views = RemoteViews(context.packageName, R.layout.riverwatch_widget)

        // Render the entire PPT composition into one square bitmap. The ImageView
        // stretches this canonical canvas to the launcher's real 2x2 bounds, so
        // the composition is based on percentages rather than guessed dp sizes.
        views.setImageViewBitmap(
            R.id.widget_canvas,
            renderWidgetBitmap(
                context = context,
                authenticated = authenticated,
                dDay = dDay,
                etaGap = etaGap,
                etaDate = etaDate,
                state = state,
                trend = trend,
                dailyTrendPct = dailyTrendPct,
                lastGoodAt = lastGoodAt,
                lastAutoAttemptAt = lastAutoAttemptAt,
                lastAutoAttemptOk = lastAutoAttemptOk,
                outputSize = widgetBitmapSize(context, appWidgetId)
            )
        )

        // Tapping the widget body opens the installed RiverWatch PWA/WebAPK first.
        // This mirrors launching RiverWatch from its home-screen icon: if its task is
        // already alive Android brings that task back to the foreground, preserving
        // the current page. Only when no dedicated installed web app can be found do
        // we fall back to opening the root URL in the browser.
        val openRiverWatchIntent = if (authenticated) Intent(context, WidgetOpenActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) else Intent(context, WidgetLoginActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val openRiverWatchPendingIntent = PendingIntent.getActivity(
            context,
            REQUEST_OPEN_RIVERWATCH,
            openRiverWatchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        views.setOnClickPendingIntent(R.id.widget_canvas, openRiverWatchPendingIntent)

        val manualRefreshIntent = Intent(context, RiverWatchWidgetProvider::class.java).apply {
            action = ACTION_MANUAL_SYNC
        }
        val manualRefreshPendingIntent = PendingIntent.getBroadcast(
            context,
            REQUEST_MANUAL,
            manualRefreshIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        // Only the lower-right REFRESH hit area triggers a manual refresh.
        views.setOnClickPendingIntent(R.id.refresh_text, if (authenticated) manualRefreshPendingIntent else openRiverWatchPendingIntent)

        return views
    }

    /**
     * Compact, static HUD snapshot. Draw once per existing widget update.
     * Layout uses an adaptive logical canvas; the radar stays circular and the
     * footer is anchored independently of the wind indicator.
     */
    private fun renderWidgetBitmap(
        context: Context,
        authenticated: Boolean,
        dDay: Int?,
        etaGap: Int?,
        etaDate: String?,
        state: String?,
        trend: String?,
        dailyTrendPct: Double?,
        lastGoodAt: Long,
        lastAutoAttemptAt: Long,
        lastAutoAttemptOk: Boolean,
        outputSize: Pair<Int, Int>
    ): Bitmap {
        val (outputWidth, outputHeight) = outputSize
        val scale = minOf(outputWidth / 290f, outputHeight / 304f)
        val w = outputWidth / scale
        val h = outputHeight / scale
        val bitmap = Bitmap.createBitmap(outputWidth, outputHeight, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        canvas.scale(scale, scale)
        val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { isSubpixelText = true }
        val regular = Typeface.create("sans-serif", Typeface.NORMAL)
        val bold = Typeface.create("sans-serif", Typeface.BOLD)
        val heavy = Typeface.create("sans-serif-black", Typeface.NORMAL)
        val white = Color.rgb(234, 248, 255)
        val muted = Color.rgb(202, 222, 234)
        val cyan = Color.rgb(108, 222, 233)
        val key = normalizeToken(state)
        // Same palette and counts as the web header. Angles are illustrative snapshots,
        // not measured bearings. Missing data does not invent a weather condition.
        val tone = when (key) {
            "TAILWIND" -> Color.rgb(82, 227, 190)
            "CALM" -> Color.rgb(105, 201, 236)
            "HEADWIND" -> Color.rgb(248, 196, 119)
            "ROUGH" -> Color.rgb(255, 173, 114)
            "STORM" -> Color.rgb(255, 119, 134)
            else -> muted
        }
        val targetCount = when (key) {
            "CALM" -> 2
            "TAILWIND" -> 3
            "HEADWIND" -> 5
            "ROUGH" -> 7
            "STORM" -> 10
            else -> 0
        }
        val heading = when (key) {
            "TAILWIND" -> 1.5f
            "CALM" -> 0f
            "HEADWIND" -> -5f
            "ROUGH" -> -15f
            "STORM" -> -45f
            else -> 0f
        }
        val tKey = normalizeToken(trend)
        val wind = when (tKey) {
            "STRONG_UP", "UP" -> Color.rgb(178, 235, 86)
            "STABLE" -> Color.rgb(184, 204, 105)
            "DOWN" -> Color.rgb(248, 196, 119)
            "STRONG_DOWN" -> Color.rgb(255, 151, 112)
            else -> muted
        }
        val lit = when (tKey) {
            "STRONG_UP", "STRONG_DOWN" -> 5
            "UP", "DOWN" -> 3
            "STABLE" -> 1
            else -> 0
        }
        val windAngle = when (tKey) {
            "STRONG_UP" -> -90f
            "UP" -> -45f
            "DOWN" -> 45f
            "STRONG_DOWN" -> 90f
            else -> 0f
        }
        fun alpha(color: Int, a: Int) = (color and 0x00FFFFFF) or (a.coerceIn(0,255) shl 24)
        fun fill(color: Int) { p.shader = null; p.style = Paint.Style.FILL; p.color = color }
        fun stroke(color: Int, width: Float = 1f) { p.shader = null; p.style = Paint.Style.STROKE; p.color = color; p.strokeWidth = width }
        fun line(x1: Float, y1: Float, x2: Float, y2: Float, color: Int, width: Float = 1f) {
            stroke(color, width); canvas.drawLine(x1,y1,x2,y2,p)
        }
        fun rounded(l: Float,t: Float,r: Float,b: Float,rad: Float,color: Int, outline: Boolean = false) {
            if (outline) stroke(color, .9f) else fill(color)
            canvas.drawRoundRect(l,t,r,b,rad,rad,p)
        }
        fun textPaint(size: Float,color: Int,face: Typeface = regular) {
            fill(color); p.typeface = face; p.textSize = size; p.textAlign = Paint.Align.LEFT
        }
        fun measure(value: String,size: Float,face: Typeface = regular): Float {
            textPaint(size,white,face); return p.measureText(value)
        }
        fun text(value: String,x: Float,baseline: Float,size: Float,color: Int,face: Typeface = regular,maxWidth: Float = Float.POSITIVE_INFINITY) {
            textPaint(size,color,face)
            val tw = p.measureText(value)
            if (tw > maxWidth && tw > 0f) p.textSize = size * maxWidth / tw
            canvas.drawText(value,x,baseline,p)
        }
        fun centered(value: String,x: Float,y: Float,size: Float,color: Int,face: Typeface = regular) {
            textPaint(size,color,face); p.textAlign = Paint.Align.CENTER
            val fm=p.fontMetrics
            canvas.drawText(value,x,y-(fm.ascent+fm.descent)/2f,p)
            p.textAlign=Paint.Align.LEFT
        }
        fun circle(x: Float,y: Float,r: Float,color: Int,width: Float=1f) {
            stroke(color,width); canvas.drawCircle(x,y,r,p)
        }
        fun dot(x: Float,y: Float,r: Float,color: Int) { fill(color); canvas.drawCircle(x,y,r,p) }

        val inset = 11f
        // Rounded-corner safe inset for the header/footer text only.
        val edgeInset = 18f
        val statusInset = inset + 7f
        val headerBaseline = 28f
        val footerLine = h - 36f
        val footerBaseline = h - 18f
        val middleTop = 124f + (h - 304f) * .65f
        val cx = w - 80f
        val cy = middleTop + 65f
        val radius = 52f
        val leftLimit = cx - radius - 17f
        val hudBg = Color.rgb(8,23,37)
        val outline = Color.rgb(53,83,98)
        canvas.save()
        val clip = android.graphics.Path().apply { addRoundRect(RectF(.5f,.5f,w-.5f,h-.5f),24f,24f,android.graphics.Path.Direction.CW) }
        canvas.clipPath(clip)
        fill(hudBg)
        p.shader = android.graphics.RadialGradient(cx,cy,maxOf(w,h)*.78f,
            intArrayOf(Color.rgb(17,55,70),Color.rgb(10,32,46),hudBg),
            floatArrayOf(0f,.52f,1f),android.graphics.Shader.TileMode.CLAMP)
        canvas.drawRect(0f,0f,w,h,p)
        p.shader = null
        // Static bathymetric grid fades into the text area.
        stroke(Color.WHITE,.65f)
        p.shader = android.graphics.RadialGradient(cx,cy,115f,
            intArrayOf(0x166AC7DB,0x0C6AC7DB,0x006AC7DB),
            floatArrayOf(0f,.55f,1f),android.graphics.Shader.TileMode.CLAMP)
        var gx = (cx % 14f)
        while(gx < w) { canvas.drawLine(gx,middleTop-12f,gx,footerLine-5f,p); gx += 14f }
        var gy = middleTop-12f
        while(gy < footerLine-5f) { canvas.drawLine(maxOf(inset,cx-115f),gy,w,gy,p); gy += 14f }
        p.shader = null
        rounded(.5f,.5f,w-.5f,h-.5f,24f,outline,true)

        // Header: keep stale/failed refresh marker from the existing implementation.
        val failed = !lastAutoAttemptOk && lastAutoAttemptAt > 0L
        val time = lastUpdateTimeOnly(if(failed) lastAutoAttemptAt else lastGoodAt)
        val timeDisplay = if(failed) time.replace(':','!') else time
        val updated = if (authenticated) "UPDATED " + timeDisplay else "LOCKED"
        dot(edgeInset+5f,headerBaseline-5f,4.5f,cyan)
        circle(edgeInset+5f,headerBaseline-5f,6.5f,alpha(cyan,125),.8f)
        text("RV Koru",edgeInset+15f,headerBaseline,17f,white,bold)
        val updateSize=13.5f
        text(updated,w-edgeInset-measure(updated,updateSize,bold),headerBaseline,updateSize,if(failed) Color.rgb(255,173,114) else muted,bold)
        line(inset,38f,w-inset,38f,outline,.8f)

        text(if(authenticated) "TIME LEFT" else "AUTHENTICATION",inset,58f,15.5f,muted,bold)
        text(if(authenticated) WidgetLabConfig.dDayDisplay(dDay) else "SIGN IN",inset,112f,if(authenticated) 63f else 44f,white,heavy,w-2*inset)

        // WIND remains within its own column, while the STATE badge is painted
        // after the radar so a long label may safely cover the compass edge.
        text("STATE",statusInset,middleTop+12f,15f,muted,bold)
        val stateText = if(targetCount > 0) key else "—"
        val badgeWidth=minOf(w*.68f,w-2*statusInset,measure(stateText,22f,bold)+27f)
        text("WIND",statusInset,middleTop+76f,15f,muted,bold)
        val wx=statusInset+14f
        val wy=middleTop+98f
        circle(wx,wy,13.5f,wind,1.4f)
        if (lit > 0) {
            canvas.save(); canvas.translate(wx,wy); canvas.rotate(windAngle)
            line(-7f,0f,7f,0f,wind,2.2f)
            line(2f,-5f,7f,0f,wind,2.2f); line(2f,5f,7f,0f,wind,2.2f)
            canvas.restore()
        } else line(wx-4f,wy,wx+4f,wy,wind)
        val speedText = WidgetLabConfig.dailyTrendDisplay(dailyTrendPct)
        val valueX = statusInset+32f
        val unit="m/sec"
        val unitSize=12.5f
        val unitWidth=measure(unit,unitSize)
        val valueRoom=maxOf(18f,leftLimit-valueX-unitWidth-4f)
        val valueSize=minOf(28f,28f*valueRoom/maxOf(1f,measure(speedText,28f,bold)))
        text(speedText,valueX,wy+8f,valueSize,wind,bold,valueRoom)
        text(unit,valueX+measure(speedText,valueSize,bold)+4f,wy+8f,unitSize,muted)
        val segWidth=minOf(13f,(leftLimit-valueX-12f)/5f).coerceAtLeast(4f)
        for(i in 0 until 5) {
            val x=valueX+i*(segWidth+3f)
            rounded(x,middleTop+120f,x+segWidth,middleTop+129f,1.4f,if(i<lit) wind else Color.rgb(44,70,84))
        }

        // Compass and decorative targets are a single snapshot. No timers, services,
        // runtime animation frames, or additional network requests.
        fill(Color.rgb(11,34,50)); canvas.drawCircle(cx,cy,radius,p)
        for(r in floatArrayOf(radius*.32f,radius*.58f,radius*.82f,radius)) circle(cx,cy,r,alpha(if(r==radius) muted else cyan,if(r==radius) 210 else 85),if(r==radius) 1.2f else .95f)
        line(cx-radius,cy,cx+radius,cy,alpha(muted,130),.95f)
        line(cx,cy-radius,cx,cy+radius,alpha(muted,130),.95f)
        // Phase advances only when the last successful data snapshot changes.
        val phase = ((lastGoodAt / 60000L) % 360).toFloat()
        val scan = (phase - 30f) % 360f
        val disk=RectF(cx-radius,cy-radius,cx+radius,cy+radius)
        if(targetCount>0) {
            for(i in 0 until 14) {
                fill(alpha(tone, 3+(14-i)*2))
                canvas.drawArc(disk,scan-(i+1)*3.5f,3.6f,true,p)
            }
            val sr=Math.toRadians(scan.toDouble())
            line(cx,cy,cx+(kotlin.math.cos(sr)*radius).toFloat(),cy+(kotlin.math.sin(sr)*radius).toFloat(),alpha(tone,230),1.3f)
        }
        for(i in 0 until 48) {
            val angle=i*Math.PI/24
            val inner=radius-(if(i%6==0) 5f else 2.4f)
            val c=kotlin.math.cos(angle).toFloat(); val s=kotlin.math.sin(angle).toFloat()
            line(cx+c*inner,cy+s*inner,cx+c*radius,cy+s*radius,alpha(muted,if(i%6==0) 240 else 155),if(i%6==0) 1.4f else .9f)
        }
        centered("N",cx,cy-radius-10f,13.5f,muted,bold)
        centered("E",cx+radius+10f,cy,13.5f,muted,bold)
        centered("S",cx,cy+radius+10f,13.5f,muted,bold)
        centered("W",cx-radius-10f,cy,13.5f,muted,bold)
        for(i in 0 until targetCount) {
            val seed=i*2.399963229728653
            val angle=seed+Math.toRadians(phase.toDouble())*(if(i%2==0) .79 else -.57)
            val distance=radius*(.40f+(i%4)*.115f+(.045*kotlin.math.sin(seed+phase*.09)).toFloat())
            val x=cx+(kotlin.math.cos(angle)*distance).toFloat()
            val y=cy+(kotlin.math.sin(angle)*distance).toFloat()
            val age=((Math.toRadians(scan.toDouble())-angle)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)
            val glow=kotlin.math.exp(-age*1.7)
            dot(x,y,1.3f+(.85*glow).toFloat(),alpha(if(glow>.55) white else tone,(115+140*glow).toInt()))
        }
        canvas.save();canvas.translate(cx,cy);canvas.rotate(heading)
        val arrow=android.graphics.Path().apply { moveTo(17f,0f);lineTo(-12f,-10f);lineTo(-5f,0f);lineTo(-12f,10f);close() }
        fill(Color.rgb(137,235,249));canvas.drawPath(arrow,p)
        stroke(Color.rgb(137,235,249),1.1f);canvas.drawPath(arrow,p);canvas.restore()

        // Foreground state badge: opaque base hides any radar geometry beneath
        // long labels, then the original tint, border, dot and text are painted.
        rounded(statusInset,middleTop+19f,statusInset+badgeWidth,middleTop+50f,5f,hudBg)
        rounded(statusInset,middleTop+19f,statusInset+badgeWidth,middleTop+50f,5f,alpha(tone,27))
        rounded(statusInset,middleTop+19f,statusInset+badgeWidth,middleTop+50f,5f,alpha(tone,215),true)
        dot(statusInset+10f,middleTop+34.5f,3.8f,tone)
        text(stateText,statusInset+18f,middleTop+42f,22f,tone,bold,badgeWidth-22f)

        // Footer is isolated; shrink long date/gap strings within their available
        // width rather than moving onto the refresh control.
        line(inset,footerLine,w-inset,footerLine,outline,.8f)
        val refresh=if(authenticated) "REFRESH" else "SIGN IN"
        val refreshX=w-edgeInset-measure(refresh,13.5f,bold)
        val iconX=refreshX-10f
        stroke(cyan,1.1f); canvas.drawArc(RectF(iconX-3.7f,footerBaseline-8f,iconX+3.7f,footerBaseline-.6f),-55f,292f,false,p)
        line(iconX+3.5f,footerBaseline-7.2f,iconX+3.6f,footerBaseline-4.5f,cyan,1f)
        line(iconX+3.6f,footerBaseline-4.5f,iconX+1f,footerBaseline-4.8f,cyan,1f)
        text(refresh,refreshX,footerBaseline,13.5f,cyan,bold)
        val date=WidgetLabConfig.etaDateDisplay(etaDate)
        val gap=WidgetLabConfig.etaFooterGapDisplay(etaGap)
        val etaRoom=iconX-edgeInset-10f
        val etaTotal=measure("ETA ",14f,bold)+measure(date,14f,bold)+measure(" "+gap,14f)
        val etaSize=minOf(14f,14f*etaRoom/maxOf(1f,etaTotal))
        text("ETA ",edgeInset,footerBaseline,etaSize,muted,bold)
        val dateX=edgeInset+measure("ETA ",etaSize,bold)
        text(date,dateX,footerBaseline,etaSize,white,bold)
        text(" "+gap,dateX+measure(date,etaSize,bold),footerBaseline,etaSize,if((etaGap?:0)>0) Color.rgb(255,193,139) else if((etaGap?:0)<0) wind else muted)
        canvas.restore()
        return bitmap
    }

    private fun readDailyTrendPct(json: JSONObject): Double? {
        fun parseValue(key: String): Double? {
            if (!json.has(key) || json.isNull(key)) return null
            val raw = json.opt(key)
            return when (raw) {
                is Number -> {
                    val number = raw.toDouble()
                    if (!number.isFinite()) null
                    else if (key == "dailyTrend") number * 100.0
                    else number
                }
                is String -> {
                    val text = raw.trim()
                    val percentText = text.endsWith("%")
                    val number = text.removeSuffix("%").trim().toDoubleOrNull()
                    if (number != null && number.isFinite()) {
                        if (key == "dailyTrend" && !percentText) number * 100.0 else number
                    } else null
                }
                else -> null
            }
        }

        return parseValue("dailyTrendPct")
            ?: parseValue("DailyTrendPct")
            ?: parseValue("dailyTrendPercent")
            ?: parseValue("dailyTrend")
            ?: parseValue("DailyTrend")
    }

    private fun lastUpdateTimeOnly(timestamp: Long): String {
        if (timestamp <= 0L) return "—"
        return SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date(timestamp))
    }

    private fun widgetBitmapSize(context: Context, appWidgetId: Int): Pair<Int, Int> {
        val manager = AppWidgetManager.getInstance(context)
        val options = manager.getAppWidgetOptions(appWidgetId)
        val widthDp = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0)
        val heightDp = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0)

        if (widthDp <= 0 || heightDp <= 0) return 500 to 500

        // Match the bitmap aspect ratio to the real launcher-provided widget bounds,
        // while keeping the bitmap safely below Binder limits.
        val longSide = 500f
        return if (widthDp >= heightDp) {
            val width = longSide.toInt()
            val height = (longSide * heightDp / widthDp.toFloat()).toInt().coerceIn(180, 500)
            width to height
        } else {
            val height = longSide.toInt()
            val width = (longSide * widthDp / heightDp.toFloat()).toInt().coerceIn(180, 500)
            width to height
        }
    }

    private fun renderAll(context: Context) {
        val manager = AppWidgetManager.getInstance(context)
        val component = ComponentName(context, RiverWatchWidgetProvider::class.java)
        val ids = manager.getAppWidgetIds(component)
        if (ids.isEmpty()) return

        ids.forEach { widgetId ->
            manager.updateAppWidget(widgetId, buildViews(context, widgetId))
        }
    }

    private fun stateDrawableFor(state: String?): Int = when (normalizeToken(state)) {
        "TAILWIND" -> R.drawable.state_tailwind
        "CALM" -> R.drawable.state_calm
        "HEADWIND" -> R.drawable.state_headwind
        "ROUGH" -> R.drawable.state_rough
        "STORM" -> R.drawable.state_storm
        else -> R.drawable.state_calm
    }

    private fun windDrawableFor(trend: String?): Int = when (normalizeToken(trend)) {
        "STRONG_UP" -> R.drawable.wind_str_up
        "UP" -> R.drawable.wind_up
        "STABLE" -> R.drawable.wind_stable
        "DOWN" -> R.drawable.wind_down
        "STRONG_DOWN" -> R.drawable.wind_str_down
        else -> R.drawable.wind_stable
    }

    private fun indicatorDrawableFor(trend: String?): Int = when (normalizeToken(trend)) {
        "STRONG_UP" -> R.drawable.indicator_str_up
        "UP" -> R.drawable.indicator_up
        "STABLE" -> R.drawable.indicator_stable
        "DOWN" -> R.drawable.indicator_down
        "STRONG_DOWN" -> R.drawable.indicator_str_down
        else -> R.drawable.indicator_stable
    }

    private fun windColorFor(trend: String?): Int = when (normalizeToken(trend)) {
        "STRONG_UP" -> Color.rgb(34, 197, 94)    // #22C55E
        "UP" -> Color.rgb(163, 230, 53)          // #A3E635
        "STABLE" -> Color.rgb(212, 229, 44)      // #D4E52C
        "DOWN" -> Color.rgb(250, 204, 21)        // #FACC15
        "STRONG_DOWN" -> Color.rgb(245, 158, 11) // #F59E0B
        else -> Color.rgb(212, 229, 44)
    }

    private fun normalizeToken(value: String?): String =
        value?.trim()?.uppercase(Locale.US)?.replace("-", "_")?.replace(" ", "_").orEmpty()

    private fun lastUpdateDisplay(timestamp: Long): String {
        if (timestamp <= 0L) return "UPDATED —"
        val time = SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date(timestamp))
        return "UPDATED $time"
    }

    private fun ensureRepeatingSchedule(context: Context) {
        if (!WidgetAuth.hasSession(context)) { cancelSchedule(context); return }
        val bootstrapComplete = prefs(context).getBoolean(KEY_BOOTSTRAP_COMPLETE, false)
        if (bootstrapComplete) {
            scheduleSteadyRepeating(context)
        } else {
            scheduleBootstrapRepeating(context)
        }
    }

    private fun enterSteadyRepeatingMode(context: Context) {
        prefs(context).edit()
            .putBoolean(KEY_BOOTSTRAP_COMPLETE, true)
            .apply()
        scheduleSteadyRepeating(context)
    }

    private fun scheduleBootstrapRepeating(context: Context) {
        scheduleAlignedRepeating(
            context = context,
            slotMs = BOOTSTRAP_INTERVAL_MS
        )
    }

    private fun scheduleSteadyRepeating(context: Context) {
        scheduleAlignedRepeating(
            context = context,
            slotMs = REFRESH_INTERVAL_MS
        )
    }

    private fun scheduleAlignedRepeating(context: Context, slotMs: Long) {
        if (!WidgetAuth.hasSession(context) || AppWidgetManager.getInstance(context).getAppWidgetIds(ComponentName(context, RiverWatchWidgetProvider::class.java)).isEmpty()) { cancelSchedule(context); return }
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager

        // 과거 버전의 예약이 남아 있어도 현재 RiverWatch 자동 스케줄 하나만 유지한다.
        alarmManager.cancel(alarmPendingIntent(context, ACTION_HOURLY_SYNC_LEGACY, REQUEST_HOURLY))

        val pendingIntent = alarmPendingIntent(context, ACTION_USER_PRESENT_FALLBACK, REQUEST_FALLBACK)
        alarmManager.cancel(pendingIntent)

        // 현재 시각의 '다음' 벽시계 슬롯으로 올림.
        // 예: 07:37:23 + 1분 슬롯 -> 07:38:00
        //     07:41:22 + 10분 슬롯 -> 07:50:00
        val now = System.currentTimeMillis()
        val nextSlot = ((now / slotMs) + 1L) * slotMs

        // RTC(non-wakeup) repeating.
        // Android의 inexact/batching 정책 때문에 실제 Broadcast 전달은 목표 시각보다 늦을 수 있다.
        alarmManager.setInexactRepeating(
            AlarmManager.RTC,
            nextSlot,
            slotMs,
            pendingIntent
        )
    }

    override fun onDisabled(context: Context) {
        cancelSchedule(context)
        super.onDisabled(context)
    }

    private fun cancelSchedule(context: Context) {
        invalidateAutoCycle(context)
        val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        alarms.cancel(alarmPendingIntent(context,ACTION_HOURLY_SYNC_LEGACY,REQUEST_HOURLY))
        alarms.cancel(alarmPendingIntent(context,ACTION_USER_PRESENT_FALLBACK,REQUEST_FALLBACK))
    }

    private fun isDeviceInActiveUse(context: Context): Boolean {
        val powerManager = context.getSystemService(Context.POWER_SERVICE) as PowerManager
        val keyguardManager = context.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
        return powerManager.isInteractive && !keyguardManager.isKeyguardLocked
    }

    private fun alarmPendingIntent(context: Context, action: String, requestCode: Int): PendingIntent {
        val intent = Intent(context, RiverWatchWidgetProvider::class.java).apply {
            this.action = action
        }

        return PendingIntent.getBroadcast(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun prefs(context: Context) =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    private data class Snapshot(
        val snapshotDate: String,
        val voyageLogDate: String,
        val dDay: Int,
        val etaDays: Int?,
        val etaGapDays: Int,
        val state: String,
        val trend: String,
        val dailyTrendPct: Double?,
        val etaDate: String
    )

    companion object {
        private const val PREFS_NAME = "riverwatch_secure_widget_snapshot"
        private const val DIAG_TAG = "RiverWatchDiag"

        private const val KEY_HAS_DATA = "has_data"
        private const val KEY_SNAPSHOT_DATE = "snapshot_date"
        private const val KEY_VOYAGE_LOG_DATE = "voyage_log_date"
        private const val KEY_DDAY = "dday"
        private const val KEY_ETA_GAP = "eta_gap"
        private const val KEY_STATE = "state"
        private const val KEY_TREND = "trend"
        private const val KEY_DAILY_TREND_PCT = "daily_trend_pct"
        private const val KEY_ETA_DATE = "eta_date"
        private const val KEY_LAST_GOOD_AT = "last_good_at"
        private const val KEY_LAST_AUTO_ATTEMPT_AT = "last_auto_attempt_at"
        private const val KEY_LAST_AUTO_ATTEMPT_OK = "last_auto_attempt_ok"
        private const val KEY_BOOTSTRAP_COMPLETE = "bootstrap_complete"
        private const val KEY_RETRY_CYCLE = "retry_cycle"
        private const val KEY_RETRY_PENDING = "retry_pending"

        private const val ACTION_HOURLY_SYNC_LEGACY = "com.riverwatch.widget.HOURLY_SYNC"
        private const val ACTION_USER_PRESENT_FALLBACK = "com.riverwatch.widget.USER_PRESENT_FALLBACK"
        private const val ACTION_MANUAL_SYNC = "com.riverwatch.widget.MANUAL_SYNC"
        private const val ACTION_AUTO_RETRY = "com.riverwatch.widget.AUTO_RETRY"
        private const val EXTRA_RETRY_CYCLE = "retry_cycle_id"
        private const val EXTRA_RETRY_NUMBER = "retry_number"

        private const val REQUEST_HOURLY = 2200
        private const val REQUEST_FALLBACK = 2201
        private const val REQUEST_MANUAL = 2190
        private const val REQUEST_RETRY = 2202
        private const val REQUEST_OPEN_RIVERWATCH = 2180
        private const val BOOTSTRAP_INTERVAL_MS = 1L * 60L * 1000L
        private const val REFRESH_INTERVAL_MS = 10L * 60L * 1000L

        private const val MAX_AUTO_RETRIES = 3
        private const val RETRY_DELAY_MS = 5_000L
        private const val LOCKED_RETRY_FALLBACK_MS = 30_000L
        private val RETRY_LOCK = Any()
        private val MAIN_HANDLER = Handler(Looper.getMainLooper())
        private var RETRY_RUNNABLE: Runnable? = null
        private var UNLOCK_REGISTERED = false
        private val UNLOCK_RECEIVER = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) {
                if (intent.action == Intent.ACTION_USER_PRESENT) {
                    RiverWatchWidgetProvider().resumePendingRetry(context.applicationContext)
                }
            }
        }
        private val EXECUTOR = Executors.newSingleThreadExecutor()

        fun loginAccount(context: Context, email: String, password: String, callback: (Boolean)->Unit) {
            val app = context.applicationContext
            EXECUTOR.execute {
                val provider = RiverWatchWidgetProvider()
                try {
                    val snapshot = provider.parseSnapshot(WidgetAuth.login(app,email,password))
                    provider.prefs(app).edit().clear().commit()
                    provider.saveSnapshot(app,snapshot)
                    provider.markAutoAttempt(app,true)
                    provider.enterSteadyRepeatingMode(app)
                    provider.renderAll(app)
                    callback(true)
                } catch (_: Exception) {
                    provider.clearSession(app)
                    callback(false)
                }
            }
        }

        fun logoutAccount(context: Context, callback: ()->Unit) {
            val app = context.applicationContext
            EXECUTOR.execute {
                RiverWatchWidgetProvider().clearSession(app)
                callback()
            }
        }
    }
}
