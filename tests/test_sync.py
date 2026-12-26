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
import sync_wrf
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


class ItemsAndRunes(unittest.TestCase):
    def db(self):
        return {
            "items": [
                {"name": "Stormsurge", "cost": 2800, "stats": "+90 AP • +15 Magic Pen", "passive": "Lightning after 2s for 125 + 10% AP."},
                {"name": "Knight's Vow", "cost": 2450, "stats": "+200 HP • +10 AH", "passive": "Redirects 12% of the damage and heals you for 10% of theirs."},
                {"name": "Radiant Virtue", "cost": 2650, "stats": "+10 AH", "passive": "Increases Max HP by 10% & heals for 2.5% Max HP/s."},
            ],
            "patchNotesFull": {"patch": "7.3i", "items": [
                {"name": "Stormsurge", "changes": ["Price: 2800 → 2900"]},
                {"name": "Radiant Virtue", "changes": ["Healing per Second: 2.5% Max Health → 2% Max Health"]},
                {"name": "Knight's Vow", "changes": ["Damage Redirected: 12% → 10%"]},
            ]},
        }

    def test_item_numbers_follow_the_patch_notes_once(self):
        db = self.db()
        self.assertEqual(sync_wrf.apply_item_changes(db), [])
        storm, vow, virtue = db["items"]
        self.assertEqual(storm["cost"], 2900)
        self.assertEqual(vow["passive"], "Redirects 10% of the damage and heals you for 10% of theirs.")
        self.assertEqual(virtue["passive"], "Increases Max HP by 10% & heals for 2% Max HP/s.")
        self.assertEqual(sync_wrf.apply_item_changes(db), [])
        self.assertEqual(storm["cost"], 2900)

    def test_a_change_that_is_not_clear_is_left_for_a_person(self):
        for change in ("Price: 2700 → 2900", "Damage: 125 + 10% Ability Power → 150 + 10% Ability Power", "Cooldown: 30s → 25s", "Now also slows"):
            db = self.db()
            db["patchNotesFull"]["items"] = [{"name": "Stormsurge", "changes": [change]}]
            with self.subTest(change):
                self.assertEqual(sync_wrf.apply_item_changes(db), [f"Stormsurge: {change}"])
                self.assertEqual(db["items"], self.db()["items"])

    def test_tiers_are_read_and_new_names_reported(self):
        def page(names):
            holders = "".join(f'<div class="ico-holder"><img src="x.png"><span>{n}</span></div>' for n in names)
            return f'<div class="wf-tier-list__tiers__block"><div class="tier a">{holders}</div><div class="notes-block"><span>A Tier</span></div></div>'

        names = [f"Item {i}" for i in range(60)]
        db = {"items": [{"name": n, "tier": "C"} for n in names], "blacklist": {"items": ["Old Item"]}}
        self.assertEqual(sync_wrf.apply_item_tiers(page([*names, "Old Item", "New Item"]), db), (60, ["New Item"]))
        self.assertEqual({i["tier"] for i in db["items"]}, {"A"})
        self.assertEqual(sync_wrf.apply_item_tiers(page(names[:10]), db), (0, []))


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


class Abilities(unittest.TestCase):
    def test_texts_are_read_and_only_a_change_in_control_is_reported(self):
        def page(damage, seconds):
            return ('<div class="statsBlock abilities"><div class="statsBlock__block">'
                    '<div class="name"><span>3</span> Charm</div><div class="lower">'
                    f'<p>Deals {damage} magic damage.</p><p>Charms for {seconds} seconds.</p></div></div></div>')

        texts = wrf_guides.ability_texts(page(80, 2))
        self.assertEqual(texts, [["3", "Charm", "Deals 80 magic damage. Charms for 2 seconds."]])
        self.assertEqual(wrf_guides.changed_controls(texts, wrf_guides.ability_texts(page(95, 2))), [])
        self.assertEqual(wrf_guides.changed_controls(texts, wrf_guides.ability_texts(page(80, 1.5))), ["Charm"])


if __name__ == "__main__":
    unittest.main()
