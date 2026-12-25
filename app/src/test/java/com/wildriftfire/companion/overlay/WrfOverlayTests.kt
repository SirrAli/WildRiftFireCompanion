package com.wildriftfire.companion.overlay

import com.companion.overlay.OverlayBehaviorTest
import com.companion.overlay.OverlayPicturesTest

class WrfOverlayBehaviorTest : OverlayBehaviorTest(WrfOverlay)

class WrfOverlayPicturesTest : OverlayPicturesTest(
    app = WrfOverlay,
    sampleBuild = """
        {
          "champion": "Sample", "champInitials": "SA", "tag": "Baron", "sustainShort": "Sustain 12%",
          "activeLane": "Baron", "availableLanes": ["Baron", "Mid"], "skillOrder": "Q > W > E",
          "slots": [
            {"name": "First", "initials": "FI"}, {"name": "Second", "initials": "SE", "rushTip": "Rush it"},
            {"name": "Boots", "initials": "BO", "isBoot": true}, {"name": "Fourth", "initials": "FO", "isSwapped": true},
            {"name": "Fifth", "initials": "FF", "tier": "S"}, {"name": "Swapped boots", "initials": "SB", "isBoot": true, "isSwapped": true}
          ],
          "spareSlots": [
            {"name": "Spare", "initials": "S1", "badge": "HEAL", "swapSlot": 3}, {"name": "Spare", "initials": "S2", "badge": "MAGIC", "swapSlot": 4},
            {"name": "Spare", "initials": "S3"}
          ],
          "runes": [
            {"name": "One", "initials": "R1", "tier": "T3"}, {"name": "Two", "initials": "B2"}, {"name": "Three", "initials": "G3"},
            {"name": "Four", "initials": "X4", "isSwapped": true}, {"name": "Five", "initials": "X5"}
          ],
          "spells": [{"name": "Flash", "initials": "FL"}, {"name": "Smite", "initials": "SM", "isSwapped": true}]
        }
    """
)
