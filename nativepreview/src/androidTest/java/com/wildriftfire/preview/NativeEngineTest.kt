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
        val expected = context.assets.open("wrf_engine_expected.json").bufferedReader().use { org.json.JSONObject(it.readText()) }
        assertEquals(expected.getJSONArray("items").toString(), org.json.JSONArray(result.getJSONArray("items").rows().map { it.getString("item") }).toString())
        assertEquals(expected.getJSONArray("runes").toString(), result.getJSONArray("runes").toString())
        assertEquals(expected.getString("boot"), result.getString("boot"))
        assertEquals(expected.getJSONArray("picks").toString(), org.json.JSONArray(result.getJSONArray("picks").rows().map { it.getString("id") }).toString())
    }
}
