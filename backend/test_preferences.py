import pytest

from geometry import validate
from models import Apartment


def apartment(items):
    return {
        "id": "test",
        "name": "Две комнаты",
        "outline": [[0, 0], [800, 0], [800, 400], [0, 400]],
        "entry": [130, 0, 230, 0],
        "windows": [[0, 120, 0, 230]],
        "walls": [{"id": "wall", "line": [400, 0, 400, 400],
                   "door": [400, 150, 400, 250], "load_bearing": False}],
        "furniture": [
            {"id": "desk", "name": "Компьютерный стол", "size": [120, 60], "required": True},
            {"id": "a", "name": "Первая картина", "size": [80, 10], "required": False},
            {"id": "b", "name": "Вторая картина", "size": [80, 10], "required": False},
            {"id": "cabinet", "name": "Шкаф", "size": [90, 60], "required": False},
        ],
        "wishes": [{"id": "gallery", "type": "exclusive_room", "items": items}],
    }


def placed(id, x, y):
    return {"id": id, "x": x, "y": y, "angle": 0}


@pytest.mark.parametrize("targets,others,met,message", [
    (["a", "b"], [placed("b", 640, 390)], True, "только указанные предметы"),
    (["a", "b"], [placed("b", 640, 390), placed("cabinet", 540, 0)], False, "Шкаф"),
    (["a", "b"], [placed("b", 260, 390)], False, "разных комнатах"),
    (["a", "b"], [], False, "Не все предметы"),
    (["a"], [], True, "только указанные предметы"),
])
def test_exclusive_room_report(targets, others, met, message):
    report = validate(apartment(targets), "base", {
        "items": [placed("desk", 0, 140), placed("a", 460, 390), *others],
    })

    assert report["valid"], report["violations"]
    assert report["violations"] == []
    result, = report["wishes"]
    assert result["id"] == "gallery"
    assert result["met"] is met
    assert message in result["message"]
    assert "Компьютерный стол" not in result["message"]


@pytest.mark.parametrize("count", [1, 14])
def test_exclusive_room_accepts_item_limits(count):
    items = [str(i) for i in range(count)]
    data = apartment(items)
    data["furniture"] = [{"id": id, "name": id, "size": [80, 10], "required": False} for id in items]

    assert Apartment(**data).wishes[0].items == items


@pytest.mark.parametrize("items", [[], ["a", "a"], ["a", "unknown"], [str(i) for i in range(15)]])
def test_exclusive_room_rejects_invalid_items(items):
    data = apartment(items)
    with pytest.raises(ValueError):
        Apartment(**data)

    report = validate(data, "base", {"items": [placed("desk", 0, 140)]})
    assert not report["valid"]
    assert [violation["code"] for violation in report["violations"]] == ["structure"]


def test_standard_wishes_still_work():
    data = apartment(["a", "b"])
    data["wishes"] = [
        {"id": "desk-window", "type": "near_window", "items": ["desk"]},
        {"id": "gallery", "type": "same_room", "items": ["a", "b"]},
        {"id": "desk-gallery", "type": "separate", "items": ["desk", "a"]},
    ]
    assert len(Apartment(**data).wishes) == 3

    report = validate(data, "base", {
        "items": [placed("desk", 0, 140), placed("a", 460, 390), placed("b", 640, 390)],
    })
    assert report == {"valid": True, "violations": [], "wishes": [
        {"id": "desk-window", "met": True, "message": "Предмет у окна"},
        {"id": "gallery", "met": True, "message": "Предметы находятся в одной комнате"},
        {"id": "desk-gallery", "met": True, "message": "Предметы находятся в разных комнатах"},
    ]}
