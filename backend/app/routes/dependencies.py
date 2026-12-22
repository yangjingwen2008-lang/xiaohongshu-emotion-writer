from pathlib import Path
from fastapi import Depends, HTTPException
from sqlalchemy.orm import Session
from ..config import settings
from ..database import get_db
from ..models import Content
from ..providers import LLMProvider, ProviderError, build_llm_provider
from pydantic import ValidationError
from ..ocr import OCRProvider, OcrError
from ..ocr_service import configured_key, make_ocr_provider, ocr_configuration


def require_content(db: Session, content_id: str) -> Content:
    content = db.get(Content, content_id)
    if not content:
        raise HTTPException(status_code=404, detail="文章不存在")
    return content


def get_ocr_provider(db: Session = Depends(get_db)) -> OCRProvider:
    try:
        config = ocr_configuration(db)
        return make_ocr_provider(config, configured_key(db, config))
    except ValidationError as exc:
        raise HTTPException(status_code=400, detail="图片识别配置无效，请在设置中重新保存。") from exc


def get_analytics_llm_provider(db: Session = Depends(get_db)) -> LLMProvider:
    try:
        return build_llm_provider(db)
    except ProviderError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


def _delete_ocr_image(path_value: str | None) -> None:
    if not path_value:
        return
    root = (settings.upload_dir / "ocr" / "pending").resolve()
    target = Path(path_value).resolve()
    if target.parent != root:
        raise OcrError("OCR 截图路径越界，已停止删除操作")
    try:
        target.unlink(missing_ok=True)
    except OSError as exc:
        raise OcrError("无法删除截图，请检查文件权限或占用情况") from exc
