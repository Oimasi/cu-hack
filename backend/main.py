import os

from fastapi import FastAPI

app = FastAPI(
    title="CU Hack",
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    swagger_ui_oauth2_redirect_url="/api/docs/oauth2-redirect",
    redoc_url=None,
)


@app.get("/api/health")
async def health():
    """Версия запущенного API. Полная версия сайта доступна на /version.txt."""
    return {"status": "ok", "release": os.getenv("RELEASE", "local")}
