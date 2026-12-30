package com.wildriftfire.companion

import java.io.IOException
import okhttp3.OkHttpClient
import okhttp3.Request

/**
 * Downloads update files from GitHub. Some networks cannot reach raw.githubusercontent.com, so the
 * same file is then read from api.github.com, GitHub's other address for it.
 */
internal object OtaFetch {
    private const val ASSETS = "https://raw.githubusercontent.com/SirrAli/WildRiftFireCompanion/main/app/src/main/assets/"
    private const val API = "https://api.github.com/repos/SirrAli/WildRiftFireCompanion/contents/app/src/main/assets/"
    const val DATABASE = ASSETS + "master_wr_7.3g.json"
    const val PAGE = ASSETS + "wrf_companion.html"
    private const val MAX_BYTES = 12L * 1024 * 1024

    fun isOwnUpdate(url: String) = url == DATABASE || url == PAGE

    fun backupUrl(url: String): String? =
        if (isOwnUpdate(url)) API + url.removePrefix(ASSETS) + "?ref=main" else null

    /** Returns the file's text. Throws the first address's error when neither address works. */
    fun text(client: OkHttpClient, url: String, userAgent: String): String {
        if (!isOwnUpdate(url)) throw IOException("Unexpected update address")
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
        client.newBuilder().followRedirects(false).followSslRedirects(false).build()
            .newCall(request).execute().use { response ->
            if (response.code != 200) throw IOException("HTTP ${response.code}")
            val body = response.body ?: throw IOException("Missing update body")
            if (body.source().request(MAX_BYTES + 1)) throw IOException("The update is larger than 12 MB")
            return body.string().ifBlank { throw IOException("Empty update") }
        }
    }
}
