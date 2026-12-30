package com.wildriftfire.companion

import java.io.IOException
import java.net.UnknownHostException
import okhttp3.Interceptor
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class OtaFetchTest {
    private val rawUrl = "https://raw.githubusercontent.com/SirrAli/WildRiftFireCompanion/main/app/src/main/assets/master_wr_7.3g.json"
    private val apiUrl = "https://api.github.com/repos/SirrAli/WildRiftFireCompanion/contents/app/src/main/assets/master_wr_7.3g.json?ref=main"
    private val requests = mutableListOf<Request>()

    /** Answers like a network where [answers] lists the reachable hosts and their HTTP status. */
    private fun network(vararg answers: Pair<String, Int>) = OkHttpClient.Builder()
        .addInterceptor(Interceptor { chain ->
            val request = chain.request()
            requests += request
            val status = answers.toMap()[request.url.host]
                ?: throw UnknownHostException("Unable to resolve host \"${request.url.host}\"")
            Response.Builder()
                .request(request)
                .protocol(Protocol.HTTP_1_1)
                .code(status)
                .message("test")
                .body("from ${request.url.host}".toResponseBody(null))
                .build()
        })
        .build()

    private fun fetch(client: OkHttpClient, url: String = rawUrl) = OtaFetch.text(client, url, "Test/1.0")

    @Test
    fun usesTheFirstAddressWhenItWorks() {
        assertEquals("from raw.githubusercontent.com", fetch(network("raw.githubusercontent.com" to 200, "api.github.com" to 200)))
        assertEquals(listOf(rawUrl), requests.map { it.url.toString() })
    }

    @Test
    fun usesTheSecondAddressWhenTheFirstCannotBeFound() {
        assertEquals("from api.github.com", fetch(network("api.github.com" to 200)))
        assertEquals(listOf(rawUrl, apiUrl), requests.map { it.url.toString() })
        assertEquals("application/vnd.github.raw, */*", requests.last().header("Accept"))
        assertEquals("Test/1.0", requests.last().header("User-Agent"))
    }

    @Test
    fun usesTheSecondAddressWhenTheFirstAnswersWithAnError() {
        assertEquals("from api.github.com", fetch(network("raw.githubusercontent.com" to 503, "api.github.com" to 200)))
    }

    @Test
    fun reportsTheFirstErrorWhenBothFail() {
        val error = assertThrows(IOException::class.java) { fetch(network("api.github.com" to 403)) }
        assertEquals("Unable to resolve host \"raw.githubusercontent.com\"", error.message)
    }

    @Test
    fun updatesOnlyComeFromThisAppsMainBranch() {
        val own = "https://raw.githubusercontent.com/SirrAli/WildRiftFireCompanion/main/app/src/main/assets/"
        assertTrue(OtaFetch.isOwnUpdate(own + "master_wr_7.3g.json"))
        assertTrue(OtaFetch.isOwnUpdate(own + "wrf_companion.html"))
        listOf(
            "http://raw.githubusercontent.com/SirrAli/WildRiftFireCompanion/main/master.json",
            "https://raw.githubusercontent.com/Someone/WildRiftFireCompanion/main/master.json",
            "https://raw.githubusercontent.com/SirrAli/WildRiftFireCompanion/main/../../../Someone/App/main/master.json",
            "https://raw.githubusercontent.com@evil.example/SirrAli/WildRiftFireCompanion/main/master.json",
            "https://evil.example/SirrAli/WildRiftFireCompanion/main/master.json",
            "not an address"
        ).forEach { assertFalse(it, OtaFetch.isOwnUpdate(it)) }
    }

    @Test
    fun otherAddressesHaveNoBackup() {
        assertNull(OtaFetch.backupUrl("https://example.com/master_wr_7.3g.json"))
        assertThrows(IOException::class.java) { fetch(network("api.github.com" to 200), "https://example.com/master_wr_7.3g.json") }
        assertEquals(0, requests.size)
    }

    @Test
    fun rejectNonCanonicalUpdatesBeforeAnyRequest() {
        val client = network("raw.githubusercontent.com" to 200)
        listOf(rawUrl + "?ref=next", rawUrl + "#test", rawUrl + ".old",
            rawUrl.replace("https://", "https://user@"),
            rawUrl.replace(".com/", ".com:8443/"),
            rawUrl.replace("/main/", "/dev/"),
            rawUrl.replace("assets/", "assets/sub/../")
        ).forEach {
            assertNull(OtaFetch.backupUrl(it))
            assertThrows(IOException::class.java) { fetch(client, it) }
        }
        assertTrue(requests.isEmpty())
    }

    @Test
    fun rejectRedirectAndPartialBodyAndUseKnownFallback() {
        for (code in listOf(206, 301, 302, 307, 308)) {
            assertEquals("from api.github.com", fetch(network("raw.githubusercontent.com" to code, "api.github.com" to 200), OtaFetch.PAGE))
        }
        assertEquals(10, requests.size)
    }
}
