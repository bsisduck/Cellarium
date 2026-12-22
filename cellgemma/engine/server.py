from __future__ import annotations
import argparse
import hmac
import os
import secrets
from typing import Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, model_validator

from .runtime import Runtime


class Prediction(BaseModel):
    dataset: Literal["tahoe", "k562"] = "tahoe"
    cell_index: int = Field(default=0, ge=0, le=99)
    perturbation: str = Field(default="", max_length=4000)
    knockdown_gene: str | None = Field(default=None, pattern=r"^[A-Za-z0-9.-]{1,30}$")
    genes: list[str] | None = Field(default=None, min_length=10, max_length=30000)
    expression: list[float] | None = Field(default=None, min_length=10, max_length=30000)
    max_tokens: int = Field(default=512, ge=32, le=8192)
    temperature: float = Field(default=0.7, ge=0, le=2)
    seed: int = Field(default=42, ge=0, le=2147483647)

    @model_validator(mode="after")
    def check_inputs(self):
        if (self.genes is None) != (self.expression is None):
            raise ValueError("genes and expression must be supplied together")
        if self.knockdown_gene and self.dataset != "k562":
            raise ValueError("Use the K562 decoder for the knockdown example")
        if not self.perturbation.strip() and not self.knockdown_gene:
            raise ValueError("A perturbation description is required")
        return self


def create_app(runtime, token, origins):
    app = FastAPI(title="Cellarium local engine", docs_url=None, redoc_url=None, openapi_url=None)

    @app.middleware("http")
    async def boundary(request: Request, call_next):
        if request.url.hostname not in ("127.0.0.1", "localhost"):
            return JSONResponse({"detail": "Invalid local host"}, status_code=403)
        origin = request.headers.get("origin")
        if origin is not None and origin not in origins:
            return JSONResponse({"detail": "Origin not allowed. Restart the engine with --origin for your deployed site."}, status_code=403)
        headers = {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"}
        if origin:
            headers.update({"Access-Control-Allow-Origin": origin, "Vary": "Origin",
                            "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
                            "Access-Control-Allow-Headers": "Authorization, Content-Type",
                            "Access-Control-Allow-Private-Network": "true"})
        if request.method == "OPTIONS":
            return JSONResponse({}, headers=headers)
        if request.url.path != "/health" and not hmac.compare_digest(request.headers.get("authorization", ""), f"Bearer {token}"):
            return JSONResponse({"detail": "Pair using the session key printed by your local engine."}, status_code=401, headers=headers)
        if request.method == "POST":
            size = 0
            parts = []
            async for chunk in request.stream():
                size += len(chunk)
                if size > 2_000_000:
                    return JSONResponse({"detail": "Input exceeds 2 MB"}, status_code=413, headers=headers)
                parts.append(chunk)
            request._body = b"".join(parts)
        response = await call_next(request)
        response.headers.update(headers)
        return response

    @app.get("/health")
    def health():
        return {"service": "cellarium", "version": 1}

    @app.get("/state")
    def state():
        return runtime.state()

    def start(action, payload=None):
        try:
            return {"job_id": runtime.start(action, payload)}
        except ValueError as exc:
            raise HTTPException(409, str(exc)) from exc

    @app.post("/load")
    def load():
        return start("load")

    @app.post("/unload")
    def unload():
        return start("unload")

    @app.post("/predict")
    def predict(payload: Prediction):
        return start("predict", payload.model_dump())

    @app.post("/cancel")
    def cancel():
        runtime.cancel_event.set()
        return {"cancelling": True}

    return app


def main():
    parser = argparse.ArgumentParser(description="Cellarium: local MLX engine. Model inputs never leave this server.")
    parser.add_argument("--port", type=int, default=8767)
    parser.add_argument("--variant", choices=("4bit", "bf16"), default=os.environ.get("CELLARIUM_VARIANT", "4bit"))
    parser.add_argument("--model-path", default=os.environ.get("CELLGEMMA_MODEL_PATH"))
    parser.add_argument("--revision", default=os.environ.get("CELLGEMMA_REVISION"))
    parser.add_argument("--origin", action="append", default=[])
    args = parser.parse_args()
    token = os.environ.get("CELLARIUM_SESSION_KEY") or secrets.token_urlsafe(32)
    origins = {"http://localhost:3000", "http://127.0.0.1:3000", "http://localhost:5173", "http://127.0.0.1:5173", *args.origin}
    runtime = Runtime(args.model_path, args.revision, variant=args.variant)
    runtime.start("prepare")
    print(f"\nCellarium local engine: http://127.0.0.1:{args.port}\nPairing key: {token}\nAllowed sites: {', '.join(sorted(origins))}\n", flush=True)
    import uvicorn
    uvicorn.run(create_app(runtime, token, origins), host="127.0.0.1", port=args.port, access_log=False)


if __name__ == "__main__":
    main()
