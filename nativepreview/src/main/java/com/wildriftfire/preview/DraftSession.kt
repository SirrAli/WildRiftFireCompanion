package com.wildriftfire.preview

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import org.json.JSONArray
import org.json.JSONObject

internal data class DraftOptions(
    val mode: String = "base",
    val fed: Set<String> = emptySet(),
    val threats: Set<String> = emptySet(),
    val excluded: Set<String> = emptySet(),
    val poolOnly: Boolean = false,
    val teamNeed: String = "auto",
    val allySpell: String? = null,
    val owned: List<String> = emptyList()
)
internal data class DraftSession(val draft: Draft = Draft(), val options: DraftOptions = DraftOptions()) {
    fun withDraft(next: Draft): DraftSession {
        val newSelf = next.self != draft.self || next.ownLane != draft.ownLane
        val newPartner = next.ownLane != draft.ownLane ||
            next.allies[if (next.ownLane == "Dragon") "Support" else "Dragon"] !=
            draft.allies[if (draft.ownLane == "Dragon") "Support" else "Dragon"]
        val newInventory = newSelf || next.enemies.values.toSet() != draft.enemies.values.toSet()
        return copy(draft = next, options = options.copy(
            mode = if (newSelf) "base" else options.mode,
            fed = options.fed.intersect(next.enemies.values.toSet()),
            excluded = options.excluded - next.picked,
            allySpell = if (newPartner) null else options.allySpell,
            owned = if (newInventory) emptyList() else options.owned
        ))
    }

    fun encode(now: Long) = JSONObject().put("time", now).put("lane", draft.ownLane)
        .put("self", draft.self ?: JSONObject.NULL).put("allies", JSONObject(draft.allies))
        .put("enemies", JSONObject(draft.enemies))
        .put("mode", options.mode).put("fed", JSONArray(options.fed.toList()))
        .put("threats", JSONArray(options.threats.toList())).put("excluded", JSONArray(options.excluded.toList()))
        .put("poolOnly", options.poolOnly).put("teamNeed", options.teamNeed)
        .put("allySpell", options.allySpell ?: JSONObject.NULL).put("owned", JSONArray(options.owned))

    companion object {
        fun restore(raw: String, now: Long): DraftSession = runCatching {
            val j = JSONObject(raw)
            val age = now - j.getLong("time")
            if (age !in 0 until 40 * 60 * 1000L) return DraftSession()
            val lane = j.getString("lane").takeIf { it in lanes } ?: return DraftSession()
            fun id(s: String) = s.takeIf { it.isNotBlank() && it != "null" && it.length <= 100 }
            var d = Draft(lane)
            if (!j.isNull("self")) id(j.optString("self"))?.let { d = d.pickSelf(it) }
            for ((team, key) in listOf(Team.ALLY to "allies", Team.ENEMY to "enemies")) {
                val map = j.optJSONObject(key)
                for (l in d.allowed(team)) id(map?.optString(l).orEmpty())?.let { d = d.pick(team, l, it) }
            }
            fun set(key: String) = j.optJSONArray(key).texts().filter { it.length <= 100 }.toSet()
            DraftSession(d, DraftOptions(
                j.optString("mode").takeIf { it in listOf("base","personalized","onhit","1","2","3") } ?: "base",
                set("fed").intersect(d.enemies.values.toSet()), set("threats"), set("excluded") - d.picked,
                j.optBoolean("poolOnly"), j.optString("teamNeed").takeIf { it in listOf("auto","magic","physical","frontline","balanced") } ?: "auto",
                if (j.isNull("allySpell")) null else id(j.optString("allySpell")),
                j.optJSONArray("owned").texts().distinct().take(5)
            ))
        }.getOrDefault(DraftSession())
    }
}

/** One session for both the activity and the user-started floating draft. */
internal object NativeDraftStore {
    private val flow = MutableStateFlow(DraftSession())
    private var initialized = false
    private fun prefs(context: Context) = context.getSharedPreferences("wrf_native_draft", Context.MODE_PRIVATE)
    @Synchronized fun observe(context: Context): StateFlow<DraftSession> {
        if (!initialized) {
            flow.value = DraftSession.restore(prefs(context).getString("session", "{}").orEmpty(), System.currentTimeMillis())
            initialized = true
        }
        return flow
    }
    @Synchronized fun update(context: Context, transform: (DraftSession) -> DraftSession) {
        observe(context)
        flow.value = transform(flow.value)
        prefs(context).edit().putString("session", flow.value.encode(System.currentTimeMillis()).toString()).apply()
    }
    fun setDraft(context: Context, transform: (Draft) -> Draft) = update(context) { it.withDraft(transform(it.draft)) }
    fun setOptions(context: Context, transform: (DraftOptions) -> DraftOptions) = update(context) { it.copy(options = transform(it.options)) }
    fun reset(context: Context, lane: String = "Dragon") = update(context) { DraftSession(Draft(lane)) }
}
