package com.wildriftfire.preview

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

internal fun JSONArray?.rows(): List<JSONObject> = this?.let { a -> (0 until a.length()).mapNotNull(a::optJSONObject) } ?: emptyList()
internal fun JSONArray?.texts(): List<String> = this?.let { a -> (0 until a.length()).mapNotNull { a.optString(it).takeIf(String::isNotBlank) } } ?: emptyList()

@Composable
private fun Heading(title: String, subtitle: String) {
    Text(title, fontSize = 27.sp, fontWeight = FontWeight.Black, color = Ink)
    Text(subtitle, color = Muted, fontSize = 12.sp)
}

@Composable
internal fun ItemsPage(catalog: Catalog) {
    var query by rememberSaveable { mutableStateOf("") }
    val data = remember(catalog, query) { catalog.root.optJSONArray("items").rows()
        .filter { listOf(it.optString("name"), it.optString("category"), it.optString("stats")).any { t -> t.contains(query.trim(), true) } }
        .sortedBy { it.optString("name") } }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(12.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
        item { Heading("Items library", "${data.size} items · Patch ${catalog.patch}"); SearchField(query, { query = it }, "Search items", "itemSearch") }
        items(data, key = { it.getString("name") }) { row ->
            val name = row.getString("name")
            Section(name) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    AssetIcon(catalog.itemIcons[name].orEmpty(), name, Modifier.size(52.dp), 10)
                    Column(Modifier.weight(1f)) {
                        Text(listOf(row.optString("category"), row.optString("tier").takeIf { it.isNotBlank() }?.let { "$it tier" }, "${row.optInt("cost")} gold").filterNotNull().joinToString(" · "), fontSize = 12.sp, color = Gold)
                        Text(row.optString("stats"), color = Ink)
                    }
                }
                Text(row.optString("passive"), color = Muted, fontSize = 13.sp)
            }
        }
    }
}

@Composable
internal fun RunesPage(catalog: Catalog) {
    var query by rememberSaveable { mutableStateOf("") }
    val runes = catalog.root.optJSONObject("runes")
    val trees = runes?.optJSONObject("trees")
    val treeNames = remember(catalog) { trees?.keys()?.asSequence()?.toList().orEmpty() }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(12.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
        item { Heading("Runes & spells", "Patch ${catalog.patch}"); SearchField(query, { query = it }, "Search runes or spells", "runeSearch") }
        items(runes?.optJSONArray("keystones").rows().filter { it.toString().contains(query, true) }) { row ->
            Section(row.optString("name")) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                    AssetIcon(Catalog.runeIcon(row.optString("name")), row.optString("name"), Modifier.size(46.dp), 10)
                    Column { Text(row.optString("cd"), color = Gold); Text(row.optString("desc"), color = Ink, fontSize = 13.sp) }
                }
            }
        }
        treeNames.forEach { tree ->
            val array = trees?.optJSONArray(tree)
            val entries = (0 until (array?.length() ?: 0)).flatMap { array?.optJSONArray(it).texts() }.filter { it.contains(query, true) || tree.contains(query, true) }
            if (entries.isNotEmpty()) item { Section(tree) { entries.forEach { Text(it, color = Ink, fontSize = 13.sp) } } }
        }
        items(catalog.root.optJSONArray("spells").rows().filter { it.toString().contains(query, true) }) { row ->
            Section(row.optString("name"), Mint) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                    AssetIcon(Catalog.spellIcon(row.optString("name")), row.optString("name"), Modifier.size(46.dp), 10)
                    Text(row.optString("desc"), color = Ink, fontSize = 13.sp)
                }
            }
        }
    }
}

@Composable
internal fun StatsPage(catalog: Catalog, onOpen: (Champion, String) -> Unit) {
    var lane by rememberSaveable { mutableStateOf<String?>(null) }
    var query by rememberSaveable { mutableStateOf("") }
    var rank by rememberSaveable { mutableStateOf("1") }
    val ranks = listOf("1" to "Diamond+", "2" to "Master+", "3" to "Challenger", "4" to "Legendary")
    val rows = remember(catalog, lane, query, rank) {
        catalog.root.optJSONArray("champions").rows().flatMap { entry ->
            val c = catalog.byId[entry.optString("slug")] ?: return@flatMap emptyList()
            if (!c.name.contains(query, true)) return@flatMap emptyList()
            val stats = entry.optJSONObject("rankStats")?.optJSONObject(rank) ?: return@flatMap emptyList()
            lanes.filter { lane == null || lane == it }.mapNotNull { l ->
                val a = stats.optJSONArray(l) ?: return@mapNotNull null
                val wr = a.optDouble(0)
                if (!wr.isFinite() || wr !in 0.0..100.0) null else StatRow(c, l, wr, a.optDouble(1), a.optDouble(2))
            }
        }.sortedByDescending { it.win }
    }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(12.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
        item {
            Heading("Champion stats", "${catalog.statsDate} · ${catalog.root.optString("statsSource")}")
            SearchField(query, { query = it }, "Search stats")
            LaneSelector(lane, { lane = it }, true)
            // Bracket IDs and their published labels come from the stable app.
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                ranks.forEach { (id, name) -> FilterChip(selected = rank == id, onClick = { rank = id }, label = { Text(name, fontSize = 10.sp) }, modifier = Modifier.weight(1f)) }
            }
        }
        items(rows, key = { it.champ.id + "/" + it.lane }) { row ->
            Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Panel)
                .clickable { onOpen(row.champ, row.lane) }.padding(10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Portrait(row.champ, Modifier.size(47.dp))
                Column(Modifier.weight(1f)) {
                    Text(row.champ.name, fontWeight = FontWeight.Bold, color = Ink)
                    Text(row.lane, color = Muted, fontSize = 12.sp)
                }
                Column(horizontalAlignment = Alignment.End) {
                    Text("Win ${percent(row.win)}", color = Mint, fontWeight = FontWeight.Bold)
                    Text("Pick ${percent(row.pick)} · Ban ${percent(row.ban)}", color = Muted, fontSize = 11.sp)
                }
            }
        }
    }
}
private data class StatRow(val champ: Champion, val lane: String, val win: Double, val pick: Double, val ban: Double)
private fun percent(n: Double) = if (n.isFinite() && n in 0.0..100.0) String.format(java.util.Locale.US, "%.1f%%", n) else "—"

@Composable
internal fun PatchPage(catalog: Catalog, syncing: Boolean, status: String, sync: () -> Unit) {
    val notes = catalog.root.optJSONObject("patchNotesFull")
    val groups = listOf("champions" to "Champions", "items" to "Items", "system" to "System")
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(12.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
        item { Heading("Patch notes", notes?.optString("title").orEmpty().ifBlank { catalog.patch }); Text(notes?.optString("date").orEmpty(), color = Muted); Button(onClick = sync, enabled = !syncing) { Text(if (syncing) "Syncing…" else "Live Sync") }; if(status.isNotBlank()) Text(status, color = Muted) }
        for ((key, title) in groups) {
            val rows = notes?.optJSONArray(key).rows()
            if (rows.isNotEmpty()) item { Text(title, color = Gold, fontWeight = FontWeight.Bold) }
            items(rows) { row ->
                Section(row.optString("name").ifBlank { row.optString("target") }, if (row.optString("type") == "NERF") Rose else Mint) {
                    Text(row.optString("type"), color = Muted, fontSize = 12.sp)
                    Text(row.optString("summary"), color = Ink, fontSize = 13.sp)
                    row.optJSONArray("changes").texts().forEach { Text(it, color = Ink, fontSize = 13.sp) }
                }
            }
        }
    }
}

@Composable
internal fun DraftAnalysisPanel(catalog: Catalog, draft: Draft, onSelect: (String) -> Unit) {
    val context = LocalContext.current
    var mode by rememberSaveable { mutableStateOf("base") }
    var fed by remember(draft) { mutableStateOf(emptySet<String>()) }
    var threats by rememberSaveable { mutableStateOf(arrayListOf<String>()) }
    var busy by remember(draft, mode, fed, threats) { mutableStateOf(false) }
    var resultText by rememberSaveable(draft, mode, fed, threats, catalog.patch) { mutableStateOf<String?>(null) }
    var error by remember(draft, mode, fed, threats) { mutableStateOf<String?>(null) }
    // A request is bound to the exact inputs that started it. Discard late
    // results after changing a pick, mode or threat via the keyed subtree.
    key(draft, mode, fed, threats, catalog) {
        val jobScope = rememberCoroutineScope()
        Section("Counter analysis", Mint) {
            if (draft.self != null) {
                Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    listOf("base" to "Base", "personalized" to "Personalized", "onhit" to "On-Hit").forEach { (id, name) ->
                        if (id != "personalized" || draft.ownLane == "Dragon") FilterChip(selected = mode == id, onClick = { mode = id }, label = { Text(name, fontSize = 11.sp) })
                    }
                }
            }
            if (draft.self != null) {
                val picked = catalog.byId[draft.self]
                if (picked != null) Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    for (id in listOf("1","2","3")) if (NativePreferences.record(context, picked.name, draft.ownLane, id) != null)
                        FilterChip(selected = mode == id, onClick = { mode = id }, label = { Text("Custom $id") })
                }
            }
            if (draft.enemies.isNotEmpty()) {
                Text("Fed enemies", color = Muted, fontSize = 12.sp)
                draft.enemies.values.forEach { id ->
                    Row(Modifier.fillMaxWidth().clickable { fed = if (id in fed) fed - id else fed + id }, verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(id in fed, { checked -> fed = if (checked) fed + id else fed - id })
                        Text(catalog.byId[id]?.name.orEmpty(), color = Ink)
                    }
                }
            }
            Text("Manual threats", color = Muted, fontSize = 12.sp)
            listOf("healing", "shields", "tanks", "burst", "cc", "ap", "poke", "crit").chunked(4).forEach { group ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                    group.forEach { t ->
                        FilterChip(selected = t in threats, onClick = { threats = ArrayList(if (t in threats) threats - t else threats + t) },
                            label = { Text(t.uppercase(), fontSize = 10.sp) }, modifier = Modifier.weight(1f))
                    }
                }
            }
            Button(enabled = !busy, modifier = Modifier.fillMaxWidth().testTag("computeCounter"), onClick = {
                busy = true; error = null; resultText = null
                jobScope.launch {
                    try { resultText = NativeEngine.analyze(context, catalog.raw, draft, mode, fed, threats.toSet()).toString() }
                    catch (e: CancellationException) { throw e }
                    catch (e: Exception) { error = "Counter engine unavailable. Check Android System WebView is up to date and retry." }
                    finally { busy = false }
                }
            }) { Text(if (busy) "Computing…" else "Compute counters") }
            if (busy) LinearProgressIndicator(Modifier.fillMaxWidth(), color = Mint)
            error?.let { Text(it, color = Rose) }
            val data = resultText?.let { remember(it) { JSONObject(it) } }
            if (data != null) CounterResult(catalog, data, onSelect)
        }
    }
}

@Composable
private fun CounterResult(catalog: Catalog, data: JSONObject, onSelect: (String) -> Unit) {
    if (data.isNull("id")) { Text(data.optString("unavailableReason"), color = Muted); return }
    val context = LocalContext.current
    var hudStatus by remember { mutableStateOf("") }
    Button(onClick = {
        hudStatus = HudActions.pin(context, data.optString("name") + " · Counter",
            listOf(data.optString("boot")) + data.optJSONArray("items").rows().map { it.optString("item") } + data.optString("upgrade"),
            data.optJSONArray("runes").texts(), data.optJSONArray("spellDetails").rows().map { it.optString("name") })
    }, modifier = Modifier.fillMaxWidth()) { Text("Pin Counter HUD") }
    if (hudStatus.isNotBlank()) Text(hudStatus, color = Muted, fontSize = 12.sp)
    Text("Recommended · ${data.optString("name")}", fontWeight = FontWeight.Black, color = Gold, fontSize = 18.sp, modifier = Modifier.testTag("counterResult"))
    Text("Build · ${data.optString("mode")} · ${data.optJSONObject("confidence")?.optString("basis").orEmpty()}", color = Muted, fontSize = 12.sp)
    data.optJSONArray("threats").texts().takeIf { it.isNotEmpty() }?.let { Text("Threats · ${it.joinToString()}", color = Rose) }
    val boot = data.optString("boot")
    if (boot.isNotBlank()) Text("$boot → ${data.optString("upgrade")}", color = Gold)
    data.optString("bootReason").takeIf(String::isNotBlank)?.let { Text(it, fontSize = 12.sp, color = Muted) }
    for (row in data.optJSONArray("items").rows()) {
        val name = row.optString("item")
        Row(horizontalArrangement = Arrangement.spacedBy(9.dp), verticalAlignment = Alignment.CenterVertically) {
            AssetIcon(catalog.itemIcons[name].orEmpty(), name, Modifier.size(41.dp), 9)
            Column(Modifier.weight(1f)) { Text(name, color = Ink, fontWeight = FontWeight.Bold); Text(row.optString("reason").ifBlank { row.optJSONObject("why")?.optJSONObject("basis")?.optString("text").orEmpty() }, color = Muted, fontSize = 12.sp) }
        }
    }
    Text("Runes", color = Gold, fontWeight = FontWeight.Bold)
    data.optJSONArray("runes").texts().forEach { name ->
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) { AssetIcon(Catalog.runeIcon(name), name, Modifier.size(32.dp), 8); Text(name, color = Ink) }
    }
    Text("Spells", color = Gold, fontWeight = FontWeight.Bold)
    data.optJSONArray("spellDetails").rows().forEach { row -> Text(row.optString("name") + row.optString("reason").takeIf(String::isNotBlank)?.let { " · $it" }.orEmpty(), color = Ink, fontSize = 13.sp) }
    val notes = data.optJSONArray("notes").texts()
    if (notes.isNotEmpty()) { Text("Reasons", color = Mint); notes.forEach { Text(it, color = Muted, fontSize = 12.sp) } }
    val spares = data.optJSONArray("spares").rows()
    if (spares.isNotEmpty()) { Text("Situational items", color = Gold); spares.forEach { Text(it.optString("item") + " · " + it.optString("reason"), color = Ink, fontSize = 12.sp) } }
    Text("Counter heroes", color = Gold, fontWeight = FontWeight.Bold)
    for (p in data.optJSONArray("picks").rows()) {
        Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(PanelLight).clickable { onSelect(p.optString("id")) }.padding(9.dp), horizontalArrangement = Arrangement.spacedBy(9.dp), verticalAlignment = Alignment.CenterVertically) {
            catalog.byId[p.optString("id")]?.let { Portrait(it, Modifier.size(42.dp)) }
            Column { Text(p.optString("name"), color = Ink, fontWeight = FontWeight.Bold); Text(p.optString("basis"), color = Muted, fontSize = 12.sp) }
        }
    }
}
