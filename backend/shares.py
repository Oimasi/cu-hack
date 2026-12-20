import os
import re
import secrets
import sqlite3
import time
from collections import deque
from contextlib import closing, contextmanager
from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from fastapi.routing import APIRoute
from pydantic import Field

from geometry import validate_edit as validate
from models import Apartment, Missing, Model, Result, Text

MAX_BYTES = 128 * 1024
PER_MINUTE = 20
attempts = deque()
Color = Annotated[str, Field(pattern=r'^#[a-fA-F0-9]{6}$')]


class Appearance(Model):
    hex: Color


class Plan(Model):
    a: Apartment
    result: Result

    def valid(self):
        if self.result.id != self.a.id:
            return False
        apartment = self.a.model_dump()
        found = False
        for variant in ('base', 'remodel'):
            plan = getattr(self.result, variant)
            if not isinstance(plan, Missing):
                if not validate(apartment, variant, plan.model_dump())['valid']:
                    return False
                found = True
        return found


class ShareData(Model):
    version: Literal[1]
    original: Plan
    work: Plan
    appearances: dict[Text, Appearance] = Field(max_length=28)
    wallColor: Color | None = None


class Snapshot(Model):
    title: str = Field(max_length=100)
    comment: str = Field(max_length=500)
    data: ShareData


class Link(Model):
    token: str


class ShareRoute(APIRoute):
    def get_route_handler(self):
        handle = super().get_route_handler()

        async def limited(request: Request):
            if request.method == 'POST':
                now = time.monotonic()
                host = request.client.host if request.client else ''
                while attempts and attempts[0][0] <= now - 60:
                    attempts.popleft()
                if len(attempts) >= 120 or sum(ip == host for _, ip in attempts) >= PER_MINUTE:
                    raise HTTPException(429, 'Слишком много запросов', headers={'Retry-After': '60'})
                attempts.append((now, host))
                length = request.headers.get('content-length')
                if length and (not length.isdecimal() or len(length) > 10 or int(length) > MAX_BYTES):
                    raise HTTPException(413, 'Слишком большой снимок')
                receive = request.receive
                size = 0

                async def bounded_receive():
                    nonlocal size
                    message = await receive()
                    size += len(message.get('body', b''))
                    if size > MAX_BYTES:
                        raise HTTPException(413, 'Слишком большой снимок')
                    return message

                request = Request(request.scope, bounded_receive)
            try:
                response = await handle(request)
            except RequestValidationError:
                response = JSONResponse({'detail': 'Некорректный снимок'}, 422)
            except sqlite3.Error:
                response = JSONResponse({'detail': 'Хранилище недоступно'}, 503)
            response.headers['Cache-Control'] = 'no-store'
            return response

        return limited


router = APIRouter(prefix='/api/shares', route_class=ShareRoute)


@contextmanager
def database():
    state = os.getenv('STATE_DIRECTORY') or '/var/lib/cu-api'
    board = Path(os.getenv('AGENT_BOARD_DB') or Path(state) / 'agents.sqlite3')
    with closing(sqlite3.connect(board.with_name('shares.sqlite3'), timeout=3)) as db, db:
        db.execute('CREATE TABLE IF NOT EXISTS shares (token TEXT PRIMARY KEY, payload TEXT NOT NULL)')
        yield db


@router.post('', status_code=201)
def create_share(snapshot: Snapshot) -> Link:
    data = snapshot.data
    plans = (data.original, data.work)
    ids = {item.id for plan in plans for item in plan.a.furniture}
    if not data.appearances.keys() <= ids or not all(plan.valid() for plan in plans):
        raise HTTPException(422, 'Проверьте планировку и выбранные предметы')
    token = secrets.token_urlsafe(16)
    payload = snapshot.model_dump_json(exclude_unset=True)
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        if db.execute('SELECT count(*) FROM shares').fetchone()[0] >= 5000:
            raise HTTPException(503, 'Хранилище заполнено')
        db.execute('INSERT INTO shares VALUES (?, ?)', (token, payload))
    return Link(token=token)


@router.get('/{token}', response_model=Snapshot)
def read_share(token: str) -> Response:
    if not re.fullmatch(r'[A-Za-z0-9_-]{22}', token):
        raise HTTPException(404, 'Снимок не найден')
    with database() as db:
        row = db.execute('SELECT payload FROM shares WHERE token = ?', (token,)).fetchone()
    if not row:
        raise HTTPException(404, 'Снимок не найден')
    return Response(row[0], media_type='application/json')
