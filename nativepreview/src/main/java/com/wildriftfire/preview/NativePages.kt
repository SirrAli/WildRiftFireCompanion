package com.wildriftfire.preview

import androidx.compose.foundation.Canvas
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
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
    var tierMode by rememberSaveable { mutableStateOf(false) }
    var category by rememberSaveable { mutableStateOf("All") }
    val categories = if (tierMode) listOf("All","Fighter","Assassin","Marksman","Magic","Defense","Support","Boots")
        else listOf("All","Marksman","Physical","Magic","Defense","Support","Boots","Active")
    val data = remember(catalog, query, tierMode, category) { catalog.root.optJSONArray("items").rows()
        .filter { it ->
            val matches = listOf(it.optString("name"), it.optString("category"), it.optString("stats"),it.optString("passive")).any { t -> t.contains(query.trim(), true) }
            val categoryMatch = category == "All" || if (tierMode) category in it.optJSONArray("wrfCats").texts()
                else if(category=="Active") it.optBoolean("active") else it.optString("category")==category
            matches && categoryMatch && (!tierMode || it.optString("tier").isNotBlank())
        }.sortedBy { it.optString("name") }.let { if(tierMode) it.sortedBy { i -> listOf("S","A","B","C","D").indexOf(i.optString("tier")) } else it } }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(12.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
        item {
            Heading("Items library", "${data.size} items · Patch ${catalog.patch}")
            SearchField(query, { query = it }, "Search items", "itemSearch")
            Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                FilterChip(!tierMode,{ tierMode=false;category="All" },{ Text("Encyclopedia") })
                FilterChip(tierMode,{ tierMode=true;category="All" },{ Text("Tier list") })
            }
            categories.chunked(3).forEach { group -> Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                group.forEach { c -> FilterChip(category==c,{category=c},{Text(c,fontSize=11.sp)}) }
            } }
        }
        if(data.isEmpty()) item { Text("No matching items",color=Muted) }
        val groups = if (tierMode) data.groupBy { it.optString("tier") } else mapOf("" to data)
        groups.forEach { (tier,rows) ->
            if(tier.isNotBlank()) item {
                Text("$tier tier",color=Gold,fontWeight=FontWeight.Bold)
                Text(catalog.root.optJSONObject("itemTierInfo")?.optString(tier).orEmpty(),color=Muted,fontSize=12.sp)
            }
            items(rows, key = { it.getString("name") }) { row ->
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
}

private data class RuneEntry(val name:String,val tree:String,val description:String,val cooldown:String,val tier:String)

@Composable
internal fun RunesPage(catalog: Catalog) {
    var query by rememberSaveable { mutableStateOf("") }
    var category by rememberSaveable { mutableStateOf("All") }
    val runes = catalog.root.optJSONObject("runes")
    val trees = runes?.optJSONObject("trees")
    val treeNames = remember(catalog) { trees?.keys()?.asSequence()?.toList().orEmpty() }
    val entries = remember(catalog) {
        val tiers = catalog.root.optJSONObject("runeTiers")
        val tierMap = tiers?.keys()?.asSequence()?.flatMap { key -> tiers?.optJSONArray(key).texts().asSequence().map { it to key } }?.toMap().orEmpty()
        val keystones = runes?.optJSONArray("keystones").rows().map { r ->
            val n=r.optString("name")
            RuneEntry(n,"Keystone",r.optString("desc"),r.optString("cd"),tierMap[n]?:"B")
        }
        val minors = treeNames.flatMap { tree ->
            val array=trees?.optJSONArray(tree)
            (0 until (array?.length() ?: 0)).flatMap { array?.optJSONArray(it).texts() }.map { entry ->
                val name=entry.substringBefore(" (").trim()
                RuneEntry(name,tree,entry.substringAfter("(",entry).removeSuffix(")"),"",tierMap[name]?:"B")
            }
        }
        (keystones+minors).distinctBy { it.name }.sortedBy { it.name }
    }
    val filtered = entries.filter { r ->
        (category=="All" || category==r.tree || (category=="Minor" && r.tree!="Keystone")) &&
            listOf(r.name,r.tree,r.description).any { it.contains(query,true) }
    }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(12.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
        item {
            Heading("Runes & spells", "Patch ${catalog.patch}")
            SearchField(query, { query = it }, "Search runes or spells", "runeSearch")
            (listOf("All","Keystone","Minor")+treeNames+listOf("Spells")).chunked(3).forEach { group ->
                Row(horizontalArrangement=Arrangement.spacedBy(4.dp)) { group.forEach { c -> FilterChip(category==c,{category=c},{Text(c,fontSize=11.sp)}) } }
            }
        }
        if(category!="Spells") listOf("S","A","B","C","D").forEach { tier ->
            val group=filtered.filter { it.tier==tier }
            if(group.isNotEmpty()) item { Text("$tier Tier runes",color=Gold,fontWeight=FontWeight.Bold); Text(catalog.root.optJSONObject("runeTierInfo")?.optString(tier).orEmpty(),color=Muted,fontSize=12.sp) }
            items(group, key={it.name}) { r ->
                Section(r.name) {
                    Row(horizontalArrangement=Arrangement.spacedBy(9.dp),verticalAlignment=Alignment.CenterVertically) {
                        AssetIcon(Catalog.runeIcon(r.name),r.name,Modifier.size(44.dp),10)
                        Column { Text(listOf(r.tree,r.cooldown).filter(String::isNotBlank).joinToString(" · "),color=Gold,fontSize=12.sp); Text(r.description,color=Ink,fontSize=13.sp) }
                    }
                }
            }
        }
        if(category=="All" || category=="Spells") items(catalog.root.optJSONArray("spells").rows().filter { it.toString().contains(query, true) }) { row ->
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
    var sort by rememberSaveable { mutableStateOf("win") }
    var descending by rememberSaveable { mutableStateOf(true) }
    var comparisons by rememberSaveable { mutableStateOf(arrayListOf<String>()) }
    var metric by rememberSaveable { mutableIntStateOf(0) }
    val ranks = listOf("1" to "Diamond+", "2" to "Master+", "3" to "Challenger", "4" to "Legendary")
    val rows = remember(catalog, lane, query, rank, sort, descending) {
        catalog.root.optJSONArray("champions").rows().flatMap { entry ->
            val c = catalog.byId[entry.optString("slug")] ?: return@flatMap emptyList()
            if (!c.name.contains(query, true)) return@flatMap emptyList()
            val stats = entry.optJSONObject("rankStats")?.optJSONObject(rank) ?: return@flatMap emptyList()
            lanes.filter { lane == null || lane == it }.mapNotNull { l ->
                val a = stats.optJSONArray(l) ?: return@mapNotNull null
                val wr = a.optDouble(0)
                if (!wr.isFinite() || wr !in 0.0..100.0) null else StatRow(c, l, wr, a.optDouble(1), a.optDouble(2))
            }
        }.let { list ->
            val ordered = when(sort) {
                "name" -> list.sortedBy { it.champ.name }
                "role" -> list.sortedBy { it.lane }
                "pick" -> list.sortedBy { it.pick }
                "ban" -> list.sortedBy { it.ban }
                else -> list.sortedBy { it.win }
            }
            if(descending) ordered.reversed() else ordered
        }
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
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                listOf("win" to "Win", "pick" to "Pick", "ban" to "Ban", "name" to "Name", "role" to "Lane").forEach { (id,label) ->
                    FilterChip(sort == id, { if (sort == id) descending = !descending else { sort = id; descending = id !in listOf("name","role") } },
                        { Text(label + if (sort == id) (if(descending) " ↓" else " ↑") else "", fontSize = 10.sp) }, modifier = Modifier.weight(1f))
                }
            }
            Text("Tap + beside a champion to compare up to six.", color = Muted, fontSize = 12.sp)
            if (comparisons.isNotEmpty()) StatsComparison(catalog, comparisons, metric, { metric = it }, { id -> comparisons = ArrayList(comparisons - id) })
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
                val id = row.champ.id + "/" + row.lane
                TextButton(onClick = { comparisons = ArrayList(if (id in comparisons) comparisons - id else (comparisons + id).take(6)) },
                    enabled = id in comparisons || comparisons.size < 6) { Text(if (id in comparisons) "−" else "+") }
            }
        }
    }
}

@Composable
private fun StatsComparison(catalog: Catalog, selected: List<String>, metric: Int, onMetric: (Int) -> Unit, onRemove: (String) -> Unit) {
    val history = remember(catalog) { catalog.root.optJSONArray("statsHistory").rows().filter { it.optString("date").isNotBlank() }.distinctBy { it.optString("date") }.sortedBy { it.optString("date") } }
    val byDate = history.size >= 2
    val labels = if (byDate) history.map { it.optString("date").takeLast(5) } else listOf("Diamond+","Master+","Challenger","Legendary")
    val colors = listOf(Mint, Gold, Rose, Color(0xFF8DA6FF), Color(0xFFE1A2F8), Color(0xFFFF9E66))
    val series = remember(catalog,selected,metric) {
        selected.mapNotNull { id ->
            val (hero,lane) = id.split("/",limit=2).takeIf { it.size == 2 } ?: return@mapNotNull null
            val champ = catalog.byId[hero] ?: return@mapNotNull null
            val raw = catalog.root.optJSONArray("champions").rows().firstOrNull { it.optString("slug") == hero }
            val arrays = if (byDate) history.map { it.optJSONObject("data")?.optJSONObject(champ.name)?.optJSONArray(lane) }
                else (1..4).map { raw?.optJSONObject("rankStats")?.optJSONObject(it.toString())?.optJSONArray(lane) }
            Triple(id, "${champ.name} · $lane", arrays.map { a -> a?.optDouble(metric)?.takeIf { it.isFinite() && it in 0.0..100.0 } })
        }
    }
    Section(if (byDate) "Daily recorded history" else "Rank bracket comparison", Mint) {
        Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
            listOf("Win","Pick","Ban").forEachIndexed { i,label -> FilterChip(metric == i, { onMetric(i) }, { Text(label) }) }
        }
        val values = series.flatMap { it.third }.filterNotNull()
        if (values.isNotEmpty()) {
            val lo = (values.minOrNull()!! - 1).coerceAtLeast(0.0)
            val hi = (values.maxOrNull()!! + 1).coerceAtMost(100.0)
            Canvas(Modifier.fillMaxWidth().height(154.dp)) {
                val pad = 7.dp.toPx()
                val w = (size.width - 2*pad).coerceAtLeast(1f)
                val h = (size.height - 2*pad).coerceAtLeast(1f)
                repeat(4) { i -> val y = pad+h*i/3; drawLine(Edge, Offset(pad,y), Offset(pad+w,y), 1f) }
                series.forEachIndexed { i, row ->
                    var last: Offset? = null
                    row.third.forEachIndexed { k, v ->
                        if (v == null) last = null else {
                            val point = Offset(pad + w*k/(labels.size-1).coerceAtLeast(1),pad+h*(1-(v-lo)/(hi-lo).coerceAtLeast(.01)).toFloat())
                            last?.let { drawLine(colors[i], it, point, 2.dp.toPx()) }
                            drawCircle(colors[i], 3.dp.toPx(), point); last = point
                        }
                    }
                }
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text(labels.first(), color = Muted, fontSize = 10.sp)
                Text("${percent(lo)} – ${percent(hi)}", color = Muted, fontSize = 10.sp)
                Text(labels.last(), color = Muted, fontSize = 10.sp)
            }
        } else Text("No recorded values for this comparison.", color = Muted)
        series.forEachIndexed { i,row ->
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(row.second, color = colors[i], fontWeight = FontWeight.Bold, fontSize = 12.sp)
                    Text(labels.zip(row.third).joinToString(" · ") { (label,v) -> "$label ${v?.let(::percent) ?: "—"}" }, color = Muted, fontSize = 10.sp)
                }
                TextButton(onClick = { onRemove(row.first) }) { Text("×") }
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
internal fun DraftAnalysisPanel(catalog: Catalog, session: DraftSession, onSelect: (String) -> Unit) {
    val context = LocalContext.current
    val draft = session.draft
    val options = session.options
    val settings = options.copy(owned = emptyList())
    val scopeKey = session.copy(options = settings)
    var busy by remember(scopeKey, catalog) { mutableStateOf(false) }
    var resultText by rememberSaveable(scopeKey, catalog.raw) { mutableStateOf<String?>(null) }
    var error by remember(scopeKey, catalog) { mutableStateOf<String?>(null) }
    var exclusionsOpen by rememberSaveable { mutableStateOf(false) }
    var exclusionQuery by rememberSaveable { mutableStateOf("") }
    val change: ((DraftOptions) -> DraftOptions) -> Unit = { NativeDraftStore.setOptions(context, it) }
    key(scopeKey, catalog) {
        val jobScope = rememberCoroutineScope()
        Section("Counter analysis", Mint) {
            if (draft.self != null) {
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    listOf("base" to "Base", "personalized" to "Personalized", "onhit" to "On-Hit").forEach { (id, name) ->
                        if (id != "personalized" || draft.ownLane == "Dragon")
                            FilterChip(selected = options.mode == id, onClick = { change { it.copy(mode = id) } }, label = { Text(name, fontSize = 11.sp) })
                    }
                }
                val picked = catalog.byId[draft.self]
                if (picked != null) Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    for (id in listOf("1","2","3")) if (NativePreferences.record(context, picked.name, draft.ownLane, id) != null)
                        FilterChip(selected = options.mode == id, onClick = { change { it.copy(mode = id) } }, label = { Text("Custom $id") })
                }
            }
            Text("Team needs", color = Muted, fontSize = 12.sp)
            listOf("auto" to "Auto", "magic" to "AP", "physical" to "AD", "frontline" to "Frontline", "balanced" to "Balance").chunked(3).forEach { choices ->
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    choices.forEach { (id,label) -> FilterChip(options.teamNeed == id, { change { it.copy(teamNeed = id) } }, { Text(label) }) }
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Switch(options.poolOnly, { value -> change { it.copy(poolOnly = value) } })
                Text("Favorites pool only", modifier = Modifier.padding(start = 9.dp), color = Ink)
            }
            OutlinedButton(onClick = { exclusionsOpen = !exclusionsOpen }, modifier = Modifier.fillMaxWidth()) {
                Text("Excluded / banned champions · ${options.excluded.size}")
            }
            if (exclusionsOpen) {
                SearchField(exclusionQuery, { exclusionQuery = it }, "Search to exclude")
                options.excluded.sorted().forEach { id ->
                    TextButton(onClick = { change { it.copy(excluded = it.excluded - id) } }) { Text("Remove ${catalog.byId[id]?.name ?: id}", color = Rose) }
                }
                if (exclusionQuery.isNotBlank()) catalog.search(exclusionQuery).filter { it.id !in draft.picked && it.id !in options.excluded }.take(8).forEach { c ->
                    TextButton(onClick = { change { it.copy(excluded = it.excluded + c.id) }; exclusionQuery = "" }) { Text("+ ${c.name}") }
                }
            }
            val allyLane = when (draft.ownLane) { "Dragon" -> "Support"; "Support" -> "Dragon"; else -> null }
            if (allyLane != null && draft.allies[allyLane] != null) {
                Text("Ally spell", color = Muted, fontSize = 12.sp)
                val spells = if (draft.ownLane == "Support") listOf("Barrier","Cleanse","Heal","Ghost") else listOf("Ignite","Exhaust","Heal","Barrier")
                (listOf("Auto") + spells).chunked(3).forEach { group ->
                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        group.forEach { spell ->
                            FilterChip((options.allySpell ?: "Auto") == spell, { change { it.copy(allySpell = spell.takeUnless { it == "Auto" }) } }, { Text(spell, fontSize = 11.sp) })
                        }
                    }
                }
            }
            if (draft.enemies.isNotEmpty()) {
                Text("Fed enemies", color = Muted, fontSize = 12.sp)
                draft.enemies.values.forEach { id ->
                    Row(Modifier.fillMaxWidth().clickable { change { it.copy(fed = if (id in it.fed) it.fed - id else it.fed + id) } }, verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(id in options.fed, { checked -> change { it.copy(fed = if (checked) it.fed + id else it.fed - id) } })
                        Text(catalog.byId[id]?.name.orEmpty(), color = Ink)
                    }
                }
            }
            Text("Manual threats", color = Muted, fontSize = 12.sp)
            listOf("healing", "shields", "tanks", "burst", "cc", "ap", "poke", "crit").chunked(4).forEach { group ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                    group.forEach { t ->
                        FilterChip(selected = t in options.threats, onClick = { change { it.copy(threats = if (t in it.threats) it.threats - t else it.threats + t) } },
                            label = { Text(t.uppercase(), fontSize = 10.sp) }, modifier = Modifier.weight(1f))
                    }
                }
            }
            Button(enabled = !busy, modifier = Modifier.fillMaxWidth().testTag("computeCounter"), onClick = {
                busy = true; error = null; resultText = null
                jobScope.launch {
                    try { resultText = NativeEngine.execute(context, catalog.raw, NativeEngine.request(session)).toString() }
                    catch (e: CancellationException) { throw e }
                    catch (e: Exception) { error = "Counter engine unavailable. Check Android System WebView is up to date and retry." }
                    finally { busy = false }
                }
            }) { Text(if (busy) "Computing…" else "Compute counters") }
            if (busy) LinearProgressIndicator(Modifier.fillMaxWidth(), color = Mint)
            error?.let { Text(it, color = Rose) }
            val data = resultText?.let { remember(it) { JSONObject(it) } }
            if (data != null) CounterResult(catalog, session, data, onSelect)
        }
    }
}

@Composable
private fun CounterResult(catalog: Catalog, session: DraftSession, data: JSONObject, onSelect: (String) -> Unit) {
    val bans = data.optJSONArray("bans").rows()
    if (bans.isNotEmpty()) {
        Text("Smart bans", color = Gold, fontWeight = FontWeight.Bold)
        bans.forEach { b -> Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            catalog.byId[b.optString("id")]?.let { Portrait(it, Modifier.size(35.dp)) }
            Column { Text(b.optString("name"), color = Ink); Text(b.optString("tag"), color = Rose, fontSize = 11.sp) }
        } }
    }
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
    PurchaseTracker(catalog, session, data)
    data.optJSONObject("damageSplit")?.let { split ->
        Text("Enemy damage · ${split.optString("label")}", fontWeight = FontWeight.Bold, color = Mint)
        Text("${split.optInt("adPct")}% AD / ${split.optInt("apPct")}% AP · composition estimate", color = Muted, fontSize = 12.sp)
        LinearProgressIndicator(progress = split.optInt("adPct").coerceIn(0,100) / 100f, modifier = Modifier.fillMaxWidth(), color = Rose, trackColor = Mint)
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
    data.optJSONArray("runeSwaps").rows().forEach { r ->
        Text("${r.optString("oldRune")} → ${r.optString("newRune")} · ${r.optString("reason")}", color = Muted, fontSize = 12.sp)
    }
    val plan = data.optJSONArray("gameplan").texts()
    if (plan.isNotEmpty()) { Text("Tactical gameplan", color = Gold, fontWeight = FontWeight.Bold); plan.forEach { Text(it, color = Ink, fontSize = 12.sp) } }
    DamageLab(catalog, session, data)
    val partners = data.optJSONArray("partners").rows()
    if (partners.isNotEmpty()) {
        Text("Best bot partners", color = Gold)
        for (p in partners) {
            val id = p.optString("id")
            val lane = if (session.draft.ownLane == "Dragon") "Support" else "Dragon"
            val canPick = session.draft.available(id, Team.ALLY, lane)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                catalog.byId[id]?.let { Portrait(it, Modifier.size(39.dp)) }
                Column(Modifier.weight(1f)) { Text(p.optString("name"), color = Ink); Text(p.optString("reason"), color = Muted, fontSize = 11.sp) }
                TextButton(onClick = { NativeDraftStore.setDraft(context) { it.pick(Team.ALLY,lane,id) } }, enabled = canPick) { Text("Pick") }
            }
        }
        data.optString("allySpell").takeIf(String::isNotBlank)?.let { Text("Ally spell · $it", color = Mint) }
    }
    Text("Counter heroes", color = Gold, fontWeight = FontWeight.Bold)
    for (p in data.optJSONArray("picks").rows()) {
        Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(PanelLight).clickable { onSelect(p.optString("id")) }.padding(9.dp), horizontalArrangement = Arrangement.spacedBy(9.dp), verticalAlignment = Alignment.CenterVertically) {
            catalog.byId[p.optString("id")]?.let { Portrait(it, Modifier.size(42.dp)) }
            Column { Text(p.optString("name"), color = Ink, fontWeight = FontWeight.Bold); Text(p.optString("basis"), color = Muted, fontSize = 12.sp) }
        }
    }
}

@Composable
private fun PurchaseTracker(catalog: Catalog, session: DraftSession, data: JSONObject) {
    // The stable engine canonicalizes upgrades and checks item exclusivity.
    // Match inventory belongs to the locked champion and a complete enemy team.
    if (session.draft.self == null || session.draft.enemies.size != 5) {
        Text("Lock your pick and all five enemies to track purchases.", color = Muted, fontSize = 11.sp)
        return
    }
    val context = LocalContext.current
    val owned = session.options.owned
    val planned = remember(data) { data.optJSONArray("items").rows().map { it.optString("item") } }
    val result by produceState<Result<JSONObject>?>(null, catalog.raw, planned, owned) {
        value = null
        try {
            value = Result.success(NativeEngine.execute(context, catalog.raw, NativeEngine.request(session)
                .put("operation","purchase").put("planned",JSONArray(planned))))
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) { value = Result.failure(e) }
    }
    var query by rememberSaveable { mutableStateOf("") }
    Text("Purchase plan", color = Gold, fontWeight = FontWeight.Bold)
    val info = result?.getOrNull()
    LaunchedEffect(info,owned) {
        if(info != null) {
            val normalized = info.optJSONArray("owned").texts()
            if(normalized != owned) NativeDraftStore.setOptions(context) { current ->
                if(current.owned == owned) current.copy(owned=normalized) else current
            }
        }
    }
    if (info != null) {
        Text("Next · ${if (info.isNull("next")) "—" else info.optString("next")}", color = Mint, fontWeight = FontWeight.Bold)
        Text("${info.optInt("free")} free item slots", color = Muted, fontSize = 12.sp)
        info.optJSONArray("blocked").texts().takeIf { it.isNotEmpty() }?.let { Text("Blocked by owned items: ${it.joinToString()}", color = Rose) }
        info.optJSONArray("offPlan").texts().takeIf { it.isNotEmpty() }?.let { Text("Off plan: ${it.joinToString()}", color = Gold) }
        val candidates = info.optJSONArray("desired").texts()
        candidates.filter { it !in owned }.forEach { name ->
            TextButton(enabled = info.optInt("free") > 0 && owned.size < 5, onClick = { NativeDraftStore.setOptions(context) { it.copy(owned = (it.owned + name).distinct().take(5)) } }) { Text("Bought · $name") }
        }
    } else if (result?.isFailure == true) Text("Purchase plan unavailable · retry Compute", color = Rose)
    else Text("Updating purchase plan…", color = Muted, fontSize = 12.sp)
    owned.forEach { name ->
        TextButton(onClick = { NativeDraftStore.setOptions(context) { it.copy(owned = it.owned - name) } }) { Text("Remove purchased · $name", color = Mint) }
    }
    SearchField(query, { query = it }, "Enter other purchased item")
    if (query.isNotBlank() && owned.size < 5) catalog.root.optJSONArray("items").rows()
        .filter { it.optString("name").contains(query,true) && it.optString("category") != "Boots" && it.optInt("cost") > 0 && it.optString("name") !in owned }.take(6)
        .forEach { item ->
            TextButton(onClick = { val name = item.optString("name"); NativeDraftStore.setOptions(context) { it.copy(owned = (it.owned + name).distinct().take(5)) }; query = "" }) { Text("+ ${item.optString("name")}") }
        }
    if (owned.isNotEmpty()) TextButton(onClick = { NativeDraftStore.setOptions(context) { it.copy(owned = emptyList()) } }) { Text("Clear purchases", color = Rose) }
    val hints = data.optJSONObject("purchaseHints")
    if (hints != null) hints.keys().asSequence().map { hints.optString(it) }.filter(String::isNotBlank).distinct().forEach {
        Text(it, color = Muted, fontSize = 11.sp)
    }
}

@Composable
internal fun AbilitiesPanel(champion: Champion) {
    val context = LocalContext.current
    val entries by produceState<List<JSONArray>?>(null, champion.name) {
        value = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
            runCatching {
                val raw = context.assets.open("ability-texts.json").bufferedReader().use { it.readText() }
                val rows = JSONObject(raw).optJSONArray(champion.name)
                (0 until (rows?.length() ?: 0)).mapNotNull { rows?.optJSONArray(it) }
            }.getOrDefault(emptyList())
        }
    }
    var index by rememberSaveable(champion.id) { mutableIntStateOf(0) }
    Section("Abilities") {
        val data = entries
        if (data == null) Text("Loading abilities…", color = Muted)
        else if (data.isEmpty()) Text("No bundled ability text available for this champion.", color = Muted)
        else {
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                data.forEachIndexed { i, row ->
                    FilterChip(index == i, { index = i }, { Text(when (row.optString(0)) { "P" -> "P"; "1" -> "Q"; "2" -> "W"; "3" -> "E"; "4" -> "R"; else -> row.optString(0) }) }, modifier = Modifier.weight(1f))
                }
            }
            val selected = data.getOrNull(index) ?: data.first()
            Text(selected.optString(1), color = Gold, fontWeight = FontWeight.Bold)
            Text(selected.optString(2), color = Ink, fontSize = 13.sp)
            Text("Bundled ability reference", color = Muted, fontSize = 10.sp)
        }
    }
}

@Composable
private fun DamageLab(catalog: Catalog, session: DraftSession, data: JSONObject) {
    var open by rememberSaveable { mutableStateOf(false) }
    val context=LocalContext.current
    OutlinedButton(onClick={open=!open},modifier=Modifier.fillMaxWidth()) { Text(if(open) "Close Damage Lab" else "Damage Lab") }
    if(!open) return
    val fields=remember(data) { data.optJSONArray("labFields")?.let { a -> (0 until a.length()).mapNotNull(a::optJSONArray) }.orEmpty() }
    var count by rememberSaveable { mutableIntStateOf(3) }
    var melee by rememberSaveable { mutableStateOf(false) }
    var values by remember(data) { mutableStateOf(fields.associate { it.optString(0) to it.optString(2) }) }
    var result by remember(data,count,melee,values) { mutableStateOf<JSONObject?>(null) }
    var busy by remember(data,count,melee,values) { mutableStateOf(false) }
    var error by remember(data,count,melee,values) { mutableStateOf(false) }
    Text("Training model · single target, not a live game result.",color=Muted,fontSize=12.sp)
    Row(horizontalArrangement=Arrangement.spacedBy(4.dp)) {
        (1..5).forEach { n -> FilterChip(count==n,{count=n},{Text("$n")},modifier=Modifier.weight(1f)) }
    }
    Row(verticalAlignment=Alignment.CenterVertically) { Switch(melee,{melee=it}); Text("Melee model",color=Ink,modifier=Modifier.padding(start=8.dp)) }
    fields.chunked(2).forEach { group -> Row(horizontalArrangement=Arrangement.spacedBy(6.dp)) {
        group.forEach { field ->
            val id=field.optString(0)
            OutlinedTextField(value=values[id].orEmpty(),onValueChange={ v -> if(v.length<=10) values=values+(id to v) },
                label={Text(field.optString(1),fontSize=11.sp)},singleLine=true,modifier=Modifier.weight(1f),
                keyboardOptions=androidx.compose.foundation.text.KeyboardOptions(keyboardType=androidx.compose.ui.text.input.KeyboardType.Decimal))
        }
    } }
    key(data,count,melee,values) {
        val scope=rememberCoroutineScope()
        Button(enabled=!busy,modifier=Modifier.fillMaxWidth(),onClick={
            busy=true;error=false
            scope.launch {
                try {
                    val q=NativeEngine.request(session).put("operation","lab").put("count",count)
                        .put("paths",data.optJSONArray("labPaths")).put("values",JSONObject(values).put("melee",melee))
                    result=NativeEngine.execute(context,catalog.raw,q)
                } catch(e:CancellationException){throw e}
                catch(e:Exception){error=true}
                finally{busy=false}
            }
        }) { Text(if(busy) "Modeling…" else "Compare damage") }
    }
    if(error) Text("Damage Lab unavailable.",color=Rose)
    result?.optJSONArray("rows").rows().forEach { row ->
        Text(row.optString("label"),color=Gold,fontWeight=FontWeight.Bold)
        val r=row.optJSONObject("result")
        if(r==null) Text("Not enough compatible items for this model.",color=Muted,fontSize=12.sp)
        else {
            if(r.optBoolean("stale")) Text("Patch changed · affected passives disabled.",color=Rose,fontSize=11.sp)
            Text(r.optJSONArray("names").texts().joinToString(" · "),color=Muted,fontSize=11.sp)
            Text("Damage ${r.optDouble("damage").toInt()} · DPS ${r.optDouble("dps").toInt()} · ${r.optInt("hits")} hits · ${r.optInt("cost")}g",color=Ink,fontSize=12.sp)
            Text("Physical EHP ${r.optDouble("physicalEhp").toInt()} · Magic EHP ${r.optDouble("magicEhp").toInt()}",color=Muted,fontSize=12.sp)
        }
    }
}
