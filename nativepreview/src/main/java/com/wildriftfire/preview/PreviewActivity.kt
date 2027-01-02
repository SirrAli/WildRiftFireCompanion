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
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.togetherWith
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.core.tween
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
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.PagerDefaults
import androidx.compose.foundation.pager.PagerState
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ShoppingCart
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.ArrowForward
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.List
import androidx.compose.material.icons.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.lerp as blendColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import android.util.LruCache
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Locale
import kotlin.math.abs

internal val Night = Color(0xFF080F1B)
internal val Panel = Color(0xFF111F31)
internal val PanelLight = Color(0xFF22374A)
internal val Edge = Color(0xFF304A60)
internal val Ink = Color(0xFFF2F6FA)
internal val Muted = Color(0xFF9CB0C3)
internal val Mint = Color(0xFF60E5CE)
internal val Gold = Color(0xFFF3CE83)
internal val Rose = Color(0xFFFF8CA1)
internal val Shape = RoundedCornerShape(20.dp)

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
                            CatalogSync.load(this@PreviewActivity)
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

@Composable
private fun Preview(initialCatalog: Catalog) {
    var catalog by remember(initialCatalog) { mutableStateOf(initialCatalog) }
    val ctx = LocalContext.current
    val syncScope = rememberCoroutineScope()
    var syncing by remember { mutableStateOf(false) }
    var syncStatus by rememberSaveable { mutableStateOf("") }
    val sync: () -> Unit = {
        if (!syncing) {
            syncing = true
            syncStatus = ""
            syncScope.launch {
                try {
                    val next = CatalogSync.refresh(ctx, catalog)
                    syncStatus = if (next.raw == catalog.raw) "Latest catalog" else "Updated to patch ${next.patch}"
                    catalog = next
                } catch (e: kotlinx.coroutines.CancellationException) { throw e }
                catch (e: Exception) { syncStatus = "Sync unavailable · kept saved catalog" }
                finally { syncing = false }
            }
        }
    }
    val pager = rememberPagerState(pageCount = { tabNames.size })
    val scope = rememberCoroutineScope()
    val session by remember(ctx) { NativeDraftStore.observe(ctx) }.collectAsState()
    val draft = session.draft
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
    BoxWithConstraints(Modifier.fillMaxSize().background(
        Brush.verticalGradient(listOf(Color(0xFF14313D), Night, Night))
    )) {
        val wide = maxWidth >= 600.dp && maxWidth > maxHeight
        val compactHeight = maxHeight < 420.dp
        // This is the distance after the system touch slop, not a second
        // gesture detector. Keep the same light reach on larger screens.
        val pageWidth = if (wide) maxWidth - RailWidth else maxWidth
        val fling = PagerDefaults.flingBehavior(
            state = pager,
            snapPositionalThreshold = minOf(.06f, 18f / pageWidth.value),
            snapAnimationSpec = spring(dampingRatio = Spring.DampingRatioNoBouncy,
                stiffness = Spring.StiffnessMedium)
        )
        Column(Modifier.fillMaxSize()) {
            if (!compactHeight) BrandHeader(catalog.patch, syncing, syncStatus, sync)
            Row(Modifier.weight(1f).fillMaxWidth()) {
                if (wide) NavigationRailContent(pager) { index ->
                    scope.launch { pager.animateScrollToPage(index, animationSpec = navigationSpring()) }
                }
                HorizontalPager(
                    state = pager,
                    beyondBoundsPageCount = 2,
                    flingBehavior = fling,
                    modifier = Modifier.weight(1f).fillMaxHeight().testTag("nativePager")
                ) { page ->
                    // Keep pages fully opaque and at 1:1 scale during drag.
                    // No per-frame layout work or second motion clock.
                    when (page) {
                        0 -> Guides(catalog, search, guideFilter, { search = it }, { guideFilter = it }) { champ ->
                            detailLane = guideFilter?.takeIf { it in champ.roles } ?: champ.roles.firstOrNull()
                            detail = champ.id
                        }
                        1 -> DraftScreen(catalog, session, { lane -> NativeDraftStore.setDraft(ctx) { it.withLane(lane) } }, { pickingSelf = true },
                            { team, lane ->
                                pickerTeam = team.name
                                pickerLane = lane
                                if (team == Team.ALLY) lastAlly = lane else lastEnemy = lane
                            },
                            { team, a, b -> NativeDraftStore.setDraft(ctx) { it.swap(team, a, b) }
                                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove) },
                            { resetConfirm = true }, { id -> NativeDraftStore.setDraft(ctx) { it.pickSelf(id) } }, { NativeDraftStore.setDraft(ctx) { it.copy(self = null) } })
                        2 -> Tiers(catalog) { champ -> detailLane = champ.roles.firstOrNull(); detail = champ.id }
                        3 -> ItemsPage(catalog)
                        4 -> RunesPage(catalog)
                        5 -> StatsPage(catalog) { champ, lane -> detailLane = lane; detail = champ.id }
                        6 -> PatchPage(catalog, syncing, syncStatus, sync)
                    }
                }
            }
            if (!wide) NavigationBarContent(pager) { index ->
                scope.launch { pager.animateScrollToPage(index, animationSpec = navigationSpring()) }
            }
        }
    }

    if (detail != null) {
        val champion = detail?.let(catalog.byId::get)
        if (champion != null) FullScreenPanel(onDismiss = { detail = null }) {
            GuideDetail(catalog, champion, detailLane, { detailLane = it }, { detail = null }) { id ->
                detail = id; detailLane = catalog.byId[id]?.roles?.firstOrNull()
            }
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
                    NativeDraftStore.setDraft(ctx) { it.pickSelf(id) }
                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    pickingSelf = false
                } else if (team != null) {
                    val next = draft.pick(team, pickerLane, id)
                    if (next != draft) {
                        NativeDraftStore.setDraft(ctx) { it.pick(team, pickerLane, id) }
                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        pickerLane = Picker(team, pickerLane).advance(next).lane
                        if (team == Team.ALLY) lastAlly = pickerLane else lastEnemy = pickerLane
                    }
                }
            },
            onClear = { if (team != null) NativeDraftStore.setDraft(ctx) { it.clear(team, pickerLane) } },
            onDone = { pickerTeam = null; pickingSelf = false }
        )
    }
    if (resetConfirm) AlertDialog(
        onDismissRequest = { resetConfirm = false },
        title = { Text("Start a new draft?") },
        text = { Text("This clears your current preview picks.") },
        confirmButton = { TextButton(onClick = { NativeDraftStore.reset(ctx, draft.ownLane); resetConfirm = false; lastAlly = null; lastEnemy = null }) { Text("Reset") } },
        dismissButton = { TextButton(onClick = { resetConfirm = false }) { Text("Cancel") } }
    )
}

private fun navigationSpring() = spring<Float>(
    dampingRatio = Spring.DampingRatioNoBouncy, stiffness = Spring.StiffnessMedium
)
private val tabNames = listOf("Guides", "Draft", "Tiers", "Items", "Runes", "Stats", "Patch")
private val tabIcons = listOf(Icons.Default.List, Icons.Default.Check, Icons.Default.Star, Icons.Default.ShoppingCart, Icons.Default.Favorite, Icons.Default.Info, Icons.Default.DateRange)

@Composable
private fun BrandHeader(patch: String, syncing: Boolean, syncStatus: String, sync: () -> Unit) {
    val context = LocalContext.current
    var playStatus by rememberSaveable { mutableStateOf("") }
    Row(Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(43.dp).clip(RoundedCornerShape(14.dp))
            .background(Brush.linearGradient(listOf(Color(0xFF28585A), Night)))
            .border(1.dp, Gold.copy(alpha = .8f), RoundedCornerShape(14.dp)),
            contentAlignment = Alignment.Center) {
            Text("W", color = Gold, fontSize = 26.sp, fontWeight = FontWeight.Black)
        }
        Spacer(Modifier.width(11.dp))
        Column(Modifier.weight(1f)) {
            Text("WRF COMPANION", color = Gold, fontSize = 17.sp, fontWeight = FontWeight.Black, letterSpacing = .6.sp)
            Text(playStatus.ifBlank { syncStatus.ifBlank { "Patch $patch · Native preview" } }, color = Muted, fontSize = 11.sp, maxLines = 2)
        }
        TextButton(onClick = { playStatus = if (HudActions.play(context)) "" else "Wild Rift not installed" }) { Text("Play", color = Mint) }
        TextButton(onClick = { playStatus = HudActions.draft(context) }) { Text("HUD", color = Gold) }
        IconButton(onClick = sync, enabled = !syncing) { if (syncing) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp) else Icon(Icons.Default.Refresh, "Live Sync", tint = Gold) }
        Text("5.0 α5", color = Mint, fontWeight = FontWeight.Bold, fontSize = 11.sp,
            modifier = Modifier.clip(RoundedCornerShape(10.dp)).background(Mint.copy(alpha = .10f))
                .padding(horizontal = 10.dp, vertical = 7.dp))
    }
    HorizontalDivider(color = Gold.copy(alpha = .23f), thickness = 1.dp)
}

@Composable
private fun NavigationBarContent(pager: PagerState, navigate: (Int) -> Unit) {
    BoxWithConstraints(Modifier.fillMaxWidth().background(Panel).padding(horizontal = 10.dp, vertical = 6.dp)) {
        val tabWidth = maxWidth / tabNames.size
        Box(Modifier.width(tabWidth).height(54.dp).graphicsLayer {
            translationX = tabWidth.toPx() * (pager.currentPage + pager.currentPageOffsetFraction)
                .coerceIn(0f, tabNames.lastIndex.toFloat())
        }.testTag("tabIndicator").padding(horizontal = 4.dp)
            .clip(RoundedCornerShape(16.dp))
            .background(Brush.verticalGradient(listOf(Mint.copy(alpha = .23f), Mint.copy(alpha = .07f))))
            .border(1.dp, Mint.copy(alpha = .25f), RoundedCornerShape(16.dp)))
        Row(Modifier.fillMaxWidth()) {
            tabNames.forEachIndexed { index, name ->
                val active = pager.currentPage == index
                val distance = abs(pager.currentPage + pager.currentPageOffsetFraction - index).coerceIn(0f, 1f)
                val tint = blendColor(Mint, Muted, distance)
                Column(Modifier.weight(1f).height(54.dp).clip(RoundedCornerShape(16.dp))
                    .semantics { selected = active }.clickable { navigate(index) },
                    horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                    Icon(tabIcons[index], null, Modifier.size(21.dp), tint = tint)
                    Text(name, color = tint, fontSize = 10.sp, fontWeight = if (active) FontWeight.Bold else FontWeight.Medium)
                }
            }
        }
    }
}

private val RailWidth = 74.dp

@Composable
private fun NavigationRailContent(pager: PagerState, navigate: (Int) -> Unit) {
    // The rail replaces the bottom bar in landscape to reserve vertical space.
    Column(Modifier.width(RailWidth).fillMaxHeight().background(Panel).padding(5.dp),
        verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
        tabNames.forEachIndexed { index, name ->
            val active = pager.currentPage == index
            val tint by animateColorAsState(if (active) Mint else Muted, label = "railTint")
            Column(Modifier.fillMaxWidth().weight(1f).clip(RoundedCornerShape(14.dp))
                .background(if (active) Mint.copy(alpha = .14f) else Color.Transparent)
                .semantics { selected = active }.clickable { navigate(index) },
                horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                Icon(tabIcons[index], null, Modifier.size(22.dp), tint = tint)
                Text(name, color = tint, fontSize = 10.sp)
            }
        }
    }
}

@Composable
internal fun FullScreenPanel(onDismiss: () -> Unit, content: @Composable () -> Unit) {
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = true)) {
        // A full-screen native dialog preserves the underlying pager and scroll position.
        var shown by remember { mutableStateOf(false) }
        LaunchedEffect(Unit) { shown = true }
        Surface(Modifier.fillMaxSize(), color = Night) {
            AnimatedVisibility(shown, enter = fadeIn(tween(150)) + slideInVertically(tween(180), initialOffsetY = { it / 18 }), exit = fadeOut()) { content() }
        }
    }
}

@Composable
private fun Guides(catalog: Catalog, query: String, lane: String?, onQuery: (String) -> Unit,
                   onLane: (String?) -> Unit, onOpen: (Champion) -> Unit) {
    val context = LocalContext.current
    var favorites by remember { mutableStateOf(NativePreferences.favorites(context)) }
    var favoritesOnly by rememberSaveable { mutableStateOf(false) }
    var verifiedOnly by rememberSaveable { mutableStateOf(false) }
    var sort by rememberSaveable { mutableStateOf("tier") }
    val champions = remember(catalog, query, lane, favorites, favoritesOnly, verifiedOnly,sort) {
        catalog.search(query, lane).filter { (!favoritesOnly || it.id in favorites) && (!verifiedOnly || it.verified) }.let { list ->
            when(sort) { "name" -> list.sortedBy { it.name }; "win" -> list.sortedByDescending { it.winRates[lane ?: it.roles.first()] ?: -1.0 }; else -> list }
        }
    }
    val scroll = rememberLazyGridState()
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val columns = if (maxWidth >= 620.dp) 2 else 1
        LazyVerticalGrid(columns = GridCells.Fixed(columns), modifier = Modifier.fillMaxSize(), state = scroll,
            contentPadding = PaddingValues(start = 13.dp, top = 11.dp, end = 13.dp, bottom = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(11.dp), verticalArrangement = Arrangement.spacedBy(11.dp)) {
            item(span = { GridItemSpan(maxLineSpan) }) {
                Column {
                    Text("Champion library", fontSize = 27.sp, fontWeight = FontWeight.Black, color = Ink, letterSpacing = (-.8).sp)
                    Text("${champions.size} champions · Patch ${catalog.patch}", color = Muted, fontSize = 12.sp)
                    Spacer(Modifier.height(8.dp))
                    SearchField(query, onQuery, "Search champions")
                    LaneSelector(lane, onLane, true)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        FilterChip(selected = favoritesOnly, onClick = { favoritesOnly = !favoritesOnly }, label = { Text("Favorites (${favorites.size})") })
                        FilterChip(selected = verifiedOnly, onClick = { verifiedOnly = !verifiedOnly }, label = { Text("Verified only") })
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        listOf("tier" to "Tier","win" to "Win rate","name" to "Name").forEach { (id,label) -> FilterChip(sort==id,{sort=id},{Text(label)}) }
                    }
                }
            }
            if (champions.isEmpty()) item(span = { GridItemSpan(maxLineSpan) }) {
                Text("No matching champions", Modifier.padding(18.dp), color = Muted)
            }
            items(champions, key = { it.id }) { champion ->
                ChampionCard(catalog, champion, lane, champion.id in favorites, {
                    favorites = if (champion.id in favorites) favorites - champion.id else favorites + champion.id
                    NativePreferences.favorites(context, favorites)
                }, onOpen = { onOpen(champion) })
            }
        }
    }
}

@Composable
private fun ChampionCard(catalog: Catalog, champion: Champion, lane: String?, favorite: Boolean, toggleFavorite: () -> Unit, onOpen: () -> Unit) {
    val role = lane ?: champion.roles.firstOrNull()
    val guide = champion.guide(role)
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val scale by animateFloatAsState(if (pressed) .977f else 1f, spring(stiffness = Spring.StiffnessMedium, dampingRatio = Spring.DampingRatioNoBouncy), label = "cardPress")
    val accent = if (champion.tier(role).startsWith("S")) Gold else Mint
    Box(Modifier.fillMaxWidth().graphicsLayer { scaleX = scale; scaleY = scale }
        .clip(Shape).background(Brush.linearGradient(listOf(PanelLight, Panel, Night)))
        .border(1.dp, accent.copy(alpha = .35f), Shape)
        .clickable(interactionSource = interaction, indication = null, onClick = onOpen)) {
        // The existing champion portrait is reused as a low-contrast background.
        Portrait(champion, Modifier.align(Alignment.TopEnd).size(138.dp).graphicsLayer { alpha = .25f }, round = 0, decorative = true)
        Box(Modifier.matchParentSize().background(Brush.horizontalGradient(listOf(
            Panel, Panel.copy(alpha = .80f), Night.copy(alpha = .15f)))))
        Box(Modifier.align(Alignment.CenterStart).width(3.dp).height(75.dp).clip(RoundedCornerShape(3.dp)).background(accent))
        Column(Modifier.fillMaxWidth().padding(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(70.dp)) {
                    Portrait(champion, Modifier.fillMaxSize().border(1.dp, accent, RoundedCornerShape(14.dp)))
                    Text(champion.tier(role), color = Night, fontWeight = FontWeight.Black, fontSize = 10.sp,
                        modifier = Modifier.align(Alignment.TopStart).clip(RoundedCornerShape(5.dp))
                            .background(accent).padding(horizontal = 6.dp, vertical = 2.dp))
                }
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    Text(champion.name, color = Ink, fontSize = 21.sp, fontWeight = FontWeight.Black, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(champion.roles.joinToString(" · "), color = Muted, fontSize = 12.sp, maxLines = 1)
                    if (champion.verified) Text("Verified guide", color = Gold, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                }
                val win = role?.let(champion.winRates::get)
                Column(horizontalAlignment = Alignment.End) {
                    Text(win?.let { String.format(Locale.US, "%.1f%%", it) } ?: "—", color = if (win == null) Muted else if (win >= 50) Mint else Rose,
                        fontWeight = FontWeight.Black, fontSize = 21.sp)
                    Text("Diamond+ · ${role.orEmpty()}", color = Muted, fontSize = 9.sp)
                }
            }
            Spacer(Modifier.height(10.dp))
            ItemStrip(catalog, guide.items)
            Spacer(Modifier.height(8.dp))
            HorizontalDivider(color = Edge.copy(alpha = .55f))
            Spacer(Modifier.height(8.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                val keystone = guide.runes.firstOrNull().orEmpty()
                if (keystone.isNotBlank()) {
                    AssetIcon(Catalog.runeIcon(keystone), keystone, Modifier.size(25.dp), 8)
                    Spacer(Modifier.width(5.dp))
                }
                Text(keystone, color = Mint, fontSize = 11.sp, maxLines = 1, modifier = Modifier.weight(1f))
                IconButton(onClick = toggleFavorite, modifier = Modifier.size(34.dp)) {
                    Icon(Icons.Default.Star, if (favorite) "Remove favorite" else "Add favorite", tint = if (favorite) Gold else Muted)
                }
                Text("Open guide", fontWeight = FontWeight.Bold, color = Gold, fontSize = 12.sp)
                Icon(Icons.Default.KeyboardArrowRight, null, Modifier.size(19.dp), tint = Gold)
            }
        }
    }
}

@Composable
private fun GuideDetail(catalog: Catalog, champion: Champion, lane: String?, onLane: (String?) -> Unit, onClose: () -> Unit, onOpen: (String) -> Unit) {
    val guide = champion.guide(lane)
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val wide = maxWidth >= 600.dp
        LazyVerticalGrid(columns = GridCells.Fixed(if (wide) 2 else 1), modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(13.dp), horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item(span = { GridItemSpan(maxLineSpan) }) {
            Column {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onClose) { Icon(Icons.Default.ArrowBack, "Back to library", tint = Mint) }
                Text("Champion guide", color = Muted, fontSize = 14.sp)
            }
            Box(Modifier.fillMaxWidth().height(if (wide) 104.dp else 156.dp).clip(Shape).background(Brush.horizontalGradient(listOf(Panel, PanelLight)))) {
                Portrait(champion, Modifier.align(Alignment.CenterEnd).size(if (wide) 122.dp else 156.dp), round = 0)
                Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(listOf(Night, Night.copy(alpha = .92f), Color.Transparent))))
                Column(Modifier.align(Alignment.CenterStart).padding(16.dp)) {
                    Text(champion.name, fontWeight = FontWeight.Black, fontSize = 30.sp, color = Ink)
                    Text(champion.title, color = Gold, fontSize = 13.sp)
                    Text(champion.tier(lane) + " Tier", color = Mint, fontWeight = FontWeight.Bold)
                }
            }
            }
        }
        item(span = { GridItemSpan(maxLineSpan) }) { Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            champion.roles.forEach { role -> FilterChip(selected = role == lane, onClick = { onLane(role) }, label = { Text(role) }) }
        } }
        item(span = { GridItemSpan(maxLineSpan) }) {
            LoadoutPanel(catalog, champion, lane ?: champion.roles.first(), guide, onOpen)
        }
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
        item { Section("Runes") {
            guide.runes.filter(String::isNotBlank).forEach { rune ->
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
                    AssetIcon(Catalog.runeIcon(rune), rune, Modifier.size(38.dp), 10)
                    Text(rune, color = Ink, modifier = Modifier.padding(start = 10.dp))
                }
            }
        } }
        item { AbilitiesPanel(champion) }
        item { Section("Spells & skills") {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                guide.spells.forEach { spell ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        AssetIcon(Catalog.spellIcon(spell), spell, Modifier.size(37.dp), 9)
                        Text(spell, color = Gold, modifier = Modifier.padding(start = 5.dp))
                    }
                }
            }
            Text("Skill priority · ${guide.skillOrder}", color = Ink)
            Text(guide.source, color = Muted, fontSize = 12.sp)
        } }
    }
}
}

@Composable
private fun Tiers(catalog: Catalog, onOpen: (Champion) -> Unit) {
    var lane by rememberSaveable { mutableStateOf<String?>(null) }
    var query by rememberSaveable { mutableStateOf("") }
    val sorted = remember(catalog, lane, query) { catalog.search(query, lane) }
    LazyVerticalGrid(columns = GridCells.Adaptive(76.dp), modifier = Modifier.fillMaxSize().testTag("tiersPage"),
        contentPadding = PaddingValues(12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)) {
        item(span = { GridItemSpan(maxLineSpan) }) {
            Column {
                Text("Tier list", fontSize = 27.sp, fontWeight = FontWeight.Black, color = Ink)
                Text("Patch ${catalog.patch} · Bundled rankings", color = Muted, fontSize = 12.sp)
                SearchField(query,{query=it},"Search tiers")
                LaneSelector(lane, { lane = it }, true)
            }
        }
        sorted.groupBy { it.tier(lane) }.forEach { (tier, champions) ->
            item(span = { GridItemSpan(maxLineSpan) }) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("$tier tier", color = Gold, fontWeight = FontWeight.Black)
                    HorizontalDivider(Modifier.weight(1f).padding(horizontal = 9.dp), color = Edge)
                    Text("${champions.size}", color = Muted, fontSize = 12.sp)
                }
            }
            items(champions, key = { it.id }) { c ->
                Column(Modifier.clip(RoundedCornerShape(12.dp)).background(Panel)
                    .border(1.dp, Edge, RoundedCornerShape(12.dp)).clickable { onOpen(c) }.padding(5.dp),
                    horizontalAlignment = Alignment.CenterHorizontally) {
                    Portrait(c, Modifier.fillMaxWidth().aspectRatio(1f), 9)
                    Text(c.name, color = Ink, fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }
    }
}

@Composable
internal fun DraftScreen(catalog: Catalog, session: DraftSession, onLane: (String) -> Unit, onSelf: () -> Unit,
                        onPicker: (Team, String) -> Unit, onSwap: (Team, String, String) -> Unit, onReset: () -> Unit, onRecommended: (String) -> Unit, onAuto: () -> Unit) {
    val draft = session.draft
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val wide = maxWidth >= 600.dp && maxWidth > maxHeight
        LazyColumn(Modifier.fillMaxSize().testTag("draftScroll"), contentPadding = PaddingValues(12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("Draft arena", fontSize = 27.sp, fontWeight = FontWeight.Black, color = Ink)
                        Text("Choose your team and matchups", color = Muted, fontSize = 12.sp)
                    }
                    IconButton(onClick = onReset) { Icon(Icons.Default.Refresh, "New draft", tint = Gold) }
                }
            }
            item {
                Section("Your pick", Mint) {
                    if (draft.self != null) TextButton(onClick = onAuto) { Text("Clear own pick · Auto counter") }
                    LaneSelector(draft.ownLane, { if (it != null) onLane(it) }, false)
                    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(PanelLight)
                        .clickable(onClick = onSelf).padding(if (wide) 6.dp else 10.dp), verticalAlignment = Alignment.CenterVertically) {
                        val own = draft.self?.let(catalog.byId::get)
                        if (own != null) Portrait(own, Modifier.size(if (wide) 42.dp else 54.dp))
                        else EmptyPortrait(Modifier.size(if (wide) 42.dp else 54.dp), Mint)
                        Spacer(Modifier.width(10.dp))
                        Column(Modifier.weight(1f)) {
                            Text(own?.name ?: "Select your champion", color = Ink, fontWeight = FontWeight.Bold)
                            Text(draft.ownLane, color = Mint, fontSize = 12.sp)
                        }
                        Icon(Icons.Default.ArrowForward, null, tint = Mint)
                    }
                }
            }
            if (wide) item {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Box(Modifier.weight(1f)) { TeamPanel(catalog, draft, Team.ALLY, onPicker, onSwap) }
                    Box(Modifier.weight(1f)) { TeamPanel(catalog, draft, Team.ENEMY, onPicker, onSwap) }
                }
            } else {
                item { TeamPanel(catalog, draft, Team.ALLY, onPicker, onSwap) }
                item { TeamPanel(catalog, draft, Team.ENEMY, onPicker, onSwap) }
            }
            item {
                DraftAnalysisPanel(catalog, session, onSelect = { id -> onRecommended(id) })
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
    var draggingFrom by remember { mutableStateOf<String?>(null) }
    var draggingTo by remember { mutableStateOf<String?>(null) }
    val latestSwap by rememberUpdatedState(onSwap)
    val haptic = LocalHapticFeedback.current
    LaunchedEffect(slots) { if (first != null && first !in slots) { first = null; swapping = false } }
    Section(if (team == Team.ALLY) "Ally team  ·  ${picks.size}/4" else "Enemy team  ·  ${picks.size}/5", tint) {
        Row(Modifier.fillMaxWidth().testTag("slots-${team.name}").pointerInput(slots, picks) {
            var position = Offset.Zero
            fun laneAt(x: Float) = slotAt(x, size.width.toFloat(), slots)
            detectDragGesturesAfterLongPress(
                onDragStart = { start ->
                    position = start
                    draggingFrom = laneAt(start.x)?.takeIf { it in picks }
                    draggingTo = draggingFrom
                    if (draggingFrom != null) {
                        swapping = false; first = null
                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                    }
                },
                onDrag = { change, delta ->
                    if (draggingFrom != null) {
                        change.consume()
                        position += delta
                        draggingTo = if (position.y in 0f..size.height.toFloat()) laneAt(position.x) else null
                    }
                },
                onDragEnd = {
                    val from = draggingFrom; val to = draggingTo
                    draggingFrom = null; draggingTo = null
                    if (from != null && to != null && from != to) latestSwap(team, from, to)
                },
                onDragCancel = { draggingFrom = null; draggingTo = null }
            )
        }, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
            slots.forEach { lane ->
                val c = picks[lane]?.let(catalog.byId::get)
                val focused = first == lane || draggingFrom == lane || draggingTo == lane
                val slotScale by animateFloatAsState(if (draggingFrom == lane) .90f else 1f, navigationSpring(), label = "slotDrag")
                Column(
                    Modifier.weight(1f).graphicsLayer { scaleX = slotScale; scaleY = slotScale }
                        .clip(RoundedCornerShape(11.dp)).background(if (focused) tint.copy(alpha = .13f) else Night.copy(alpha = .32f))
                        .border(if (focused) 2.dp else 1.dp, if (focused) tint else Edge, RoundedCornerShape(11.dp))
                        .clickable {
                            if (!swapping) onPicker(team, lane)
                            else if (first == null) first = lane
                            else { onSwap(team, first!!, lane); first = null; swapping = false }
                        }.padding(4.dp).semantics { contentDescription = "${team.name.lowercase()} $lane ${c?.name ?: "empty"}" },
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    // The outer slot remains fixed as portraits change, keeping
                    // swipe hit areas and neighbouring slots stationary.
                    Box(Modifier.widthIn(max = 58.dp).fillMaxWidth().aspectRatio(1f)) {
                        AnimatedContent(targetState = c, transitionSpec = {
                            (fadeIn(tween(140)) + scaleIn(tween(180), initialScale = .84f))
                                .togetherWith(fadeOut(tween(90)) + scaleOut(tween(90), targetScale = .94f))
                        }, label = "draftPick") { current ->
                            if (current != null) Portrait(current, Modifier.fillMaxSize(), 9, decorative = true)
                            else EmptyPortrait(Modifier.fillMaxSize(), tint)
                        }
                    }
                    Text(c?.name ?: "Pick", fontSize = 10.sp, lineHeight = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, color = if (c != null) Ink else Muted)
                    Text(lane, fontSize = 9.sp, lineHeight = 12.sp, color = tint, maxLines = 1)
                }
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            TextButton(onClick = { swapping = !swapping; first = null }, enabled = picks.isNotEmpty()) {
                Text(if (swapping) "Cancel swap" else "Swap", color = if (picks.isNotEmpty()) tint else Muted)
            }
            if (swapping) Text(if (first == null) "Select first slot" else "Select second slot", color = Muted, fontSize = 11.sp)
            else if (picks.isNotEmpty()) Text("Hold & drag to swap", color = Muted, fontSize = 10.sp)
        }
    }
}

@Composable
internal fun ChampionPicker(catalog: Catalog, draft: Draft, team: Team?, lane: String, self: Boolean,
                           onTeam: (Team) -> Unit, onLane: (String) -> Unit, onPick: (String) -> Unit,
                           onClear: () -> Unit, onDone: () -> Unit) {
    var query by rememberSaveable { mutableStateOf("") }
    var roleOnly by rememberSaveable { mutableStateOf(true) }
    val role = if (self) draft.ownLane else lane
    val champions = remember(catalog, query, roleOnly, role) { catalog.search(query, role.takeIf { roleOnly }) }
    val tint = if (team == Team.ENEMY) Rose else Mint
    val focusManager = androidx.compose.ui.platform.LocalFocusManager.current
    val gridState = rememberLazyGridState()
    val choose: (String) -> Unit = { id ->
        focusManager.clearFocus()
        onPick(id)
        query = ""
    }
    LaunchedEffect(role, team, roleOnly, query) { gridState.scrollToItem(0) }
    BoxWithConstraints(Modifier.fillMaxSize().background(
        Brush.verticalGradient(listOf(Color(0xFF142A3B), Night, Night))
    ).padding(10.dp)) {
        val wide = maxWidth >= 600.dp && maxWidth > maxHeight
        if (wide && !self && team != null) {
            Row(Modifier.fillMaxSize(), horizontalArrangement = Arrangement.spacedBy(11.dp)) {
                Column(Modifier.width(192.dp).fillMaxHeight().clip(Shape).background(Panel)
                    .border(1.dp, Edge, Shape).padding(8.dp)) {
                    TeamSwitch(team, onTeam, compact = true)
                    Text("${draft.picks(team).size}/${draft.allowed(team).size} selected", color = tint,
                        fontSize = 11.sp, lineHeight = 13.sp, modifier = Modifier.padding(vertical = 3.dp))
                    // A scrollable side panel handles very short landscape displays
                    // and font scaling without consuming any champion grid space.
                    LazyColumn(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        items(draft.allowed(team), key = { it }) { l ->
                            val picked = draft.picks(team)[l]?.let(catalog.byId::get)
                            Row(Modifier.fillMaxWidth().heightIn(min = 36.dp).testTag("picker-slot-$l").clip(RoundedCornerShape(9.dp))
                                .background(if (l == lane) tint.copy(alpha = .12f) else PanelLight.copy(alpha = .45f))
                                .border(1.dp, if (l == lane) tint else Edge.copy(alpha = .4f), RoundedCornerShape(9.dp))
                                .clickable { onLane(l) }.padding(horizontal = 4.dp, vertical = 2.dp), verticalAlignment = Alignment.CenterVertically) {
                                if (picked != null) Portrait(picked, Modifier.size(27.dp), 7)
                                else EmptyPortrait(Modifier.size(27.dp), tint)
                                Column(Modifier.weight(1f).padding(horizontal = 5.dp)) {
                                    Text(l, color = tint, fontSize = 10.sp, lineHeight = 12.sp, fontWeight = FontWeight.Bold)
                                    Text(picked?.name ?: "Pick", color = Ink, fontSize = 11.sp, lineHeight = 13.sp,
                                        maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                                if (l == lane && picked != null) Box(Modifier.size(30.dp).clip(RoundedCornerShape(6.dp))
                                    .clickable(onClick = onClear).semantics { contentDescription = "Clear $lane pick" }, contentAlignment = Alignment.Center) {
                                    Icon(Icons.Default.Close, null, tint = tint, modifier = Modifier.size(17.dp))
                                }
                            }
                        }
                    }
                }
                Column(Modifier.weight(1f).fillMaxHeight()) {
                    PickerHeading("$role pick", tint, onDone)
                    SearchField(query, { query = it }, "Search champions", "pickerSearch")
                    PickerFilter(role, roleOnly, champions.size) { roleOnly = !roleOnly }
                    PickerGrid(draft, team, lane, self, champions, tint, gridState, choose, Modifier.weight(1f), 63.dp)
                }
            }
        } else {
            Column(Modifier.fillMaxSize()) {
                PickerHeading(if (self) "Your champion" else "$role pick", tint, onDone)
                if (!self && team != null) {
                    TeamSwitch(team, onTeam)
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text("${draft.picks(team).size}/${draft.allowed(team).size} selected", color = Muted, fontSize = 12.sp,
                            modifier = Modifier.weight(1f))
                        // Reserve the same space when a slot is empty or filled.
                        // Clearing a pick can never push the grid down.
                        TextButton(onClick = onClear, enabled = lane in draft.picks(team)) { Text("Clear $lane pick", color = if (lane in draft.picks(team)) tint else Muted.copy(alpha = .45f)) }
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        draft.allowed(team).forEach { l ->
                            val picked = draft.picks(team)[l]?.let(catalog.byId::get)
                            Column(Modifier.weight(1f).clip(RoundedCornerShape(9.dp))
                                .background(if (l == lane) tint.copy(alpha = .14f) else Panel)
                                .border(1.dp, if (l == lane) tint else Edge, RoundedCornerShape(9.dp))
                                .clickable { onLane(l) }.padding(5.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                                if (picked != null) Portrait(picked, Modifier.size(32.dp), 7)
                                else EmptyPortrait(Modifier.size(32.dp), tint)
                                Text(l, color = tint, fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                        }
                    }
                    Spacer(Modifier.height(5.dp))
                }
                SearchField(query, { query = it }, "Search champions", "pickerSearch")
                PickerFilter(role, roleOnly, champions.size) { roleOnly = !roleOnly }
                PickerGrid(draft, team, lane, self, champions, tint, gridState, choose, Modifier.weight(1f), if (wide) 64.dp else 70.dp)
            }
        }
    }
}

@Composable
private fun PickerHeading(title: String, tint: Color, onDone: () -> Unit) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(title, color = Ink, fontSize = 21.sp, fontWeight = FontWeight.Black, modifier = Modifier.weight(1f))
        Button(onClick = onDone, colors = ButtonDefaults.buttonColors(containerColor = tint, contentColor = Night),
            contentPadding = PaddingValues(horizontal = 18.dp, vertical = 6.dp)) {
            Icon(Icons.Default.Check, null, Modifier.size(17.dp))
            Spacer(Modifier.width(3.dp))
            Text("Done", fontWeight = FontWeight.Bold)
        }
    }
}

@Composable
private fun TeamSwitch(team: Team, onTeam: (Team) -> Unit, compact: Boolean = false) {
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Night).padding(3.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        Team.entries.forEach { t ->
            val c = if (t == Team.ALLY) Mint else Rose
            val bg by animateColorAsState(if (t == team) c else Panel, label = "team")
            Box(Modifier.weight(1f).height(if (compact) 37.dp else 45.dp).clip(RoundedCornerShape(9.dp))
                .background(bg).semantics { selected = t == team }.clickable { onTeam(t) }, contentAlignment = Alignment.Center) {
                Text(if (t == Team.ALLY) "Ally Team" else "Enemy Team", fontWeight = FontWeight.Bold,
                    fontSize = 11.sp, color = if (t == team) Night else Ink, maxLines = 1)
            }
        }
    }
}

@Composable
private fun PickerFilter(role: String, roleOnly: Boolean, count: Int, toggle: () -> Unit) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        FilterChip(selected = roleOnly, onClick = toggle, label = { Text(if (roleOnly) "$role only" else "All champions") })
        Spacer(Modifier.weight(1f))
        Text("$count champions", color = Muted, fontSize = 11.sp)
    }
}

@Composable
private fun PickerGrid(draft: Draft, team: Team?, lane: String, self: Boolean,
                       champions: List<Champion>, tint: Color, state: androidx.compose.foundation.lazy.grid.LazyGridState,
                       onPick: (String) -> Unit, modifier: Modifier, cellSize: Dp) {
    LazyVerticalGrid(columns = GridCells.Adaptive(cellSize), modifier = modifier.fillMaxWidth().testTag("pickerGrid"),
        state = state, horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(7.dp),
        contentPadding = PaddingValues(bottom = 10.dp)) {
        if (champions.isEmpty()) item(span = { GridItemSpan(maxLineSpan) }) {
            Text("No matching champions", color = Muted, modifier = Modifier.padding(12.dp))
        }
        items(champions, key = { it.id }) { champ ->
            val active = if (self) draft.self == champ.id else team != null && draft.picks(team)[lane] == champ.id
            val allowed = if (self) champ.id !in draft.picked || active else team != null && draft.available(champ.id, team, lane)
            val interaction = remember { MutableInteractionSource() }
            val pressed by interaction.collectIsPressedAsState()
            val scale by animateFloatAsState(if (pressed) .94f else 1f, navigationSpring(), label = "pickPress")
            Column(Modifier.testTag("pick-${champ.id}").graphicsLayer { alpha = if (allowed) 1f else .34f; scaleX = scale; scaleY = scale }
                .clip(RoundedCornerShape(11.dp)).background(if (active) tint.copy(alpha = .14f) else Panel)
                .border(if (active) 2.dp else 1.dp, if (active) tint else Edge, RoundedCornerShape(11.dp))
                .semantics { selected = active }.clickable(interactionSource = interaction, indication = null, enabled = allowed) { onPick(champ.id) }
                .padding(4.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Box {
                    Portrait(champ, Modifier.fillMaxWidth().aspectRatio(1f), 8)
                    if (active) Icon(Icons.Default.Check, "Selected", tint = Night,
                        modifier = Modifier.align(Alignment.TopEnd).size(18.dp).clip(RoundedCornerShape(5.dp)).background(tint))
                }
                Text(champ.name, fontSize = 10.sp, lineHeight = 13.sp, color = Ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

@Composable
internal fun LaneSelector(selected: String?, onSelect: (String?) -> Unit, all: Boolean) {
    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        val options = (if (all) listOf<String?>(null) else emptyList()) + lanes
        options.forEach { lane ->
            val active = selected == lane
            val background by animateColorAsState(if (active) Mint.copy(alpha = .20f) else Panel, label = "laneFill")
            Box(Modifier.weight(1f).height(43.dp).clip(RoundedCornerShape(9.dp)).background(background)
                .border(1.dp, if (active) Mint.copy(alpha = .62f) else Edge, RoundedCornerShape(9.dp))
                .semantics { this.selected = active }.clickable { onSelect(lane) }, contentAlignment = Alignment.Center) {
                Text(lane ?: "All", color = if (active) Mint else Muted, fontSize = 10.sp, maxLines = 1,
                    fontWeight = if (active) FontWeight.Bold else FontWeight.Medium, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

@Composable
internal fun SearchField(value: String, onValue: (String) -> Unit, placeholder: String, tag: String = "guideSearch") {
    OutlinedTextField(value = value, onValueChange = onValue, modifier = Modifier.fillMaxWidth().testTag(tag), singleLine = true,
        placeholder = { Text(placeholder, color = Muted) }, shape = RoundedCornerShape(15.dp),
        leadingIcon = { Icon(Icons.Default.Search, null, tint = Muted) },
        trailingIcon = { if (value.isNotEmpty()) IconButton(onClick = { onValue("") }) { Icon(Icons.Default.Close, "Clear search") } })
}

@Composable
internal fun Section(title: String, tint: Color = Gold, content: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxWidth().clip(Shape).background(Panel).border(1.dp, tint.copy(alpha = .38f), Shape).padding(13.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(title, fontSize = 17.sp, lineHeight = 21.sp, fontWeight = FontWeight.Black, color = tint)
        content()
    }
}

@Composable
internal fun ItemStrip(catalog: Catalog, names: List<String>) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        names.take(6).forEach { name -> AssetIcon(catalog.itemIcons[name].orEmpty(), name, Modifier.weight(1f).aspectRatio(1f), 10) }
        repeat((6 - names.size).coerceAtLeast(0)) { Spacer(Modifier.weight(1f)) }
    }
}

@Composable
internal fun Portrait(champ: Champion, modifier: Modifier, round: Int = 13, decorative: Boolean = false) =
    AssetIcon(champ.portrait, champ.name, modifier, round, decorative)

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
    fun cached(name: String): ImageBitmap? = cache.get(name)
    fun get(context: Context, name: String): ImageBitmap? {
        if (Catalog.safeIcon(name).isEmpty()) return null
        cache.get(name)?.let { return it }
        return runCatching { context.assets.open("icons/$name").use { BitmapFactory.decodeStream(it)?.asImageBitmap() } }.getOrNull()?.also { cache.put(name, it) }
    }
}

@Composable
internal fun AssetIcon(file: String, description: String, modifier: Modifier, round: Int, decorative: Boolean = false) {
    val context = LocalContext.current.applicationContext
    // Key the state itself so a recycled lazy cell never shows a previous image.
    val bitmap by key(file) {
        produceState<ImageBitmap?>(BitmapCache.cached(file), file) {
            if (value == null && file.isNotBlank()) value = withContext(Dispatchers.IO) { BitmapCache.get(context, file) }
        }
    }
    Box(modifier.clip(RoundedCornerShape(round.dp)).background(PanelLight), contentAlignment = Alignment.Center) {
        if (bitmap != null) Image(bitmap!!, contentDescription = if (decorative) null else description, modifier = Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
        else if (!decorative) {
            // A missing source asset is explicitly identified; never show another
            // item's icon or a misleading pair of letters.
            Box(Modifier.fillMaxSize().semantics { contentDescription = "$description · icon unavailable" },
                contentAlignment = Alignment.Center) {
                Icon(Icons.Default.Star, null, Modifier.size(17.dp), tint = Muted.copy(alpha = .65f))
            }
        }
    }
}
