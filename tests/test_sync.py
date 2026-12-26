import copy
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import check_sync
import cn_measured
import wrf_guides

CHAMPIONS = {"1": "Teemo", "2": "Darius"}


def answer(day, lanes, rank="1"):
    return {"data": [{"rank_level": rank, "dtstatdate": day, "counter_point": lanes}]}


def row(hero, win, share):
    return {"hero_id": hero, "win_rate": str(win), "appear_rate": str(share)}


class Parse(unittest.TestCase):
    def test_lane_numbers_are_not_those_of_the_win_rate_list(self):
        _, lanes = cn_measured.parse("vs", answer("20261222", {"4": [row("2", 0.5, 0.1)], "5": [row("2", 0.5, 0.1)]}), CHAMPIONS)
        self.assertEqual(set(lanes), {"Jungle", "Support"})

    def test_only_diamond_and_known_champions(self):
        self.assertEqual(cn_measured.parse("vs", answer("20261222", {"2": [row("2", 0.5, 0.1)]}, rank="3"), CHAMPIONS), ("", {}))
        day, lanes = cn_measured.parse("vs", answer("20261222", {"2": [row("2", 0.55, 0.1), row("99", 0.5, 0.1)]}), CHAMPIONS)
        self.assertEqual(day, "20261222")
        self.assertEqual([[n, round(w, 6), round(s, 6)] for n, w, s in lanes["Baron"]], [["Darius", 55, 10]])

    def test_a_page_with_an_unknown_rune_is_left_out(self):
        self.assertIsNone(cn_measured._key("runes", "572112001,572211001,572212001,572223001,999999001", CHAMPIONS))
        self.assertEqual(cn_measured._key("runes", "572112001,572211001,572212001,572223001,572312001", CHAMPIONS),
                         ["Conqueror", "Brutal", "Cut Down", "Legend: Bloodline", "Bone Plating"])


class Merge(unittest.TestCase):
    def test_a_day_counts_once(self):
        c = {}
        self.assertTrue(cn_measured.merge(c, "vs", "20261221", {"Baron": [["Darius", 50, 10]]}))
        before = copy.deepcopy(c)
        self.assertFalse(cn_measured.merge(c, "vs", "20261221", {"Baron": [["Darius", 90, 10]]}))
        self.assertFalse(cn_measured.merge(c, "vs", "20261220", {"Baron": [["Darius", 90, 10]]}))
        self.assertEqual(c, before)

    def test_a_week_halves_the_weight(self):
        c = {}
        cn_measured.merge(c, "vs", "20261215", {"Baron": [["Darius", 50, 10]]})
        cn_measured.merge(c, "vs", "20261222", {"Baron": [["Darius", 56, 10]]})
        self.assertEqual(c["measured"]["Baron"]["vs"], {"Darius": [54, 15]})

    def test_old_numbers_are_forgotten(self):
        c = {}
        cn_measured.merge(c, "vs", "20261101", {"Baron": [["Darius", 50, 10]]})
        cn_measured.drop_old(c, "20261120")
        self.assertIn("measured", c)
        cn_measured.drop_old(c, "20261222")
        self.assertNotIn("measured", c)


class Sync(unittest.TestCase):
    """A server that knows Teemo's games of the 22nd and nothing newer than September for Darius."""

    def run_sync(self, db):
        def fetch(session, headers, kind, hero_id):
            if kind != "vs":
                return None
            return answer(*(("20261222", {"2": [row("2", 0.6, 0.1)]}) if hero_id == "1" else ("20260920", {"2": [row("1", 0.4, 0.1)]})))

        with tempfile.TemporaryDirectory() as folder, mock.patch.object(cn_measured, "fetch", fetch):
            day = Path(folder) / "day.json"
            share = cn_measured.sync(None, {}, db, day)
            return share, json.loads(day.read_text(encoding="utf-8")) if day.exists() else None

    def test_old_answers_are_ignored_and_a_day_is_scored_once(self):
        db = {"champions": [{"heroId": i, "name": n} for i, n in CHAMPIONS.items()]}
        share, day = self.run_sync(db)
        self.assertEqual(share, 0.5)
        self.assertEqual(list(day), ["Teemo"])
        self.assertNotIn("measured", db["champions"][1])
        # The app has seen this day now, so scoring it again would flatter the engine.
        self.assertIsNone(self.run_sync(db)[1])


class CheckSync(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = json.loads((ROOT / "app/src/main/assets/master_wr_7.3g.json").read_text(encoding="utf-8"))

    def errors_after(self, change):
        new = copy.deepcopy(self.db)
        change(new["champions"])
        return check_sync.check(self.db, new)

    def test_unchanged_data_passes(self):
        self.assertEqual(self.errors_after(lambda c: None), [])

    def test_every_id_leads_to_a_name_the_app_knows(self):
        items = {i["name"] for i in self.db["items"]}
        keystones, minors = check_sync.rune_names(self.db)
        self.assertEqual(set(cn_measured.ITEMS.values()) - items, set())
        self.assertEqual(set(cn_measured.RUNES.values()) - keystones - minors, set())

    def test_bad_measured_results_are_blocked(self):
        def unknown(champions):
            champions[0]["measured"] = {"days": {}, "Mid": {"vs": {"Nobody": [50, 1]}}}

        def impossible(champions):
            champions[0]["measured"] = {"days": {}, "Mid": {"vs": {champions[1]["name"]: [150, 1]}}}

        def gone(champions):
            for c in champions:
                c.pop("measured", None)

        for change in (unknown, impossible, gone):
            self.assertEqual(len(self.errors_after(change)), 1, change.__name__)


class Situational(unittest.TestCase):
    def test_item_swaps_are_read_and_boots_and_runes_left_out(self):
        def section(title, *pair):
            return (f'<div class="section situation"><span class="situation">{title}</span>'
                    + "".join(f'<div class="name">{n}</div>' for n in pair) + "</div>")

        page = wrf_guides.BeautifulSoup(
            section("vs Healing", "Lord Dominik's Regard", "Mortal Reminder")
            + section("vs AP / CC", "Plated Steelcaps", "Mercury's Treads")
            + section("vs Crowd Control", "Overgrowth", "Perseverance"), "html.parser")
        items = ["Lord Dominik's Regard", "Mortal Reminder", "Plated Steelcaps", "Mercury's Treads"]
        known = wrf_guides.Lookups({"items": [{"name": n} for n in items]}, {
            "Plated Steelcaps": "Armored Advance", "Mercury's Treads": "Chainlaced Crushers"})
        self.assertEqual(wrf_guides._situational(page, known), {"healing": items[:2]})

    def test_rune_and_spell_swaps_are_read(self):
        def names(*pair):
            return "".join(f'<div class="name">{n}</div>' for n in pair)

        page = wrf_guides.BeautifulSoup(
            f'<div class="section situation"><span class="situation">vs Burst Damage</span>{names("Second Wind", "Bone Plating")}</div>'
            f'<div class="section situation"><span class="situation">vs Tanks</span>{names("Infinity Edge", "Terminus")}</div>'
            '<div class="section situational-spells"><i class="sit-spells-tooltip" title="vs Assassins"></i>'
            f'<div class="sit-slot">{names("Barrier", "Exhaust")}</div></div>', "html.parser")
        known = wrf_guides.Lookups({
            "runes": {"trees": {"Resolve": [["Second Wind (regen)", "Bone Plating"]]}},
            "spells": [{"name": "Barrier"}, {"name": "Exhaust"}]}, {})
        self.assertEqual(wrf_guides._situational_runes(page, known), {"burst": ["Second Wind", "Bone Plating"]})
        self.assertEqual(wrf_guides._situational_spells(page, known), {"assassins": ["Barrier", "Exhaust"]})


if __name__ == "__main__":
    unittest.main()
