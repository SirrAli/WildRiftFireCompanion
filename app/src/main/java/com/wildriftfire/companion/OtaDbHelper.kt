package com.wildriftfire.companion

import android.content.Context
import android.net.Uri
import android.util.JsonReader
import android.util.JsonToken
import android.webkit.WebResourceResponse
import androidx.webkit.WebViewAssetLoader
import java.io.ByteArrayInputStream
import java.io.File
import java.io.FileInputStream
import java.io.InputStream
import java.time.Instant
import java.time.OffsetDateTime

object OtaDbHelper {
    private val ENGINE_VER_REGEX = Regex("OTA_ENGINE_VER\\s*:\\s*([0-9]+(?:\\.[0-9]+)*)")

    internal data class DatabaseRevision(val schemaVersion: String, val syncedAt: Instant?)

    internal fun databaseRevision(schemaVersion: String, syncedAt: String): DatabaseRevision {
        // The Python sync writes offset-aware ISO timestamps, including fractional seconds.
        val timestamp = runCatching { OffsetDateTime.parse(syncedAt).toInstant() }.getOrNull()
        return DatabaseRevision(schemaVersion, timestamp)
    }

    internal fun extractHtmlEngineVersion(prefix: String): String {
        return ENGINE_VER_REGEX.find(prefix)?.groupValues?.getOrNull(1).orEmpty()
    }

    // syncedAt is near the END of the large database, not in the first 2 KB. Read only top-level metadata,
    // streaming past champions and items rather than materializing all of them again in the WebView.
    private fun readDatabaseRevision(open: () -> InputStream): DatabaseRevision? {
        return try {
            open().bufferedReader(Charsets.UTF_8).use { input ->
                JsonReader(input).use { reader ->
                    var schema = ""
                    var syncedAt = ""
                    reader.beginObject()
                    while (reader.hasNext()) {
                        when (reader.nextName()) {
                            "schemaVersion" -> if (reader.peek() == JsonToken.STRING) schema = reader.nextString() else reader.skipValue()
                            "syncedAt" -> if (reader.peek() == JsonToken.STRING) syncedAt = reader.nextString() else reader.skipValue()
                            else -> reader.skipValue()
                        }
                    }
                    reader.endObject()
                    databaseRevision(schema, syncedAt)
                }
            }
        } catch (_: Exception) {
            null
        }
    }

    internal fun readAssetDatabaseRevision(context: Context): DatabaseRevision? =
        readDatabaseRevision { context.assets.open("master_wr_7.3g.json") }

    internal fun readAssetSchemaVersion(context: Context): String =
        readAssetDatabaseRevision(context)?.schemaVersion.orEmpty()

    private fun readFileDatabaseRevision(file: File): DatabaseRevision? =
        readDatabaseRevision { FileInputStream(file) }

    internal fun isOlderDatabase(candidate: DatabaseRevision, baseline: DatabaseRevision): Boolean {
        if (candidate.schemaVersion.isBlank() && baseline.schemaVersion.isNotBlank()) return true
        val order = compareSemver(candidate.schemaVersion, baseline.schemaVersion)
        if (order != 0) return order < 0
        val baselineTime = baseline.syncedAt ?: return false
        val candidateTime = candidate.syncedAt ?: return true
        return candidateTime.isBefore(baselineTime)
    }

    /** Never overwrite a newer bundled or downloaded database with a stale response of the same schema. */
    internal fun canInstallDatabase(context: Context, candidate: DatabaseRevision): Boolean {
        if (candidate.schemaVersion.isBlank()) return false
        val bundled = readAssetDatabaseRevision(context)
        val live = readFileDatabaseRevision(File(context.filesDir, "master_wr_live.json"))
        return listOfNotNull(bundled, live).none { isOlderDatabase(candidate, it) }
    }

    internal fun compareSemver(a: String, b: String): Int {
        val pa = a.split(".").map { it.trim().toIntOrNull() ?: 0 }
        val pb = b.split(".").map { it.trim().toIntOrNull() ?: 0 }
        val len = maxOf(pa.size, pb.size)
        for (i in 0 until len) {
            val va = if (i < pa.size) pa[i] else 0
            val vb = if (i < pb.size) pb[i] else 0
            if (va != vb) return va.compareTo(vb)
        }
        return 0
    }

    /**
     * The downloaded copy of one of the app's own files, if there is one. Only the app's own address
     * counts: the update check asks GitHub for files with the same names and needs GitHub's answer.
     */
    fun openSavedFile(context: Context, url: Uri): WebResourceResponse? {
        if (url.host != WebViewAssetLoader.DEFAULT_DOMAIN) return null
        val path = url.path.orEmpty()
        return when {
            path.endsWith("/wrf_companion.html") -> openPreferredLiveHtml(context)
            path.endsWith("/master_wr_7.3g.json") -> openPreferredLiveDatabase(context)
            path.endsWith("/wrf_live_overlay.json") -> openLiveOverlayJson(context)
            else -> null
        }
    }

    fun openPreferredLiveDatabase(context: Context): WebResourceResponse? {
        val liveFile = File(context.filesDir, "master_wr_live.json")
        if (!liveFile.exists() || liveFile.length() <= 1000L) return null

        val bundled = readAssetDatabaseRevision(context)
        val live = readFileDatabaseRevision(liveFile) ?: return null

        // A higher schema wins; for the same schema, use the newest known sync time.
        // Do not delete the file from this read path: an OTA writer may be replacing it concurrently.
        if (live.schemaVersion.isBlank() || (bundled != null && isOlderDatabase(live, bundled))) return null

        return try {
            WebResourceResponse("application/json", "UTF-8", FileInputStream(liveFile))
        } catch (_: Exception) {
            null
        }
    }

    internal fun readAssetHtmlEngineVersion(context: Context): String {
        return try {
            context.assets.open("wrf_companion.html").use { input ->
                val buf = ByteArray(1024)
                val n = input.read(buf)
                if (n > 0) extractHtmlEngineVersion(String(buf, 0, n, Charsets.UTF_8)) else ""
            }
        } catch (_: Exception) {
            ""
        }
    }

    internal fun readFileHtmlEngineVersion(file: File): String {
        return try {
            FileInputStream(file).use { input ->
                val buf = ByteArray(1024)
                val n = input.read(buf)
                if (n > 0) extractHtmlEngineVersion(String(buf, 0, n, Charsets.UTF_8)) else ""
            }
        } catch (_: Exception) {
            ""
        }
    }

    internal fun getEffectiveHtmlEngineVersion(context: Context): String {
        val bundled = readAssetHtmlEngineVersion(context)
        val liveFile = File(context.filesDir, "wrf_companion_live.html")
        if (liveFile.exists() && liveFile.length() > 150_000L) {
            val liveVer = readFileHtmlEngineVersion(liveFile)
            if (liveVer.isNotEmpty() && (bundled.isEmpty() || compareSemver(liveVer, bundled) >= 0)) {
                return liveVer
            }
        }
        return bundled
    }

    fun openPreferredLiveHtml(context: Context): WebResourceResponse? {
        val liveFile = File(context.filesDir, "wrf_companion_live.html")
        if (!liveFile.exists() || liveFile.length() < 150_000L) return null

        val bundledVer = readAssetHtmlEngineVersion(context)
        val liveVer = readFileHtmlEngineVersion(liveFile)

        // If bundled APK HTML is newer than cached OTA HTML, purge stale cache and serve bundled APK HTML!
        if (liveVer.isEmpty() || (bundledVer.isNotEmpty() && compareSemver(liveVer, bundledVer) < 0)) {
            try {
                liveFile.delete()
            } catch (_: Exception) {
            }
            return null
        }

        return try {
            WebResourceResponse("text/html", "UTF-8", FileInputStream(liveFile))
        } catch (_: Exception) {
            null
        }
    }

    fun openLiveOverlayJson(context: Context): WebResourceResponse {
        val overlayFile = File(context.filesDir, "wrf_live_overlay.json")
        if (overlayFile.exists() && overlayFile.length() > 10L) {
            try {
                return WebResourceResponse("application/json", "UTF-8", FileInputStream(overlayFile))
            } catch (_: Exception) {
            }
        }
        return WebResourceResponse(
            "application/json",
            "UTF-8",
            ByteArrayInputStream("{}".toByteArray(Charsets.UTF_8))
        )
    }
}
