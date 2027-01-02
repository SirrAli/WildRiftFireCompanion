package com.wildriftfire.preview

import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
@OptIn(ExperimentalTestApi::class)
class PreviewGestureTest {
    @get:Rule val rule = createAndroidComposeRule<PreviewActivity>()

    @Test fun screenFollowsSwipeFromInsideChampionListAndBack() {
        rule.waitUntil(20000) { rule.onAllNodesWithText("Champion library").fetchSemanticsNodes().isNotEmpty() }
        // A real touch gesture in the content, not a programmatic page switch.
        rule.onNodeWithTag("nativePager").performTouchInput {
            swipeLeft(startX = width * .84f, endX = width * .14f, durationMillis = 280)
        }
        rule.waitUntil(5000) { rule.onAllNodesWithText("Draft arena").fetchSemanticsNodes().isNotEmpty() }
        rule.onNodeWithText("Draft arena").assertIsDisplayed()
        rule.onNodeWithTag("nativePager").performTouchInput {
            swipeRight(startX = width * .16f, endX = width * .87f, durationMillis = 280)
        }
        rule.onNodeWithText("Champion library").assertIsDisplayed()
    }

    @Test fun switchTeamsWithoutClosingAndKeepSelections() {
        rule.waitUntil(20000) { rule.onAllNodesWithText("Champion library").fetchSemanticsNodes().isNotEmpty() }
        rule.onNodeWithText("Draft", substring = false).performClick()
        rule.onNodeWithContentDescription("ally Baron empty").performClick()
        rule.onNodeWithTag("pickerSearch").performTextInput("Aatrox")
        rule.onNodeWithTag("pick-aatrox").performClick()
        rule.onNodeWithText("Enemy Team", substring = false).performClick()
        rule.onNodeWithTag("pickerSearch").performTextClearance()
        rule.onNodeWithTag("pickerSearch").performTextInput("Garen")
        rule.onNodeWithTag("pick-garen").performClick()
        rule.onNodeWithText("Ally Team", substring = false).performClick()
        rule.onNodeWithText("1/4 selected").assertIsDisplayed()
        rule.onNodeWithText("Done").performClick()
        rule.onNodeWithContentDescription("ally Baron Aatrox").assertIsDisplayed()
    }
}
