package app.moodpixels.widget

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.text.DateFormat
import java.util.Date

class SetupActivity : Activity() {
    private val ink = Color.rgb(40, 56, 46)
    private val green = Color.rgb(64, 89, 56)
    private lateinit var body: LinearLayout
    private var busy = false
    private var lastConnection = false

    override fun onResume() {
        super.onResume()
        if (!busy && lastConnection != Account(this).connected) display()
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

    private fun rounded(color: Int, radius: Int = 15) =
        GradientDrawable().apply {
            setColor(color)
            cornerRadius = dp(radius).toFloat()
        }

    private fun <T : View> append(view: T, margin: Int = 12, height: Int = -2): T {
        body.addView(
            view,
            LinearLayout.LayoutParams(-1, if (height > 0) dp(height) else height).apply {
                topMargin = dp(margin)
            },
        )
        return view
    }

    private fun copy(textValue: String, size: Int = 15, bold: Boolean = false, margin: Int = 12) =
        append(
            TextView(this).apply {
                text = textValue
                textSize = size.toFloat()
                setTextColor(ink)
                if (bold) setTypeface(Typeface.DEFAULT_BOLD)
                setLineSpacing(dp(3).toFloat(), 1f)
            },
            margin,
        )

    private fun action(title: String, primary: Boolean = false, click: () -> Unit) =
        append(
            Button(this).apply {
                text = title
                isAllCaps = false
                textSize = 16f
                setTextColor(if (primary) Color.WHITE else green)
                background = rounded(if (primary) green else Color.rgb(228, 236, 219))
                setOnClickListener { if (!busy) click() }
            },
            12,
            54,
        )

    private fun browse(path: String) {
        runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(SITE + path))) }
            .onFailure { copy("Open $SITE$path in your browser.") }
    }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        val scroll =
            ScrollView(this).apply {
                isFillViewport = true
                fitsSystemWindows = true
            }
        body =
            LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(23), dp(20), dp(23), dp(36))
            }
        scroll.addView(body)
        setContentView(scroll)
        display()
    }

    private fun display() {
        val account = Account(this)
        lastConnection = account.connected
        body.removeAllViews()
        copy("Mood Pixels", 18, true, 0)
        append(
            ImageView(this).apply {
                setImageResource(R.drawable.preview)
                adjustViewBounds = true
                scaleType = ImageView.ScaleType.FIT_CENTER
                maxHeight = dp(175)
                contentDescription = "Widget preview showing five mood options"
            },
            16,
        )
        if (account.connected) {
            copy("Your widget is connected", 24, true, 22)
            copy(
                "Tap another face to change today’s mood, even if you first saved it on the website. Your energy and nudge stay the same. If changes are off, enable them in Manage connection."
            )
            val manager = AppWidgetManager.getInstance(this)
            val provider = ComponentName(this, MoodWidget::class.java)
            if (manager.isRequestPinAppWidgetSupported) {
                action("Add to Home Screen", true) {
                    if (!manager.requestPinAppWidget(provider, null, null))
                        copy("Add Mood Pixels from the Widgets menu.")
                }
            }
            copy(
                "You can also touch and hold your Home Screen, choose Widgets and drag Mood Pixels into place. Resize it for a compact view.",
                14,
            )
            copy(
                "Connected until " +
                    DateFormat.getDateInstance(DateFormat.MEDIUM).format(Date(account.expiry)),
                14,
                true,
            )
            action("Open Mood Pixels") { browse("/") }
            action("Manage connection") { browse("/widget?platform=android") }
            action("Forget this phone") {
                android.app.AlertDialog.Builder(this)
                    .setTitle("Remove this connection?")
                    .setMessage(
                        "This clears the saved code on this phone. You can revoke access on the website. Your check-ins will stay in your account."
                    )
                    .setNegativeButton("Cancel", null)
                    .setPositiveButton("Forget") { _, _ ->
                        worker.execute {
                            Account(applicationContext).clear()
                            runCatching { MoodWidget.draw(applicationContext) }
                            runOnUiThread { if (!isDestroyed) display() }
                        }
                    }
                    .show()
            }
            return
        }
        copy(
            if (account.expiry > 0) "Reconnect your widget" else "Connect your widget",
            25,
            true,
            22,
        )
        copy(
            "Sign in to Mood Pixels in your browser. Tap Get pairing code and copy the code here within 10 minutes."
        )
        action("Get pairing code") { browse("/widget?platform=android") }
        val input =
            append(
                EditText(this).apply {
                    hint = "Paste pairing code"
                    inputType =
                        InputType.TYPE_CLASS_TEXT or
                            InputType.TYPE_TEXT_VARIATION_PASSWORD or
                            InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
                    isSingleLine = true
                    isSaveEnabled = false
                    importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO
                    gravity = Gravity.CENTER_VERTICAL
                    textSize = 16f
                    setPadding(dp(14), 0, dp(12), 0)
                    setTextColor(ink)
                    background =
                        rounded(Color.WHITE).apply { setStroke(dp(1), Color.rgb(178, 194, 168)) }
                },
                16,
                54,
            )
        val status = copy("", 14, false, 4)
        status.accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        action("Connect widget", true) {
            val code = input.text.toString().trim()
            if (!Regex("[A-Za-z0-9_-]{24}").matches(code)) {
                status.text = "Paste the complete 24-character code."
            } else {
                busy = true
                input.isEnabled = false
                status.text = "Connecting…"
                worker.execute {
                    val feedback =
                        try {
                            if (account.pair(code)) null
                            else "Code expired or already used. Get a new code."
                        } catch (_: Exception) {
                            "Could not connect. Check your internet connection and try again."
                        }
                    if (feedback == null) runCatching { MoodWidget.draw(applicationContext) }
                    runOnUiThread {
                        busy = false
                        if (!isDestroyed) {
                            input.isEnabled = true
                            if (feedback == null) {
                                input.text.clear()
                                display()
                            } else status.text = feedback
                        }
                    }
                }
            }
        }
        copy(
            "One connected phone per account. Pairing here replaces your previous widget. Your mood check-ins stay in your account.",
            13,
        )
    }
}
