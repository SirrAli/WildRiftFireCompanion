package com.companion.overlay

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.LruCache
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.net.URLEncoder
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

data class SkillMeta(
    val name: String,
    val iconUrl: String
)

object IconCache {
    private val client = OkHttpClient.Builder()
        .connectTimeout(8, TimeUnit.SECONDS)
        .readTimeout(10, TimeUnit.SECONDS)
        .build()

    private val memoryCache = object : LruCache<String, Bitmap>(220) {}
    private val skillMetaCache = ConcurrentHashMap<String, Map<String, SkillMeta>>()

    suspend fun load(context: Context, userAgent: String, primaryUrl: String, fallbackUrl: String = ""): Bitmap? {
        if (primaryUrl.isBlank() && fallbackUrl.isBlank()) return null
        val cacheKey = primaryUrl.ifBlank { fallbackUrl }
        memoryCache.get(cacheKey)?.let { return it }

        return withContext(Dispatchers.IO) {
            val first = fetchSingle(context, userAgent, primaryUrl)
            if (first != null) {
                memoryCache.put(cacheKey, first)
                return@withContext first
            }
            if (fallbackUrl.isNotBlank() && fallbackUrl != primaryUrl) {
                val second = fetchSingle(context, userAgent, fallbackUrl)
                if (second != null) {
                    memoryCache.put(cacheKey, second)
                    return@withContext second
                }
            }
            null
        }
    }

    suspend fun loadSkillMeta(
        userAgent: String,
        ddragonId: String,
        primaryVer: String,
        legacyVer: String
    ): Map<String, SkillMeta>? {
        val id = ddragonId.trim()
        if (id.isEmpty()) return null
        skillMetaCache[id]?.let { return it }

        return withContext(Dispatchers.IO) {
            val versions = listOf(primaryVer, legacyVer).filter { it.isNotBlank() }.distinct()
            for (ver in versions) {
                val parsed = fetchSkillMetaForVersion(userAgent, id, ver)
                if (parsed != null && parsed.isNotEmpty()) {
                    skillMetaCache[id] = parsed
                    return@withContext parsed
                }
            }
            null
        }
    }

    private fun fetchSkillMetaForVersion(userAgent: String, ddragonId: String, ver: String): Map<String, SkillMeta>? {
        return try {
            val encId = URLEncoder.encode(ddragonId, "UTF-8")
            val url = "https://ddragon.leagueoflegends.com/cdn/$ver/data/en_US/champion/$encId.json"
            val req = Request.Builder()
                .url(url)
                .header("User-Agent", userAgent)
                .get()
                .build()
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return null
                val body = resp.body?.string().orEmpty()
                if (body.isBlank()) return null
                val root = JSONObject(body)
                val champObj = root.optJSONObject("data")?.optJSONObject(ddragonId) ?: return null
                val spells = champObj.optJSONArray("spells") ?: return null
                if (spells.length() < 4) return null
                val keys = listOf("Q", "W", "E", "R")
                val out = LinkedHashMap<String, SkillMeta>()
                for (i in 0 until 4) {
                    val sp = spells.optJSONObject(i) ?: continue
                    val spName = sp.optString("name", "Skill ${keys[i]}")
                    val full = sp.optJSONObject("image")?.optString("full", "").orEmpty()
                    val iconUrl = if (full.isNotBlank()) {
                        "https://ddragon.leagueoflegends.com/cdn/$ver/img/spell/$full"
                    } else {
                        ""
                    }
                    out[keys[i]] = SkillMeta(name = spName, iconUrl = iconUrl)
                }
                out
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun fetchSingle(context: Context, userAgent: String, url: String): Bitmap? {
        if (url.isBlank()) return null
        return try {
            if (!url.startsWith("http://") && !url.startsWith("https://")) {
                val assetPath = url.removePrefix("assets/").removePrefix("/")
                context.assets.open(assetPath).use { stream ->
                    return BitmapFactory.decodeStream(stream)
                }
            }
            val req = Request.Builder()
                .url(url)
                .header("User-Agent", userAgent)
                .get()
                .build()
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return null
                val bytes = resp.body?.bytes() ?: return null
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
            }
        } catch (_: Exception) {
            null
        }
    }
}
