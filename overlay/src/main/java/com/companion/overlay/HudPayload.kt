package com.companion.overlay

import org.json.JSONArray
import org.json.JSONObject

data class HudSlot(
    val name: String,
    val url: String,
    val fallbackUrl: String,
    val initials: String,
    val tier: String,
    val isWr: Boolean,
    val isBoot: Boolean,
    val isSwapped: Boolean = false,
    val rushTip: String = "",
    /** Spare items only: what it is for, such as HEAL, and the item of the build that makes room for it. */
    val badge: String = "",
    val swapSlot: Int = -1
)

data class HudPayload(
    val champion: String,
    val champUrl: String,
    val champFallbackUrl: String,
    val champInitials: String,
    /** Riot Data Dragon id, sent by the Wild Rift page only. Blank means no skill lookup. */
    val champDdragonId: String = "",
    val ddVer: String = "16.23.1",
    val ddLegacyVer: String = "13.24.1",
    val tag: String,
    val sustainShort: String,
    val opacity: Int,
    val slots: List<HudSlot>,
    val spareSlots: List<HudSlot> = emptyList(),
    val runes: List<HudSlot> = emptyList(),
    val spells: List<HudSlot> = emptyList(),
    val skills: List<HudSlot> = emptyList(),
    val skillOrder: String = "",
    val activeLane: String = "",
    val availableLanes: List<String> = emptyList(),
    val preferFullLoadout: Boolean = false,
    val isEmpty: Boolean = false
) {
    companion object {
        fun empty(opacity: Int = 92): HudPayload = HudPayload(
            champion = "",
            champUrl = "",
            champFallbackUrl = "",
            champInitials = "",
            tag = "READY",
            sustainShort = "",
            opacity = opacity.coerceIn(40, 100),
            slots = emptyList(),
            spareSlots = emptyList(),
            runes = emptyList(),
            spells = emptyList(),
            skills = emptyList(),
            skillOrder = "",
            activeLane = "",
            availableLanes = emptyList(),
            preferFullLoadout = false,
            isEmpty = true
        )

        private fun parseSlotList(arr: JSONArray?, shortName: String): List<HudSlot> {
            val list = mutableListOf<HudSlot>()
            if (arr == null) return list
            for (i in 0 until arr.length()) {
                val s = arr.optJSONObject(i) ?: continue
                val nm = s.optString("name", "").trim()
                if (nm.isEmpty()) continue
                list.add(
                    HudSlot(
                        name = nm,
                        url = s.optString("url", ""),
                        fallbackUrl = s.optString("fallbackUrl", ""),
                        initials = s.optString("initials", shortName),
                        tier = s.optString("tier", ""),
                        isWr = s.optBoolean("isWr", false),
                        isBoot = s.optBoolean("isBoot", false),
                        isSwapped = s.optBoolean("isSwapped", false),
                        rushTip = s.optString("rushTip", ""),
                        badge = s.optString("badge", ""),
                        swapSlot = s.optInt("swapSlot", -1)
                    )
                )
            }
            return list
        }

        private fun inferDdragonIdFromUrl(url: String): String {
            val marker = "/img/champion/"
            val idx = url.indexOf(marker)
            if (idx == -1) return ""
            val file = url.substring(idx + marker.length)
            return file.substringBefore(".png").substringBefore("?").trim()
        }

        /** [shortName] of the app stands in for a missing tag or missing initials. */
        fun fromJson(raw: String, shortName: String): HudPayload? {
            if (raw.isBlank()) return null
            return try {
                val obj = JSONObject(raw)
                val champion = obj.optString("champion", "").trim()
                val list = parseSlotList(obj.optJSONArray("slots"), shortName)
                if (champion.isEmpty() || list.isEmpty()) return null
                val lanesArr = obj.optJSONArray("availableLanes")
                val lanesList = mutableListOf<String>()
                if (lanesArr != null) {
                    for (i in 0 until lanesArr.length()) {
                        val ln = lanesArr.optString(i, "").trim()
                        if (ln.isNotEmpty()) lanesList.add(ln)
                    }
                }
                val cUrl = obj.optString("champUrl", "")
                val explicitDdId = obj.optString("champDdragonId", "").trim()
                val resolvedDdId = explicitDdId.ifBlank { inferDdragonIdFromUrl(cUrl) }
                HudPayload(
                    champion = champion,
                    champUrl = cUrl,
                    champFallbackUrl = obj.optString("champFallbackUrl", ""),
                    champInitials = obj.optString("champInitials", shortName),
                    champDdragonId = resolvedDdId,
                    ddVer = obj.optString("ddVer", "16.23.1").ifBlank { "16.23.1" },
                    ddLegacyVer = obj.optString("ddLegacyVer", "13.24.1").ifBlank { "13.24.1" },
                    tag = obj.optString("tag", shortName),
                    sustainShort = obj.optString("sustainShort", ""),
                    opacity = obj.optInt("opacity", 92).coerceIn(40, 100),
                    slots = list,
                    spareSlots = parseSlotList(obj.optJSONArray("spareSlots"), shortName),
                    runes = parseSlotList(obj.optJSONArray("runes"), shortName),
                    spells = parseSlotList(obj.optJSONArray("spells"), shortName),
                    skills = parseSlotList(obj.optJSONArray("skills"), shortName),
                    skillOrder = obj.optString("skillOrder", ""),
                    activeLane = obj.optString("activeLane", "").trim(),
                    availableLanes = lanesList,
                    preferFullLoadout = obj.optBoolean("preferFullLoadout", false),
                    isEmpty = false
                )
            } catch (_: Exception) {
                null
            }
        }
    }
}
