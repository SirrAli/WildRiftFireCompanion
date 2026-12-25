package com.wildriftfire.companion

import java.io.IOException
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request

/**
 * Downloads update files from GitHub. Some networks cannot reach raw.githubusercontent.com, so the
 * same file is then read from api.github.com, GitHub's other address for it.
 */
internal object OtaFetch {
    private val RAW_URL = Regex("^https://raw\\.githubusercontent\\.com/([^/]+)/([^/]+)/([^/]+)/(.+)$")

    private const val OWN_FILES = "/SirrAli/WildRiftFireCompanion/main/"
    private const val MAX_BYTES = 12L * 1024 * 1024

    /** An update replaces the app's own code, so it may only come from this app's main branch. */
    fun isOwnUpdate(url: String): Boolean {
        val parsed = url.toHttpUrlOrNull() ?: return false
        return parsed.isHttps && parsed.host == "raw.githubusercontent.com" && parsed.encodedPath.startsWith(OWN_FILES)
    }

    fun backupUrl(url: String): String? =
        RAW_URL.find(url)?.destructured?.let { (owner, repo, branch, path) ->
            "https://api.github.com/repos/$owner/$repo/contents/$path?ref=$branch"
        }

    /** Returns the file's text. Throws the first address's error when neither address works. */
    fun text(client: OkHttpClient, url: String, userAgent: String): String {
        return try {
            download(client, url, userAgent)
        } catch (first: IOException) {
            val backup = backupUrl(url) ?: throw first
            try {
                download(client, backup, userAgent)
            } catch (second: IOException) {
                first.addSuppressed(second)
                throw first
            }
        }
    }

    private fun download(client: OkHttpClient, url: String, userAgent: String): String {
        val request = Request.Builder()
            .url(url)
            .header("User-Agent", userAgent)
            // Without this, api.github.com answers with a description of the file instead of the file.
            .header("Accept", "application/vnd.github.raw, */*")
            .build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) throw IOException("HTTP ${response.code}")
            val body = response.body ?: return ""
            if (body.source().request(MAX_BYTES + 1)) throw IOException("The update is larger than 12 MB")
            return body.string()
        }
    }
}
