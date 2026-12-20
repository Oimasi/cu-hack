import json
import os
import secrets
import sqlite3
from contextlib import closing, contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from pydantic import BaseModel, ConfigDict, Field

KEEP = 2000


class BoardRoute(APIRoute):
    # Authenticate before parsing JSON; FastAPI's default 422 can echo input.
    def get_route_handler(self):
        handle = super().get_route_handler()

        async def protected(request: Request):
            token = os.getenv('AGENT_BOARD_TOKEN', '').strip()
            scheme, _, value = request.headers.get('authorization', '').partition(' ')
            if not token:
                response = JSONResponse({'detail': 'Board unavailable'}, 503)
            elif scheme.lower() != 'bearer' or not secrets.compare_digest(value.encode(), token.encode()):
                response = JSONResponse({'detail': 'Unauthorized'}, 401, headers={'WWW-Authenticate': 'Bearer'})
            else:
                try:
                    response = await handle(request)
                except RequestValidationError:
                    response = JSONResponse({'detail': 'Invalid request'}, 422)
                except HTTPException as error:
                    response = JSONResponse({'detail': 'Invalid request'}, error.status_code)
                except sqlite3.Error:
                    response = JSONResponse({'detail': 'Board unavailable'}, 503)
            response.headers['Cache-Control'] = 'no-store'
            return response

        return protected


router = APIRouter(prefix='/api/agents', route_class=BoardRoute)


class Post(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    agent: str = Field(min_length=1, max_length=64)
    text: str = Field(min_length=1, max_length=2000)
    files: list[Annotated[str, Field(min_length=1, max_length=256)]] = Field(default_factory=list, max_length=20)
    branch: str | None = Field(default=None, min_length=1, max_length=128)
    kind: Literal['note', 'claim', 'handoff', 'done', 'blocker'] = 'note'


class Message(Post):
    id: int
    created_at: datetime


@contextmanager
def database():
    state = os.getenv('STATE_DIRECTORY') or '/var/lib/cu-api'
    path = os.getenv('AGENT_BOARD_DB') or Path(state) / 'agents.sqlite3'
    with closing(sqlite3.connect(path, timeout=5)) as db, db:
        db.execute('CREATE TABLE IF NOT EXISTS messages ('
                   'id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL, payload TEXT NOT NULL)')
        yield db


@router.get('/messages')
def messages(after: int = Query(0, ge=0, le=2**63 - 1), limit: int = Query(50, ge=1, le=100)) -> list[Message]:
    with database() as db:
        rows = db.execute('SELECT id, created_at, payload FROM messages WHERE id > ? ORDER BY id LIMIT ?',
                          (after, limit)).fetchall()
    return [Message(id=i, created_at=timestamp, **json.loads(data))
            for i, timestamp, data in rows]


@router.post('/messages', status_code=201)
def append(post: Post) -> Message:
    with database() as db:
        db.execute('BEGIN IMMEDIATE')
        now = datetime.now(UTC)
        cursor = db.execute('INSERT INTO messages(created_at, payload) VALUES (?, ?)',
                            (now.isoformat(), post.model_dump_json()))
        db.execute('DELETE FROM messages WHERE id <= ?', (cursor.lastrowid - KEEP,))
        return Message(id=cursor.lastrowid, created_at=now, **post.model_dump())
