package com.wildriftfire.preview

import android.content.Context
import androidx.javascriptengine.JavaScriptSandbox
import androidx.javascriptengine.JavaScriptIsolate
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/** Executes only the code bundled with the signed APK, in a restricted process.
 * No WebView is instantiated. Each computation has a fresh isolated state.
 */
internal object NativeEngine {
    private val lock = Mutex()
    internal fun request(draft: Draft, mode: String, fed: Set<String>, threats: Set<String>) =
        JSONObject().put("lane", draft.ownLane).put("self", draft.self ?: JSONObject.NULL)
            .put("allies", JSONObject(draft.allies)).put("enemies", JSONObject(draft.enemies))
            .put("mode", mode).put("fed", JSONArray(fed.toList())).put("threats", JSONArray(threats.toList()))

    suspend fun analyze(context: Context, rawCatalog: String, draft: Draft, mode: String = "base",
                        fed: Set<String> = emptySet(), threats: Set<String> = emptySet()): JSONObject =
        lock.withLock {
            withContext(Dispatchers.IO) {
                check(JavaScriptSandbox.isSupported()) { "JavaScript sandbox unavailable. Update Android System WebView." }
                val connection = JavaScriptSandbox.createConnectedInstanceAsync(context.applicationContext)
                connection.get(30, TimeUnit.SECONDS).use { sandbox ->
                    sandbox.createIsolate().use { isolate ->
                        fun eval(script: String): String = isolate.evaluateJavaScriptAsync(script).get(30, TimeUnit.SECONDS)
                        // Avoid Binder limits; inputs remain quoted data, never code. Only the APK's
                        // immutable engine is evaluated as source. Split without truncating surrogate pairs.
                        fun stage(name: String, data: String) {
                            eval("globalThis.$name = []; ''")
                            var start = 0
                            while (start < data.length) {
                                var end = minOf(start + 24_000, data.length)
                                if (end < data.length && Character.isHighSurrogate(data[end - 1])) end--
                                eval("globalThis.$name.push(${JSONObject.quote(data.substring(start, end))}); ''")
                                start = end
                            }
                        }
                        val source = context.assets.open("wrf_engine.js").bufferedReader().use { it.readText() }
                        stage("wrfSource", source)
                        eval("(0,eval)(globalThis.wrfSource.join('')); delete globalThis.wrfSource; ''")
                        stage("wrfData", rawCatalog)
                        val q = JSONObject.quote(request(draft, mode, fed, threats).toString())
                        JSONObject(eval("globalThis.wrfCompute(globalThis.wrfData.join(''), $q)"))
                    }
                }
            }
        }
}
