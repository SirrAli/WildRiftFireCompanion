package com.wildriftfire.preview

import java.io.File
import org.junit.Assert.*
import org.junit.Test

class CatalogTest {
    private val assets = listOf(File("../app/src/main/assets"), File("app/src/main/assets")).first { it.isDirectory }
    private val catalog = Catalog.parse(File(assets, "master_wr_7.3g.json").readText())

    @Test fun parsesRealDatabaseAndEveryPortraitExists() {
        assertTrue(catalog.champions.size >= 140)
        assertEquals(catalog.champions.size, catalog.byId.size)
        assertTrue(catalog.patch.isNotBlank())
        for (c in catalog.champions) {
            assertTrue(c.id.isNotBlank() && c.name.isNotBlank())
            assertTrue("Missing portrait for ${c.name}", File(assets, "icons/${c.portrait}").isFile)
            assertTrue(c.roles.isNotEmpty() && c.roles.all { it in lanes })
            assertTrue(c.winRates.values.all { it in 0.0..100.0 })
            assertTrue("Missing base items for ${c.name}", c.base.items.isNotEmpty())
        }
    }

    @Test fun searchAndRoleFilteringUseCatalogNotHardcodedRoster() {
        val aatrox = catalog.search("aatrox", "Baron").single()
        assertEquals("Aatrox", aatrox.name)
        assertTrue(catalog.search("aatrox", "Dragon").isEmpty())
        assertTrue(catalog.search(" ", "Support").all { "Support" in it.roles })
        assertTrue(aatrox.guide("Jungle").items.isNotEmpty())
    }

    @Test fun allGuideItemRuneAndSpellIconsResolveToLocalOrPreparedAssets() {
        val prepared = setOf("ddragon_3036.png", "ddragon_2501.png")
        val missing = mutableSetOf<String>()
        for (champ in catalog.champions) {
            for (guide in listOf(champ.base) + champ.variants.values) {
                for (item in guide.items) {
                    val file = catalog.itemIcons[item].orEmpty()
                    assertTrue("No icon mapping for $item", file.isNotBlank())
                    if (!File(assets, "icons/$file").isFile) missing.add(file)
                }
                for (rune in guide.runes.filter(String::isNotBlank)) {
                    assertTrue("Missing rune icon $rune", File(assets, "icons/${Catalog.runeIcon(rune)}").isFile)
                }
                for (spell in guide.spells) {
                    assertTrue("Missing spell icon $spell", File(assets, "icons/${Catalog.spellIcon(spell)}").isFile)
                }
            }
        }
        assertEquals(prepared, missing)
    }

    @Test fun liveCatalogRejectsDowngradesAndMalformedData() {
        assertEquals(catalog.patch, CatalogSync.validate(catalog.raw, catalog).patch)
        for (change in listOf<(org.json.JSONObject) -> Unit>(
            { it.put("schemaVersion", "99.0.0") },
            { it.put("syncedAt", "2001-01-01T00:00:00Z") },
            { it.put("champions", org.json.JSONArray()) }
        )) {
            val json = org.json.JSONObject(catalog.raw)
            change(json)
            assertThrows(Exception::class.java) { CatalogSync.validate(json.toString(), catalog) }
        }
    }

    @Test fun invalidLocalPathsNeverReachAssets() {
        for (path in listOf("../x.png", "/etc/passwd", "https://example.com/x.png", "icons/x.png", "foo..png", "x.html")) {
            assertEquals("", Catalog.safeIcon(path))
        }
        assertEquals("champ_aatrox.png", Catalog.safeIcon("champ_aatrox.png"))
    }
}
