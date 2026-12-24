package com.wildriftfire.companion

import android.content.Context
import android.net.Uri
import java.io.File
import org.junit.After
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class SavedFilesTest {
    private val context: Context = RuntimeEnvironment.getApplication()
    private val page = File(context.filesDir, "wrf_companion_live.html")
    private val database = File(context.filesDir, "master_wr_live.json")

    /** The state of a phone after its first update: both files are saved on it. */
    @Before
    fun saveAnUpdate() {
        page.writeText("<!DOCTYPE html>\n<!-- OTA_ENGINE_VER: 99.0.0 -->\n" + " ".repeat(200_000))
        database.writeText("{\"schemaVersion\": \"99.0.0\"}" + " ".repeat(2_000))
    }

    @After
    fun cleanUp() {
        page.delete()
        database.delete()
    }

    private fun saved(url: String) = OtaDbHelper.openSavedFile(context, Uri.parse(url))

    @Test
    fun theAppOpensItsSavedUpdate() {
        assertNotNull(saved("https://appassets.androidplatform.net/assets/wrf_companion.html"))
        assertNotNull(saved("https://appassets.androidplatform.net/assets/master_wr_7.3g.json"))
        assertNull(saved("https://appassets.androidplatform.net/assets/icons/a.png"))
    }

    @Test
    fun theUpdateCheckReachesGitHub() {
        val folder = "app/src/main/assets"
        for (file in listOf("wrf_companion.html", "master_wr_7.3g.json")) {
            assertNull(saved("https://raw.githubusercontent.com/SirrAli/WildRiftFireCompanion/main/$folder/$file"))
            assertNull(saved("https://api.github.com/repos/SirrAli/WildRiftFireCompanion/contents/$folder/$file?ref=main"))
        }
    }
}
