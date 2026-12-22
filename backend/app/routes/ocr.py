import hashlib
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from starlette.concurrency import run_in_threadpool
from pydantic import ValidationError
from sqlalchemy import select, update
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from ..config import settings
from ..database import get_db
from ..analytics import AnalyticsError, save_snapshot
from ..comments import CommentError, save_comments
from ..models import AppSetting, ManualTrendSource, OcrRun, Publication, new_id
from ..schemas import ConfirmationRequest, OcrConfirmRequest, OcrRunView, AnalyticsOcrConfirmRequest, CommentOcrConfirmRequest
from ..ocr import MAX_IMAGE_BYTES, OCRProvider, OcrError, parse_analytics_metrics, parse_comment_lines, validate_image
from ..ocr_service import OcrConfiguration, OcrSetupRequest, configured_key, make_ocr_provider, ocr_configuration, save_configuration, test_sample
from ..security import SecretStoreError
from .dependencies import get_ocr_provider, _delete_ocr_image


router = APIRouter()


def pending_image(db: Session, purpose: str, image_hash: str, provider: OCRProvider,
                  publication_id: str | None = None, day_offset: int | None = None) -> OcrRun | None:
    query = select(OcrRun).where(OcrRun.purpose == purpose, OcrRun.image_hash == image_hash,
                                OcrRun.provider == provider.name, OcrRun.status == "pending_confirmation")
    if profile_id := getattr(provider, "profile_id", None):
        query = query.where(OcrRun.engine_metadata["profile_id"].as_string() == profile_id)
    if publication_id is not None:
        query = query.where(OcrRun.engine_metadata["publication_id"].as_string() == publication_id)
    if day_offset is not None:
        query = query.where(OcrRun.engine_metadata["day_offset"].as_integer() == day_offset)
    return db.scalar(query.order_by(OcrRun.created_at.desc()).limit(1))


_DEFAULT_FILENAMES = {"trend": "screenshot.png", "analytics": "analytics.png", "comments": "comments.png"}
_FAILURE_MESSAGES = {
    "trend": "截图识别失败：{}。原截图已永久删除，未保存为热点来源，也不会自动重试。",
    "analytics": "数据截图识别失败：{}。原截图已永久删除，未写入数据快照，也不会自动重试。",
    "comments": "评论截图识别失败：{}。原截图已永久删除，不会自动重试。",
}


async def _recognize_screenshot(
    purpose: Literal["trend", "analytics", "comments"],
    file: UploadFile,
    db: Session,
    provider: OCRProvider,
    publication_id: str | None = None,
    day_offset: int | None = None,
) -> OcrRun:
    data = await file.read(MAX_IMAGE_BYTES + 1)
    try:
        image = validate_image(data)
    except OcrError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    duplicate = pending_image(db, purpose, image.content_hash, provider, publication_id, day_offset)
    if duplicate:
        return duplicate

    context = {}
    if publication_id is not None:
        context["publication_id"] = publication_id
    if day_offset is not None:
        context["day_offset"] = day_offset
    run = OcrRun(
        id=new_id(), purpose=purpose, status="pending_confirmation", provider=provider.name,
        original_filename=Path(file.filename or _DEFAULT_FILENAMES[purpose]).name[:500],
        media_type=image.media_type, image_hash=image.content_hash, image_size_bytes=image.size_bytes,
        width=image.width, height=image.height, lines=[], engine_metadata=context,
        retention_policy="retain_until_manual_delete" if purpose == "analytics" else "delete_after_confirmation",
    )
    folder = settings.upload_dir / "ocr" / "pending"
    target = folder / f"{run.id}{image.suffix}"
    # Until commit succeeds the file belongs to this request, including on cancellation.
    committed = False
    try:
        folder.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        result = await run_in_threadpool(provider.recognize, target)
        metadata = {**result.metadata, **context}
        if purpose == "analytics":
            metadata["parsed_metrics"] = parse_analytics_metrics(result.text)
        elif purpose == "comments":
            # OCR line boundaries can be more reliable than the flattened text.
            metadata["suggested_comments"] = parse_comment_lines(result.page_text)
        run.image_path = str(target)
        run.provider = result.provider
        run.recognized_text = run.corrected_text = result.text
        run.lines = result.lines
        run.engine_metadata = metadata
        db.add(run)
        db.commit()
        committed = True
    except OcrError as exc:
        run.status = "failed"
        run.error_summary = str(exc)[:1000]
        if purpose == "comments":
            run.deleted_at = datetime.now(timezone.utc)
        db.add(run)
        db.commit()
        raise HTTPException(status_code=422, detail=_FAILURE_MESSAGES[purpose].format(exc)) from exc
    except (OSError, SQLAlchemyError) as exc:
        db.rollback()
        raise HTTPException(status_code=503, detail="截图保存失败，请检查本机磁盘和数据库。") from exc
    finally:
        if not committed:
            _delete_ocr_image(str(target))
    db.refresh(run)
    return run


def _clear_recognition(run: OcrRun) -> None:
    run.recognized_text = run.corrected_text = None
    run.lines = []
    # Parsed suggestions also contain the uncorrected text of a discarded screenshot.
    run.engine_metadata = {key: value for key, value in run.engine_metadata.items()
                           if key not in {"suggested_comments", "parsed_metrics"}}


@router.get("/setup/ocr")
def get_ocr_setup(db: Session = Depends(get_db)) -> dict:
    try:
        config = ocr_configuration(db)
        profiles = {}
        for mode in ("openai", "anthropic", "paddle"):
            row = db.get(AppSetting, f"ocr_profile_{mode}")
            if row:
                profile = OcrConfiguration.model_validate(row.value)
                profiles[mode] = {**profile.model_dump(), "key_configured": bool(configured_key(db, profile))}
        return {**config.model_dump(), "key_configured": bool(configured_key(db, config)), "profiles": profiles}
    except ValidationError:
        return {"mode": "windows", "base_url": "", "model": "", "key_configured": False,
                "configuration_error": "图片识别配置无效，请重新选择工具并保存。"}


@router.post("/setup/ocr")
def save_ocr_setup(payload: OcrSetupRequest, db: Session = Depends(get_db)) -> dict:
    try:
        save_configuration(db, payload)
    except (SQLAlchemyError, SecretStoreError) as exc:
        db.rollback()
        raise HTTPException(status_code=503, detail="未能保存图片识别配置，请检查凭据管理器和本机数据库。") from exc
    return get_ocr_setup(db)


@router.post("/setup/ocr/test")
def test_ocr_setup(payload: OcrSetupRequest, db: Session = Depends(get_db)) -> dict:
    provider = make_ocr_provider(payload, payload.api_key or configured_key(db, payload))
    try:
        return {"text": test_sample(provider)}
    except OcrError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/ocr/status")
def get_ocr_status(provider: OCRProvider = Depends(get_ocr_provider)) -> dict:
    status = provider.status()
    return {
        **status,
        "cloud_ocr": not status["local_only"],
        "accepted_types": ["image/png", "image/jpeg"],
        "max_image_bytes": MAX_IMAGE_BYTES,
        "retention": "热点截图仅保留到人工确认或放弃，随后永久删除",
        "retention_policies": {
            "trend": "确认或放弃后永久删除",
            "analytics": "确认后长期本地保留，用户可随时永久删除",
            "comments": "确认或放弃后永久删除；只保存人工核对后的评论文字",
        },
        "requires_human_confirmation": True,
    }


@router.get("/ocr/runs", response_model=list[OcrRunView])
def list_ocr_runs(
    purpose: Literal["trend", "analytics", "comments"] = "trend",
    db: Session = Depends(get_db),
) -> list[OcrRun]:
    return list(
        db.scalars(
            select(OcrRun)
            .where(OcrRun.purpose == purpose)
            .order_by(OcrRun.created_at.desc())
            .limit(50)
        )
    )


@router.post("/ocr/trends", response_model=OcrRunView)
async def recognize_trend_screenshot(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    provider: OCRProvider = Depends(get_ocr_provider),
) -> OcrRun:
    return await _recognize_screenshot("trend", file, db, provider)


@router.get("/ocr/runs/{run_id}/image")
def get_ocr_image(run_id: str, db: Session = Depends(get_db)) -> FileResponse:
    run = db.get(OcrRun, run_id)
    allowed = bool(
        run
        and run.image_path
        and (
            (run.purpose == "trend" and run.status == "pending_confirmation")
            or (run.purpose == "analytics" and run.status in {"pending_confirmation", "confirmed"})
            or (run.purpose == "comments" and run.status == "pending_confirmation")
        )
    )
    if not allowed:
        raise HTTPException(status_code=404, detail="待确认截图不存在或已永久删除")
    target = Path(run.image_path)
    root = (settings.upload_dir / "ocr" / "pending").resolve()
    if target.resolve().parent != root:
        raise HTTPException(status_code=404, detail="截图路径无效")
    if not target.is_file():
        raise HTTPException(status_code=404, detail="截图文件已删除")
    return FileResponse(target, media_type=run.media_type, filename=run.original_filename)


@router.post("/ocr/analytics", response_model=OcrRunView)
async def recognize_analytics_screenshot(
    publication_id: str = Form(...),
    day_offset: int = Form(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    provider: OCRProvider = Depends(get_ocr_provider),
) -> OcrRun:
    if not db.get(Publication, publication_id):
        raise HTTPException(status_code=404, detail="发布记录不存在")
    if day_offset not in {1, 3, 7}:
        raise HTTPException(status_code=400, detail="数据快照只支持发布后第 1、3、7 天")
    return await _recognize_screenshot("analytics", file, db, provider, publication_id, day_offset)


def _claim_run(
    db: Session, run_id: str, confirmed: bool, *, purposes: tuple[str, ...],
    action: Literal["confirmed", "discarded", "delete_image"],
    missing: str, confirmation: str, conflict: str,
) -> OcrRun:
    # Test the persisted state and claim it in the same write. Concurrent tabs cannot
    # both create a source, save comments or overwrite a confirmed snapshot.
    if confirmed:
        statement = update(OcrRun).where(OcrRun.id == run_id, OcrRun.purpose.in_(purposes))
        if action == "delete_image":
            statement = statement.where(OcrRun.image_path.is_not(None)).values(deleted_at=datetime.now(timezone.utc))
        else:
            statement = statement.where(OcrRun.status == "pending_confirmation").values(status=action)
        run = db.scalar(statement.returning(OcrRun).execution_options(populate_existing=True))
        if run is not None:
            return run

    purpose = db.scalar(select(OcrRun.purpose).where(OcrRun.id == run_id))
    if purpose not in purposes:
        raise HTTPException(status_code=404, detail=missing)
    if not confirmed:
        raise HTTPException(status_code=400, detail=confirmation)
    raise HTTPException(status_code=409, detail=conflict)


def _finish_image_deletion(
    db: Session, run: OcrRun, failure: str, *, status_code: int = 500,
) -> OcrRun:
    path = run.image_path
    run.image_path = None
    if run.purpose != "analytics":
        run.deleted_at = run.confirmed_at or datetime.now(timezone.utc)
    # Check all database constraints before the irreversible file operation.
    db.flush()
    try:
        _delete_ocr_image(path)
    except OcrError as exc:
        db.rollback()
        raise HTTPException(status_code=status_code, detail=f"{failure}{exc}") from exc
    db.commit()
    db.refresh(run)
    return run


@router.post("/ocr/runs/{run_id}/confirm-analytics", response_model=OcrRunView)
def confirm_analytics_ocr_run(
    run_id: str,
    payload: AnalyticsOcrConfirmRequest,
    db: Session = Depends(get_db),
) -> OcrRun:
    run = _claim_run(
        db, run_id, payload.confirm, purposes=("analytics",), action="confirmed",
        missing="数据截图 OCR 记录不存在", confirmation="必须核对文字和指标后才能保存数据快照",
        conflict="这条数据截图已经处理",
    )
    publication_id = str(run.engine_metadata.get("publication_id", ""))
    day_offset = int(run.engine_metadata.get("day_offset", 0))
    try:
        snapshot = save_snapshot(
            db,
            publication_id,
            day_offset,
            payload.metrics.model_dump(),
            payload.note,
            source_type="ocr_confirmed",
            commit=False,
        )
    except AnalyticsError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    run.corrected_text = payload.corrected_text.strip()
    run.linked_analytics_snapshot_id = snapshot.id
    run.confirmed_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(run)
    return run


@router.post("/ocr/comments", response_model=OcrRunView)
async def recognize_comment_screenshot(
    publication_id: str = Form(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    provider: OCRProvider = Depends(get_ocr_provider),
) -> OcrRun:
    if not db.get(Publication, publication_id):
        raise HTTPException(status_code=404, detail="发布记录不存在")
    return await _recognize_screenshot("comments", file, db, provider, publication_id)


@router.post("/ocr/runs/{run_id}/confirm-comments", response_model=OcrRunView)
def confirm_comment_ocr_run(
    run_id: str,
    payload: CommentOcrConfirmRequest,
    db: Session = Depends(get_db),
) -> OcrRun:
    run = _claim_run(
        db, run_id, payload.confirm, purposes=("comments",), action="confirmed",
        missing="评论截图 OCR 记录不存在", confirmation="必须核对评论文字后才能保存",
        conflict="这张评论截图已经处理",
    )
    publication_id = str(run.engine_metadata.get("publication_id", ""))
    try:
        save_comments(
            db,
            publication_id,
            payload.comments,
            source_type="screenshot",
            source_ocr_run_id=run.id,
            confirm=True,
            commit=False,
        )
    except CommentError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    _clear_recognition(run)
    run.confirmed_at = datetime.now(timezone.utc)
    return _finish_image_deletion(db, run, "", status_code=400)


@router.delete("/ocr/runs/{run_id}/image", response_model=OcrRunView)
def delete_retained_ocr_image(
    run_id: str,
    payload: ConfirmationRequest,
    db: Session = Depends(get_db),
) -> OcrRun:
    run = _claim_run(
        db, run_id, payload.confirm, purposes=("analytics",), action="delete_image",
        missing="数据截图 OCR 记录不存在", confirmation="必须明确确认后才能永久删除数据截图",
        conflict="数据截图已经删除",
    )
    if run.status == "pending_confirmation":
        run.status = "discarded"
        _clear_recognition(run)
    return _finish_image_deletion(db, run, "数据截图永久删除失败：")


@router.post("/ocr/runs/{run_id}/confirm", response_model=OcrRunView)
def confirm_ocr_run(
    run_id: str,
    payload: OcrConfirmRequest,
    db: Session = Depends(get_db),
) -> OcrRun:
    run = _claim_run(
        db, run_id, payload.confirm, purposes=("trend",), action="confirmed",
        missing="OCR 记录不存在", confirmation="必须明确确认后才能保存 OCR 结果",
        conflict="这条 OCR 记录已经处理，不能重复确认",
    )
    corrected = payload.corrected_text.strip()
    source = ManualTrendSource(
        source_type="screenshot",
        label=payload.label.strip(),
        source_value=corrected,
        content_hash=hashlib.sha256(corrected.encode("utf-8")).hexdigest(),
    )
    db.add(source)
    db.flush()
    run.corrected_text = corrected
    run.linked_manual_trend_source_id = source.id
    run.confirmed_at = datetime.now(timezone.utc)
    return _finish_image_deletion(db, run, "截图永久删除失败，未保存来源：")


@router.post("/ocr/runs/{run_id}/discard", response_model=OcrRunView)
def discard_ocr_run(run_id: str, payload: ConfirmationRequest, db: Session = Depends(get_db)) -> OcrRun:
    run = _claim_run(
        db, run_id, payload.confirm, purposes=("trend", "comments"), action="discarded",
        missing="OCR 记录不存在", confirmation="必须明确确认后才能永久删除截图",
        conflict="这条 OCR 记录已经处理",
    )
    _clear_recognition(run)
    return _finish_image_deletion(db, run, "截图永久删除失败：")
