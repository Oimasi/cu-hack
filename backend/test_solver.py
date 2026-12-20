import unittest
from time import monotonic

import solver


def apartment(*furniture):
    return {
        "outline": [[0, 0], [400, 0], [400, 300], [0, 300]],
        "entry": [140, 0, 230, 0],
        "windows": [[60, 300, 240, 300]],
        "walls": [],
        "furniture": [
            {"id": key, "name": key, "size": size, "required": required}
            for key, size, required in furniture
        ],
        "wishes": [],
    }


class SolverTests(unittest.TestCase):
    def test_prefers_window_and_fits_narrow_item_by_long_side(self):
        data = apartment(("desk", [120, 60], True), ("shelf", [40, 90], False),
                         ("tiny", [50, 50], False))
        data["wishes"] = [{"id": "light", "type": "near_window", "items": ["desk"]}]
        calls = []

        def verify(original, variant, plan, partial=False):
            self.assertIs(original, data)
            self.assertEqual(variant, "base")
            self.assertFalse(partial)
            calls.append(plan)
            items = {item["id"]: item for item in plan["items"]}
            self.assertNotIn("tiny", items)
            desk = items["desk"]
            width, depth = (60, 120) if desk["angle"] else (120, 60)
            met = desk["y"] + depth == 300 and min(desk["x"] + width, 240) - max(desk["x"], 60) >= 60
            return {"valid": True, "violations": [], "wishes": [{"id": "light", "met": met}]}

        result = solver.place(data, "base", {}, monotonic() + 0.5, verify)
        self.assertEqual({item["id"] for item in result["items"]}, {"desk", "shelf"})
        self.assertLessEqual(len(calls), 4)
        self.assertTrue(verify(data, "base", result)["wishes"][0]["met"])
        self.assertEqual(result, solver.place(data, "base", {}, monotonic() + 0.5, verify))

    def test_fixed_remodel_wall_uses_door_and_preserves_input(self):
        data = apartment(("a", [80, 80], True), ("b", [80, 80], True))
        data["entry"] = [40, 0, 130, 0]
        data["wishes"] = [{"id": "split", "type": "separate", "items": ["a", "b"]}]
        changes = {"remove": [], "add": [{"line": [200, 0, 200, 300], "door": [200, 100, 200, 190]}]}

        def verify(original, variant, plan, partial=False):
            self.assertIs(original, data)
            self.assertEqual(variant, "remodel")
            self.assertFalse(partial)
            rooms = set()
            for item in plan["items"]:
                x, y = item["x"], item["y"]
                self.assertTrue(x + 80 <= 200 or x >= 200)
                self.assertFalse(x < 210 and x + 80 > 190 and y < 190 and y + 80 > 100)
                rooms.add(x >= 200)
            return {"valid": True, "violations": [], "wishes": [{"id": "split", "met": len(rooms) == 2}]}

        result = solver.place(data, "remodel", changes, monotonic() + 0.5, verify)
        self.assertEqual(result["add"], changes["add"])
        self.assertEqual(result["remove"], [])
        self.assertEqual(data["walls"], [])
        self.assertTrue(verify(data, "remodel", result)["wishes"][0]["met"])

    def test_impossible_required_item_and_expired_deadline_do_not_validate(self):
        def verify(*args, **kwargs):
            self.fail("No candidate should reach the validator")

        data = apartment(("tiny", [50, 50], True))
        self.assertIn("tiny", solver.place(data, "base", {}, monotonic() + 0.5, verify)["reason"])
        self.assertIn("reason", solver.place(data, "base", {}, monotonic() - 1, verify))

    def test_validator_can_reject_first_candidate(self):
        data = apartment(("desk", [120, 60], True))
        seen = []

        def verify(original, variant, plan, partial=False):
            seen.append(plan)
            return {"valid": len(seen) > 1, "violations": [], "wishes": []}

        self.assertEqual(solver.place(data, "base", {}, monotonic() + 0.5, verify), seen[-1])
        self.assertGreaterEqual(len(seen), 2)
        self.assertNotEqual(seen[0], seen[1])

    def test_entry_on_inset_wall_with_less_than_60_cm_to_bounding_edge(self):
        data = apartment()
        data["outline"] = [[30, 0], [400, 0], [400, 300], [0, 300], [0, 160], [30, 160]]
        data["entry"] = [30, 30, 30, 130]
        floor = solver._Floor(data, {})
        self.assertEqual(floor.entry, floor.box(3, 3, 1, 5))

    def test_prefers_layout_that_meets_more_distinct_wishes(self):
        data = apartment(("A", [60, 60], True), ("B", [60, 60], True))
        data["windows"] = [[0, 300, 60, 300]]
        data["wishes"] = [{"id": str(i), "type": "near_window", "items": [key]}
                          for i, key in enumerate(("A", "B", "B"))]

        def verify(original, variant, plan, partial=False):
            at_window = next((i["id"] for i in plan["items"] if (i["x"], i["y"]) == (0, 240)), None)
            return {"valid": True, "violations": [], "wishes": [{"id": w["id"], "met": w["items"][0] == at_window}
                                                               for w in data["wishes"]]}

        result = solver.place(data, "base", {}, monotonic() + 0.5, verify)
        self.assertEqual(sum(w["met"] for w in verify(data, "base", result)["wishes"]), 2)

    def test_emits_partial_then_complete_preview_with_fixed_changes(self):
        data = apartment(("A", [60, 60], True), ("B", [60, 60], True))
        data["entry"] = [40, 0, 130, 0]
        changes = {"remove": [], "add": [{"line": [200, 0, 200, 300], "door": [200, 100, 200, 190]}]}
        events = []

        def verify(original, variant, plan, partial=False):
            self.assertEqual([len(event["plan"]["items"]) for event in events], [1, 2])
            return {"valid": True, "violations": [], "wishes": []}

        result = solver.place(data, "remodel", changes, monotonic() + 0.5, verify, emit=events.append)
        self.assertEqual(events[-1], {"type": "preview", "variant": "remodel", "plan": result})
        self.assertEqual(events[0]["plan"]["add"], changes["add"])

    def test_exclusive_room_keeps_members_together_and_outsiders_apart(self):
        data = apartment(("A", [60, 60], True), ("B", [60, 60], True), ("C", [60, 60], True))
        data["entry"] = [40, 0, 130, 0]
        data["walls"] = [{"id": "w", "line": [200, 0, 200, 300], "door": [200, 100, 200, 190]}]
        for members in (["C"], ["B", "C"]):
            with self.subTest(members=members):
                data["wishes"] = [{"id": "p", "type": "exclusive_room", "items": members}]
                scores = []

                def verify(original, variant, plan, partial=False):
                    inside, outside = set(), set()
                    for item in plan["items"]:
                        (inside if item["id"] in members else outside).add(item["x"] < 200)
                    met = len(inside) == 1 and not (inside & outside)
                    scores.append(met)
                    return {"valid": True, "violations": [], "wishes": [{"id": "p", "met": met}]}

                solver.place(data, "base", {}, monotonic() + 0.5, verify)
                self.assertTrue(scores[0])

    def test_names_item_that_does_not_fit_but_distinguishes_blocked_access(self):
        for size, fits in (([400, 310], False), ([290, 400], True)):
            with self.subTest(size=size):
                data = apartment(("L", size, True))
                data["furniture"][0]["name"] = "Большой диван"

                def verify(*args, **kwargs):
                    self.fail("No candidate should reach the validator")

                reason = solver.place(data, "base", {}, monotonic() + 0.5, verify)["reason"]
                if not fits:
                    self.assertIn("Большой диван", reason)
                    self.assertIn("400×310 см", reason)
                    self.assertIn("ни в одну комнату", reason)
                    self.assertIn("поворот", reason)
                else:
                    self.assertIn("60 см", reason)
