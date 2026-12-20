import os
from threading import BoundedSemaphore
from time import monotonic
from typing import Literal

from fastapi import FastAPI
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from coordination import router as coordination_router
from market import router as market_router
from shares import router as shares_router
from wish_language import router as wishes_router
from commands import Command, Reply, execute
from geometry import validate
from interpret import Clarification, Description, Interpretation, clarify, extract_with_warnings
from models import Apartment, Check, Generated, Report, Selection, Solution
from planning import generate_apartment, solve_apartment
from streaming import stream

app = FastAPI(
    title="CU Hack",
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    swagger_ui_oauth2_redirect_url="/api/docs/oauth2-redirect",
    redoc_url=None,
)
app.include_router(coordination_router)
app.include_router(market_router)
app.include_router(shares_router)
app.include_router(wishes_router)


class Health(BaseModel):
    status: Literal["ok"]
    release: str


@app.get("/api/health")
async def health() -> Health:
    """Версия запущенного API. Полная версия сайта доступна на /version.txt."""
    return Health(status="ok", release=os.getenv("RELEASE", "local"))


# Keep queued CPU work outside the per-layout search budget.
search_slots = BoundedSemaphore(2)


@app.post('/api/solve')
def solve(apartment: Apartment) -> Solution:
    """Расставить мебель в одной квартире с ремонтом и без него."""
    with search_slots:
        return Solution(**solve_apartment(apartment))


@app.post('/api/generate')
def generate(selection: Selection) -> Generated:
    """Построить пример квартиры по списку мебели и рассчитать оба варианта."""
    apartment = generate_apartment(selection)
    return Generated(apartment=apartment, **solve_apartment(apartment, flexible=True))


@app.post('/api/validate')
def check(request: Check, flexible: bool = False) -> Report:
    """Проверить план после ручного редактирования."""
    return Report(**validate(request.apartment.model_dump(), request.variant, request.plan.model_dump(), flexible=flexible))


@app.post('/api/edit')
def edit(source: Command) -> Reply:
    return execute(source)


@app.post('/api/command')
def command(source: Command) -> Reply:
    return execute(source, studio=True)


@app.post('/api/clarify')
def clarify_plan(source: Description) -> Clarification:
    """Один раз уточнить недостающие данные перед построением плана."""
    return clarify(source)


@app.post('/api/interpret', responses={status: {'description': description} for status, description in
          [(429, 'Лимит запросов'), (502, 'Ошибка модели'), (503, 'Нет ключа'), (504, 'Таймаут')]})
def interpret(source: Description) -> Interpretation:
    """Создать черновик по описанию или фото и расставить мебель."""
    return interpret_and_solve(source)


def interpret_and_solve(source, emit=None):
    deadline = monotonic() + 55
    result = extract_with_warnings(source)
    apartment = result.apartment
    if source.image:
        result.warnings.append('Масштаб приблизительный. Пропущенные размеры оценены по пропорциям изображения.')
    solution = solve_apartment(apartment, emit, photo=result.placements if source.image else None,
                               warnings=result.warnings, flexible=True, room_boxes=result.room_boxes, deadline=deadline)
    return Interpretation(apartment=apartment, **solution, warnings=[
        *result.warnings,
        'Это черновик. Проверьте габариты, расположение проёмов и несущие стены по обмерам.'
    ])


EVENTS = {200: {'description': 'Построчный поток событий построения',
                'content': {'application/x-ndjson': {'schema': {'type': 'string'}}}}}


@app.post('/api/solve/stream', response_class=StreamingResponse, responses=EVENTS)
def solve_stream(apartment: Apartment, flexible: bool = False):
    def calculate(emit):
        warnings = []
        with search_slots:
            data = Solution(**solve_apartment(apartment, emit, flexible=flexible, warnings=warnings)).model_dump()
        if warnings:
            data.update(apartment=apartment.model_dump(), warnings=warnings)
        return data
    return stream(calculate)


@app.post('/api/generate/stream', response_class=StreamingResponse, responses=EVENTS)
def generate_stream(selection: Selection):
    apartment = generate_apartment(selection)
    return stream(lambda emit: Generated(apartment=apartment, **solve_apartment(apartment, emit, flexible=True)).model_dump())


@app.post('/api/interpret/stream', response_class=StreamingResponse, responses=EVENTS)
def interpret_stream(source: Description):
    def calculate(emit):
        def progress(event):
            if event['type'] != 'variant' or event['variant'] != 'remodel':
                emit(event)
        data = interpret_and_solve(source, progress).model_dump()
        emit(dict(type='variant', variant='remodel', plan=data['result']['remodel'],
                  report=data['reports']['remodel'], warnings=data['warnings']))
        return data
    return stream(calculate)
