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

    @Test fun invalidLocalPathsNeverReachAssets() {
        for (path in listOf("../x.png", "/etc/passwd", "https://example.com/x.png", "icons/x.png", "foo..png", "x.html")) {
            assertEquals("", Catalog.safeIcon(path))
        }
        assertEquals("champ_aatrox.png", Catalog.safeIcon("champ_aatrox.png"))
    }
}
