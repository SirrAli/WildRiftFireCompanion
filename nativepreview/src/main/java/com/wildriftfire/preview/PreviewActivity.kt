@file:OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)

package com.wildriftfire.preview

import android.content.Context
import android.graphics.BitmapFactory
import android.os.Build
import android.os.Bundle
import android.view.Display
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.ArrowForward
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.List
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.util.lerp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import android.util.LruCache
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Locale
import kotlin.math.abs

private val Night = Color(0xFF08121F)
private val Panel = Color(0xFF101F30)
private val PanelLight = Color(0xFF1A3041)
private val Edge = Color(0xFF304A60)
private val Ink = Color(0xFFF2F6FA)
private val Muted = Color(0xFF9CB0C3)
private val Mint = Color(0xFF60E5CE)
private val Gold = Color(0xFFF3CE83)
private val Rose = Color(0xFFFF8CA1)
private val Shape = RoundedCornerShape(20.dp)

class PreviewActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Request the fastest available mode at the current resolution. Android may
        // still cap refresh rate for power, thermal or accessibility reasons.
        runCatching {
            val d: Display? = if (Build.VERSION.SDK_INT >= 30) display else {
                @Suppress("DEPRECATION")
                windowManager.defaultDisplay
            }
            val current = d?.mode ?: return@runCatching
            val fastest = d?.supportedModes.orEmpty().filter {
                it.physicalWidth == current.physicalWidth && it.physicalHeight == current.physicalHeight
            }.maxByOrNull { it.refreshRate } ?: return@runCatching
            window.attributes = window.attributes.apply {
                preferredDisplayModeId = fastest.modeId
                preferredRefreshRate = fastest.refreshRate
            }
        }
        setContent {
            MaterialTheme(colorScheme = darkColorScheme(
                primary = Mint, onPrimary = Night, secondary = Gold, background = Night,
                surface = Panel, onSurface = Ink, onBackground = Ink, outline = Edge,
                error = Rose, onSurfaceVariant = Muted
            )) {
                val catalog by produceState<Result<Catalog>?>(null) {
                    value = withContext(Dispatchers.IO) {
                        runCatching {
                            assets.open("master_wr_7.3g.json").bufferedReader().use { Catalog.parse(it.readText()) }
                        }
                    }
                }
                Surface(Modifier.fillMaxSize(), color = Night) {
                    when {
                        catalog == null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = Mint) }
                        catalog?.isFailure == true -> Box(Modifier.fillMaxSize().padding(24.dp), contentAlignment = Alignment.Center) {
                            Text("Couldn't load the bundled champion catalog. Reinstall the preview build.", color = Ink)
                        }
                        else -> Preview(catalog!!.getOrThrow())
                    }
                }
            }
        }
    }
}

private val draftSaver = listSaver<Draft, String>(
    save = { listOf(it.ownLane, it.self.orEmpty()) + lanes.map { lane -> it.allies[lane].orEmpty() } + lanes.map { lane -> it.enemies[lane].orEmpty() } },
    restore = { values ->
        Draft(
            ownLane = values[0],
            self = values[1].ifBlank { null },
            allies = lanes.mapIndexedNotNull { i, lane -> values[i + 2].takeIf(String::isNotBlank)?.let { lane to it } }.toMap(),
            enemies = lanes.mapIndexedNotNull { i, lane -> values[i + 7].takeIf(String::isNotBlank)?.let { lane to it } }.toMap()
        )
    }
)

@Composable
private fun Preview(catalog: Catalog) {
    val pager = rememberPagerState(pageCount = { 3 })
    val scope = rememberCoroutineScope()
    var draft by rememberSaveable(stateSaver = draftSaver) { mutableStateOf(Draft()) }
    var detail by rememberSaveable { mutableStateOf<String?>(null) }
    var detailLane by rememberSaveable { mutableStateOf<String?>(null) }
    var pickerTeam by rememberSaveable { mutableStateOf<String?>(null) }
    var pickerLane by rememberSaveable { mutableStateOf("Baron") }
    var lastAlly by rememberSaveable { mutableStateOf<String?>(null) }
    var lastEnemy by rememberSaveable { mutableStateOf<String?>(null) }
    var pickingSelf by rememberSaveable { mutableStateOf(false) }
    var guideFilter by rememberSaveable { mutableStateOf<String?>(null) }
    var search by rememberSaveable { mutableStateOf("") }
    var resetConfirm by rememberSaveable { mutableStateOf(false) }
    val haptic = LocalHapticFeedback.current
    val tabs = listOf("Guides", "Draft", "Tiers")
    val icons = listOf(Icons.Default.List, Icons.Default.Check, Icons.Default.Star)

    Column(Modifier.fillMaxSize().background(Night)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(42.dp).clip(RoundedCornerShape(14.dp)).background(Brush.linearGradient(listOf(PanelLight, Night))).border(1.dp, Gold.copy(alpha = .65f), RoundedCornerShape(14.dp)), contentAlignment = Alignment.Center) {
                Text("W", color = Gold, fontSize = 26.sp, fontWeight = FontWeight.Black)
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text("WRF", color = Ink, fontSize = 21.sp, fontWeight = FontWeight.Black, letterSpacing = 1.sp)
                Text("Patch ${catalog.patch} · Offline snapshot", color = Muted, fontSize = 11.sp)
            }
            Text("5.0 PREVIEW", color = Mint, fontWeight = FontWeight.Bold, fontSize = 10.sp,
                modifier = Modifier.clip(RoundedCornerShape(12.dp)).background(Mint.copy(alpha = .10f)).padding(horizontal = 9.dp, vertical = 7.dp))
        }
        HorizontalPager(
            state = pager,
            beyondBoundsPageCount = 1,
            modifier = Modifier.weight(1f).fillMaxWidth().testTag("nativePager")
        ) { page ->
            Box(Modifier.fillMaxSize().graphicsLayer {
                val distance = abs((pager.currentPage - page) + pager.currentPageOffsetFraction).coerceIn(0f, 1f)
                // Pager owns translation and velocity; only a subtle compositor-only depth effect.
                scaleX = lerp(1f, .985f, distance)
                scaleY = scaleX
                alpha = lerp(1f, .96f, distance)
            }) {
                when (page) {
                    0 -> Guides(catalog, search, guideFilter, { search = it }, { guideFilter = it }) { champ ->
                        detailLane = guideFilter?.takeIf { it in champ.roles } ?: champ.roles.firstOrNull()
                        detail = champ.id
                    }
                    1 -> DraftScreen(catalog, draft, { draft = draft.withLane(it) }, { pickingSelf = true },
                        { team, lane ->
                            pickerTeam = team.name
                            pickerLane = lane
                            if (team == Team.ALLY) lastAlly = lane else lastEnemy = lane
                        },
                        { team, a, b -> draft = draft.swap(team, a, b) },
                        { resetConfirm = true })
                    2 -> Tiers(catalog) { champ -> detailLane = champ.roles.firstOrNull(); detail = champ.id }
                }
            }
        }
        Row(Modifier.fillMaxWidth().background(Panel).padding(horizontal = 12.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            tabs.forEachIndexed { index, name ->
                val active = pager.currentPage == index
                val fill by animateColorAsState(if (active) Mint.copy(alpha = .16f) else Color.Transparent, label = "tabFill")
                val tint by animateColorAsState(if (active) Mint else Muted, label = "tabTint")
                Column(
                    Modifier.weight(1f).clip(RoundedCornerShape(15.dp)).background(fill)
                        .clickable { scope.launch { pager.animateScrollToPage(index) } }
                        .padding(vertical = 9.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Icon(icons[index], null, Modifier.size(24.dp), tint = tint)
                    Spacer(Modifier.height(4.dp))
                    Text(name, color = tint, fontSize = 12.sp, fontWeight = if (active) FontWeight.Bold else FontWeight.Medium)
                }
            }
        }
    }

    if (detail != null) {
        val champion = detail?.let(catalog.byId::get)
        if (champion != null) FullScreenPanel(onDismiss = { detail = null }) {
            GuideDetail(catalog, champion, detailLane, { detailLane = it }, { detail = null })
        }
    }
    val team = pickerTeam?.let { Team.valueOf(it) }
    if (team != null || pickingSelf) FullScreenPanel(onDismiss = { pickerTeam = null; pickingSelf = false }) {
        ChampionPicker(
            catalog, draft, team, pickerLane, pickingSelf,
            onTeam = { target ->
                val old = pickerTeam?.let { Team.valueOf(it) } ?: Team.ALLY
                val next = Picker(old, pickerLane).changeTeam(target, draft, if (target == Team.ALLY) lastAlly else lastEnemy)
                pickerTeam = next.team.name; pickerLane = next.lane
            },
            onLane = { lane ->
                pickerLane = lane
                if (team == Team.ALLY) lastAlly = lane else lastEnemy = lane
            },
            onPick = { id ->
                if (pickingSelf) {
                    draft = draft.pickSelf(id)
                    pickingSelf = false
                } else if (team != null) {
                    val next = draft.pick(team, pickerLane, id)
                    if (next != draft) {
                        draft = next
                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        pickerLane = Picker(team, pickerLane).advance(next).lane
                        if (team == Team.ALLY) lastAlly = pickerLane else lastEnemy = pickerLane
                    }
                }
            },
            onClear = { if (team != null) draft = draft.clear(team, pickerLane) },
            onDone = { pickerTeam = null; pickingSelf = false }
        )
    }
    if (resetConfirm) AlertDialog(
        onDismissRequest = { resetConfirm = false },
        title = { Text("Start a new draft?") },
        text = { Text("This clears your current preview picks.") },
        confirmButton = { TextButton(onClick = { draft = Draft(ownLane = draft.ownLane); resetConfirm = false; lastAlly = null; lastEnemy = null }) { Text("Reset") } },
        dismissButton = { TextButton(onClick = { resetConfirm = false }) { Text("Cancel") } }
    )
}

@Composable
private fun FullScreenPanel(onDismiss: () -> Unit, content: @Composable () -> Unit) {
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = true)) {
        // A full-screen native dialog preserves the underlying pager and scroll position.
        var shown by remember { mutableStateOf(false) }
        LaunchedEffect(Unit) { shown = true }
        Surface(Modifier.fillMaxSize(), color = Night) {
            AnimatedVisibility(shown, enter = fadeIn() + slideInVertically(initialOffsetY = { it / 12 }), exit = fadeOut()) { content() }
        }
    }
}

@Composable
private fun Guides(catalog: Catalog, query: String, lane: String?, onQuery: (String) -> Unit,
                   onLane: (String?) -> Unit, onOpen: (Champion) -> Unit) {
    val champions = remember(catalog, query, lane) { catalog.search(query, lane) }
    val scroll = rememberLazyListState()
    LazyColumn(Modifier.fillMaxSize(), state = scroll, contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 20.dp),
        verticalArrangement = Arrangement.spacedBy(11.dp)) {
        item {
            Text("Champion library", fontSize = 29.sp, fontWeight = FontWeight.Black, color = Ink, letterSpacing = (-.8).sp)
            Text("${champions.size} champions · Patch ${catalog.patch}", color = Muted, fontSize = 13.sp)
            Spacer(Modifier.height(14.dp))
            SearchField(query, onQuery, "Search champions")
            Spacer(Modifier.height(10.dp))
            LaneSelector(lane, onLane, true)
        }
        if (champions.isEmpty()) item { Text("No matching champions", Modifier.padding(18.dp), color = Muted) }
        items(champions, key = { it.id }) { champion ->
            ChampionCard(catalog, champion, lane, onOpen = { onOpen(champion) })
        }
    }
}

@Composable
private fun ChampionCard(catalog: Catalog, champion: Champion, lane: String?, onOpen: () -> Unit) {
    val role = lane ?: champion.roles.firstOrNull()
    val guide = champion.guide(role)
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val scale by animateFloatAsState(if (pressed) .977f else 1f, spring(stiffness = Spring.StiffnessMedium, dampingRatio = Spring.DampingRatioNoBouncy), label = "cardPress")
    Column(Modifier.fillMaxWidth().graphicsLayer { scaleX = scale; scaleY = scale }
        .clip(Shape).background(Brush.linearGradient(listOf(PanelLight, Panel, Night)))
        .border(1.dp, Edge, Shape).clickable(interactionSource = interaction, indication = null, onClick = onOpen).padding(13.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Portrait(champion, Modifier.size(76.dp).border(1.dp, Gold.copy(alpha = .7f), RoundedCornerShape(17.dp)))
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(champion.name, color = Ink, fontSize = 22.sp, fontWeight = FontWeight.Black, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(champion.roles.joinToString(" · "), color = Muted, fontSize = 12.sp)
                Spacer(Modifier.height(5.dp))
                Text(champion.tier(role) + " Tier" + if (champion.verified) "  ·  Verified" else "", color = Gold, fontSize = 11.sp, fontWeight = FontWeight.Bold)
            }
            val win = role?.let(champion.winRates::get)
            Column(horizontalAlignment = Alignment.End) {
                Text(win?.let { String.format(Locale.US, "%.1f%%", it) } ?: "—", color = if (win != null && win >= 50) Mint else Rose, fontWeight = FontWeight.Black, fontSize = 22.sp)
                Text("Diamond+\n${role.orEmpty()}", color = Muted, fontSize = 10.sp, lineHeight = 13.sp)
            }
        }
        Spacer(Modifier.height(13.dp))
        ItemStrip(catalog, guide.items)
        Spacer(Modifier.height(12.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(guide.runes.firstOrNull().orEmpty(), color = Mint, fontSize = 12.sp, maxLines = 1, modifier = Modifier.weight(1f))
            Text("Open guide", fontWeight = FontWeight.Bold, color = Gold, fontSize = 12.sp)
            Icon(Icons.Default.ArrowForward, null, Modifier.padding(start = 6.dp).size(17.dp), tint = Gold)
        }
    }
}

@Composable
private fun GuideDetail(catalog: Catalog, champion: Champion, lane: String?, onLane: (String?) -> Unit, onClose: () -> Unit) {
    val guide = champion.guide(lane)
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(18.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onClose) { Icon(Icons.Default.ArrowBack, "Back to library", tint = Mint) }
                Text("Champion guide", color = Muted, fontSize = 14.sp)
            }
            Box(Modifier.fillMaxWidth().height(154.dp).clip(Shape).background(Brush.horizontalGradient(listOf(Panel, PanelLight)))) {
                Portrait(champion, Modifier.align(Alignment.CenterEnd).size(154.dp), round = 0)
                Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(listOf(Night, Night.copy(alpha = .92f), Color.Transparent))))
                Column(Modifier.align(Alignment.CenterStart).padding(16.dp)) {
                    Text(champion.name, fontWeight = FontWeight.Black, fontSize = 30.sp, color = Ink)
                    Text(champion.title, color = Gold, fontSize = 13.sp)
                    Text(champion.tier(lane) + " Tier", color = Mint, fontWeight = FontWeight.Bold)
                }
            }
        }
        item { Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            champion.roles.forEach { role -> FilterChip(selected = role == lane, onClick = { onLane(role) }, label = { Text(role) }) }
        } }
        item {
            Section("Base build") {
                guide.items.forEach { name ->
                    Row(Modifier.fillMaxWidth().padding(vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                        AssetIcon(catalog.itemIcons[name].orEmpty(), name, Modifier.size(44.dp), 10)
                        Text(name, color = Ink, modifier = Modifier.padding(start = 11.dp))
                    }
                }
                if (guide.bootUpgrade.isNotBlank()) Text("Boot upgrade · ${guide.bootUpgrade}", color = Muted, fontSize = 12.sp)
            }
        }
        item { Section("Runes") { guide.runes.filter(String::isNotBlank).forEach { Text(it, color = Ink, modifier = Modifier.padding(vertical = 4.dp)) } } }
        item { Section("Spells & skills") {
            Text(guide.spells.joinToString("  ·  "), color = Gold)
            Text("Skill priority · ${guide.skillOrder}", color = Ink)
            Text(guide.source, color = Muted, fontSize = 12.sp)
        } }
    }
}

@Composable
private fun Tiers(catalog: Catalog, onOpen: (Champion) -> Unit) {
    var lane by rememberSaveable { mutableStateOf<String?>(null) }
    val sorted = remember(catalog, lane) { catalog.search("", lane) }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        item {
            Text("Tier list", fontSize = 29.sp, fontWeight = FontWeight.Black, color = Ink)
            Text("Patch ${catalog.patch} · Bundled rankings", color = Muted, fontSize = 12.sp)
            LaneSelector(lane, { lane = it }, true)
        }
        sorted.groupBy { it.tier(lane) }.forEach { (tier, champions) ->
            item { Text("$tier tier · ${champions.size}", color = Gold, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 8.dp)) }
            items(champions.chunked(4)) { group ->
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    group.forEach { c -> Column(Modifier.weight(1f).clip(RoundedCornerShape(15.dp)).background(Panel).clickable { onOpen(c) }.padding(7.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        Portrait(c, Modifier.fillMaxWidth().aspectRatio(1f))
                        Spacer(Modifier.height(5.dp))
                        Text(c.name, color = Ink, fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    } }
                    repeat(4 - group.size) { Spacer(Modifier.weight(1f)) }
                }
            }
        }
    }
}

@Composable
private fun DraftScreen(catalog: Catalog, draft: Draft, onLane: (String) -> Unit, onSelf: () -> Unit,
                        onPicker: (Team, String) -> Unit, onSwap: (Team, String, String) -> Unit, onReset: () -> Unit) {
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("Draft arena", fontSize = 29.sp, fontWeight = FontWeight.Black, color = Ink)
                    Text("Choose your team and matchups", color = Muted, fontSize = 12.sp)
                }
                IconButton(onClick = onReset) { Icon(Icons.Default.Refresh, "New draft", tint = Gold) }
            }
        }
        item {
            Section("Your pick", Mint) {
                LaneSelector(draft.ownLane, { if (it != null) onLane(it) }, false)
                Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(15.dp)).background(PanelLight).clickable(onClick = onSelf).padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically) {
                    val own = draft.self?.let(catalog.byId::get)
                    if (own != null) Portrait(own, Modifier.size(59.dp))
                    else EmptyPortrait(Modifier.size(59.dp), Mint)
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text(own?.name ?: "Select your champion", color = Ink, fontWeight = FontWeight.Bold)
                        Text(draft.ownLane, color = Mint, fontSize = 12.sp)
                    }
                    Icon(Icons.Default.ArrowForward, null, tint = Mint)
                }
            }
        }
        item { TeamPanel(catalog, draft, Team.ALLY, onPicker, onSwap) }
        item { TeamPanel(catalog, draft, Team.ENEMY, onPicker, onSwap) }
        item {
            Surface(color = Panel, shape = Shape) {
                Text("Native interaction preview. Counter calculations, Live Sync and the HUD remain in your installed stable WRF.", color = Muted, fontSize = 12.sp, modifier = Modifier.padding(15.dp))
            }
        }
    }
}

@Composable
private fun TeamPanel(catalog: Catalog, draft: Draft, team: Team, onPicker: (Team, String) -> Unit, onSwap: (Team, String, String) -> Unit) {
    val tint = if (team == Team.ALLY) Mint else Rose
    val slots = draft.allowed(team)
    val picks = draft.picks(team)
    var swapping by rememberSaveable(team.name) { mutableStateOf(false) }
    var first by rememberSaveable(team.name) { mutableStateOf<String?>(null) }
    LaunchedEffect(slots) { if (first != null && first !in slots) { first = null; swapping = false } }
    Section(if (team == Team.ALLY) "Ally team  ·  ${picks.size}/4" else "Enemy team  ·  ${picks.size}/5", tint) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
            slots.forEach { lane ->
                val c = picks[lane]?.let(catalog.byId::get)
                val selected = first == lane
                Column(
                    Modifier.weight(1f).clip(RoundedCornerShape(12.dp))
                        .border(if (selected) 2.dp else 1.dp, if (selected) tint else Edge, RoundedCornerShape(12.dp))
                        .clickable {
                            if (!swapping) onPicker(team, lane)
                            else if (first == null) first = lane
                            else { onSwap(team, first!!, lane); first = null; swapping = false }
                        }.padding(5.dp).semantics { contentDescription = "${team.name.lowercase()} $lane ${c?.name ?: "empty"}" },
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    if (c != null) Portrait(c, Modifier.fillMaxWidth().aspectRatio(1f)) else EmptyPortrait(Modifier.fillMaxWidth().aspectRatio(1f), tint)
                    Text(c?.name ?: "Pick", fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, color = if (c != null) Ink else Muted)
                    Text(lane, fontSize = 9.sp, color = tint, maxLines = 1)
                }
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            TextButton(onClick = { swapping = !swapping; first = null }, enabled = picks.isNotEmpty()) { Text(if (swapping) "Cancel swap" else "Swap", color = if (picks.isNotEmpty()) tint else Muted) }
            if (swapping) Text(if (first == null) "Select first slot" else "Select second slot", color = Muted, fontSize = 11.sp)
        }
    }
}

@Composable
private fun ChampionPicker(catalog: Catalog, draft: Draft, team: Team?, lane: String, self: Boolean,
                           onTeam: (Team) -> Unit, onLane: (String) -> Unit, onPick: (String) -> Unit,
                           onClear: () -> Unit, onDone: () -> Unit) {
    var query by rememberSaveable { mutableStateOf("") }
    var roleOnly by rememberSaveable { mutableStateOf(true) }
    val role = if (self) draft.ownLane else lane
    val champions = remember(catalog, query, roleOnly, role) { catalog.search(query, role.takeIf { roleOnly }) }
    val tint = if (team == Team.ENEMY) Rose else Mint
    Column(Modifier.fillMaxSize().padding(15.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(if (self) "Your champion" else "$role pick", color = Ink, fontSize = 24.sp, fontWeight = FontWeight.Black)
                Text(if (self) "Select your champion" else team?.let { "${draft.picks(it).size}/${draft.allowed(it).size} selected" }.orEmpty(), color = Muted, fontSize = 12.sp)
            }
            Button(onClick = onDone) { Text("Done", fontWeight = FontWeight.Bold) }
        }
        if (!self && team != null) {
            Row(Modifier.fillMaxWidth().padding(vertical = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Team.entries.forEach { t ->
                    val c = if (t == Team.ALLY) Mint else Rose
                    val bg by animateColorAsState(if (t == team) c else Panel, label = "team")
                    Box(Modifier.weight(1f).height(47.dp).clip(RoundedCornerShape(13.dp)).background(bg).clickable { onTeam(t) }, contentAlignment = Alignment.Center) {
                        Text(if (t == Team.ALLY) "Ally Team" else "Enemy Team", fontWeight = FontWeight.Bold, color = if (t == team) Night else Ink)
                    }
                }
            }
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                draft.allowed(team).forEach { l ->
                    FilterChip(selected = l == lane, onClick = { onLane(l) }, label = { Text(l + if (l in draft.picks(team)) " ✓" else "") })
                }
            }
            if (lane in draft.picks(team)) TextButton(onClick = onClear) { Text("Clear $lane pick", color = tint) }
        }
        SearchField(query, { query = it }, "Search champions", "pickerSearch")
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            FilterChip(selected = roleOnly, onClick = { roleOnly = !roleOnly }, label = { Text(if (roleOnly) "$role only" else "All champions") })
            Spacer(Modifier.weight(1f))
            Text("${champions.size} champions", color = Muted, fontSize = 12.sp)
        }
        LazyVerticalGrid(columns = GridCells.Adaptive(66.dp), modifier = Modifier.weight(1f).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(9.dp), contentPadding = PaddingValues(bottom = 16.dp)) {
            items(champions, key = { it.id }) { champ ->
                val active = if (self) draft.self == champ.id else team != null && draft.picks(team)[lane] == champ.id
                val allowed = if (self) champ.id !in draft.picked || active else team != null && draft.available(champ.id, team, lane)
                Column(Modifier.testTag("pick-${champ.id}").clip(RoundedCornerShape(12.dp)).graphicsLayer { alpha = if (allowed) 1f else .34f }
                    .border(if (active) 2.dp else 1.dp, if (active) tint else Edge, RoundedCornerShape(12.dp))
                    .background(Panel).clickable(enabled = allowed) { onPick(champ.id) }.padding(5.dp),
                    horizontalAlignment = Alignment.CenterHorizontally) {
                    Portrait(champ, Modifier.fillMaxWidth().aspectRatio(1f))
                    Spacer(Modifier.height(4.dp))
                    Text(champ.name, fontSize = 10.sp, color = Ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }
    }
}

@Composable
private fun LaneSelector(selected: String?, onSelect: (String?) -> Unit, all: Boolean) {
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        if (all) FilterChip(selected = selected == null, onClick = { onSelect(null) }, label = { Text("All") })
        lanes.forEach { lane -> FilterChip(selected = selected == lane, onClick = { onSelect(lane) }, label = { Text(lane) }) }
    }
}

@Composable
private fun SearchField(value: String, onValue: (String) -> Unit, placeholder: String, tag: String = "guideSearch") {
    OutlinedTextField(value = value, onValueChange = onValue, modifier = Modifier.fillMaxWidth().testTag(tag), singleLine = true,
        placeholder = { Text(placeholder, color = Muted) }, shape = RoundedCornerShape(15.dp),
        leadingIcon = { Icon(Icons.Default.Search, null, tint = Muted) },
        trailingIcon = { if (value.isNotEmpty()) IconButton(onClick = { onValue("") }) { Icon(Icons.Default.Close, "Clear search") } })
}

@Composable
private fun Section(title: String, tint: Color = Gold, content: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxWidth().clip(Shape).background(Panel).border(1.dp, tint.copy(alpha = .38f), Shape).padding(13.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(title, fontSize = 17.sp, fontWeight = FontWeight.Black, color = tint)
        content()
    }
}

@Composable
private fun ItemStrip(catalog: Catalog, names: List<String>) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        names.take(6).forEach { name -> AssetIcon(catalog.itemIcons[name].orEmpty(), name, Modifier.weight(1f).aspectRatio(1f), 10) }
        repeat((6 - names.size).coerceAtLeast(0)) { Spacer(Modifier.weight(1f)) }
    }
}

@Composable
private fun Portrait(champ: Champion, modifier: Modifier, round: Int = 13) = AssetIcon(champ.portrait, champ.name, modifier, round)

@Composable
private fun EmptyPortrait(modifier: Modifier, tint: Color) {
    Box(modifier.clip(RoundedCornerShape(12.dp)).background(tint.copy(alpha = .10f)), contentAlignment = Alignment.Center) {
        Text("+", fontSize = 23.sp, color = tint)
    }
}

private object BitmapCache {
    private val cache = object : LruCache<String, ImageBitmap>(20 * 1024 * 1024) {
        override fun sizeOf(key: String, value: ImageBitmap) = value.width * value.height * 4
    }
    fun get(context: Context, name: String): ImageBitmap? {
        if (Catalog.safeIcon(name).isEmpty()) return null
        cache.get(name)?.let { return it }
        return runCatching { context.assets.open("icons/$name").use { BitmapFactory.decodeStream(it)?.asImageBitmap() } }.getOrNull()?.also { cache.put(name, it) }
    }
}

@Composable
private fun AssetIcon(file: String, description: String, modifier: Modifier, round: Int) {
    val context = LocalContext.current.applicationContext
    val bitmap by produceState<ImageBitmap?>(null, file) {
        value = null
        value = withContext(Dispatchers.IO) { BitmapCache.get(context, file) }
    }
    Box(modifier.clip(RoundedCornerShape(round.dp)).background(PanelLight), contentAlignment = Alignment.Center) {
        if (bitmap != null) Image(bitmap!!, contentDescription = description, modifier = Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
        else Text(description.take(2).uppercase(Locale.ROOT), fontWeight = FontWeight.Bold, fontSize = 12.sp, color = Muted)
    }
}
