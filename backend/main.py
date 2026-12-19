import os
from typing import Literal

from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(
    title="CU Hack",
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    swagger_ui_oauth2_redirect_url="/api/docs/oauth2-redirect",
    redoc_url=None,
)


class Health(BaseModel):
    status: Literal["ok"]
    release: str


@app.get("/api/health")
async def health() -> Health:
    """Версия запущенного API. Полная версия сайта доступна на /version.txt."""
    return Health(status="ok", release=os.getenv("RELEASE", "local"))
