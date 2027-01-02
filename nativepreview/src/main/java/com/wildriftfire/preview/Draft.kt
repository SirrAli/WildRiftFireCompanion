package com.wildriftfire.preview

internal enum class Team { ALLY, ENEMY }
internal data class Draft(
    val ownLane: String = "Dragon",
    val self: String? = null,
    val allies: Map<String, String> = emptyMap(),
    val enemies: Map<String, String> = emptyMap()
) {
    fun allowed(team: Team) = if (team == Team.ALLY) lanes.filter { it != ownLane } else lanes
    fun picks(team: Team) = if (team == Team.ALLY) allies else enemies
    val picked: Set<String> get() = (allies.values + enemies.values + listOfNotNull(self)).toSet()
    fun available(champion: String, team: Team, lane: String) = champion !in picked || picks(team)[lane] == champion
    fun withLane(lane: String): Draft {
        if (lane !in lanes || lane == ownLane) return this
        // Preserve the teammate assigned to the new self lane by moving them to the old slot.
        val moved = allies.toMutableMap()
        moved.remove(lane)?.let { moved[ownLane] = it }
        return copy(ownLane = lane, allies = moved)
    }
    fun pickSelf(id: String): Draft = if (id in picked && id != self) this else copy(self = id)
    fun pick(team: Team, lane: String, id: String): Draft {
        if (lane !in allowed(team) || !available(id, team, lane)) return this
        return withPicks(team, picks(team) + (lane to id))
    }
    fun clear(team: Team, lane: String) = withPicks(team, picks(team) - lane)
    fun swap(team: Team, a: String, b: String): Draft {
        if (a == b || a !in allowed(team) || b !in allowed(team)) return this
        val values = picks(team).toMutableMap()
        val first = values.remove(a)
        val second = values.remove(b)
        if (first != null) values[b] = first
        if (second != null) values[a] = second
        return withPicks(team, values)
    }
    private fun withPicks(team: Team, values: Map<String, String>) =
        if (team == Team.ALLY) copy(allies = values) else copy(enemies = values)
}

internal data class Picker(val team: Team, val lane: String) {
    fun changeTeam(to: Team, draft: Draft, remembered: String?): Picker {
        if (team == to) return this
        val valid = draft.allowed(to)
        return Picker(to, remembered?.takeIf { it in valid } ?: valid.firstOrNull { it !in draft.picks(to) } ?: valid.first())
    }
    // Keep the picker open at completion. Only Done or Android Back closes it.
    fun advance(draft: Draft): Picker {
        val valid = draft.allowed(team)
        val remaining = valid.drop(valid.indexOf(lane) + 1) + valid.take(valid.indexOf(lane).coerceAtLeast(0))
        return copy(lane = remaining.firstOrNull { it !in draft.picks(team) } ?: lane)
    }
}

// Treat a drag outside the team row as cancellation; never clamp it to an
// unintended first or last slot.
internal fun slotAt(x: Float, width: Float, slots: List<String>): String? {
    if (!x.isFinite() || !width.isFinite() || width <= 0f || x < 0f || x >= width || slots.isEmpty()) return null
    return slots.getOrNull((x / width * slots.size).toInt())
}
