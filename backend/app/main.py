from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse

from .analytics_reports import AnalyticsReportError
from .api import router
from .config import DESKTOP_BUNDLE, ROOT_DIR, settings
from .database import Base, SessionLocal, engine
from .diff_memory import DiffMemoryError
from .editorial_constitution import EditorialConstitutionError
from .logging_config import configure_logging
from .local_access import DEV_ORIGINS, LocalAccessMiddleware
from .memory_retrieval import ensure_search_index_current
from .orchestrator import WorkflowError
from .plugin_security import PluginSecurityError, load_builtin_manifests, tool_registry
from .style_training import StyleTrainingError
from . import models  # noqa: F401


@asynccontextmanager
async def lifespan(_app: FastAPI):
    configure_logging()
    settings.ensure_directories()
    load_builtin_manifests()
    tool_registry()
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        ensure_search_index_current(db)
    yield


app = FastAPI(title=f"{settings.app_name} API", version="0.2.4", lifespan=lifespan,
              openapi_url=None if DESKTOP_BUNDLE else "/openapi.json")


# Only domain exceptions with the same public error contract belong here.
# Endpoints with a different status (e.g. a missing cover) translate it locally.
@app.exception_handler(WorkflowError)
@app.exception_handler(PluginSecurityError)
@app.exception_handler(StyleTrainingError)
@app.exception_handler(EditorialConstitutionError)
@app.exception_handler(DiffMemoryError)
@app.exception_handler(AnalyticsReportError)
async def business_error(_request, exc: Exception):
    return JSONResponse(status_code=400, content={"detail": str(exc)})


@app.exception_handler(RequestValidationError)
async def validation_error(_request, exc: RequestValidationError):
    # Pydantic's default error includes raw input, including configuration secrets.
    return JSONResponse(status_code=422, content={"detail": [
        {key: error[key] for key in ("loc", "msg", "type")} for error in exc.errors()
    ]})


app.add_middleware(
    CORSMiddleware,
    allow_origins=sorted(DEV_ORIGINS),
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(LocalAccessMiddleware)
app.include_router(router)

frontend_dist = ROOT_DIR / "frontend" / "dist"
if not DESKTOP_BUNDLE and frontend_dist.exists():
    assets = frontend_dist / "assets"
    if assets.exists():
        app.mount("/assets", StaticFiles(directory=assets), name="assets")

    @app.get("/{full_path:path}")
    def frontend(full_path: str) -> FileResponse:
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="接口不存在")
        candidate = frontend_dist / full_path
        if candidate.is_file() and frontend_dist in candidate.resolve().parents:
            return FileResponse(candidate)
        return FileResponse(frontend_dist / "index.html")
