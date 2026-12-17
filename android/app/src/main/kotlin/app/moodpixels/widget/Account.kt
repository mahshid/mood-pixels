package app.moodpixels.widget

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.net.URL
import java.security.KeyStore
import java.time.Instant
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.net.ssl.HttpsURLConnection
import org.json.JSONObject

const val SITE = "https://mood-pixels.vercel.app"
private const val ALIAS = "MoodPixelsLocal"
private const val AES = "AES/GCM/NoPadding"

private object Vault {
    @Synchronized
    fun key(): SecretKey {
        val keys = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (keys.getKey(ALIAS, null) as? SecretKey)?.let {
            return it
        }
        val generator = KeyGenerator.getInstance("AES", "AndroidKeyStore")
        generator.init(
            KeyGenParameterSpec.Builder(
                    ALIAS,
                    KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
                )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build()
        )
        return generator.generateKey()
    }

    fun seal(value: String): String {
        val cipher = Cipher.getInstance(AES)
        cipher.init(Cipher.ENCRYPT_MODE, key())
        return Base64.encodeToString(
            cipher.iv + cipher.doFinal(value.toByteArray()),
            Base64.NO_WRAP,
        )
    }

    fun open(value: String): String {
        val data = Base64.decode(value, Base64.NO_WRAP)
        val cipher = Cipher.getInstance(AES)
        cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, data, 0, 12))
        return String(cipher.doFinal(data, 12, data.size - 12), Charsets.UTF_8)
    }
}

class Account(context: Context) {
    private val prefs = context.getSharedPreferences("widget", Context.MODE_PRIVATE)
    val expiry: Long
        get() = prefs.getLong("until", 0)

    val connected: Boolean
        get() = prefs.contains("token") && expiry > System.currentTimeMillis()

    private fun post(path: String, secret: String, body: String): Pair<Int, JSONObject> {
        val http = URL("$SITE/api/widget/$path").openConnection() as HttpsURLConnection
        try {
            http.connectTimeout = 3000
            http.readTimeout = 4500
            http.requestMethod = "POST"
            http.instanceFollowRedirects = false
            http.useCaches = false
            http.doOutput = true
            http.setRequestProperty("Authorization", "Bearer $secret")
            http.setRequestProperty("Content-Type", "application/json")
            http.outputStream.use { it.write(body.toByteArray()) }
            val status = http.responseCode
            val stream = if (status >= 400) http.errorStream else http.inputStream
            val text = stream?.bufferedReader()?.use { it.readText() } ?: "{}"
            return status to JSONObject(text)
        } finally {
            http.disconnect()
        }
    }

    fun pair(code: String): Boolean {
        if (!Regex("[A-Za-z0-9_-]{24}").matches(code)) return false
        Vault.key()
        val (status, data) = post("pair", code, "{}")
        if (status == 401) return false
        check(status == 200)
        val token = data.getString("token")
        check(Regex("[A-Za-z0-9_-]{43}").matches(token))
        val until = Instant.parse(data.getString("expiresAt")).toEpochMilli()
        check(until > System.currentTimeMillis())
        check(
            prefs
                .edit()
                .clear()
                .putString("token", Vault.seal(token))
                .putLong("until", until)
                .commit()
        )
        return true
    }

    fun clear() {
        prefs.edit().clear().commit()
    }

    fun today(day: String): Pair<Face?, Result?> {
        if (!connected || prefs.getString("day", null) != day) {
            if (prefs.contains("day"))
                prefs.edit().remove("day").remove("selection").remove("result").apply()
            return null to null
        }
        val face =
            prefs.getString("selection", null)?.let {
                runCatching { Face.valueOf(Vault.open(it)) }.getOrNull()
            }
        val state =
            prefs.getString("result", null)?.let { runCatching { Result.valueOf(it) }.getOrNull() }
        return face to state
    }

    fun save(check: CheckIn): Result {
        if (!connected) return Result.RECONNECT
        val encrypted = prefs.getString("token", null) ?: return Result.RECONNECT
        val token =
            try {
                Vault.open(encrypted)
            } catch (_: Exception) {
                clear()
                return Result.RECONNECT
            }
        val previous = today(check.day).first
        val outcome =
            try {
                val (status, json) = post("save", token, check.json())
                check.result(status, json.optBoolean("saved"), json.optBoolean("alreadySaved"))
            } catch (_: Exception) {
                Result.RETRY
            }
        if (outcome == Result.RECONNECT) {
            clear()
        } else {
            val edit = prefs.edit().putString("day", check.day).putString("result", outcome.name)
            val next = check.selectionAfter(previous, outcome)
            if (next != null && next != previous) edit.putString("selection", Vault.seal(next.name))
            edit.commit()
        }
        return outcome
    }
}
