from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator


class Model(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)


Text = Annotated[str, Field(min_length=1, max_length=500)]
Coord = Annotated[int, Field(ge=0, le=2000, multiple_of=10)]
Point = Annotated[list[Coord], Field(min_length=2, max_length=2)]
Size = Annotated[list[Annotated[int, Field(gt=0, le=10000, multiple_of=10)]],
                 Field(min_length=2, max_length=2)]
Line = Annotated[list[Coord], Field(min_length=4, max_length=4)]


def segment(line):
    x, y, u, v = line
    return (x == u and y < v) or (y == v and x < u)


class Partition(Model):
    line: Line
    door: Line

    @model_validator(mode='after')
    def opening(self) -> Self:
        x, y, u, v = self.line
        a, b, c, d = self.door
        if not (segment(self.line) and segment(self.door) and x <= a <= c <= u and y <= b <= d <= v):
            raise ValueError('Проём должен лежать на стене')
        return self


class Wall(Partition):
    id: Text
    load_bearing: bool


class Furniture(Model):
    id: Text
    name: Text
    size: Size
    required: bool


class Choice(Model):
    name: Text
    size: Size
    count: int = Field(default=1, ge=1, le=14)
    required: bool = True


class Selection(Model):
    furniture: list[Choice] = Field(min_length=1, max_length=14)

    @model_validator(mode='after')
    def limit(self) -> Self:
        if sum(item.count for item in self.furniture) > 14:
            raise ValueError('Выберите не более 14 предметов')
        return self


class Wish(Model):
    id: Text
    type: Literal['near_window', 'same_room', 'separate', 'exclusive_room']
    items: list[Text] = Field(min_length=1, max_length=14)

    @model_validator(mode='after')
    def item_count(self) -> Self:
        count = len(self.items)
        if len(set(self.items)) != count or (
            self.type != 'exclusive_room' and count != (1 if self.type == 'near_window' else 2)
        ):
            raise ValueError('Проверьте предметы в пожелании')
        return self


class Apartment(Model):
    id: Text
    name: Text
    outline: list[Point] = Field(min_length=4, max_length=10200)
    entry: Line
    windows: list[Line] = Field(max_length=10200)
    walls: list[Wall] = Field(max_length=12)
    furniture: list[Furniture] = Field(max_length=14)
    wishes: list[Wish] = Field(max_length=8)

    @model_validator(mode='after')
    def references_and_contour(self) -> Self:
        for group in (self.furniture, self.walls, self.wishes):
            if len({item.id for item in group}) != len(group):
                raise ValueError('Повторяющийся id')
        ids = {item.id for item in self.furniture}
        for wish in self.wishes:
            if not set(wish.items) <= ids:
                raise ValueError('Проверьте предметы в пожелании')
        boundary = set()
        edges = set()
        area = 0
        for (x, y), (u, v) in zip(self.outline, self.outline[1:] + self.outline[:1]):
            if (x == u) == (y == v):
                raise ValueError('Стороны контура должны идти по сетке')
            area += x * v - y * u
            steps = (abs(u - x) + abs(v - y)) // 10
            for i in range(steps):
                point = x + (u - x) * i // steps, y + (v - y) * i // steps
                if point in boundary:
                    raise ValueError('Самопересечение контура')
                boundary.add(point)
                edges.add((point[0] + min(0, (u-x)//steps), point[1] + min(0, (v-y)//steps), x == u))
        if area <= 0:
            raise ValueError('Обход контура против часовой стрелки')
        for line in [self.entry, *self.windows]:
            if not segment(line):
                raise ValueError('Окна и вход задаются отрезками вправо или вверх')
            x, y, u, v = line
            if any((x + i * (x != u), y + i * (y != v), x == u) not in edges
                   for i in range(0, u - x + v - y, 10)):
                raise ValueError('Вход и окна должны лежать на контуре')
        return self


class Item(Model):
    id: Text
    x: Annotated[int, Field(ge=-10000, le=10000, multiple_of=10)]
    y: Annotated[int, Field(ge=-10000, le=10000, multiple_of=10)]
    angle: Literal[0, 90, 180, 270]


class BasePlan(Model):
    items: list[Item] = Field(max_length=14)


class RemodelPlan(BasePlan):
    remove: list[Text] = Field(max_length=3)
    add: list[Partition] = Field(max_length=3)


class Check(Model):
    apartment: Apartment
    variant: Literal['base', 'remodel']
    plan: BasePlan | RemodelPlan

    @model_validator(mode='after')
    def plan_kind(self) -> Self:
        if (self.variant == 'remodel') != isinstance(self.plan, RemodelPlan):
            raise ValueError('Для remodel нужны remove и add, для base только items')
        return self


class Violation(Model):
    code: str
    items: list[str]
    message: str


class WishResult(Model):
    id: str
    met: bool
    message: str


class Report(Model):
    valid: bool
    violations: list[Violation]
    wishes: list[WishResult]


class Missing(Model):
    reason: Text


class Result(Model):
    id: Text
    base: BasePlan | Missing
    remodel: RemodelPlan | Missing


class Reports(Model):
    base: Report | None
    remodel: Report | None


class Solution(Model):
    result: Result
    reports: Reports


class Generated(Solution):
    apartment: Apartment
