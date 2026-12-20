import json
import unittest
from copy import deepcopy
from pathlib import Path

from geometry import validate


DATA = Path(__file__).resolve().parents[1] / "docs" / "Metrazh_Start_Data"


def apartment():
    return {
        "id": "test", "name": "Тест",
        "outline": [[0, 0], [400, 0], [400, 300], [0, 300]],
        "entry": [0, 0, 60, 0], "windows": [[200, 300, 360, 300]],
        "walls": [], "furniture": [], "wishes": [],
    }


def wall(id, line, door, load_bearing=False):
    return dict(id=id, line=line, door=door, load_bearing=load_bearing)


def furniture(id, w=60, h=60, required=True):
    return dict(id=id, name=id, size=[w, h], required=required)


def item(id, x, y, angle=0):
    return dict(id=id, x=x, y=y, angle=angle)


def added(line, door):
    return dict(line=line, door=door)


class GeometryTest(unittest.TestCase):
    def assert_code(self, expected, report):
        self.assertFalse(report["valid"], report)
        self.assertIn(expected, [v["code"] for v in report["violations"]], report)

    @unittest.skipUnless((DATA / 'demo.json').is_file(), 'Deployment contains only backend/')
    def test_demo_base_and_remodel(self):
        apt = json.loads((DATA / "demo.json").read_text(encoding="utf-8"))["apartments"][0]
        result = json.loads((DATA / "demo_results.json").read_text(encoding="utf-8"))["results"][0]
        original = deepcopy((apt, result))
        for variant in ("base", "remodel"):
            report = validate(apt, variant, result[variant])
            self.assertEqual(set(report), {"valid", "violations", "wishes"})
            self.assertTrue(report["valid"], report)
            self.assertEqual(report["violations"], [])
            self.assertEqual([w["met"] for w in report["wishes"]], [True, variant == "remodel"])
            self.assertTrue(all(set(w) == {"id", "met", "message"} for w in report["wishes"]))
        self.assertEqual((apt, result), original)

    def test_partial_omits_only_missing_required(self):
        apt = apartment()
        apt["furniture"] = [furniture("D")]
        apt["wishes"] = [dict(id="p", type="near_window", items=["D"])]
        self.assert_code("missing_required", validate(apt, "base", {"items": []}))
        report = validate(apt, "base", {"items": []}, partial=True)
        self.assertTrue(report["valid"], report)
        self.assertFalse(report["wishes"][0]["met"])
        self.assert_code("door_blocked", validate(apt, "base", {"items": [item("D", 0, 0)]}, partial=True))

    def test_wish_for_absent_furniture_does_not_invalidate_plan(self):
        apt = apartment()
        apt["wishes"] = [dict(id="p", type="near_window", items=["D"])]
        report = validate(apt, "base", {"items": []})
        self.assertTrue(report["valid"], report)
        self.assertFalse(report["wishes"][0]["met"])

    def test_touching_items_allowed_overlap_highlights_both(self):
        apt = apartment()
        apt["furniture"] = [furniture("A"), furniture("B", 40, 100)]
        items = [item("A", 100, 100), item("B", 160, 100, 270)]
        self.assertTrue(validate(apt, "base", {"items": items})["valid"])
        items[1]["x"] -= 10
        report = validate(apt, "base", {"items": items})
        self.assert_code("overlap", report)
        violation = next(v for v in report["violations"] if v["code"] == "overlap")
        self.assertEqual(set(violation), {"code", "items", "message"})
        self.assertEqual(set(violation["items"]), {"A", "B"})

    def test_outside_notch_even_if_all_corners_inside(self):
        apt = apartment()
        apt["outline"] = [[0, 0], [400, 0], [400, 300], [240, 300],
                          [240, 180], [180, 180], [180, 300], [0, 300]]
        apt["windows"] = []
        apt["furniture"] = [furniture("D", 200, 60)]
        self.assert_code("outside", validate(apt, "base", {"items": [item("D", 100, 160)]}))

    def test_closed_walls_for_rooms_and_open_walls_for_bfs(self):
        apt = apartment()
        apt["windows"] = [[210, 300, 360, 300]]
        apt["walls"] = [wall("w", [200, 0, 200, 300], [200, 100, 200, 160])]
        apt["furniture"] = [furniture("L"), furniture("R")]
        apt["wishes"] = [dict(id="a", type="separate", items=["L", "R"]),
                         dict(id="b", type="same_room", items=["L", "R"])]
        items = [item("L", 140, 180), item("R", 220, 180)]
        report = validate(apt, "base", {"items": items})
        self.assertTrue(report["valid"], report)
        self.assertEqual([w["met"] for w in report["wishes"]], [True, False])
        items[0] = item("L", 170, 180)
        self.assert_code("wall_crossing", validate(apt, "base", {"items": items}))
        items[0] = item("L", 140, 100)
        self.assert_code("door_blocked", validate(apt, "base", {"items": items}))
        apt["walls"][0]["door"][3] -= 10
        self.assert_code("door_unreachable", validate(apt, "base", {"items": []}, partial=True))

    def test_door_requires_straight_reachable_landings(self):
        apt = apartment()
        apt["walls"] = [wall("w", [190, 0, 190, 300], [190, 100, 190, 180])]
        apt["furniture"] = [furniture("D", 60, 150)]
        # Door strip is empty, but a square cannot enter it from the left.
        plan = {"items": [item("D", 120, 70)]}
        self.assert_code("door_unreachable", validate(apt, "base", plan))

    def test_passage_is_exactly_sixty_and_starts_flush(self):
        apt = apartment()
        apt["furniture"] = [furniture("D", 50, 50)]
        self.assert_code("item_unreachable", validate(apt, "base", {"items": [item("D", 100, 100)]}))
        apt["entry"] = [0, 0, 50, 0]
        self.assert_code("entry_unreachable", validate(apt, "base", {"items": []}, partial=True))

    def test_free_positions_beyond_narrow_corridor_are_not_reachable(self):
        apt = apartment()
        apt["outline"] = [[0, 0], [140, 0], [140, 90], [240, 90], [240, 0], [400, 0],
                          [400, 240], [240, 240], [240, 150], [140, 150], [140, 240], [0, 240]]
        apt["windows"] = []
        apt["furniture"] = [furniture("D")]
        plan = {"items": [item("D", 310, 170)]}
        self.assertTrue(validate(apt, "base", plan)["valid"])
        apt["outline"][8][1] = apt["outline"][9][1] = 140
        self.assert_code("item_unreachable", validate(apt, "base", plan))

    def test_door_cross_and_touch_endpoints_are_distinct(self):
        apt = apartment()
        apt["walls"] = [wall("w", [190, 0, 190, 300], [190, 100, 190, 180])]
        segment = [0, 180, 190, 180]
        addition = added(segment, [30, 180, 110, 180])
        plan = dict(items=[], remove=[], add=[addition])
        self.assert_code("wall_opening", validate(apt, "remodel", plan))
        segment[1] = segment[3] = 190
        addition["door"][1] = addition["door"][3] = 190
        self.assertTrue(validate(apt, "remodel", plan)["valid"])
        segment[2] = 400
        self.assert_code("wall_intersection", validate(apt, "remodel", plan))

    def test_removal_cannot_leave_free_end(self):
        apt = apartment()
        apt["walls"] = [wall("support", [190, 0, 190, 300], [190, 100, 190, 180]),
                        wall("branch", [0, 190, 190, 190], [30, 190, 110, 190])]
        self.assertTrue(validate(apt, "base", {"items": []})["valid"])
        report = validate(apt, "remodel", dict(items=[], remove=["support"], add=[]))
        self.assert_code("wall_rooms", report)
        apt["walls"][0]["load_bearing"] = True
        self.assert_code("load_bearing", validate(apt, "remodel", dict(items=[], remove=["support"], add=[])))

    def test_remodel_must_change_geometry_and_obey_door_size(self):
        apt = apartment()
        apt["walls"] = [wall("w", [190, 0, 190, 300], [190, 100, 190, 180])]
        plan = dict(items=[], remove=["w"], add=[added([190, 0, 190, 300], [190, 100, 190, 180])])
        self.assert_code("remodel_unchanged", validate(apt, "remodel", plan))
        plan["add"][0]["door"] = [190, 90, 190, 160]
        self.assert_code("door_geometry", validate(apt, "remodel", plan))
        plan["add"][0]["door"][3] = 170
        self.assertTrue(validate(apt, "remodel", plan)["valid"])

    def test_near_window_needs_entire_overlap_clear(self):
        apt = apartment()
        apt["furniture"] = [furniture("D", 90), furniture("O", 130, 40, False)]
        apt["wishes"] = [dict(id="p", type="near_window", items=["D"])]
        items = [item("D", 170, 190)]  # overlap 60, distance 50
        self.assertTrue(validate(apt, "base", {"items": items})["wishes"][0]["met"])
        for x, y in ((160, 190), (170, 180)):
            report = validate(apt, "base", {"items": [item("D", x, y)]})
            self.assertTrue(report["valid"], report)
            self.assertFalse(report["wishes"][0]["met"])
        # Only 10 of the 70 cm overlap is blocked; do not cherry-pick 60 clear cm.
        items = [item("D", 180, 190), item("O", 80, 260)]
        report = validate(apt, "base", {"items": items})
        self.assertTrue(report["valid"], report)
        self.assertFalse(report["wishes"][0]["met"])

    def test_window_separated_by_wall(self):
        apt = apartment()
        apt["furniture"] = [furniture("D", 90)]
        apt["wishes"] = [dict(id="p", type="near_window", items=["D"])]
        apt["walls"] = [wall("w", [330, 0, 330, 300], [330, 80, 330, 170])]
        # The notch brings the window to 50 cm, leaving a landing below it.
        apt["outline"] = [[0, 0], [400, 0], [400, 180], [380, 180],
                          [380, 300], [0, 300]]
        apt["windows"] = [[380, 190, 380, 280]]
        report = validate(apt, "base", {"items": [item("D", 240, 190)]})
        self.assertTrue(report["valid"], report)
        self.assertFalse(report["wishes"][0]["met"])

    def test_invalid_plan_values_do_not_raise(self):
        apt = apartment()
        apt["furniture"] = [furniture("A")]
        for plan in ({"items": None}, {"items": [item("A", True, 10)]},
                     {"items": [item("A", 100, 20, 90.0)]}, {"items": [item([], 80, 40)]},
                     {"items": [], "reason": "not a plan"}):
            with self.subTest(plan=plan):
                self.assertFalse(validate(apt, "base", plan)["valid"])

    @unittest.skipUnless((DATA / 'batch.json').is_file(), 'Deployment contains only backend/')
    def test_original_batch_has_passable_empty_apartments(self):
        batch = json.loads((DATA / "batch.json").read_text(encoding="utf-8"))
        for apt in batch["apartments"]:
            with self.subTest(apartment=apt["id"]):
                report = validate(apt, "base", {"items": []}, partial=True)
                self.assertTrue(report["valid"], report)


if __name__ == "__main__":
    unittest.main()
