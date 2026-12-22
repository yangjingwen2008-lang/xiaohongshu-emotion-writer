from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from ..config import instance_id, settings
from ..database import get_db
from ..image_provider import (
    ImageConfiguration, ImageSetupRequest, image_configuration,
    image_key_binding, image_key_matches, image_status,
)
from ..models import AppSetting
from ..providers import (
    WRITING_PRESETS, ProviderError, build_llm_provider, build_search_provider, resolve_writing_provider,
)
from ..schemas import SetupRequest
from ..security import ApiKey, SecretStoreError, secret_store


router = APIRouter()


class WritingSetup(BaseModel):
    provider: Literal["deepseek", "openai", "qwen"]
    api_key: ApiKey = Field(default=None, repr=False)


def _save_settings(db: Session, records: list[AppSetting], keys: dict[str, str], error: str) -> None:
    try:
        for record in records:
            db.merge(record)
        # Catch DB constraints before changing credentials in the separate system store.
        db.flush()
        with secret_store.updating(keys):
            db.commit()
    except SecretStoreError as exc:
        db.rollback()
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        raise HTTPException(status_code=503, detail=error) from exc


@router.post("/setup/writing")
def save_writing_setup(payload: WritingSetup, db: Session = Depends(get_db)) -> dict[str, bool]:
    if payload.api_key and len(payload.api_key) > 512:
        raise HTTPException(status_code=400, detail="API Key 长度超过 512 个字符。")
    if not payload.api_key and not secret_store.get(payload.provider):
        raise HTTPException(status_code=400, detail="请填写所选写作服务的 API Key。")
    record = AppSetting(key="writing_provider", value=payload.provider, source="用户选择写作服务")
    keys = {payload.provider: payload.api_key} if payload.api_key else {}
    _save_settings(db, [record], keys, "写作服务未切换，请重新保存。")
    return {"saved": True}


@router.get("/setup/image")
def get_image_setup(db: Session = Depends(get_db)) -> dict:
    return image_status(db)


@router.post("/setup/image")
def save_image_setup(payload: ImageSetupRequest, db: Session = Depends(get_db)) -> dict:
    try:
        previous = image_configuration(db)
    except ValidationError:
        previous = None
    old_key = secret_store.get("image")
    if (old_key and not payload.api_key and payload.base_url
            and (previous is None or previous.base_url != payload.base_url)):
        raise HTTPException(status_code=400, detail="更换图像服务地址时请重新填写密钥，避免向新服务发送原密钥。")
    if previous and not payload.api_key and not image_key_matches(db, previous, old_key):
        raise HTTPException(status_code=400, detail="图像密钥与服务配置不一致，请重新填写密钥后保存。")
    if payload.enabled and not (payload.api_key or old_key):
        raise HTTPException(status_code=400, detail="启用图像生成前请填写 API 密钥。")
    try:
        if payload.api_key:
            # Commit a guard before touching the independent credential store. If the
            # final DB commit fails, the new key cannot be sent to the old endpoint.
            if db.get(AppSetting, "image_credential_binding") is None:
                db.add(AppSetting(key="image_credential_binding",
                                  value=image_key_binding(previous.base_url if previous else "", old_key)))
                db.commit()
            secret_store.set("image", payload.api_key)
        config = ImageConfiguration.model_validate(payload.model_dump(exclude={"api_key"}))
        db.merge(AppSetting(key="image_generation", value=config.model_dump(), source="用户配置图像生成服务"))
        db.merge(AppSetting(key="image_credential_binding", value=image_key_binding(config.base_url, payload.api_key or old_key)))
        db.commit()
    except SecretStoreError as exc:
        db.rollback()
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        raise HTTPException(status_code=503, detail="图像配置保存未完成，请检查磁盘和数据库后，重新填写密钥并保存。") from exc
    return image_status(db)


@router.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "app": settings.app_name, "instance_id": instance_id()}


@router.get("/setup/status")
def setup_status(db: Session = Depends(get_db)) -> dict:
    names = ("deepseek_model", "deepseek_price", "writing_provider")
    rows = {row.key: row for row in db.scalars(select(AppSetting).where(AppSetting.key.in_(names)))}
    model = rows["deepseek_model"].value if "deepseek_model" in rows else settings.deepseek_model
    price = rows.get("deepseek_price")
    active = resolve_writing_provider(rows["writing_provider"].value if "writing_provider" in rows else None)
    configured = {provider: bool(secret_store.get(provider)) for provider in WRITING_PRESETS}
    presets = [
        {"id": provider, "label": preset.label, "model": str(model) if provider == "deepseek" else preset.model,
         "configured": configured[provider]}
        for provider, preset in WRITING_PRESETS.items()
    ]
    return {
        "deepseek_configured": configured["deepseek"],
        "writing_provider": active,
        "writing_configured": configured[active],
        "writing_providers": presets,
        "tavily_configured": bool(secret_store.get("tavily")),
        "deepseek_model": model,
        "price": price.value if price else None,
        "price_source": price.source if price else None,
    }


@router.post("/setup")
def save_setup(payload: SetupRequest, db: Session = Depends(get_db)) -> dict[str, bool]:
    records = [AppSetting(key="deepseek_model", value=payload.deepseek_model, source="用户在首次配置页填写")]
    prices = {
        "input_cache_hit": payload.input_cache_hit_price_per_million,
        "input_cache_miss": payload.input_cache_miss_price_per_million,
        "output": payload.output_price_per_million,
    }
    if any(value is not None for value in prices.values()):
        records.append(AppSetting(key="deepseek_price", value={**prices, "unit": "USD / 1M tokens"},
                                  source=payload.price_source))
    keys = {"deepseek": payload.deepseek_api_key, "tavily": payload.tavily_api_key}
    _save_settings(db, records, {name: key for name, key in keys.items() if key}, "配置未保存，请检查数据库后重试。")
    return {"saved": True}


@router.post("/setup/test/{provider}")
async def test_provider(provider: Literal["writing", "deepseek", "tavily"], db: Session = Depends(get_db)) -> dict:
    try:
        if provider == "tavily":
            result = await build_search_provider().search("Tavily API connectivity test", max_results=1)
            return {"ok": True, "provider": "tavily", "request_id": result.request_id}
        llm = build_llm_provider(db, "deepseek" if provider == "deepseek" else None)
        completion = await llm.generate_json(
            system_prompt="只输出 JSON 对象。",
            user_prompt='请输出 {"ok": true}。',
            task_type="connectivity_test",
        )
        return {"ok": completion.payload.get("ok") is True, "model": completion.model}
    except ProviderError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
