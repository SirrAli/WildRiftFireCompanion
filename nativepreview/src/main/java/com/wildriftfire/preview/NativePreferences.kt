package com.wildriftfire.preview

import android.content.Context
import org.json.JSONObject

internal object NativePreferences {
    private fun prefs(context: Context) = context.getSharedPreferences("native_wrf_settings", Context.MODE_PRIVATE)
    fun customBuilds(context: Context): JSONObject = runCatching { JSONObject(prefs(context).getString("custom", "{}")!!) }.getOrDefault(JSONObject())
    fun profile(context: Context): JSONObject = runCatching { JSONObject(prefs(context).getString("profile", "{}")!!) }.getOrDefault(JSONObject())
    fun favorites(context: Context): Set<String> = prefs(context).getStringSet("favorites", emptySet())?.toSet().orEmpty()
    fun favorites(context: Context, ids: Set<String>) { prefs(context).edit().putStringSet("favorites", ids).apply() }
    fun saveProfile(context: Context, profile: JSONObject) { prefs(context).edit().putString("profile", profile.toString()).apply() }
    fun record(context: Context, champion: String, lane: String, slot: String) =
        customBuilds(context).optJSONObject("$champion|$lane")?.optJSONObject("slots")?.optJSONObject(slot)
    @Synchronized fun saveRecord(context: Context, champion: String, lane: String, slot: String, record: JSONObject?) {
        require(slot in listOf("1","2","3") && lane in lanes)
        val all = customBuilds(context)
        val key = "$champion|$lane"
        val entry = all.optJSONObject(key) ?: JSONObject()
        val slots = entry.optJSONObject("slots") ?: JSONObject()
        if (record == null) slots.remove(slot) else slots.put(slot, record)
        entry.put("slots", slots); all.put(key, entry)
        prefs(context).edit().putString("custom", all.toString()).apply()
    }
}
