package com.wildriftfire.preview

import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

internal val lanes = listOf("Baron", "Jungle", "Mid", "Dragon", "Support")

internal data class BuildGuide(
    val core: List<String>,
    val boots: String,
    val bootUpgrade: String,
    val runes: List<String>,
    val spells: List<String>,
    val skillOrder: String,
    val source: String
) {
    val items: List<String> get() = listOf(boots).filter(String::isNotBlank) + core
}

internal data class Champion(
    val id: String,
    val name: String,
    val portrait: String,
    val title: String,
    val roles: List<String>,
    val tier: String,
    val tierByLane: Map<String, String>,
    val winRates: Map<String, Double>,
    val verified: Boolean,
    val base: BuildGuide,
    val variants: Map<String, BuildGuide>
) {
    fun guide(lane: String?) = lane?.let(variants::get) ?: base
    fun tier(lane: String?) = lane?.let(tierByLane::get) ?: tier
}

internal data class Catalog(
    val patch: String,
    val statsDate: String,
    val champions: List<Champion>,
    val itemIcons: Map<String, String>,
    val raw: String,
    val root: JSONObject
) {
    val byId = champions.associateBy { it.id }

    fun search(query: String, lane: String? = null): List<Champion> = champions
        .filter { (lane == null || lane in it.roles) && (it.name.contains(query.trim(), true) || it.title.contains(query.trim(), true)) }
        .sortedWith(compareBy<Champion> { tierOrder(it.tier(lane)) }.thenBy { it.name })

    companion object {
        private fun tierOrder(value: String) = listOf("S+", "S", "A", "B", "C", "D").indexOf(value).let { if (it < 0) 99 else it }

        fun parse(raw: String): Catalog {
            val root = JSONObject(raw)
            val champions = root.getJSONArray("champions").objects().map { c ->
                val roles = c.optJSONArray("lanes").strings().filter { it in lanes }
                val ranks = c.optJSONObject("rankStats")?.optJSONObject("1")
                val wr = roles.mapNotNull { lane ->
                    ranks?.optJSONArray(lane)?.optDouble(0)?.takeIf { it.isFinite() && it in 0.0..100.0 }?.let { lane to it }
                }.toMap()
                val build = c.getJSONObject("build")
                Champion(
                    id = c.getString("slug"),
                    name = c.getString("name"),
                    portrait = safeIcon(c.optString("localIcon")),
                    title = c.optString("title"),
                    roles = roles,
                    tier = c.optString("tier"),
                    tierByLane = roles.mapNotNull { lane -> c.optJSONObject("tierByLane")?.optString(lane)?.takeIf(String::isNotBlank)?.let { lane to it } }.toMap(),
                    winRates = wr,
                    verified = build.optBoolean("verified"),
                    base = parseGuide(build),
                    variants = roles.mapNotNull { lane -> c.optJSONObject("altBuilds")?.optJSONObject(lane)?.let { lane to parseGuide(it, build.optString("source")) } }.toMap()
                )
            }
            require(champions.isNotEmpty() && champions.map { it.id }.distinct().size == champions.size) { "Invalid champion catalog" }
            val icons = root.getJSONArray("items").objects().associate { item ->
                val icon = item.optJSONObject("icon")
                val local = safeIcon(icon?.optString("file").orEmpty())
                val id = icon?.optString("id").orEmpty()
                val bundled = if (icon?.optString("source") == "ddragon" && id in setOf("3036", "2501")) "ddragon_$id.png" else ""
                item.getString("name") to local.ifBlank { bundled }
            }
            return Catalog(root.getString("patch"), root.optString("statsDate"), champions, icons, raw, root)
        }

        private fun parseGuide(build: JSONObject, fallbackSource: String = ""): BuildGuide {
            val r = build.optJSONObject("runes")
            return BuildGuide(
                core = build.optJSONArray("core").strings(),
                boots = build.optString("bootT2"),
                bootUpgrade = build.optString("bootT3"),
                runes = listOf(r?.optString("keystone").orEmpty()) + r?.optJSONArray("primary").strings() + listOf(r?.optString("secondary").orEmpty()),
                spells = build.optJSONArray("spells").strings(),
                skillOrder = build.optString("skillOrder"),
                source = build.optString("source").ifBlank { fallbackSource }
            )
        }

        private fun namedIcon(prefix: String, name: String): String =
            safeIcon(prefix + name.lowercase(Locale.ROOT).replace(Regex("[^a-z0-9]+"), "_").trim('_') + ".png")
        fun runeIcon(name: String) = namedIcon("rune_", name)
        fun spellIcon(name: String) = namedIcon("spell_", name)

        // Only a single known local asset name; no path traversal or remote URL.
        internal fun safeIcon(value: String) = value.takeIf { it.matches(Regex("[A-Za-z0-9_.'-]+\\.(png|webp|jpg)", RegexOption.IGNORE_CASE)) && !it.contains("..") }.orEmpty()
    }
}

private fun JSONArray?.strings() = if (this == null) emptyList() else (0 until length()).mapNotNull { optString(it).takeIf(String::isNotBlank) }
private fun JSONArray.objects() = (0 until length()).map { getJSONObject(it) }
