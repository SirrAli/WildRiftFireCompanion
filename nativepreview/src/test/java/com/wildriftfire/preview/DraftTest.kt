package com.wildriftfire.preview

import org.junit.Assert.*
import org.junit.Test

class DraftTest {
    @Test fun keepsAllPicksUntilExplicitClear() {
        var draft = Draft()
        var picker = Picker(Team.ALLY, "Baron")
        val ally = listOf("a", "b", "c", "d")
        ally.forEach { id ->
            draft = draft.pick(picker.team, picker.lane, id)
            picker = picker.advance(draft)
        }
        assertEquals(4, draft.allies.size)
        assertEquals(Team.ALLY, picker.team)
        assertTrue(picker.lane in draft.allowed(Team.ALLY))
        val allyLane = picker.lane
        picker = picker.changeTeam(Team.ENEMY, draft, null)
        listOf("e", "f", "g", "h", "i").forEach { id ->
            draft = draft.pick(picker.team, picker.lane, id)
            picker = picker.advance(draft)
        }
        assertEquals(5, draft.enemies.size)
        assertEquals(5, draft.allowed(Team.ENEMY).size)
        assertEquals(allyLane, picker.changeTeam(Team.ALLY, draft, allyLane).lane)
        assertEquals(9, draft.picked.size)
    }

    @Test fun rejectsDuplicateAcrossBothTeamsAndSelf() {
        val d = Draft().pickSelf("a").pick(Team.ALLY, "Baron", "b").pick(Team.ENEMY, "Dragon", "c")
        assertEquals(d, d.pick(Team.ENEMY, "Mid", "a"))
        assertEquals(d, d.pick(Team.ENEMY, "Mid", "b"))
        assertEquals(d, d.pickSelf("c"))
        assertEquals(d, d.pick(Team.ALLY, "Dragon", "d"))
        assertEquals(d, d.pick(Team.ALLY, "Baron", "b"))
        assertEquals("b", d.clear(Team.ENEMY, "Dragon").allies["Baron"])
    }

    @Test fun swapAndChangeLanePreserveSelections() {
        val d = Draft().pick(Team.ALLY, "Mid", "a").pick(Team.ALLY, "Baron", "b")
        val swapped = d.swap(Team.ALLY, "Mid", "Baron")
        assertEquals("b", swapped.allies["Mid"])
        assertEquals("a", swapped.allies["Baron"])
        val changed = d.withLane("Mid")
        assertEquals("a", changed.allies["Dragon"])
        assertFalse("Mid" in changed.allies)
        assertEquals(d.picked, changed.picked)
        assertEquals(d, d.swap(Team.ALLY, "Dragon", "Mid"))
        val enemy = d.pick(Team.ENEMY, "Baron", "c").swap(Team.ENEMY, "Baron", "Jungle")
        assertEquals("c", enemy.enemies["Jungle"])
        assertFalse("Baron" in enemy.enemies)
    }

    @Test fun hitTestingRejectsOutsideRowsAndSupportsBothTeamSizes() {
        val ally = Draft().allowed(Team.ALLY)
        assertEquals("Baron", slotAt(0f, 400f, ally))
        assertEquals("Jungle", slotAt(150f, 400f, ally))
        assertEquals("Support", slotAt(399f, 400f, ally))
        assertEquals("Dragon", slotAt(350f, 500f, lanes))
        assertNull(slotAt(-1f, 400f, ally))
        assertNull(slotAt(400f, 400f, ally))
        assertNull(slotAt(Float.NaN, 400f, ally))
        assertNull(slotAt(0f, 0f, ally))
    }

    @Test fun invalidRememberedAllyLaneFallsBackToEmpty() {
        val d = Draft(ownLane = "Mid").pick(Team.ALLY, "Baron", "a")
        assertEquals("Jungle", Picker(Team.ENEMY, "Mid").changeTeam(Team.ALLY, d, "Mid").lane)
    }
}
