import asyncio
import json
from threading import Event

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from streaming import stream


def request_stream(work):
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    @app.get("/api/test-stream")
    async def endpoint():
        return stream(work)

    with TestClient(app) as client:
        return client.get("/api/test-stream")


def test_ndjson_order_and_headers():
    def work(emit):
        for i in range(100):
            emit({"type": "progress", "step": i})
        return {"message": "Готово"}

    response = request_stream(work)

    assert response.status_code == 200
    assert response.headers["content-type"] == "application/x-ndjson"
    assert response.headers["cache-control"] == "no-cache,no-transform"
    assert response.headers["x-accel-buffering"] == "no"
    assert "Готово".encode() in response.content
    assert response.content.endswith(b"\n")
    assert list(map(json.loads, response.content.splitlines())) == [
        {"type": "start"},
        *({"type": "progress", "step": i} for i in range(100)),
        {"type": "done", "data": {"message": "Готово"}},
    ]


@pytest.mark.parametrize("error", [HTTPException(422, {"code": "invalid"}), ValueError("private data")])
def test_stream_error_is_terminal_and_safe(error):
    def work(emit):
        emit({"type": "progress"})
        raise error

    response = request_stream(work)
    assert response.status_code == 200  # The start chunk already committed the HTTP status.
    start, progress, failure = map(json.loads, response.content.splitlines())
    assert start == {"type": "start"}
    assert progress == {"type": "progress"}
    if isinstance(error, HTTPException):
        assert failure == {"type": "error", "status": 422, "detail": {"code": "invalid"}}
    else:
        assert failure["type"] == "error"
        assert failure["status"] == 500
        assert set(failure["detail"]) == {"code", "message"}
        assert b"private data" not in response.content


@pytest.mark.parametrize("send_fails", [False, True])
def test_progress_reaches_client_before_work_finishes_and_disconnect_stops_emit(send_fails):
    release = Event()
    finished = Event()
    advanced = Event()

    def work(emit):
        try:
            emit({"type": "progress"})
            assert release.wait(5)
            emit({"type": "late"})
            advanced.set()
            return {}
        finally:
            finished.set()

    async def run():
        progress = asyncio.Event()
        chunks = []

        async def send(message):
            if message["type"] == "http.response.body" and message["body"]:
                chunks.append(json.loads(message["body"]))
                if chunks[-1]["type"] == "progress":
                    if send_fails:
                        raise OSError("client disconnected")
                    progress.set()

        async def receive():
            await progress.wait()
            return {"type": "http.disconnect"}

        try:
            await asyncio.wait_for(
                stream(work)({"type": "http", "asgi": {"spec_version": "2.4"}}, receive, send),
                timeout=3,
            )
            assert chunks == [{"type": "start"}, {"type": "progress"}]
            assert not finished.is_set()
        finally:
            release.set()
        assert await asyncio.to_thread(finished.wait, 3)
        assert not advanced.is_set()

    asyncio.run(run())
