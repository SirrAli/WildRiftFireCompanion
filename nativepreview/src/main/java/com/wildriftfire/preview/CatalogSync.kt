package com.wildriftfire.preview

import android.content.Context
import android.util.AtomicFile
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.URL
import java.time.OffsetDateTime
import javax.net.ssl.HttpsURLConnection

/** Data only; never install code, HTML, or an unrecognized schema from Live Sync. */
internal object CatalogSync {
    private const val Endpoint = "https://raw.githubusercontent.com/SirrAli/WildRiftFireCompanion/main/app/src/main/assets/master_wr_7.3g.json"
    private const val MaxBytes = 8 * 1024 * 1024
    private fun file(context: Context) = AtomicFile(File(context.filesDir, "native_catalog.json"))
    private fun builtin(context: Context) = context.assets.open("master_wr_7.3g.json").bufferedReader().use { Catalog.parse(it.readText()) }

    internal fun validate(raw: String, baseline: Catalog): Catalog {
        require(raw.toByteArray(Charsets.UTF_8).size <= MaxBytes)
        val next = Catalog.parse(raw)
        require(next.root.getString("schemaVersion") == baseline.root.getString("schemaVersion")) { "Update the app to support this data schema." }
        val newDate = OffsetDateTime.parse(next.root.getString("syncedAt")).toInstant()
        val oldDate = OffsetDateTime.parse(baseline.root.getString("syncedAt")).toInstant()
        require(!newDate.isBefore(oldDate)) { "Ignored an older catalog." }
        require(next.champions.size in baseline.champions.size..300)
        require(next.byId.keys.containsAll(baseline.byId.keys))
        require(next.itemIcons.size in 100..400)
        require((next.root.optJSONObject("runes")?.optJSONArray("keystones")?.length() ?: 0) > 0)
        val items = next.itemIcons.keys
        for (champ in next.champions) {
            require(champ.id.matches(Regex("[a-z0-9_-]{1,64}")) && champ.name.length in 1..100 && champ.roles.isNotEmpty())
            for (build in listOf(champ.base) + champ.variants.values) {
                require(build.core.size == 5 && build.core.distinct().size == 5 && build.core.all { it in items })
                require(build.boots in items && build.bootUpgrade in items)
                require(build.runes.size == 5 && build.runes.all(String::isNotBlank) && build.spells.size == 2)
            }
        }
        return next
    }

    fun load(context: Context): Catalog {
        val base = builtin(context)
        return runCatching {
            val saved = file(context)
            require(saved.baseFile.length() in 1..MaxBytes.toLong())
            validate(saved.readFully().toString(Charsets.UTF_8), base)
        }.getOrDefault(base)
    }

    suspend fun refresh(context: Context, baseline: Catalog): Catalog = withContext(Dispatchers.IO) {
        val connection = URL(Endpoint).openConnection() as HttpsURLConnection
        connection.instanceFollowRedirects = false
        connection.connectTimeout = 12_000
        connection.readTimeout = 12_000
        connection.setRequestProperty("Accept", "application/json")
        val bytes = try {
            check(connection.responseCode == 200) { "Live Sync HTTP ${connection.responseCode}" }
            require(connection.contentLengthLong <= MaxBytes)
            connection.inputStream.use { input ->
                ByteArrayOutputStream().use { out ->
                    val buf = ByteArray(16_384)
                    while (true) {
                        val n = input.read(buf)
                        if (n < 0) break
                        require(out.size() + n <= MaxBytes)
                        out.write(buf, 0, n)
                    }
                    out.toByteArray()
                }
            }
        } finally { connection.disconnect() }
        // Re-read persisted baseline to prevent a concurrent stale overwrite.
        synchronized(this@CatalogSync) {
            val current = load(context)
            val next = validate(bytes.toString(Charsets.UTF_8), current)
            validate(next.raw, baseline)
            if (next.raw == current.raw) return@synchronized current
            val save = file(context)
            val output = save.startWrite()
            try { output.write(bytes); save.finishWrite(output) }
            catch (e: Exception) { save.failWrite(output); throw e }
            next
        }
    }
}
