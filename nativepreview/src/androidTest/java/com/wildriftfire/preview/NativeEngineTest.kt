package com.wildriftfire.preview

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class NativeEngineTest {
    @Test fun packagedCounterEngineMatchesGoldenDraft() = runBlocking {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val db = context.assets.open("master_wr_7.3g.json").bufferedReader().use { it.readText() }
        val draft = Draft("Dragon", "caitlyn", mapOf("Support" to "braum"),
            mapOf("Baron" to "garen", "Jungle" to "vi", "Support" to "soraka"))
        val result = NativeEngine.analyze(context, db, draft, "base", setOf("vi"), setOf("tanks"))
        assertEquals("caitlyn", result.getString("id"))
        assertEquals(5, result.getJSONArray("items").length())
        assertEquals(5, result.getJSONArray("runes").length())
        assertEquals(2, result.getJSONArray("spellDetails").length())
        assertTrue(result.getJSONArray("threats").toString().contains("healing"))
        assertTrue(result.getJSONArray("picks").length() >= 3)
        val expected = InstrumentationRegistry.getInstrumentation().context.assets.open("wrf_engine_runtime_expected.json").bufferedReader().use { org.json.JSONObject(it.readText()) }
        assertEquals(org.json.JSONObject(db).getString("syncedAt"), expected.getString("syncedAt"))
        assertEquals(expected.getJSONArray("items").toString(), org.json.JSONArray(result.getJSONArray("items").rows().map { it.getString("item") }).toString())
        assertEquals(expected.getJSONArray("runes").toString(), result.getJSONArray("runes").toString())
        assertEquals(expected.getString("boot"), result.getString("boot"))
        assertEquals(expected.getJSONArray("picks").toString(), org.json.JSONArray(result.getJSONArray("picks").rows().map { it.getString("id") }).toString())
        assertEquals(3,result.getJSONArray("bans").length())
        assertTrue(result.getJSONArray("gameplan").length() >= 3)
        val split=result.getJSONObject("damageSplit")
        assertEquals(100,split.getInt("adPct")+split.getInt("apPct"))
        val req=NativeEngine.request(DraftSession(draft,DraftOptions(allySpell="Exhaust", excluded=setOf("ashe"))))
        val advanced=NativeEngine.execute(context,db,req)
        assertEquals("Exhaust",advanced.getString("allySpell"))
        assertFalse(advanced.getJSONArray("picks").rows().any { it.optString("id")=="ashe" })
        val purchase=NativeEngine.execute(context,db,req.put("operation","purchase").put("planned",org.json.JSONArray(listOf("Infinity Edge","Bloodthirster"))).put("owned",org.json.JSONArray(listOf("Infinity Edge"))))
        assertEquals(4,purchase.getInt("free"))
        assertEquals("Bloodthirster",purchase.getString("next"))
    }

    @Test fun nativeGuideModesAndCustomValidation() = runBlocking {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val db = context.assets.open("master_wr_7.3g.json").bufferedReader().use { it.readText() }
        val draft = Draft("Jungle", "kindred")
        val guide = NativeEngine.execute(context,db,NativeEngine.request(draft,"onhit",emptySet(),emptySet()).put("operation","guide"))
        assertEquals("onhit", guide.getString("mode"))
        assertTrue(guide.getJSONArray("runes").toString().contains("Legend: Alacrity"))
        assertTrue(guide.getJSONArray("items").toString().contains("Blade of the Ruined King"))
        val normal = NativeEngine.execute(context,db,NativeEngine.request(Draft("Dragon","caitlyn"),"base",emptySet(),emptySet()).put("operation","guide"))
        assertTrue(normal.getJSONObject("matchups").getJSONArray("weak").length() > 0)
        val runes = normal.getJSONArray("runes")
        val record = org.json.JSONObject().put("core",normal.getJSONArray("items"))
            .put("bootT2",normal.getString("boot")).put("bootT3",normal.getString("upgrade"))
            .put("spells",normal.getJSONArray("spells")).put("skillOrder",normal.getString("skill"))
            .put("runes",org.json.JSONObject().put("keystone",runes.getString(0)).put("primary",org.json.JSONArray(runes.texts().subList(1,4))).put("secondary",runes.getString(4)))
        val req = NativeEngine.request(Draft("Dragon","caitlyn"),"base",emptySet(),emptySet()).put("operation","validateCustom").put("record",record)
        assertTrue(NativeEngine.execute(context,db,req).getBoolean("valid"))
        record.put("core",org.json.JSONArray(List(5){ "Infinity Edge" }))
        assertFalse(NativeEngine.execute(context,db,req).getBoolean("valid"))
    }
}
