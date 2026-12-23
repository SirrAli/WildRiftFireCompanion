package com.wildriftfire.companion

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.Display
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.inputmethod.InputMethodManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.webkit.WebViewAssetLoader
import com.companion.overlay.OverlayService
import com.wildriftfire.companion.overlay.WrfOverlayService
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withTimeoutOrNull
import java.util.concurrent.atomic.AtomicInteger
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.TimeUnit

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private var pendingOverlayJson: String? = null
    private var syncWebView: WebView? = null
    private var batchSyncJob: Job? = null
    private val overlayFileLock = Any()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val httpClient = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .build()

    private val notifPermLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { /* optional on Android 13+; service still runs cleanly */ }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        window.statusBarColor = Color.parseColor("#060B14")
        window.navigationBarColor = Color.parseColor("#060B14")
        enableMaxRefreshRate()

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#060B14"))
            overScrollMode = View.OVER_SCROLL_NEVER
            setLayerType(View.LAYER_TYPE_HARDWARE, null)
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                loadsImagesAutomatically = true
                cacheMode = WebSettings.LOAD_DEFAULT
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                allowFileAccess = false
                allowContentAccess = false
                useWideViewPort = true
                loadWithOverviewMode = true
                setSupportZoom(false)
            }

            addJavascriptInterface(AndroidBridge(), "AndroidBridge")
            webChromeClient = WebChromeClient()

            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView,
                    request: WebResourceRequest
                ): WebResourceResponse? {
                    val path = request.url?.path.orEmpty()
                    if (path.endsWith("/wrf_companion.html")) {
                        OtaDbHelper.openPreferredLiveHtml(this@MainActivity)?.let { return it }
                    }
                    if (path.endsWith("/master_wr_7.3g.json")) {
                        OtaDbHelper.openPreferredLiveDatabase(this@MainActivity)?.let { return it }
                    }
                    if (path.endsWith("/wrf_live_overlay.json")) {
                        return OtaDbHelper.openLiveOverlayJson(this@MainActivity)
                    }
                    return assetLoader.shouldInterceptRequest(request.url)
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView,
                    request: WebResourceRequest
                ): Boolean {
                    val uri = request.url ?: return false
                    if (uri.host == "appassets.androidplatform.net") {
                        return false
                    }
                    openInExternalBrowser(uri.toString())
                    return true
                }
            }
        }

        setContentView(webView)
        webView.loadUrl("https://appassets.androidplatform.net/assets/wrf_companion.html")

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
            ) {
                notifPermLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                webView.evaluateJavascript(
                    "(window.handleAndroidBack ? window.handleAndroidBack() : 'exit')"
                ) { raw ->
                    val handled = raw?.contains("handled") == true
                    if (!handled) {
                        if (webView.canGoBack()) {
                            webView.goBack()
                        } else {
                            isEnabled = false
                            onBackPressedDispatcher.onBackPressed()
                        }
                    }
                }
            }
        })
    }

    override fun onResume() {
        super.onResume()
        val pending = pendingOverlayJson
        if (pending != null && Settings.canDrawOverlays(this)) {
            pendingOverlayJson = null
            launchOverlayService(pending)
        }
        if (::webView.isInitialized) {
            webView.evaluateJavascript(
                "if(window.syncUserPrefsFromStorage){window.syncUserPrefsFromStorage();}if(window.onAppResumeInstantSync){window.onAppResumeInstantSync();}",
                null
            )
        }
    }

    private fun enableMaxRefreshRate() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                val activeDisplay: Display? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    display
                } else {
                    @Suppress("DEPRECATION")
                    windowManager.defaultDisplay
                }
                if (activeDisplay != null) {
                    val cur = activeDisplay.mode
                    val best = activeDisplay.supportedModes
                        .filter { it.physicalWidth == cur.physicalWidth && it.physicalHeight == cur.physicalHeight }
                        .maxByOrNull { it.refreshRate }
                    if (best != null) {
                        val lp = window.attributes
                        lp.preferredDisplayModeId = best.modeId
                        lp.preferredRefreshRate = best.refreshRate
                        window.attributes = lp
                    }
                }
            }
        } catch (_: Exception) {
        }
    }

    override fun onDestroy() {
        try {
            batchSyncJob?.cancel()
            batchSyncJob = null
            syncWebView?.stopLoading()
            syncWebView?.destroy()
            syncWebView = null
        } catch (_: Exception) {
        }
        scope.cancel()
        super.onDestroy()
    }

    private fun openInExternalBrowser(url: String) {
        try {
            val parsed = Uri.parse(url.trim())
            val scheme = parsed.scheme?.lowercase().orEmpty()
            if (scheme != "https" && scheme != "http") {
                notifyWebToast("Blocked unsupported link scheme.")
                return
            }
            val intent = Intent(Intent.ACTION_VIEW, parsed).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(intent)
        } catch (_: Exception) {
            notifyWebToast("Could not open browser for link.")
        }
    }

    private fun launchOverlayService(payloadJson: String) {
        val prefsEd = getSharedPreferences("wrf_prefs", Context.MODE_PRIVATE).edit()
        if (payloadJson.isNotBlank()) {
            prefsEd.putString("last_payload", payloadJson)
        } else {
            prefsEd.remove("last_payload")
        }
        prefsEd.apply()

        val intent = Intent(this, WrfOverlayService::class.java).apply {
            action = OverlayService.ACTION_SHOW_OR_UPDATE
            putExtra(OverlayService.EXTRA_PAYLOAD_JSON, payloadJson)
        }
        ContextCompat.startForegroundService(this, intent)

        val champ = try {
            if (payloadJson.isBlank()) "" else JSONObject(payloadJson).optString("champion", "").trim()
        } catch (_: Exception) {
            ""
        }
        val msg = if (champ.isNotEmpty()) {
            "$champ Floating HUD active over Wild Rift!"
        } else {
            "Draft HUD active (Ready — tap ⚡ Draft to pick Counter Hero)"
        }
        notifyWebToast(msg)
    }

    private fun requestOverlayPermission(payloadJson: String) {
        pendingOverlayJson = payloadJson
        notifyWebToast("Enable 'Display over other apps' once to float Draft HUD over Wild Rift.")
        try {
            val intent = Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:$packageName")
            )
            startActivity(intent)
        } catch (_: Exception) {
            startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION))
        }
    }

    private fun notifyWebToast(message: String) {
        val safe = JSONObject.quote(message)
        runOnUiThread {
            if (::webView.isInitialized) {
                webView.evaluateJavascript(
                    "window.onAndroidOverlayStatus && window.onAndroidOverlayStatus($safe);",
                    null
                )
            }
        }
    }

    private fun notifyOtaResult(success: Boolean, message: String) {
        val safe = JSONObject.quote(message)
        runOnUiThread {
            if (::webView.isInitialized) {
                webView.evaluateJavascript(
                    "window.onOtaSyncComplete && window.onOtaSyncComplete($success, $safe);",
                    null
                )
            }
        }
    }

    private fun notifyLiveRankStatsResult(success: Boolean, payloadOrError: String, silent: Boolean) {
        val safe = JSONObject.quote(payloadOrError)
        runOnUiThread {
            if (::webView.isInitialized) {
                webView.evaluateJavascript(
                    "window.onLiveRankStatsSynced && window.onLiveRankStatsSynced($success, $safe, $silent);",
                    null
                )
            }
        }
    }

    private fun notifyWrfLiveResult(success: Boolean, payloadOrError: String, silent: Boolean) {
        val safe = JSONObject.quote(payloadOrError)
        runOnUiThread {
            if (::webView.isInitialized) {
                webView.evaluateJavascript(
                    "window.onWrfLiveSynced && window.onWrfLiveSynced($success, $safe, $silent);",
                    null
                )
            }
        }
    }

    private fun notifyWrfChampGuideResult(success: Boolean, slug: String, payloadOrError: String, silent: Boolean) {
        val safeSlug = JSONObject.quote(slug)
        val safe = JSONObject.quote(payloadOrError)
        runOnUiThread {
            if (::webView.isInitialized) {
                webView.evaluateJavascript(
                    "window.onWrfChampGuideSynced && window.onWrfChampGuideSynced($success, $safeSlug, $safe, $silent);",
                    null
                )
            }
        }
    }

    private fun notifyWrfBatchGuideProgress(done: Int, total: Int, batchJson: String, finished: Boolean, silent: Boolean) {
        val safeBatch = JSONObject.quote(batchJson)
        runOnUiThread {
            if (::webView.isInitialized) {
                webView.evaluateJavascript(
                    "window.onWrfBatchGuideProgress && window.onWrfBatchGuideProgress($done, $total, $safeBatch, $finished, $silent);",
                    null
                )
            }
        }
    }

    private fun readExistingOverlayJson(): JSONObject = synchronized(overlayFileLock) {
        try {
            val f = File(filesDir, "wrf_live_overlay.json")
            if (f.exists() && f.length() > 2L) JSONObject(f.readText(Charsets.UTF_8)) else JSONObject()
        } catch (_: Exception) {
            JSONObject()
        }
    }

    private fun notifyRunningOverlayRefresh(fullReload: Boolean = false) {
        try {
            if (!OverlayService.isRunning) return
            val i = Intent(this, WrfOverlayService::class.java).apply {
                action = OverlayService.ACTION_REFRESH_LIVE_OVERLAY
                putExtra(OverlayService.EXTRA_FULL_RELOAD, fullReload)
            }
            startService(i)
        } catch (_: Exception) {
        }
    }

    private fun writeOverlayJsonAtomic(obj: JSONObject) = synchronized(overlayFileLock) {
        val tmp = File(filesDir, "wrf_live_overlay.tmp")
        val dst = File(filesDir, "wrf_live_overlay.json")
        tmp.writeText(obj.toString(), Charsets.UTF_8)
        if (!tmp.renameTo(dst)) {
            dst.delete()
            tmp.renameTo(dst)
        }
        notifyRunningOverlayRefresh(fullReload = false)
    }

    private fun fetchUrlText(url: String): String? {
        return try {
            val req = Request.Builder()
                .url(url)
                .header("User-Agent", "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36")
                .header("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
                .header("Accept-Language", "en-US,en;q=0.9")
                .header("Upgrade-Insecure-Requests", "1")
                .get()
                .build()
            httpClient.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return null
                resp.body?.string()
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun decodeHtmlEntities(raw: String): String {
        var s = raw
            .replace("&apos;", "'")
            .replace("&#39;", "'")
            .replace("&#039;", "'")
            .replace("&#x27;", "'")
            .replace("&#X27;", "'")
            .replace("&rsquo;", "'")
            .replace("&lsquo;", "'")
            .replace("’", "'")
            .replace("‘", "'")
            .replace("&amp;", "&")
            .replace("&quot;", "\"")
            .replace("&nbsp;", " ")
            .replace("&lt;", "<")
            .replace("&gt;", ">")
        s = Regex("""&#(\d+);""").replace(s) { m ->
            val code = m.groupValues[1].toIntOrNull()
            if (code != null && code in 32..126) code.toChar().toString() else " "
        }
        return s.replace(Regex("""\s+"""), " ").trim()
    }

    private fun cleanGuideHtml(rawHtml: String): String {
        var s = rawHtml
        s = Regex("""<script\b[^>]*>.*?</script>""", setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL)).replace(s, " ")
        s = Regex("""<style\b[^>]*>.*?</style>""", setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL)).replace(s, " ")
        s = Regex("""<noscript\b[^>]*>.*?</noscript>""", setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL)).replace(s, " ")
        s = Regex("""<svg\b[^>]*>.*?</svg>""", setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL)).replace(s, " ")
        s = Regex("""<!--.*?-->""", RegexOption.DOT_MATCHES_ALL).replace(s, " ")
        val cutFoot = s.indexOf("LEAGUE OF LEGENDS: WILD RIFT CHAMPIONS", ignoreCase = true)
        if (cutFoot > 500) s = s.substring(0, cutFoot)
        return s
    }

    private fun sliceBetweenMarkers(
        html: String,
        startMarkers: List<String>,
        endMarkers: List<String>,
        maxLen: Int
    ): String {
        var startIdx = -1
        for (mk in startMarkers) {
            val idx = html.indexOf(mk, ignoreCase = true)
            if (idx >= 0 && (startIdx == -1 || idx < startIdx)) {
                startIdx = idx
            }
        }
        if (startIdx < 0) return ""
        var endIdx = minOf(html.length, startIdx + maxLen)
        for (emk in endMarkers) {
            val idx = html.indexOf(emk, startIdx + 12, ignoreCase = true)
            if (idx in (startIdx + 12) until endIdx) {
                endIdx = idx
            }
        }
        return html.substring(startIdx, endIdx)
    }

    private fun extractOrderedTokens(slice: String, limit: Int): JSONArray {
        val arr = JSONArray()
        if (slice.isBlank()) return arr
        val attrOrTextRegex = Regex(
            """(?:alt|title|data-name|data-title)\s*=\s*["']([^"'<>]{2,90})["']|>([^<>]{1,280})<""",
            RegexOption.IGNORE_CASE
        )
        var count = 0
        attrOrTextRegex.findAll(slice).forEach { m ->
            if (count >= limit) return@forEach
            val rawVal = m.groupValues[1].ifEmpty { m.groupValues[2] }
            val cleaned = decodeHtmlEntities(rawVal)
                .replace(Regex("""\s+(?:Icon|Image|Wild\s*Rift)$""", RegexOption.IGNORE_CASE), "")
                .trim()
            if (cleaned.length in 2..56) {
                arr.put(cleaned)
                count++
            }
        }
        return arr
    }

    @SuppressLint("SetJavaScriptEnabled")
    private suspend fun fetchHtmlViaHiddenWebView(url: String, readyRegexJs: String): String {
        val result = CompletableDeferred<String>()
        withContext(Dispatchers.Main) {
            try {
                if (syncWebView == null) {
                    syncWebView = WebView(this@MainActivity).apply {
                        settings.javaScriptEnabled = true
                        settings.domStorageEnabled = true
                        settings.blockNetworkImage = true
                        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                        settings.allowFileAccess = false
                        settings.allowContentAccess = false
                        settings.userAgentString = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
                    }
                }
                val wv = syncWebView ?: run {
                    result.complete("")
                    return@withContext
                }
                val evalJs = "(function(){var t=document.body?document.body.innerText:'';if(/$readyRegexJs/i.test(t)){return document.documentElement.outerHTML;}return '';})()"
                wv.webViewClient = object : WebViewClient() {
                    override fun onPageFinished(view: WebView?, loadedUrl: String?) {
                        scope.launch(Dispatchers.Main) {
                            for (attempt in 0 until 8) {
                                if (result.isCompleted) break
                                delay(if (attempt == 0) 650L else 850L)
                                val snap = CompletableDeferred<String>()
                                wv.evaluateJavascript(evalJs) { raw ->
                                    val unquoted = try {
                                        if (raw != null && raw.startsWith("\"")) JSONObject("{\"v\":$raw}").optString("v", "") else ""
                                    } catch (_: Exception) {
                                        ""
                                    }
                                    snap.complete(unquoted)
                                }
                                val got = withTimeoutOrNull(2000L) { snap.await() }.orEmpty()
                                if (got.length > 2000) {
                                    result.complete(got)
                                    break
                                }
                            }
                            if (!result.isCompleted) result.complete("")
                        }
                    }
                }
                wv.loadUrl(url)
            } catch (_: Exception) {
                if (!result.isCompleted) result.complete("")
            }
        }
        return withTimeoutOrNull(12_000L) { result.await() }.orEmpty()
    }

    private suspend fun fetchWrfPageHtml(url: String, requiredMarkers: List<String>, readyRegexJs: String): Pair<String, String> {
        val raw = fetchUrlText(url).orEmpty()
        val blocked = raw.length < 2000 ||
            raw.contains("Just a moment", ignoreCase = true) ||
            raw.contains("cf-browser-verification", ignoreCase = true) ||
            requiredMarkers.none { raw.contains(it, ignoreCase = true) }
        if (!blocked) return Pair(raw, "http")
        val wvHtml = fetchHtmlViaHiddenWebView(url, readyRegexJs)
        if (wvHtml.length > 2000) return Pair(wvHtml, "webview")
        return Pair(raw, "http")
    }

    private fun discoverWrfLink(html: String, pattern: Regex, fallbacks: List<String>): List<String> {
        val urls = LinkedHashSet<String>()
        val hrefRegex = Regex("""href\s*=\s*["']([^"'#]+)["']""", RegexOption.IGNORE_CASE)
        hrefRegex.findAll(html).forEach { m ->
            val href = m.groupValues[1].trim()
            if (pattern.containsMatchIn(href)) {
                val full = when {
                    href.startsWith("https://www.wildriftfire.com", ignoreCase = true) -> href
                    href.startsWith("/") -> "https://www.wildriftfire.com$href"
                    else -> ""
                }
                if (full.isNotEmpty()) urls.add(full)
            }
        }
        fallbacks.forEach { urls.add(it) }
        return urls.toList()
    }

    private suspend fun fetchFirstValidWrfPage(
        urls: List<String>,
        requiredMarkers: List<String>,
        readyRegexJs: String
    ): Pair<String, String> {
        for (u in urls) {
            val (htmlTxt, mode) = fetchWrfPageHtml(u, requiredMarkers, readyRegexJs)
            if (htmlTxt.length >= 2000 && requiredMarkers.any { htmlTxt.contains(it, ignoreCase = true) }) {
                return Pair(htmlTxt, mode)
            }
        }
        return Pair("", "none")
    }

    private fun parseTierSectionSlices(cleanedHtml: String): Map<String, String> {
        val out = LinkedHashMap<String, String>()
        if (cleanedHtml.isBlank()) return out

        // Start scanning after main heading or body to avoid matching intro/nav text
        val h1Pos = cleanedHtml.indexOf("<h1", ignoreCase = true)
        val bodyHtml = if (h1Pos > 0) cleanedHtml.substring(h1Pos) else cleanedHtml

        // Strategy 1: Tag-wrapped tier header (allows inner <span> etc. as long as heading is compact)
        val tierHeaderRegex = Regex(
            """<(?:h[1-4]|div|span|p)[^>]*>(?:\s|<[^>]+>){0,60}(S\+|S|A|B|C|D)(?:\s|<[^>]+>){1,40}Tier(?:\s|<[^>]+>){0,40}</(?:h[1-4]|div|span|p)>""",
            setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL)
        )
        val rawMatches = tierHeaderRegex.findAll(bodyHtml).toList()
        val filtered = ArrayList<Pair<String, IntRange>>()
        for (m in rawMatches) {
            val plain = m.value.replace(Regex("""<[^>]+>"""), " ").replace(Regex("""\s+"""), " ").trim()
            val tVal = m.groupValues[1].uppercase()
            if (plain.equals("$tVal Tier", ignoreCase = true) && filtered.none { it.first == tVal }) {
                filtered.add(Pair(tVal, m.range))
            }
        }

        // Strategy 2: Plain text marker fallback ("S+ Tier", "S Tier", "A Tier", "B Tier", "C Tier", "D Tier")
        if (filtered.size < 3) {
            filtered.clear()
            val markerRegex = Regex("""(?<![A-Za-z0-9+])(S\+|S|A|B|C|D)\s+Tier(?![A-Za-z])""")
            markerRegex.findAll(bodyHtml).forEach { m ->
                val tVal = m.groupValues[1].uppercase()
                if (filtered.none { it.first == tVal }) {
                    filtered.add(Pair(tVal, m.range))
                }
            }
            filtered.sortBy { it.second.first }
        }

        for (idx in filtered.indices) {
            val (tVal, range) = filtered[idx]
            val startPos = range.last + 1
            val endPos = if (idx + 1 < filtered.size) filtered[idx + 1].second.first else bodyHtml.length
            if (endPos > startPos) {
                out[tVal] = bodyHtml.substring(startPos, minOf(endPos, startPos + 500_000))
            }
        }
        return out
    }

    private fun extractNamedIconEntities(htmlSlice: String, tierVal: String = "", limit: Int = 220): JSONArray {
        val out = JSONArray()
        val seen = HashSet<String>()
        val imgRegex = Regex("""<img\b([^>]+)>""", RegexOption.IGNORE_CASE)
        val srcRegex = Regex("""(?:data-src|src)=["']([^"']+\.(?:png|jpg|jpeg|webp)[^"']*)["']""", RegexOption.IGNORE_CASE)
        val altRegex = Regex("""(?:alt|title)=["']([^"']{2,55})["']""", RegexOption.IGNORE_CASE)
        val cleanSuffix = Regex("""\s+(?:icon|image|wild\s*rift|item|rune|tier)$""", RegexOption.IGNORE_CASE)
        imgRegex.findAll(htmlSlice).forEach { m ->
            if (out.length() >= limit) return@forEach
            val attrs = m.groupValues[1]
            val rawAlt = altRegex.find(attrs)?.groupValues?.getOrNull(1).orEmpty()
                .replace("&#039;", "'").replace("&#39;", "'").replace("&amp;", "&").replace("&quot;", "\"")
                .replace(cleanSuffix, "").trim()
            if (rawAlt.length !in 2..46) return@forEach
            val lowAlt = rawAlt.lowercase()
            if (lowAlt in setOf("logo", "wildriftfire", "tier", "patch", "icon", "arrow", "search", "menu", "baron", "jungle", "mid", "duo", "dragon", "support")) return@forEach
            val key = lowAlt.replace(Regex("""[^a-z0-9]"""), "")
            if (key.length < 3 || !seen.add(key)) return@forEach
            val rawSrc = srcRegex.find(attrs)?.groupValues?.getOrNull(1).orEmpty().trim()
            val resolvedSrc = when {
                rawSrc.startsWith("http", ignoreCase = true) -> rawSrc
                rawSrc.startsWith("//") -> "https:$rawSrc"
                rawSrc.startsWith("/") -> "https://www.wildriftfire.com$rawSrc"
                else -> ""
            }
            if (resolvedSrc.isEmpty()) return@forEach
            out.put(JSONObject().apply {
                put("name", rawAlt)
                if (tierVal.isNotEmpty()) put("tier", tierVal)
                put("iconUrl", resolvedSrc)
            })
        }
        return out
    }

    private fun parsePatchNotesFromHtml(cleanPatchHtml: String, fallbackPatch: String): JSONObject? {
        if (cleanPatchHtml.length < 600) return null
        val patchNum = Regex("""Patch\s+(\d+\.\d+[a-z]?)""", RegexOption.IGNORE_CASE)
            .find(cleanPatchHtml)?.groupValues?.getOrNull(1)?.ifBlank { fallbackPatch } ?: fallbackPatch
        val title = if (patchNum.isNotEmpty()) "Wild Rift Patch Notes – Patch $patchNum" else "Wild Rift Live Patch Notes"

        val normText = cleanPatchHtml
            .replace(Regex("""</(?:h1|h2|h3|h4|li|p|div|tr)>""", RegexOption.IGNORE_CASE), "\n")
            .replace(Regex("""<br\s*/?>""", RegexOption.IGNORE_CASE), "\n")
            .replace(Regex("""<[^>]+>"""), " ")
            .replace("&amp;", "&").replace("&#039;", "'").replace("&#39;", "'").replace("&quot;", "\"").replace("&nbsp;", " ")

        val rawLines = normText.lines()
            .map { it.replace(Regex("""\s+"""), " ").trim() }
            .filter { it.length in 3..260 }

        var section = "system"
        val champions = JSONArray()
        val items = JSONArray()
        val system = JSONArray()

        var curName = ""
        var curType = "ADJUST"
        var curChanges = JSONArray()
        val flushEntry = {
            if (curName.isNotEmpty() && curChanges.length() > 0) {
                val obj = JSONObject().apply {
                    put("name", curName)
                    put("type", curType)
                    put("summary", "")
                    put("changes", curChanges)
                }
                when (section) {
                    "champions" -> if (champions.length() < 30) champions.put(obj)
                    "items" -> if (items.length() < 30) items.put(obj)
                    else -> if (system.length() < 20) system.put(obj)
                }
            }
            curName = ""
            curType = "ADJUST"
            curChanges = JSONArray()
        }

        val skipSet = setOf("patch notes", "tier list", "champions", "items", "runes", "builds", "guides", "home", "wild rift", "share", "copy link")
        for (ln in rawLines) {
            val low = ln.lowercase()
            if (low in skipSet) continue
            if (low.contains("champion changes") || low == "champions" || low.contains("champion adjustments") || low.contains("new champions")) {
                flushEntry(); section = "champions"; continue
            }
            if (low.contains("item changes") || low.contains("new items") || low.contains("items & runes") || low.contains("rune changes")) {
                flushEntry(); section = "items"; continue
            }
            if (low.contains("gameplay changes") || low.contains("system changes") || low.contains("game modes") || low.contains("role quests")) {
                flushEntry(); section = "system"; continue
            }
            val isChangeLine = ln.contains("→") || ln.contains("->") || ln.contains(":") || ln.startsWith("•") || ln.startsWith("-") || ln.length > 48
            if (!isChangeLine && ln.length in 3..34 && ln[0].isUpperCase()) {
                flushEntry()
                curName = ln
                curType = when {
                    low.contains("buff") -> "BUFF"
                    low.contains("nerf") -> "NERF"
                    low.contains("new") -> "NEW"
                    else -> "ADJUST"
                }
            } else if (curName.isNotEmpty() && curChanges.length() < 10) {
                val cleanLn = ln.removePrefix("•").removePrefix("-").trim()
                if (cleanLn.length >= 4) {
                    if (cleanLn.equals("BUFF", true) || cleanLn.equals("NERF", true) || cleanLn.equals("ADJUST", true) || cleanLn.equals("NEW", true)) {
                        curType = cleanLn.uppercase()
                    } else {
                        curChanges.put(cleanLn)
                    }
                }
            } else if (isChangeLine && system.length() < 12 && champions.length() == 0 && items.length() == 0 && ln.length in 16..220) {
                if (curName.isEmpty()) curName = "Patch $patchNum Highlights"
                if (curChanges.length() < 12) curChanges.put(ln.removePrefix("•").removePrefix("-").trim())
            }
        }
        flushEntry()

        if (champions.length() == 0 && items.length() == 0 && system.length() == 0) return null
        return JSONObject().apply {
            put("patch", patchNum)
            put("date", java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(java.util.Date()))
            put("title", title)
            put("champions", champions)
            put("items", items)
            put("system", system)
        }
    }

    private fun laneFromLabel(label: String): String = when (label.trim().lowercase().substringBefore(' ')) {
        "solo", "baron" -> "Baron"
        "jungle" -> "Jungle"
        "mid" -> "Mid"
        "duo", "dragon", "adc" -> "Dragon"
        "support" -> "Support"
        else -> ""
    }

    // A guide page holds one guide per lane. Every block of a guide carries the same data-guide-id, and the
    // guide selector names each id's lane. Pages for one lane only have an empty selector and a recommended role.
    private fun extractLaneSections(cleaned: String): JSONObject {
        val laneById = LinkedHashMap<String, String>()
        Regex("""<span\b[^>]*data-guide-id=["'](\d+)["'][^>]*>(.*?)<span\b""", setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL))
            .findAll(cleaned).forEach { m ->
                val lane = laneFromLabel(m.groupValues[2].replace(Regex("""<[^>]+>"""), " ").trim())
                if (lane.isNotEmpty()) laneById[m.groupValues[1]] = lane
            }
        val blocks = Regex("""<div\b[^>]*\bdata-block\b[^>]*data-guide-id=["'](\d+)["'][^>]*>""", RegexOption.IGNORE_CASE)
            .findAll(cleaned).toList()
        if (laneById.isEmpty() && blocks.isNotEmpty()) {
            val role = Regex("""Recommended Role</span>\s*<span\b[^>]*>(.*?)</span>""", setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL))
                .find(cleaned)?.groupValues?.getOrNull(1).orEmpty()
            val lane = laneFromLabel(role.replace(Regex("""<[^>]+>"""), " ").trim())
            if (lane.isNotEmpty()) laneById[blocks.first().groupValues[1]] = lane
        }

        val htmlById = HashMap<String, StringBuilder>()
        blocks.forEachIndexed { i, m ->
            val end = if (i + 1 < blocks.size) blocks[i + 1].range.first else cleaned.length
            htmlById.getOrPut(m.groupValues[1]) { StringBuilder() }.append(cleaned, m.range.first, end)
        }
        val out = JSONObject()
        for ((id, lane) in laneById) {
            val html = htmlById[id]?.toString() ?: continue
            if (out.has(lane)) continue
            fun section(name: String): JSONArray {
                val start = Regex("""class=["']section $name\b""", RegexOption.IGNORE_CASE).find(html)?.range?.first ?: return JSONArray()
                val rest = html.indexOf("class=\"section ", start + 10, ignoreCase = true)
                val nextBlock = html.indexOf("data-guide-id=", start, ignoreCase = true)
                val end = listOf(rest, nextBlock).filter { it > start }.minOrNull() ?: html.length
                return extractOrderedTokens(html.substring(start, end), 60)
            }
            val counterStart = html.indexOf("counters-mod counters", ignoreCase = true)
            val counterEnd = html.indexOf("counters-mod synergies", ignoreCase = true)
            val counterHtml = if (counterStart in 0 until counterEnd) html.substring(counterStart, counterEnd) else ""
            out.put(lane, JSONObject().apply {
                put("finalTokens", section("final"))
                put("itemTokens", section("boots"))
                put("runeTokens", section("runes"))
                put("spellTokens", section("spells"))
                put("counterTokens", JSONArray(
                    Regex("""href=["'][^"']*/guide/([a-z0-9-]+)""", RegexOption.IGNORE_CASE)
                        .findAll(counterHtml).map { it.groupValues[1].lowercase() }.distinct().toList()
                ))
            })
        }
        return out
    }

    private fun buildGuidePayloadFromHtml(
        cleanSlug: String,
        champName: String,
        guideHtml: String,
        sourceMode: String
    ): JSONObject {
        val cleaned = cleanGuideHtml(guideHtml)
        val patchMatch = Regex("""Patch\s+(\d+\.\d+[a-z]?)""", RegexOption.IGNORE_CASE).find(cleaned)
        val detectedPatch = patchMatch?.groupValues?.getOrNull(1).orEmpty()

        val finalSlice = sliceBetweenMarkers(
            cleaned,
            listOf("FINAL BUILD"),
            listOf("SITUATIONAL", "RUNES", "SUMMONER SPELLS", "SPELLS", "SKILL ORDER", "ABILITIES"),
            18_000
        )
        val itemSlice = sliceBetweenMarkers(
            cleaned,
            listOf("ITEM BUILD", "CORE ITEMS"),
            listOf("SITUATIONAL", "RUNES", "SUMMONER SPELLS", "SPELLS", "SKILL ORDER", "ABILITIES"),
            28_000
        )
        val runeSlice = sliceBetweenMarkers(
            cleaned,
            listOf("RUNES", "KEYSTONE"),
            listOf("SUMMONER SPELLS", "SPELLS", "SKILL ORDER", "ABILITIES", "COUNTERS", "GAMEPLAY"),
            22_000
        )
        val spellSlice = sliceBetweenMarkers(
            cleaned,
            listOf("SUMMONER SPELLS", "SPELLS"),
            listOf("SKILL ORDER", "ABILITIES", "COUNTERS", "GAMEPLAY", "MATCHUPS"),
            12_000
        )
        val guideBodyStart = listOf("ITEM BUILD", "FINAL BUILD", "CORE ITEMS", "<h1")
            .map { cleaned.indexOf(it, ignoreCase = true) }
            .filter { it >= 0 }
            .minOrNull() ?: 0
        val fullBodySlice = cleaned.substring(guideBodyStart, minOf(cleaned.length, guideBodyStart + 110_000))

        val finalTokens = extractOrderedTokens(finalSlice, 120)
        val itemTokens = extractOrderedTokens(itemSlice, 180)
        val runeTokens = extractOrderedTokens(runeSlice, 150)
        val spellTokens = extractOrderedTokens(spellSlice, 80)
        val fullTokens = extractOrderedTokens(fullBodySlice, 360)

        val skillMatch = Regex("""\b([QWE])\s*[>›→]\s*([QWE])\s*[>›→]\s*([QWE])\b""").find(fullBodySlice)
        val skillOrder = if (skillMatch != null) {
            val a = skillMatch.groupValues[1]
            val b = skillMatch.groupValues[2]
            val c = skillMatch.groupValues[3]
            if (a != b && b != c && a != c) "$a > $b > $c" else ""
        } else ""

        val headWindow = cleaned.substring(0, minOf(cleaned.length, 24_000))
        val laneMatch = Regex("""\b(Baron|Jungle|Mid|Dragon|Duo|ADC|Support)\s+Lane\b|\bRole[:\s]+(Baron|Jungle|Mid|Dragon|Duo|ADC|Support)\b""", RegexOption.IGNORE_CASE).find(headWindow)
        val rawGuideLane = (laneMatch?.groupValues?.getOrNull(1).orEmpty().ifBlank { laneMatch?.groupValues?.getOrNull(2).orEmpty() }).lowercase()
        val detectedLane = when {
            rawGuideLane.contains("baron") -> "Baron"
            rawGuideLane.contains("jung") -> "Jungle"
            rawGuideLane.contains("mid") -> "Mid"
            rawGuideLane.contains("dragon") || rawGuideLane.contains("duo") || rawGuideLane.contains("adc") -> "Dragon"
            rawGuideLane.contains("sup") -> "Support"
            else -> ""
        }
        val ogImg = Regex("""property=["']og:image["'][^>]*content=["']([^"']+)["']""", RegexOption.IGNORE_CASE)
            .find(guideHtml.substring(0, minOf(guideHtml.length, 15_000)))?.groupValues?.getOrNull(1).orEmpty().trim()

        return JSONObject().apply {
            put("slug", cleanSlug)
            put("champName", champName)
            put("syncedAt", System.currentTimeMillis())
            put("sourceMode", sourceMode)
            if (detectedPatch.isNotEmpty()) put("patch", detectedPatch)
            if (detectedLane.isNotEmpty()) put("detectedLane", detectedLane)
            if (ogImg.startsWith("http", ignoreCase = true)) put("iconUrl", ogImg)
            if (skillOrder.isNotEmpty()) put("skillOrder", skillOrder)
            put("laneSections", extractLaneSections(cleaned))
            put("finalTokens", finalTokens)
            put("itemTokens", itemTokens)
            put("runeTokens", runeTokens)
            put("spellTokens", spellTokens)
            put("fullTokens", fullTokens)
            put("guideEntities", extractNamedIconEntities(finalSlice + itemSlice + runeSlice, "", 60))
            put("debug", "$sourceMode: final=${finalTokens.length()}, items=${itemTokens.length()}, runes=${runeTokens.length()}")
        }
    }

    inner class AndroidBridge {

        @JavascriptInterface
        fun openExternalUrl(url: String) {
            runOnUiThread { openInExternalBrowser(url) }
        }

        @JavascriptInterface
        fun pinToOverlay(payloadJson: String) {
            runOnUiThread {
                if (!Settings.canDrawOverlays(this@MainActivity)) {
                    requestOverlayPermission(payloadJson)
                } else {
                    launchOverlayService(payloadJson)
                }
            }
        }

        @JavascriptInterface
        fun toggleSystemOverlay(payloadJson: String) {
            runOnUiThread {
                if (OverlayService.isRunning) {
                    val stopIntent = Intent(this@MainActivity, WrfOverlayService::class.java).apply {
                        action = OverlayService.ACTION_STOP
                    }
                    startService(stopIntent)
                    notifyWebToast("Floating HUD hidden.")
                } else {
                    val effective = payloadJson.trim()
                    if (!Settings.canDrawOverlays(this@MainActivity)) {
                        requestOverlayPermission(effective)
                    } else {
                        launchOverlayService(effective)
                    }
                }
            }
        }

        @JavascriptInterface
        fun setOverlayOpacity(percent: Int) {
            runOnUiThread {
                if (OverlayService.isRunning) {
                    val i = Intent(this@MainActivity, WrfOverlayService::class.java).apply {
                        action = OverlayService.ACTION_SET_OPACITY
                        putExtra(OverlayService.EXTRA_OPACITY, percent)
                    }
                    startService(i)
                }
            }
        }

        @JavascriptInterface
        fun syncWildRiftFireLive(silent: Boolean) {
            scope.launch(Dispatchers.IO) {
                try {
                    val (tierRaw, tierMode) = fetchWrfPageHtml(
                        "https://www.wildriftfire.com/tier-list",
                        listOf("S+ Tier", "S Tier"),
                        "S\\+\\s*Tier|S\\s*Tier"
                    )

                    val itemUrls = discoverWrfLink(
                        tierRaw,
                        Regex("""item[s\-]*tier|tier-list.*item""", RegexOption.IGNORE_CASE),
                        listOf("https://www.wildriftfire.com/item-tier-list", "https://www.wildriftfire.com/tier-list/items")
                    )
                    val runeUrls = discoverWrfLink(
                        tierRaw,
                        Regex("""rune[s\-]*tier|tier-list.*rune""", RegexOption.IGNORE_CASE),
                        listOf("https://www.wildriftfire.com/rune-tier-list", "https://www.wildriftfire.com/tier-list/runes")
                    )
                    val patchUrls = discoverWrfLink(
                        tierRaw,
                        Regex("""patch-notes""", RegexOption.IGNORE_CASE),
                        listOf("https://www.wildriftfire.com/patch-notes")
                    )

                    val (itemTierRaw, _) = fetchFirstValidWrfPage(
                        itemUrls,
                        listOf("S Tier", "A Tier"),
                        "S\\s*Tier|ITEM\\s*TIER\\s*LIST"
                    )
                    val (runeTierRaw, _) = fetchFirstValidWrfPage(
                        runeUrls,
                        listOf("S Tier", "A Tier"),
                        "S\\s*Tier|RUNE\\s*TIER\\s*LIST"
                    )
                    val (patchRaw, _) = fetchFirstValidWrfPage(
                        patchUrls,
                        listOf("Patch ", "CHAMPION CHANGES"),
                        "PATCH\\s*NOTES|CHAMPION\\s*CHANGES"
                    )

                    val cleanTier = cleanGuideHtml(tierRaw)
                    val cleanItem = cleanGuideHtml(itemTierRaw)
                    val cleanRune = cleanGuideHtml(runeTierRaw)
                    val cleanPatch = cleanGuideHtml(patchRaw)

                    if (cleanTier.length < 1000 && cleanItem.length < 1000 && cleanRune.length < 1000 && cleanPatch.length < 1000) {
                        notifyWrfLiveResult(false, "WildRiftFire live endpoints unreachable.", silent)
                        return@launch
                    }

                    val patchMatch = Regex("""Patch\s+(\d+\.\d+[a-z]?)""", RegexOption.IGNORE_CASE)
                        .find(cleanTier.ifBlank { cleanPatch })
                    val detectedPatch = patchMatch?.groupValues?.getOrNull(1).orEmpty()

                    // 1) Champion Tiers by slug, full visible tokens & Auto-Discovery of brand-new Champions!
                    val champTiersBySlug = JSONObject()
                    val champTierTokens = JSONObject()
                    val discoveredBySlug = LinkedHashMap<String, JSONObject>()
                    val anchorRegex = Regex(
                        """<a\b([^>]*href=["'][^"']*?/guide/([a-z0-9-]+)[^"']*["'][^>]*)>(.*?)</a>""",
                        setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL)
                    )
                    val imgSrcRegex = Regex("""(?:data-src|src)=["']([^"']+\.(?:png|jpg|jpeg|webp)[^"']*)["']""", RegexOption.IGNORE_CASE)
                    val imgAltRegex = Regex("""alt=["']([^"']{2,45})["']""", RegexOption.IGNORE_CASE)
                    val roleAttrRegex = Regex("""data-(?:role|lane)=["']([a-z]+)["']""", RegexOption.IGNORE_CASE)
                    val tagStripRegex = Regex("""<[^>]+>""")
                    val guideSlugRegex = Regex("""/guide/([a-z0-9-]+)""", RegexOption.IGNORE_CASE)

                    parseTierSectionSlices(cleanTier).forEach { (tVal, body) ->
                        anchorRegex.findAll(body).forEach { am ->
                            val attrs = am.groupValues[1]
                            val sl = am.groupValues[2].lowercase()
                            val inner = am.groupValues[3]
                            if (sl.length < 2) return@forEach
                            if (!champTiersBySlug.has(sl)) champTiersBySlug.put(sl, tVal)
                            val rawRole = roleAttrRegex.find(attrs)?.groupValues?.getOrNull(1).orEmpty().lowercase()
                            val mappedLane = when {
                                rawRole.contains("baron") || rawRole.contains("top") -> "Baron"
                                rawRole.contains("jung") -> "Jungle"
                                rawRole.contains("mid") -> "Mid"
                                rawRole.contains("duo") || rawRole.contains("adc") || rawRole.contains("dragon") || rawRole.contains("bot") -> "Dragon"
                                rawRole.contains("sup") -> "Support"
                                else -> ""
                            }
                            val rawImg = imgSrcRegex.find(inner)?.groupValues?.getOrNull(1).orEmpty().trim()
                            val resolvedImg = when {
                                rawImg.startsWith("http", ignoreCase = true) -> rawImg
                                rawImg.startsWith("//") -> "https:$rawImg"
                                rawImg.startsWith("/") -> "https://www.wildriftfire.com$rawImg"
                                else -> ""
                            }
                            val altName = imgAltRegex.find(inner)?.groupValues?.getOrNull(1).orEmpty()
                                .replace(Regex("""\s+(?:icon|image|wild\s*rift|build|guide)$""", RegexOption.IGNORE_CASE), "")
                                .trim()
                            val textName = tagStripRegex.replace(inner, " ")
                                .replace(Regex("""\s+"""), " ")
                                .trim()
                            val bestName = when {
                                altName.length in 2..32 -> altName
                                textName.length in 2..32 -> textName
                                else -> sl.split("-").joinToString(" ") { p -> p.replaceFirstChar { it.uppercase() } }
                            }
                            val prevObj = discoveredBySlug[sl]
                            if (prevObj == null) {
                                discoveredBySlug[sl] = JSONObject().apply {
                                    put("slug", sl)
                                    put("name", bestName)
                                    put("tier", tVal)
                                    if (mappedLane.isNotEmpty()) put("lane", mappedLane)
                                    if (resolvedImg.isNotEmpty()) put("iconUrl", resolvedImg)
                                }
                            } else {
                                if (prevObj.optString("iconUrl").isBlank() && resolvedImg.isNotEmpty()) prevObj.put("iconUrl", resolvedImg)
                                if (prevObj.optString("lane").isBlank() && mappedLane.isNotEmpty()) prevObj.put("lane", mappedLane)
                            }
                        }
                        guideSlugRegex.findAll(body).forEach { gm ->
                            val sl = gm.groupValues[1].lowercase()
                            if (!champTiersBySlug.has(sl)) champTiersBySlug.put(sl, tVal)
                        }
                        champTierTokens.put(tVal, extractOrderedTokens(body, 900))
                    }
                    val discoveredArr = JSONArray()
                    discoveredBySlug.values.forEach { discoveredArr.put(it) }

                    // 2) Item Tiers tokens + Auto-Discovery of brand-new Items (with live Data Dragon stats/passive enrichment!)
                    val itemTierTokens = JSONObject()
                    val discoveredItems = JSONArray()
                    val seenDiscItems = HashSet<String>()
                    parseTierSectionSlices(cleanItem).forEach { (tVal, body) ->
                        itemTierTokens.put(tVal, extractOrderedTokens(body, 900))
                        val ents = extractNamedIconEntities(body, tVal, 180)
                        for (i in 0 until ents.length()) {
                            val obj = ents.optJSONObject(i) ?: continue
                            val k = obj.optString("name").lowercase().replace(Regex("""[^a-z0-9]"""), "")
                            if (k.length >= 3 && seenDiscItems.add(k)) discoveredItems.put(obj)
                        }
                    }
                    try {
                        val knownItemNorms = HashSet<String>()
                        var ddVer = "16.23.1"
                        assets.open("master_wr_7.3g.json").bufferedReader().use { r ->
                            val dbJ = JSONObject(r.readText())
                            ddVer = dbJ.optString("ddragonPrimary", ddVer).ifBlank { ddVer }
                            val arr = dbJ.optJSONArray("items")
                            if (arr != null) {
                                for (i in 0 until arr.length()) {
                                    val nm = arr.optJSONObject(i)?.optString("name", "").orEmpty()
                                    val nk = nm.lowercase().replace(Regex("""[^a-z0-9]"""), "")
                                    if (nk.length >= 3) knownItemNorms.add(nk)
                                }
                            }
                        }
                        val unknownObjs = ArrayList<Pair<String, JSONObject>>()
                        for (i in 0 until discoveredItems.length()) {
                            val obj = discoveredItems.optJSONObject(i) ?: continue
                            val nk = obj.optString("name").lowercase().replace(Regex("""[^a-z0-9]"""), "")
                            if (nk.length >= 3 && !knownItemNorms.contains(nk)) unknownObjs.add(nk to obj)
                        }
                        if (unknownObjs.isNotEmpty()) {
                            val ddRaw = fetchUrlText("https://ddragon.leagueoflegends.com/cdn/$ddVer/data/en_US/item.json")
                            if (!ddRaw.isNullOrBlank()) {
                                val ddData = JSONObject(ddRaw).optJSONObject("data")
                                if (ddData != null) {
                                    val ddByNorm = HashMap<String, JSONObject>()
                                    val keys = ddData.keys()
                                    while (keys.hasNext()) {
                                        val kId = keys.next()
                                        val itObj = ddData.optJSONObject(kId) ?: continue
                                        val nm = itObj.optString("name", "")
                                        val nk = nm.lowercase().replace(Regex("""[^a-z0-9]"""), "")
                                        if (nk.length >= 3 && !ddByNorm.containsKey(nk)) ddByNorm[nk] = itObj
                                    }
                                    val tagRe = Regex("""<[^>]+>""")
                                    for ((nk, target) in unknownObjs) {
                                        val ddIt = ddByNorm[nk] ?: continue
                                        val desc = ddIt.optString("description", "")
                                        val cleanDesc = tagRe.replace(desc.replace("<br>", " • ").replace("</stats>", " | "), " ")
                                            .replace(Regex("""\s+"""), " ").trim()
                                        val parts = cleanDesc.split("|", limit = 2)
                                        val statsStr = parts.getOrNull(0).orEmpty().trim().take(120)
                                        val passStr = parts.getOrNull(1).orEmpty().trim().take(280)
                                        val cost = ddIt.optJSONObject("gold")?.optInt("total", 0) ?: 0
                                        if (statsStr.isNotEmpty()) target.put("stats", statsStr)
                                        if (passStr.isNotEmpty()) target.put("passive", passStr)
                                        if (cost > 0) target.put("cost", cost)
                                    }
                                }
                            }
                        }
                    } catch (_: Exception) {
                    }

                    // 3) Rune Tiers tokens + Auto-Discovery of brand-new Runes (name, tier, iconUrl)
                    val runeTierTokens = JSONObject()
                    val discoveredRunes = JSONArray()
                    val seenDiscRunes = HashSet<String>()
                    parseTierSectionSlices(cleanRune).forEach { (tVal, body) ->
                        runeTierTokens.put(tVal, extractOrderedTokens(body, 600))
                        val ents = extractNamedIconEntities(body, tVal, 120)
                        for (i in 0 until ents.length()) {
                            val obj = ents.optJSONObject(i) ?: continue
                            val k = obj.optString("name").lowercase().replace(Regex("""[^a-z0-9]"""), "")
                            if (k.length >= 3 && seenDiscRunes.add(k)) discoveredRunes.put(obj)
                        }
                    }

                    // 4) Full Live Patch Notes auto-parser
                    val parsedPatchNotes = parsePatchNotesFromHtml(cleanPatch, detectedPatch)

                    if (champTiersBySlug.length() == 0 && champTierTokens.length() == 0 && itemTierTokens.length() == 0 && runeTierTokens.length() == 0) {
                        notifyWrfLiveResult(false, "Could not parse WildRiftFire live tiers (Cloudflare/layout check).", silent)
                        return@launch
                    }

                    val out = readExistingOverlayJson().apply {
                        put("syncedAt", System.currentTimeMillis())
                        put("sourceMode", tierMode)
                        if (detectedPatch.isNotEmpty()) put("patch", detectedPatch)
                        if (champTiersBySlug.length() >= 10) put("champTiersBySlug", champTiersBySlug)
                        if (discoveredArr.length() >= 10) put("discoveredChamps", discoveredArr)
                        if (discoveredItems.length() >= 10) put("discoveredItems", discoveredItems)
                        if (discoveredRunes.length() >= 10) put("discoveredRunes", discoveredRunes)
                        if (parsedPatchNotes != null) put("patchNotesFull", parsedPatchNotes)
                        if (champTierTokens.length() >= 2) put("champTierTokens", champTierTokens)
                        if (itemTierTokens.length() >= 2) put("itemTierTokens", itemTierTokens)
                        if (runeTierTokens.length() >= 2) put("runeTierTokens", runeTierTokens)
                    }
                    writeOverlayJsonAtomic(out)
                    notifyWrfLiveResult(true, out.toString(), silent)
                } catch (e: Exception) {
                    notifyWrfLiveResult(false, e.message ?: "Live sync error", silent)
                }
            }
        }

        @JavascriptInterface
        fun syncChampionGuideLive(slug: String, champName: String, silent: Boolean) {
            scope.launch(Dispatchers.IO) {
                try {
                    val cleanSlug = slug.trim().lowercase().replace(Regex("""[^a-z0-9-]"""), "")
                    if (cleanSlug.isEmpty()) {
                        notifyWrfChampGuideResult(false, slug, "Invalid champion slug.", silent)
                        return@launch
                    }
                    val targetUrl = "https://www.wildriftfire.com/guide/$cleanSlug"
                    val (guideHtml, sourceMode) = fetchWrfPageHtml(
                        targetUrl,
                        listOf("FINAL BUILD", "ITEM BUILD"),
                        "FINAL\\s*BUILD|ITEM\\s*BUILD"
                    )

                    if (guideHtml.length < 1500) {
                        notifyWrfChampGuideResult(false, cleanSlug, "WildRiftFire guide unreachable.", silent)
                        return@launch
                    }
                    if (guideHtml.contains("Just a moment", ignoreCase = true) && !guideHtml.contains("ITEM BUILD", ignoreCase = true)) {
                        notifyWrfChampGuideResult(false, cleanSlug, "WildRiftFire Cloudflare challenge active.", silent)
                        return@launch
                    }

                    val payload = buildGuidePayloadFromHtml(cleanSlug, champName, guideHtml, sourceMode)
                    notifyWrfChampGuideResult(true, cleanSlug, payload.toString(), silent)
                } catch (e: Exception) {
                    notifyWrfChampGuideResult(false, slug, e.message ?: "Guide sync error", silent)
                }
            }
        }

        @JavascriptInterface
        fun syncAllChampionGuidesLive(slugListJson: String, silent: Boolean) {
            batchSyncJob?.cancel()
            batchSyncJob = scope.launch(Dispatchers.IO) {
                try {
                    val inputArr = JSONArray(slugListJson)
                    val entries = ArrayList<Pair<String, String>>()
                    for (i in 0 until inputArr.length()) {
                        val obj = inputArr.optJSONObject(i) ?: continue
                        val sl = obj.optString("slug", "").trim().lowercase().replace(Regex("""[^a-z0-9-]"""), "")
                        val nm = obj.optString("name", "").trim()
                        if (sl.isNotEmpty() && nm.isNotEmpty()) {
                            entries.add(Pair(sl, nm))
                        }
                    }
                    val total = entries.size
                    if (total == 0) {
                        notifyWrfBatchGuideProgress(0, 0, "[]", true, silent)
                        return@launch
                    }

                    val sem = Semaphore(6)
                    val doneCounter = AtomicInteger(0)
                    val pendingLock = Any()
                    var pendingBatch = JSONArray()

                    val jobs = entries.map { (sl, nm) ->
                        async(Dispatchers.IO) {
                            var parsedObj: JSONObject? = null
                            sem.withPermit {
                                val targetUrl = "https://www.wildriftfire.com/guide/$sl"
                                var htmlTxt = fetchUrlText(targetUrl).orEmpty()
                                if (htmlTxt.length < 1500 || (!htmlTxt.contains("FINAL BUILD", ignoreCase = true) && !htmlTxt.contains("ITEM BUILD", ignoreCase = true))) {
                                    // Brief retry once on transient timeout
                                    delay(250L)
                                    htmlTxt = fetchUrlText(targetUrl).orEmpty()
                                }
                                if (htmlTxt.length >= 1500 && (htmlTxt.contains("FINAL BUILD", ignoreCase = true) || htmlTxt.contains("ITEM BUILD", ignoreCase = true))) {
                                    parsedObj = buildGuidePayloadFromHtml(sl, nm, htmlTxt, "http")
                                }
                            }
                            val doneNow = doneCounter.incrementAndGet()
                            var flushJson: String? = null
                            synchronized(pendingLock) {
                                if (parsedObj != null) pendingBatch.put(parsedObj)
                                if (pendingBatch.length() >= 12 || doneNow == total) {
                                    flushJson = pendingBatch.toString()
                                    pendingBatch = JSONArray()
                                }
                            }
                            flushJson?.let { fj ->
                                notifyWrfBatchGuideProgress(doneNow, total, fj, doneNow == total, silent)
                            }
                        }
                    }
                    jobs.awaitAll()
                } catch (_: Exception) {
                    notifyWrfBatchGuideProgress(0, 0, "[]", true, silent)
                }
            }
        }

        @JavascriptInterface
        fun saveLiveChampBuild(slug: String, buildJson: String) {
            scope.launch(Dispatchers.IO) {
                try {
                    val cleanSlug = slug.trim().lowercase().replace(Regex("""[^a-z0-9-]"""), "")
                    if (cleanSlug.isEmpty() || buildJson.length > 20_000) return@launch
                    val parsed = JSONObject(buildJson)
                    val ov = readExistingOverlayJson()
                    val map = ov.optJSONObject("champBuildsBySlug") ?: JSONObject()
                    map.put(cleanSlug, parsed)
                    ov.put("champBuildsBySlug", map)
                    ov.put("syncedAt", System.currentTimeMillis())
                    writeOverlayJsonAtomic(ov)
                } catch (_: Exception) {
                }
            }
        }

        @JavascriptInterface
        fun saveLiveChampBuildsBatch(buildsMapJson: String) {
            scope.launch(Dispatchers.IO) {
                try {
                    if (buildsMapJson.length > 600_000) return@launch
                    val incoming = JSONObject(buildsMapJson)
                    if (incoming.length() == 0) return@launch
                    val ov = readExistingOverlayJson()
                    val map = ov.optJSONObject("champBuildsBySlug") ?: JSONObject()
                    val keys = incoming.keys()
                    while (keys.hasNext()) {
                        val k = keys.next()
                        val cleanSlug = k.trim().lowercase().replace(Regex("""[^a-z0-9-]"""), "")
                        val obj = incoming.optJSONObject(k)
                        if (cleanSlug.isNotEmpty() && obj != null) {
                            map.put(cleanSlug, obj)
                        }
                    }
                    ov.put("champBuildsBySlug", map)
                    ov.put("syncedAt", System.currentTimeMillis())
                    writeOverlayJsonAtomic(ov)
                } catch (_: Exception) {
                }
            }
        }

        @JavascriptInterface
        fun syncOtaDatabase(url: String) {
            scope.launch(Dispatchers.IO) {
                try {
                    val targetUrl = url.ifBlank {
                        "https://raw.githubusercontent.com/SirrAli/WildRiftFireCompanion/main/app/src/main/assets/master_wr_7.3g.json"
                    }
                    if (!targetUrl.startsWith("https://")) {
                        notifyOtaResult(false, "OTA URL must start with https://")
                        return@launch
                    }
                    val req = Request.Builder()
                        .url(targetUrl)
                        .header("User-Agent", "WildRiftFireCompanion/4.0")
                        .get()
                        .build()
                    httpClient.newCall(req).execute().use { resp ->
                        if (!resp.isSuccessful) {
                            notifyOtaResult(false, "OTA download failed (HTTP ${resp.code}).")
                            return@launch
                        }
                        val body = resp.body?.string().orEmpty()
                        if (body.length > 10 * 1024 * 1024) {
                            notifyOtaResult(false, "OTA file exceeds 10MB safety limit.")
                            return@launch
                        }
                        val parsed = JSONObject(body)
                        val items = parsed.optJSONArray("items")
                        val champs = parsed.optJSONArray("champions")
                        val patch = parsed.optString("patch", "")
                        if (items == null || champs == null || items.length() < 50 || champs.length() < 50) {
                            notifyOtaResult(false, "Invalid OTA JSON schema (missing items/champions).")
                            return@launch
                        }
                        val remoteSchema = parsed.optString("schemaVersion", "")
                        val bundledSchema = OtaDbHelper.readAssetSchemaVersion(this@MainActivity)
                        var jsonUpdated = false
                        if (bundledSchema.isEmpty() || remoteSchema.isEmpty() || OtaDbHelper.compareSemver(remoteSchema, bundledSchema) >= 0) {
                            val tmp = File(filesDir, "master_wr_live.tmp")
                            val dst = File(filesDir, "master_wr_live.json")
                            tmp.writeText(body, Charsets.UTF_8)
                            if (!tmp.renameTo(dst)) {
                                dst.delete()
                                tmp.renameTo(dst)
                            }
                            jsonUpdated = true
                        }
                        // Also check sibling Hot-OTA HTML Engine (wrf_companion.html) — zero APK rebuild needed!
                        var engineUpdVer = ""
                        try {
                            val htmlUrl = if (targetUrl.endsWith("master_wr_7.3g.json")) {
                                targetUrl.substring(0, targetUrl.length - "master_wr_7.3g.json".length) + "wrf_companion.html"
                            } else {
                                "https://raw.githubusercontent.com/SirrAli/WildRiftFireCompanion/main/app/src/main/assets/wrf_companion.html"
                            }
                            val hReq = Request.Builder()
                                .url(htmlUrl)
                                .header("User-Agent", "WildRiftFireCompanion/4.6")
                                .get()
                                .build()
                            httpClient.newCall(hReq).execute().use { hResp ->
                                if (hResp.isSuccessful) {
                                    val hBody = hResp.body?.string().orEmpty()
                                    if (hBody.length in 150_000..3_000_000 &&
                                        hBody.trimStart().startsWith("<!DOCTYPE html>", ignoreCase = true) &&
                                        hBody.contains("</html>", ignoreCase = true) &&
                                        hBody.contains("applyThreatsToBuild")
                                    ) {
                                        val remVer = OtaDbHelper.extractHtmlEngineVersion(hBody.take(1024))
                                        val curVer = OtaDbHelper.getEffectiveHtmlEngineVersion(this@MainActivity)
                                        if (remVer.isNotEmpty() && (curVer.isEmpty() || OtaDbHelper.compareSemver(remVer, curVer) > 0)) {
                                            val hTmp = File(filesDir, "wrf_companion_live.tmp")
                                            val hDst = File(filesDir, "wrf_companion_live.html")
                                            hTmp.writeText(hBody, Charsets.UTF_8)
                                            if (!hTmp.renameTo(hDst)) {
                                                hDst.delete()
                                                hTmp.renameTo(hDst)
                                            }
                                            engineUpdVer = remVer
                                        }
                                    }
                                }
                            }
                        } catch (_: Exception) {
                        }
                        val engSuffix = if (engineUpdVer.isNotEmpty()) " + Hot-OTA Engine v$engineUpdVer!" else "!"
                        if (jsonUpdated || engineUpdVer.isNotEmpty()) {
                            notifyRunningOverlayRefresh(fullReload = true)
                    notifyOtaResult(true, "Synced Patch $patch (${champs.length()} champs, ${items.length()} items)$engSuffix")
                        } else {
                            notifyOtaResult(true, "Bundled v$bundledSchema is already newer than GitHub OTA.")
                        }
                    }
                } catch (e: Exception) {
                    notifyOtaResult(false, "OTA sync error: ${e.message ?: "unknown"}")
                }
            }
        }

        @JavascriptInterface
        fun haptic(style: String) {
            runOnUiThread {
                try {
                    val code = when (style) {
                        "heavy" -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                            HapticFeedbackConstants.CONFIRM
                        } else {
                            HapticFeedbackConstants.LONG_PRESS
                        }
                        "medium" -> HapticFeedbackConstants.KEYBOARD_TAP
                        else -> HapticFeedbackConstants.CLOCK_TICK
                    }
                    webView.performHapticFeedback(code)
                } catch (_: Exception) {
                }
            }
        }

        @JavascriptInterface
        fun launchWildRiftWithHud(payloadJson: String) {
            runOnUiThread {
                if (!Settings.canDrawOverlays(this@MainActivity)) {
                    requestOverlayPermission(payloadJson)
                    return@runOnUiThread
                }
                val effective = payloadJson.trim()
                launchOverlayService(effective)
                val candidates = listOf(
                    "com.riotgames.league.wildrift",
                    "com.riotgames.league.wildrifttw",
                    "com.riotgames.league.wildriftvn"
                )
                var launched = false
                for (pkg in candidates) {
                    val launchIntent = packageManager.getLaunchIntentForPackage(pkg)
                    if (launchIntent != null) {
                        launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        try {
                            startActivity(launchIntent)
                            launched = true
                            break
                        } catch (_: Exception) {
                        }
                    }
                }
                if (!launched) {
                    notifyWebToast("HUD active! Open Wild Rift manually (package not detected).")
                }
            }
        }

        @JavascriptInterface
        fun clearOverlayHud() {
            runOnUiThread {
                getSharedPreferences("wrf_prefs", Context.MODE_PRIVATE)
                    .edit()
                    .remove("last_payload")
                    .apply()
                if (OverlayService.isRunning) {
                    val i = Intent(this@MainActivity, WrfOverlayService::class.java).apply {
                        action = OverlayService.ACTION_CLEAR_HUD
                    }
                    startService(i)
                }
            }
        }

        @JavascriptInterface
        fun hideKeyboard() {
            runOnUiThread {
                try {
                    val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
                    val token = currentFocus?.windowToken ?: webView.windowToken
                    if (token != null) {
                        imm.hideSoftInputFromWindow(token, 0)
                    }
                } catch (_: Exception) {
                }
            }
        }

        @JavascriptInterface
        fun syncLiveRankStats(silent: Boolean) {
            scope.launch(Dispatchers.IO) {
                try {
                    val req = Request.Builder()
                        .url("https://mlol.qt.qq.com/go/lgame_battle_info/hero_rank_list_v2")
                        .header("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36")
                        .header("Referer", "https://lolm.qq.com/")
                        .header("Accept", "application/json, */*")
                        .get()
                        .build()
                    httpClient.newCall(req).execute().use { resp ->
                        if (!resp.isSuccessful) {
                            notifyLiveRankStatsResult(false, "HTTP ${resp.code}", silent)
                            return@launch
                        }
                        val body = resp.body?.string().orEmpty()
                        val root = JSONObject(body)
                        val dataObj = root.optJSONObject("data")
                        if (dataObj == null) {
                            notifyLiveRankStatsResult(false, "Invalid stats payload", silent)
                            return@launch
                        }
                        val posMap = mapOf(
                            "1" to "Mid",
                            "2" to "Baron",
                            "3" to "Dragon",
                            "4" to "Support",
                            "5" to "Jungle"
                        )
                        val byHeroId = JSONObject()
                        var latestDate = ""
                        val tierKeys = dataObj.keys()
                        while (tierKeys.hasNext()) {
                            val tk = tierKeys.next()
                            val tierObj = dataObj.optJSONObject(tk) ?: continue
                            val posKeys = tierObj.keys()
                            while (posKeys.hasNext()) {
                                val pk = posKeys.next()
                                val laneName = posMap[pk] ?: continue
                                val arr = tierObj.optJSONArray(pk) ?: continue
                                for (i in 0 until arr.length()) {
                                    val entry = arr.optJSONObject(i) ?: continue
                                    val hid = entry.optString("hero_id", "")
                                    if (hid.isEmpty()) continue
                                    val dt = entry.optString("dtstatdate", "")
                                    if (dt.length == 8 && dt > latestDate) latestDate = dt
                                    val w = entry.optString("win_rate_percent", "0").toDoubleOrNull() ?: 0.0
                                    val p = entry.optString("appear_rate_percent", "0").toDoubleOrNull() ?: 0.0
                                    val b = entry.optString("forbid_rate_percent", "0").toDoubleOrNull() ?: 0.0
                                    val heroObj = byHeroId.optJSONObject(hid) ?: JSONObject().also { byHeroId.put(hid, it) }
                                    val tEntry = heroObj.optJSONObject(tk) ?: JSONObject().also { heroObj.put(tk, it) }
                                    val triple = org.json.JSONArray().apply {
                                        put(kotlin.math.round(w * 100.0) / 100.0)
                                        put(kotlin.math.round(p * 100.0) / 100.0)
                                        put(kotlin.math.round(b * 100.0) / 100.0)
                                    }
                                    tEntry.put(laneName, triple)
                                }
                            }
                        }
                        if (byHeroId.length() < 50) {
                            notifyLiveRankStatsResult(false, "Incomplete stats payload", silent)
                            return@launch
                        }
                        val fmtDate = if (latestDate.length == 8) {
                            "${latestDate.substring(0, 4)}-${latestDate.substring(4, 6)}-${latestDate.substring(6, 8)}"
                        } else {
                            latestDate
                        }
                        val out = JSONObject().apply {
                            put("date", fmtDate)
                            put("byHeroId", byHeroId)
                        }
                        notifyLiveRankStatsResult(true, out.toString(), silent)
                    }
                } catch (e: Exception) {
                    notifyLiveRankStatsResult(false, e.message ?: "Network error", silent)
                }
            }
        }

        @JavascriptInterface
        fun resetOtaDatabase() {
            val liveFile = File(filesDir, "master_wr_live.json")
            if (liveFile.exists()) liveFile.delete()
            val ovFile = File(filesDir, "wrf_live_overlay.json")
            if (ovFile.exists()) ovFile.delete()
            val htmlLive = File(filesDir, "wrf_companion_live.html")
            if (htmlLive.exists()) htmlLive.delete()
            notifyRunningOverlayRefresh(fullReload = true)
            notifyOtaResult(true, "Reset to bundled Patch 7.3h v4.7.0 database & engine.")
        }
    }
}
