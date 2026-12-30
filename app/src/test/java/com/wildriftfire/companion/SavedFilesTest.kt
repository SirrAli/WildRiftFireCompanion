package com.wildriftfire.companion

import android.content.Context
import android.net.Uri
import java.io.File
import org.junit.After
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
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
        assertNull(saved("http://appassets.androidplatform.net/assets/wrf_companion.html"))
        assertNull(saved("https://appassets.androidplatform.net:8443/assets/wrf_companion.html"))
        assertNull(saved("https://appassets.androidplatform.net/other/wrf_companion.html"))
        assertNotNull(saved("https://appassets.androidplatform.net/assets/wrf_companion.html?mode=overlay"))
    }

    @Test
    fun theUpdateCheckReachesGitHub() {
        val folder = "app/src/main/assets"
        for (file in listOf("wrf_companion.html", "master_wr_7.3g.json")) {
            assertNull(saved("https://raw.githubusercontent.com/SirrAli/WildRiftFireCompanion/main/$folder/$file"))
            assertNull(saved("https://api.github.com/repos/SirrAli/WildRiftFireCompanion/contents/$folder/$file?ref=main"))
        }
    }

    @Test
    fun sameSchemaOlderCacheDoesNotHideNewBundledData() {
        val bundled = requireNotNull(OtaDbHelper.readAssetDatabaseRevision(context))
        val date = requireNotNull(bundled.syncedAt)
        // Put the timestamp beyond the prefix, as in the real database.
        database.writeText("{\"schemaVersion\":\"${bundled.schemaVersion}\",\"items\":[\"" +
            "x".repeat(4_000) + "\"],\"syncedAt\":\"${date.minusSeconds(60)}\"}")
        assertNull(OtaDbHelper.openPreferredLiveDatabase(context))

        database.writeText("{\"schemaVersion\":\"${bundled.schemaVersion}\",\"items\":[\"" +
            "x".repeat(4_000) + "\"],\"syncedAt\":\"${date.plusSeconds(60)}\"}")
        assertNotNull(OtaDbHelper.openPreferredLiveDatabase(context))
        assertFalse(OtaDbHelper.canInstallDatabase(context, OtaDbHelper.databaseRevision(bundled.schemaVersion, date.toString())))
        assertTrue(OtaDbHelper.canInstallDatabase(context, OtaDbHelper.databaseRevision(bundled.schemaVersion, date.plusSeconds(120).toString())))
    }

    @Test
    fun revisionComparisonUsesActualUtcInstantsAndRejectsUndatedSameSchema() {
        fun rev(version: String, date: String) = OtaDbHelper.databaseRevision(version, date)
        val baseline = rev("4.7.0", "2026-12-27T06:49:49.285574+00:00")
        assertFalse(OtaDbHelper.isOlderDatabase(rev("4.7.0", "2026-12-27T08:49:49.285574+02:00"), baseline))
        assertTrue(OtaDbHelper.isOlderDatabase(rev("4.7.0", "2026-12-27T06:49:49.285573Z"), baseline))
        assertTrue(OtaDbHelper.isOlderDatabase(rev("4.7.0", ""), baseline))
        assertTrue(OtaDbHelper.isOlderDatabase(rev("4.6.0", "2027-01-01T00:00:00Z"), baseline))
        assertFalse(OtaDbHelper.isOlderDatabase(rev("4.8.0", "2026-12-26T00:00:00Z"), baseline))
    }

}
