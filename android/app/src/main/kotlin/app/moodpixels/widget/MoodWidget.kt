package app.moodpixels.widget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.widget.RemoteViews
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

internal val worker = Executors.newSingleThreadExecutor()
private val saving = AtomicBoolean(false)
private const val FLAGS = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
private const val SAVE = "app.moodpixels.widget.SAVE"
private val buttons = intArrayOf(R.id.sparkly, R.id.cozy, R.id.tired, R.id.sad, R.id.frustrated)
private val plain =
    intArrayOf(
        R.drawable.sparkly,
        R.drawable.cozy,
        R.drawable.tired,
        R.drawable.sad,
        R.drawable.frustrated,
    )
private val marked =
    intArrayOf(
        R.drawable.sparklychecked,
        R.drawable.cozychecked,
        R.drawable.tiredchecked,
        R.drawable.sadchecked,
        R.drawable.frustratedchecked,
    )

class MoodWidget : AppWidgetProvider() {
    override fun onReceive(context: Context, intent: Intent) {
        val app = context.applicationContext
        val face =
            if (intent.action == SAVE)
                Face.entries.getOrNull(intent.getIntExtra("face", -1)) ?: return
            else null
        if (face != null && !saving.compareAndSet(false, true)) return
        val pending = goAsync()
        worker.execute {
            try {
                if (face != null) {
                    runCatching { draw(app, "Saving…") }
                    Account(app).save(CheckIn.now(face))
                }
                draw(app)
            } catch (_: Exception) {
                runCatching { draw(app, "Tap to retry") }
            } finally {
                if (face != null) saving.set(false)
                pending?.finish()
            }
        }
    }

    companion object {
        fun draw(ctx: Context, message: String? = null) {
            val mgr = AppWidgetManager.getInstance(ctx)
            val ids = mgr.getAppWidgetIds(ComponentName(ctx, MoodWidget::class.java))
            val alarm = ctx.getSystemService(AlarmManager::class.java)!!
            val refresh =
                PendingIntent.getBroadcast(
                    ctx,
                    20,
                    Intent(ctx, MoodWidget::class.java).setAction("app.moodpixels.widget.REFRESH"),
                    FLAGS,
                )
            if (ids.isEmpty()) {
                alarm.cancel(refresh)
                return
            }
            val time = ZonedDateTime.now()
            val tomorrow =
                time.toLocalDate().plusDays(1).atStartOfDay(time.zone).toInstant().toEpochMilli()
            alarm.set(AlarmManager.RTC, tomorrow, refresh)
            val account = Account(ctx)
            val connected = account.connected
            val (picked, result) = account.today(time.toLocalDate().toString())
            val open =
                PendingIntent.getActivity(ctx, 42, Intent(ctx, SetupActivity::class.java), FLAGS)
            val night = time.hour < 6 || time.hour >= 21
            val dusk = time.hour in 17..20
            val ink = Color.parseColor(if (night) "#F7F8F3" else if (dusk) "#502F2D" else "#273B31")
            val date = time.format(DateTimeFormatter.ofPattern("EEE d MMM", Locale.UK))
            for (id in ids) {
                val width =
                    mgr.getAppWidgetOptions(id)
                        .getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 260)
                val small = width in 1..224
                val view =
                    RemoteViews(
                        ctx.packageName,
                        if (small) R.layout.widget_small else R.layout.widget_wide,
                    )
                val land =
                    when {
                        night -> if (small) R.drawable.nightsmall else R.drawable.nightmedium
                        dusk -> if (small) R.drawable.dusksmall else R.drawable.duskmedium
                        else -> if (small) R.drawable.daysmall else R.drawable.daymedium
                    }
                view.setImageViewResource(R.id.land, land)
                val title =
                    if (!connected) {
                        if (account.expiry > 0) "Reconnect" else "Tap to connect"
                    } else
                        message
                            ?: when (result) {
                                Result.SAVED -> "Saved today ✓"
                                Result.EXISTS -> "Enable edits"
                                Result.RETRY -> "Tap to retry"
                                Result.DATE -> "Check date"
                                Result.RECONNECT -> "Reconnect"
                                null -> if (small) "Tap to save" else "Tap a face to save"
                            }
                view.setTextViewText(R.id.headline, title)
                view.setTextViewText(R.id.date, date)
                for (item in intArrayOf(R.id.date, R.id.brand, R.id.headline)) view.setTextColor(
                    item,
                    ink,
                )
                view.setOnClickPendingIntent(R.id.settings, open)
                view.setOnClickPendingIntent(R.id.headline, open)
                for (face in Face.entries) {
                    val i = face.ordinal
                    val selected = face == picked
                    view.setImageViewResource(buttons[i], if (selected) marked[i] else plain[i])
                    view.setInt(
                        buttons[i],
                        "setImageAlpha",
                        if (picked != null && !selected) 143 else 255,
                    )
                    view.setContentDescription(
                        buttons[i],
                        if (!connected) "Connect Mood Pixels"
                        else if (selected) "Saved today, $face"
                        else if (picked != null) "Change mood to $face" else "Save $face",
                    )
                    val tap =
                        if (!connected) open
                        else
                            PendingIntent.getBroadcast(
                                ctx,
                                i,
                                Intent(ctx, MoodWidget::class.java)
                                    .setAction(SAVE)
                                    .putExtra("face", i),
                                FLAGS,
                            )
                    view.setOnClickPendingIntent(buttons[i], tap)
                }
                mgr.updateAppWidget(id, view)
            }
        }
    }
}
