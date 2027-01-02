package com.wildriftfire.preview

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** The same native draft/picker used by the activity, not a second engine or HTML view. */
@Composable
internal fun HudDraftContent() {
    Box(Modifier.fillMaxSize().testTag("hudDraftRoot")) { HudDraftBody() }
}
@Composable
private fun HudDraftBody() {
    val context = LocalContext.current
    val session by remember(context) { NativeDraftStore.observe(context) }.collectAsState()
    val draft = session.draft
    val catalog by produceState<Catalog?>(null) {
        value = withContext(Dispatchers.IO) { runCatching { CatalogSync.load(context) }.getOrNull() }
    }
    var loading by remember { mutableStateOf(true) }
    LaunchedEffect(Unit) { kotlinx.coroutines.delay(4000); loading = false }
    var team by rememberSaveable { mutableStateOf<String?>(null) }
    var lane by rememberSaveable { mutableStateOf("Baron") }
    var self by rememberSaveable { mutableStateOf(false) }
    var lastAlly by rememberSaveable { mutableStateOf<String?>(null) }
    var lastEnemy by rememberSaveable { mutableStateOf<String?>(null) }
    var reset by rememberSaveable { mutableStateOf(false) }
    val current = catalog
    if (current == null) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            if (loading) CircularProgressIndicator(color = Mint) else Text("Catalog unavailable. Reopen HUD.", color = Rose)
        }
        return
    }
    val target = team?.let(Team::valueOf)
    if (self || target != null) {
        ChampionPicker(current, draft, target, lane, self,
            onTeam = { to ->
                val next = Picker(target ?: Team.ALLY, lane).changeTeam(to, draft, if (to == Team.ALLY) lastAlly else lastEnemy)
                team = next.team.name; lane = next.lane
            },
            onLane = { l -> lane = l; if (target == Team.ALLY) lastAlly = l else lastEnemy = l },
            onPick = { id ->
                if (self) { NativeDraftStore.setDraft(context) { it.pickSelf(id) }; self = false }
                else if (target != null) {
                    val next = draft.pick(target, lane, id)
                    if (next != draft) {
                        NativeDraftStore.setDraft(context) { it.pick(target, lane, id) }
                        lane = Picker(target, lane).advance(next).lane
                        if (target == Team.ALLY) lastAlly = lane else lastEnemy = lane
                    }
                }
            },
            onClear = { if (target != null) NativeDraftStore.setDraft(context) { it.clear(target, lane) } },
            onDone = { self = false; team = null })
    } else Column(Modifier.fillMaxSize()) {
        if (reset) {
            Text("Reset all picks and match settings?", color = Ink, modifier = Modifier.padding(8.dp))
            Row {
                TextButton(onClick = { NativeDraftStore.reset(context, draft.ownLane); reset = false; lastAlly = null; lastEnemy = null }) { Text("Reset", color = Rose) }
                TextButton(onClick = { reset = false }) { Text("Cancel") }
            }
        }
        DraftScreen(current, session,
            onLane = { l -> NativeDraftStore.setDraft(context) { it.withLane(l) } },
            onSelf = { self = true },
            onPicker = { t, l -> team = t.name; lane = l; if (t == Team.ALLY) lastAlly = l else lastEnemy = l },
            onSwap = { t,a,b -> NativeDraftStore.setDraft(context) { it.swap(t,a,b) } },
            onReset = { reset = true },
            onRecommended = { id -> NativeDraftStore.setDraft(context) { it.pickSelf(id) } },
            onAuto = { NativeDraftStore.setDraft(context) { it.copy(self = null) } })
    }
}
