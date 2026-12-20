package com.riverwatch.widget

import android.content.Context
import android.os.SystemClock
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** All network and session mutation calls are serialized by the widget executor. */
internal object WidgetAuth {
    private const val API_KEY = "AIzaSyBOYvKDvKoQksC6m4WcH38OreZLucjp2a8"
    private const val ALIAS = "RiverWatchWidgetSecureSessionV1"
    private const val PREFS = "rw_secure_session"
    private const val TOKEN = "refresh_encrypted"
    private var idToken: String? = null
    private var expiresAt = 0L

    class LoginRequired : Exception("Login required")
    private class RequestError : Exception("Secure connection failed")

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    fun hasSession(context: Context) = prefs(context).contains(TOKEN)

    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build())
        }.generateKey()
    }
    private fun persist(context: Context, refresh: String) {
        require(refresh.isNotBlank())
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key())
        val encoded = Base64.encodeToString(cipher.iv + cipher.doFinal(refresh.toByteArray(Charsets.UTF_8)), Base64.NO_WRAP)
        if (!prefs(context).edit().putString(TOKEN, encoded).commit()) throw RequestError()
    }
    private fun storedRefresh(context: Context): String {
        val encoded = prefs(context).getString(TOKEN, null) ?: throw LoginRequired()
        return try {
            val data = Base64.decode(encoded, Base64.NO_WRAP)
            require(data.size > 28)
            val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
            val secret = store.getKey(ALIAS,null) as? SecretKey ?: throw LoginRequired()
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, secret, GCMParameterSpec(128, data.copyOfRange(0,12)))
            String(cipher.doFinal(data.copyOfRange(12,data.size)), Charsets.UTF_8)
        } catch (_: Exception) { throw LoginRequired() }
    }
    fun clear(context: Context) {
        idToken = null
        expiresAt = 0
        prefs(context).edit().clear().commit()
        try { KeyStore.getInstance("AndroidKeyStore").apply { load(null); deleteEntry(ALIAS) } } catch (_: Exception) {}
    }

    private data class Response(val code: Int, val json: JSONObject)
    private fun request(url: URL, method: String, body: String?, contentType: String?, allowScriptRedirect: Boolean = false): Response {
        require(url.protocol == "https")
        val connection = (url.openConnection() as HttpURLConnection).apply {
            requestMethod = method
            instanceFollowRedirects = false
            connectTimeout = 8000
            readTimeout = 8000
            useCaches = false
            setRequestProperty("Accept", "application/json")
            if (body != null) {
                doOutput = true
                setRequestProperty("Content-Type", contentType ?: "application/json")
            }
        }
        try {
            if (body != null) connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            val code = connection.responseCode
            if (allowScriptRedirect && code in listOf(301,302,303)) {
                val dest = URL(url, connection.getHeaderField("Location") ?: throw RequestError())
                // Apps Script ContentService redirects to a one-time result URL. Never forward the token.
                if (dest.protocol != "https" || dest.host != "script.googleusercontent.com") throw RequestError()
                return request(dest, "GET", null, null)
            }
            val stream = if (code in 200..299) connection.inputStream else connection.errorStream
            val raw = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
            if (raw.length > 100000) throw RequestError()
            val json = try { JSONObject(raw) } catch (_: Exception) { JSONObject() }
            return Response(code,json)
        } finally { connection.disconnect() }
    }

    private fun post(url: String, body: JSONObject): Response =
        request(URL(url), "POST", body.toString(), "application/json")
    private fun verifySnapshot(token: String): JSONObject {
        val response = request(URL(WidgetLabConfig.SNAPSHOT_URL), "POST",
            JSONObject().put("action","snapshot").put("idToken",token).toString(), "text/plain; charset=UTF-8", true)
        if (response.code == 401 || response.code == 403 || response.json.optString("error") == "UNAUTHORIZED") throw LoginRequired()
        if (response.code !in 200..299 || !response.json.optBoolean("ok") ||
            response.json.optString("role") !in listOf("captain","crew")) throw RequestError()
        val snapshot = response.json.optJSONObject("snapshot") ?: throw RequestError()
        if (!snapshot.optBoolean("ok") || !snapshot.has("dDay")) throw RequestError()
        return snapshot
    }
    fun login(context: Context, email: String, password: String): JSONObject {
        val result = post("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=$API_KEY",
            JSONObject().put("email",email).put("password",password).put("returnSecureToken",true))
        if (result.code !in 200..299) throw LoginRequired()
        val token = result.json.getString("idToken")
        val refresh = result.json.getString("refreshToken")
        val snapshot = verifySnapshot(token)
        persist(context, refresh)
        idToken = token
        expiresAt = SystemClock.elapsedRealtime() + result.json.optLong("expiresIn",3600)*1000
        return snapshot
    }
    private fun token(context: Context): String {
        if (!hasSession(context)) throw LoginRequired()
        idToken?.takeIf { SystemClock.elapsedRealtime() < expiresAt - 90000 }?.let { return it }
        val form = "grant_type=refresh_token&refresh_token=" + URLEncoder.encode(storedRefresh(context),"UTF-8")
        val response = request(URL("https://securetoken.googleapis.com/v1/token?key=$API_KEY"), "POST", form, "application/x-www-form-urlencoded")
        if (response.code !in 200..299) {
            val error = response.json.optJSONObject("error")?.optString("message").orEmpty()
            if (error in listOf("TOKEN_EXPIRED","USER_DISABLED","USER_NOT_FOUND","INVALID_REFRESH_TOKEN","INVALID_GRANT","INVALID_USER_TOKEN","PROJECT_NUMBER_MISMATCH")) throw LoginRequired()
            throw RequestError()
        }
        val updated = response.json.getString("id_token")
        persist(context, response.json.getString("refresh_token"))
        idToken = updated
        expiresAt = SystemClock.elapsedRealtime() + response.json.optLong("expires_in",3600)*1000
        return updated
    }
    fun snapshot(context: Context): JSONObject = verifySnapshot(token(context))
}
