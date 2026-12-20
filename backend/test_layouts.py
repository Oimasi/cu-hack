import json
import unittest
from itertools import islice
from pathlib import Path

import layouts


BATCH = Path(__file__).resolve().parents[1] / "docs/Metrazh_Start_Data/batch.json"


def rectangle(walls=(), *, width=600, height=400):
    return {
        "outline": [[0, 0], [width, 0], [width, height], [0, height]],
        "entry": [20, 0, 110, 0],
        "windows": [[40, height, 180, height]],
        "walls": list(walls),
        "furniture": [],
        "wishes": [],
    }


class TestProposals(unittest.TestCase):
    def test_move_partition_and_door_without_returning_noop(self):
        wall = {"id": "w1", "line": [300, 0, 300, 400],
                "door": [300, 100, 300, 190], "load_bearing": False}
        options = list(layouts.proposals(rectangle([wall])))
        edits = [p["add"][0] for p in options if p["remove"] == ["w1"] and p["add"]]
        self.assertTrue(any(new["line"] == wall["line"] and new["door"] != wall["door"]
                            for new in edits))
        self.assertTrue(any(new["line"] != wall["line"] for new in edits))
        self.assertNotIn({"line": wall["line"], "door": wall["door"]}, edits)

    def test_move_narrow_original_door_with_legal_new_width(self):
        wall = {"id": "w1", "line": [300, 0, 300, 400],
                "door": [300, 100, 300, 160], "load_bearing": False}
        moved = [new["door"] for p in layouts.proposals(rectangle([wall]))
                 if p["remove"] == ["w1"] for new in p["add"] if new["line"] == wall["line"]]
        self.assertTrue(moved)
        self.assertTrue(all(80 <= door[3] - door[1] <= 120 for door in moved))

    def test_do_not_remove_support_of_t_junction_or_touch_existing_opening(self):
        anchor = {"id": "vertical", "line": [300, 0, 300, 400],
                  "door": [300, 60, 300, 150], "load_bearing": False}
        branch = {"id": "horizontal", "line": [300, 200, 600, 200],
                  "door": [400, 200, 490, 200], "load_bearing": True}
        options = list(layouts.proposals(rectangle([anchor, branch])))
        self.assertTrue(options)
        for option in options:
            self.assertNotIn("horizontal", option["remove"])
            if "vertical" in option["remove"]:
                self.assertTrue(option["add"])
                new = option["add"][0]
                line, door = new["line"], new["door"]
                self.assertTrue(line[0] <= 300 <= line[2] and line[1] <= 200 <= line[3])
                self.assertFalse(door[0] <= 300 <= door[2] and door[1] <= 200 <= door[3])

    def test_no_candidates_if_no_sixty_centimeter_door_landings(self):
        apartment = rectangle(width=110, height=110)
        apartment["windows"] = []
        self.assertEqual(list(layouts.proposals(apartment)), [])

    @unittest.skipUnless(BATCH.is_file(), 'Deployment contains only backend/')
    def test_open_batch_priorities_and_json_contract(self):
        apartments = json.loads(BATCH.read_text(encoding="utf-8"))["apartments"]
        for apartment in apartments:
            with self.subTest(apartment=apartment["id"]):
                options = list(islice(layouts.proposals(apartment), 10))
                self.assertTrue(options)
                self.assertEqual(options, list(islice(layouts.proposals(apartment), 10)))
                self.assertEqual(options, json.loads(json.dumps(options)))
                self.assertEqual(len(options), len({json.dumps(p) for p in options}))
                nonbearing = {w["id"] for w in apartment["walls"] if not w["load_bearing"]}
                for option in options:
                    self.assertEqual(set(option), {"remove", "add"})
                    self.assertTrue(option["remove"] or option["add"])
                    self.assertLessEqual(len(option["add"]), 3)
                    self.assertLessEqual(set(option["remove"]), nonbearing)
                    openings = [apartment["entry"], *apartment["windows"],
                                *(w["door"] for w in apartment["walls"] if w["id"] not in option["remove"])]
                    for wall in option["add"]:
                        line, door = wall["line"], wall["door"]
                        axis = int(line[0] == line[2])
                        self.assertEqual(line[1 - axis], line[3 - axis])
                        self.assertEqual(door[1 - axis], door[3 - axis])
                        self.assertEqual(line[1 - axis], door[1 - axis])
                        self.assertTrue(all(c % 10 == 0 for c in line + door))
                        self.assertGreaterEqual(door[axis] - line[axis], 10)
                        self.assertGreaterEqual(line[axis + 2] - door[axis + 2], 10)
                        self.assertIn(door[axis + 2] - door[axis], range(80, 121))
                        for x, y, u, v in openings:
                            self.assertTrue(line[2] < x or u < line[0] or line[3] < y or v < line[1])

                first = options[0]
                if apartment["id"] in {"A01", "A03", "A06"}:
                    self.assertEqual(first["remove"], [])
                    self.assertTrue(first["add"])
                if apartment["id"] == "A01":
                    self.assertTrue(any(a["line"][0] == a["line"][2] in range(190, 401)
                                        for p in options[:5] for a in p["add"]))
                if apartment["id"] == "A02":
                    self.assertTrue(any(p["remove"] == ["w1"] and a["line"][1] == a["line"][3]
                                        for p in options[:5] for a in p["add"]))
                if apartment["id"] == "A04":
                    self.assertEqual(first, {"remove": ["w1"], "add": []})


if __name__ == "__main__":
    unittest.main()
