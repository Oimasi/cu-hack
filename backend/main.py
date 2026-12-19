import os

from fastapi import FastAPI

app = FastAPI(title="CU Hack", docs_url="/api/docs", openapi_url="/api/openapi.json", redoc_url=None)


@app.get("/api/health")
async def health():
    return {"status": "ok", "release": os.getenv("RELEASE", "local")}
