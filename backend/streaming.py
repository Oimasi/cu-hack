import asyncio
import json
from collections.abc import Callable
from contextlib import aclosing
from threading import Event

from fastapi import HTTPException
from fastapi.responses import StreamingResponse


class _Disconnected(Exception):
    pass


class _NDJSONResponse(StreamingResponse):
    async def __call__(self, scope, receive, send):
        # Also listen under ASGI 2.4: there may be no send while the worker is busy.
        async with aclosing(self.body_iterator):
            try:
                async with asyncio.TaskGroup() as tasks:
                    sender = tasks.create_task(self.stream_response(send))
                    listener = tasks.create_task(self.listen_for_disconnect(receive))
                    _, pending = await asyncio.wait((sender, listener), return_when=asyncio.FIRST_COMPLETED)
                    for task in pending:
                        task.cancel()
            except* OSError:
                pass  # send can observe the disconnect first.


def _line(event: dict) -> bytes:
    return (json.dumps(event, ensure_ascii=False, allow_nan=False, separators=(",", ":")) + "\n").encode("utf-8")


def stream(work: Callable[[Callable[[dict], None]], dict]) -> StreamingResponse:
    async def lines():
        yield _line({"type": "start"})
        loop = asyncio.get_running_loop()
        queue: asyncio.Queue[bytes | None] = asyncio.Queue()
        stopped = Event()

        def emit(event: dict) -> None:
            if stopped.is_set():
                raise _Disconnected
            loop.call_soon_threadsafe(queue.put_nowait, _line(event))

        def run() -> None:
            if stopped.is_set():
                return
            try:
                try:
                    event = {"type": "done", "data": work(emit)}
                except HTTPException as exc:
                    event = {"type": "error", "status": exc.status_code, "detail": exc.detail}
                emit(event)
            except _Disconnected:
                return
            except Exception:
                if not stopped.is_set():
                    loop.call_soon_threadsafe(queue.put_nowait, _line({
                        "type": "error",
                        "status": 500,
                        "detail": {"code": "internal_error", "message": "Внутренняя ошибка сервера"},
                    }))
            finally:
                if not stopped.is_set():
                    loop.call_soon_threadsafe(queue.put_nowait, None)

        # The loop's shared executor bounds the number of running worker threads.
        worker = loop.run_in_executor(None, run)
        try:
            while (chunk := await queue.get()) is not None:
                yield chunk
        finally:
            stopped.set()
            worker.cancel()

    return _NDJSONResponse(
        lines(),
        media_type="application/x-ndjson",
        headers={"Cache-Control": "no-cache,no-transform", "X-Accel-Buffering": "no"},
    )
