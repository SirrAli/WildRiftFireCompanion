package com.wildriftfire.preview

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

@Composable
internal fun LoadoutPanel(catalog: Catalog, champion: Champion, lane: String, base: BuildGuide, onOpen: (String) -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var mode by rememberSaveable(champion.id, lane) { mutableStateOf("base") }
    var editor by rememberSaveable { mutableStateOf(false) }
    var profileOpen by rememberSaveable { mutableStateOf(false) }
    var revision by remember { mutableIntStateOf(0) }
    var status by remember { mutableStateOf("") }
    val data by produceState<Result<JSONObject>?>(null, catalog.raw, champion.id, lane, mode, revision) {
        value = null
        try { value = Result.success(NativeEngine.execute(context, catalog.raw,
            NativeEngine.request(Draft(lane, champion.id), mode, emptySet(), emptySet()).put("operation", "guide"))) }
        catch (e: CancellationException) { throw e }
        catch (e: Exception) { value = Result.failure(e) }
    }
    val result = data?.getOrNull()
    val allowed = result?.optJSONArray("allowed").texts()
    Section("Loadout & HUD", Mint) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            listOf("base" to "Base", "personalized" to "Personalized", "onhit" to "On-Hit").forEach { (id, name) ->
                if (id == "base" || id in allowed) FilterChip(selected = mode == id, onClick = { mode = id }, label = { Text(name, fontSize = 11.sp) })
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            for (id in listOf("1","2","3")) if (id in allowed)
                FilterChip(selected = mode == id, onClick = { mode = id }, label = { Text("Custom $id") })
        }
        if (data == null) Text("Loading loadout options…", color = Muted, fontSize = 12.sp)
        if (data?.isFailure == true) Text("Engine unavailable · Base remains available", color = Rose)
        if (result != null && result.optString("mode") != "base") {
            val itemNames = listOf(result.optString("boot")) + result.optJSONArray("items").texts()
            ItemStrip(catalog, itemNames)
            Text(result.optJSONArray("runes").texts().joinToString(" · "), color = Ink, fontSize = 12.sp)
            Text(result.optJSONArray("spells").texts().joinToString(" · "), color = Gold, fontSize = 12.sp)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            OutlinedButton(onClick = { editor = true }, modifier = Modifier.weight(1f)) { Text("Custom builds") }
            if (lane == "Dragon") OutlinedButton(onClick = { profileOpen = true }, modifier = Modifier.weight(1f)) { Text("Playstyle") }
        }
        Button(enabled = mode == "base" || result?.optString("mode") == mode,
            onClick = {
                val r = result?.takeIf { it.optString("mode") == mode }
                val names = if (r != null) listOf(r.optString("boot")) + r.optJSONArray("items").texts() + r.optString("upgrade") else base.items + base.bootUpgrade
                status = HudActions.pin(context, champion.name + " · " + mode, names,
                    r?.optJSONArray("runes")?.texts() ?: base.runes, r?.optJSONArray("spells")?.texts() ?: base.spells)
            }, modifier = Modifier.fillMaxWidth()) { Text("Pin HUD") }
        if (status.isNotBlank()) Text(status, color = Muted, fontSize = 12.sp)
    }
    if (result != null) {
        val matchups = result.optJSONObject("matchups")
        for ((key,title) in listOf("strong" to "Strong against", "weak" to "Weak against")) {
            val heroes = matchups?.optJSONArray(key).rows()
            if (heroes.isNotEmpty()) Section(title, if (key == "strong") Mint else Rose) {
                heroes.chunked(3).forEach { group ->
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        group.forEach { row ->
                            catalog.byId[row.optString("id")]?.let { c ->
                                Column(Modifier.weight(1f).clickable { onOpen(c.id) }.padding(4.dp), horizontalAlignment = androidx.compose.ui.Alignment.CenterHorizontally) {
                                    Portrait(c, Modifier.size(46.dp))
                                    Text(c.name, color = Ink, fontSize = 10.sp)
                                }
                            }
                        }
                        repeat(3-group.size) { Spacer(Modifier.weight(1f)) }
                    }
                }
            }
        }
        val situational = result.optJSONArray("situationalRunes").rows()
        if (situational.isNotEmpty()) Section("Situational runes") {
            situational.forEach { r ->
                Text(r.optString("label"), color = Gold, fontWeight = FontWeight.Bold)
                Text("${r.optString("oldRune")} → ${r.optString("newRune")}", color = Ink)
                Text(r.optString("reason"), color = Muted, fontSize = 12.sp)
            }
        }
    }
    if (editor) FullScreenPanel(onDismiss = { editor = false; revision++ }) {
        CustomEditor(catalog, champion, lane, base) { editor = false; revision++ }
    }
    if (profileOpen) ProfileDialog { profileOpen = false; revision++ }
}

@Composable
private fun ProfileDialog(done: () -> Unit) {
    val context = LocalContext.current
    val saved = remember { NativePreferences.profile(context) }
    var asWeight by remember { mutableFloatStateOf(saved.optInt("attackSpeed", 95).toFloat()) }
    var kiting by remember { mutableFloatStateOf(saved.optInt("kiting", 90).toFloat()) }
    var dps by remember { mutableFloatStateOf(saved.optInt("sustainedDps", 85).toFloat()) }
    var survive by remember { mutableFloatStateOf(saved.optInt("survivability", 70).toFloat()) }
    var lifesteal by remember { mutableStateOf(saved.optBoolean("requireLifesteal", true)) }
    var blade by remember { mutableStateOf(saved.optBoolean("preferBlade", true)) }
    AlertDialog(onDismissRequest = done, title = { Text("ADC playstyle") }, text = {
        LazyColumn {
            item { Text("Attack speed · ${asWeight.toInt()}"); Slider(asWeight, { asWeight = it }, valueRange = 0f..100f) }
            item { Text("Kiting · ${kiting.toInt()}"); Slider(kiting, { kiting = it }, valueRange = 0f..100f) }
            item { Text("Sustained DPS · ${dps.toInt()}"); Slider(dps, { dps = it }, valueRange = 0f..100f) }
            item { Text("Survivability · ${survive.toInt()}"); Slider(survive, { survive = it }, valueRange = 0f..100f) }
            item { Row { Checkbox(lifesteal, { lifesteal = it }); Text("Require lifesteal") } }
            item { Row { Checkbox(blade, { blade = it }); Text("Prefer Blade of the Ruined King") } }
        }
    }, confirmButton = { Button(onClick = {
        NativePreferences.saveProfile(context, JSONObject().put("attackSpeed", asWeight.toInt()).put("kiting", kiting.toInt())
            .put("sustainedDps", dps.toInt()).put("survivability", survive.toInt()).put("requireLifesteal", lifesteal).put("preferBlade", blade))
        done()
    }) { Text("Save") } }, dismissButton = { TextButton(onClick = done) { Text("Cancel") } })
}

@Composable
private fun CustomEditor(catalog: Catalog, champion: Champion, lane: String, base: BuildGuide, done: () -> Unit) {
    val ctx = LocalContext.current
    var slot by rememberSaveable { mutableStateOf("1") }
    key(slot) {
        val saved = remember { NativePreferences.record(ctx, champion.name, lane, slot) }
        var name by rememberSaveable { mutableStateOf(saved?.optString("name") ?: "Custom $slot") }
        var core by remember { mutableStateOf(saved?.optJSONArray("core")?.texts()?.takeIf { it.size == 5 } ?: base.core) }
        var t2 by rememberSaveable { mutableStateOf(saved?.optString("bootT2") ?: base.boots) }
        var t3 by rememberSaveable { mutableStateOf(saved?.optString("bootT3") ?: base.bootUpgrade) }
        val savedRunes = saved?.optJSONObject("runes")
        var runes by remember { mutableStateOf(if(savedRunes == null) base.runes else listOf(savedRunes.optString("keystone")) + savedRunes.optJSONArray("primary").texts() + savedRunes.optString("secondary")) }
        var spells by remember { mutableStateOf(saved?.optJSONArray("spells")?.texts()?.takeIf { it.size == 2 } ?: base.spells) }
        var skill by rememberSaveable { mutableStateOf(saved?.optString("skillOrder") ?: base.skillOrder) }
        var busy by remember { mutableStateOf(false) }
        var status by remember { mutableStateOf("") }
        val items = remember(catalog) { catalog.root.optJSONArray("items").rows() }
        val runeDb = catalog.root.optJSONObject("runes")
        val trees = runeDb?.optJSONObject("trees")
        val primaryOptions = remember(catalog) {
            (0..2).map { index -> trees?.keys()?.asSequence()?.flatMap { tree ->
                trees?.optJSONArray(tree)?.optJSONArray(index).texts().asSequence().map { it.substringBefore(" (") }
            }?.distinct()?.sorted()?.toList().orEmpty() }
        }
        val scope = rememberCoroutineScope()
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            item { Text("${champion.name} · $lane", fontSize = 23.sp, color = Gold, fontWeight = FontWeight.Bold); TextButton(onClick = done) { Text("Done") } }
            item { Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) { listOf("1","2","3").forEach { id -> FilterChip(selected = slot == id, onClick = { if (!busy) slot = id }, label = { Text("Slot $id") }) } } }
            item { OutlinedTextField(name, { name = it.take(22) }, label = { Text("Build name") }, singleLine = true, modifier = Modifier.fillMaxWidth()) }
            item { Text("Items", color = Gold, fontWeight = FontWeight.Bold) }
            items(core.indices.toList()) { i -> ChoiceRow("Item ${i+1}", core[i], items.filter { it.optString("category") != "Boots" }.map { it.optString("name") }) { n -> core = core.toMutableList().apply { set(i,n) } } }
            item { ChoiceRow("Boots", t2, items.filter { it.optString("category") == "Boots" }.map { it.optString("name") }) { t2 = it } }
            item { ChoiceRow("Upgrade", t3, items.filter { it.optString("category") == "Boots" }.map { it.optString("name") }) { t3 = it } }
            item { Text("Runes", color = Gold, fontWeight = FontWeight.Bold) }
            items(runes.indices.toList()) { i ->
                val options = when (i) { 0 -> runeDb?.optJSONArray("keystones").rows().map { it.optString("name") }; 4 -> primaryOptions.flatten().distinct(); else -> primaryOptions.getOrElse(i-1) { emptyList() } }
                ChoiceRow(if (i == 0) "Keystone" else if (i == 4) "Secondary" else "Primary $i", runes[i], options) { n -> runes = runes.toMutableList().apply { set(i,n) } }
            }
            items(spells.indices.toList()) { i -> ChoiceRow("Spell ${i+1}", spells[i], catalog.root.optJSONArray("spells").rows().map { it.optString("name") }) { n -> spells = spells.toMutableList().apply { set(i,n) } } }
            item { ChoiceRow("Skill order", skill, listOf("Q > W > E","Q > E > W","W > Q > E","W > E > Q","E > Q > W","E > W > Q")) { skill = it } }
            item {
                Button(enabled = !busy, onClick = {
                    if (runes.size != 5) { status = "Incomplete rune page"; return@Button }
                    busy = true
                    val record = JSONObject().put("name",name.ifBlank { "Custom $slot" }).put("core",JSONArray(core))
                        .put("bootT2",t2).put("bootT3",t3).put("runes",JSONObject().put("keystone",runes[0]).put("primary",JSONArray(runes.subList(1,4))).put("secondary",runes[4]))
                        .put("spells",JSONArray(spells)).put("skillOrder",skill)
                    scope.launch {
                        try {
                            val request = NativeEngine.request(Draft(lane,champion.id),"base",emptySet(),emptySet()).put("operation","validateCustom").put("record",record)
                            if (NativeEngine.execute(ctx,catalog.raw,request).optBoolean("valid")) {
                                NativePreferences.saveRecord(ctx,champion.name,lane,slot,record); status = "Saved custom $slot"
                            } else status = "Invalid loadout: check duplicate or exclusive items, boots, rune tree slots and distinct spells."
                        } catch (e: CancellationException) { throw e }
                        catch (_: Exception) { status = "Validation unavailable. Nothing saved." }
                        finally { busy = false }
                    }
                }, modifier = Modifier.fillMaxWidth()) { Text(if (busy) "Validating…" else "Save custom build") }
                if (status.isNotBlank()) Text(status, color = Muted)
                OutlinedButton(enabled = !busy, onClick = {
                    core = base.core; t2 = base.boots; t3 = base.bootUpgrade; runes = base.runes; spells = base.spells; skill = base.skillOrder
                }) { Text("Load base") }
            }
        }
    }
}

@Composable
private fun ChoiceRow(label: String, value: String, choices: List<String>, select: (String) -> Unit) {
    var open by remember { mutableStateOf(false) }
    OutlinedButton(onClick = { open = true }, modifier = Modifier.fillMaxWidth()) { Text("$label · $value") }
    if (open) {
        var query by remember { mutableStateOf("") }
        AlertDialog(onDismissRequest = { open = false }, title = { Text(label) }, text = {
            Column {
                OutlinedTextField(query, { query = it }, singleLine = true, placeholder = { Text("Search") })
                LazyColumn(Modifier.heightIn(max = 320.dp)) {
                    items(choices.distinct().filter { it.contains(query, true) }) { n ->
                        Text(n, Modifier.fillMaxWidth().clickable { select(n); open = false }.padding(12.dp), color = Ink)
                    }
                }
            }
        }, confirmButton = { TextButton(onClick = { open = false }) { Text("Cancel") } })
    }
}
