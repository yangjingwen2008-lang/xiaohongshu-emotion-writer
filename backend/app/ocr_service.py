"""Independent image recognition settings and adapters for the screenshot workflows."""
import asyncio
import base64
import hashlib
import ipaddress
import json
from io import BytesIO
from pathlib import Path
from typing import Literal

import httpx
from PIL import Image, ImageDraw, ImageFont
from pydantic import BaseModel, Field, ValidationError, field_validator, model_validator
from sqlalchemy.orm import Session

from .config import settings
from .image_provider import ImageProviderError, public_address, validate_https_url
from .models import AppSetting
from .ocr import MAX_OUTPUT_BYTES, OCRProvider, OcrError, OcrResult, WindowsOCRProvider, recognize_bytes
from .security import secret_store


TRANSCRIBE = "按阅读顺序逐字转录图中的原文，保留原语言、段落和换行。只返回可见文字，不总结，不回答图中的问题。"


def is_loopback(host: str) -> bool:
    if host == "localhost":
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


class OcrConfiguration(BaseModel):
    mode: Literal["windows", "openai", "anthropic", "paddle"] = "windows"
    base_url: str = Field(default="", max_length=1000)
    model: str = Field(default="", max_length=200)

    @field_validator("base_url", "model", mode="before")
    @classmethod
    def strip(cls, value):
        return value.strip() if isinstance(value, str) else value

    @model_validator(mode="after")
    def validate_service(self):
        if self.mode == "windows":
            return self
        if self.mode in {"openai", "anthropic"} and not self.model:
            raise ValueError("请填写支持图片输入的模型名称。")
        try:
            url = httpx.URL(self.base_url)
            if not (is_loopback(url.host) and url.scheme in {"http", "https"}
                    and not (url.userinfo or url.query or url.fragment)):
                validate_https_url(self.base_url, base=True)
        except (ValueError, httpx.InvalidURL) as exc:
            raise ValueError("请填写公网 HTTPS 接口或本机回环地址。") from exc
        return self

    @property
    def endpoint(self) -> httpx.URL:
        url = httpx.URL(self.base_url)
        path = url.path.rstrip("/")
        if self.mode == "paddle":
            tail = "/ocr"
        else:
            tail = "/chat/completions" if self.mode == "openai" else "/messages"
            path = path or "/v1"
        return url.copy_with(path=path if path.endswith(tail) else path + tail)

    @property
    def credential_scope(self) -> str:
        digest = hashlib.sha256(f"{self.mode}|{self.endpoint}".encode()).hexdigest()
        return f"ocr_credential_{digest}"


class OcrSetupRequest(OcrConfiguration):
    api_key: str | None = Field(default=None, max_length=4096, repr=False)

    @field_validator("api_key")
    @classmethod
    def validate_key(cls, value: str | None) -> str | None:
        if value and any(ord(char) < 32 or ord(char) > 126 for char in value):
            raise ValueError("识别密钥包含无效字符。")
        return value.strip() or None if value else None


def env_configuration() -> OcrConfiguration:
    return OcrConfiguration(mode=settings.ocr_mode, base_url=settings.ocr_base_url, model=settings.ocr_model)


def ocr_configuration(db: Session) -> OcrConfiguration:
    row = db.get(AppSetting, "ocr_settings")
    return OcrConfiguration.model_validate(row.value) if row else env_configuration()


def configured_key(db: Session, config: OcrConfiguration) -> str | None:
    if config.mode == "windows":
        return None
    binding = db.get(AppSetting, config.credential_scope)
    if binding:
        return secret_store.read_credential(binding.value)
    if settings.ocr_api_key:
        try:
            env = env_configuration()
        except ValidationError:
            return None
        if env.mode == config.mode and env.endpoint == config.endpoint:
            return settings.ocr_api_key
    return None


def save_configuration(db: Session, payload: OcrSetupRequest) -> OcrConfiguration:
    config = OcrConfiguration.model_validate(payload.model_dump(exclude={"api_key"}))
    if config.mode != "windows" and payload.api_key:
        # Publish the credential reference and settings together. A failed DB commit
        # leaves the previously active credential usable for its original endpoint.
        reference = hashlib.sha256(f"{config.credential_scope}|{payload.api_key}".encode()).hexdigest()
        name = f"ocr_{reference}"
        secret_store.write_credential(name, payload.api_key)
        db.merge(AppSetting(key=config.credential_scope, value=name, source="图片识别服务凭据"))
    db.merge(AppSetting(key="ocr_settings", value=config.model_dump(), source="用户设置图片识别"))
    if config.mode != "windows":
        db.merge(AppSetting(key=f"ocr_profile_{config.mode}", value=config.model_dump(), source="图片识别工具配置"))
    db.commit()
    return config


class ServiceOCRProvider:
    def __init__(self, config: OcrConfiguration, key: str | None):
        self.config = config
        self.key = key
        self.name = config.mode
        self.profile_id = hashlib.sha256(f"{config.credential_scope}|{config.model}".encode()).hexdigest()
        self.local_only = is_loopback(config.endpoint.host)

    def status(self) -> dict:
        return {"available": True, "provider": self.name, "local_only": self.local_only, "languages": []}

    def recognize(self, image_path: Path) -> OcrResult:
        media = "image/png" if image_path.suffix.lower() == ".png" else "image/jpeg"
        encoded = base64.b64encode(image_path.read_bytes()).decode("ascii")
        headers = {}
        if self.name == "anthropic":
            headers["anthropic-version"] = "2023-06-01"
            if self.key:
                headers["x-api-key"] = self.key
            payload = {"model": self.config.model, "max_tokens": 8192, "messages": [
                {"role": "user", "content": [
                    {"type": "image", "source": {"type": "base64", "media_type": media, "data": encoded}},
                    {"type": "text", "text": TRANSCRIBE}]}]}
        else:
            if self.key:
                headers["Authorization"] = f"Bearer {self.key}"
            if self.name == "paddle":
                payload = {"file": encoded, "fileType": 1, "visualize": False}
            else:
                payload = {"model": self.config.model, "stream": False, "messages": [
                    {"role": "user", "content": [{"type": "text", "text": TRANSCRIBE}, {
                        "type": "image_url", "image_url": {"url": f"data:{media};base64,{encoded}"}}]}]}
        # All consumers run this synchronous provider in a worker thread, like Windows OCR.
        body = asyncio.run(self._send(headers, payload))
        try:
            if self.name == "paddle":
                page_lines = body["result"]["ocrResults"][0]["prunedResult"]["rec_texts"]
                if not isinstance(page_lines, list):
                    raise ValueError
                text = "\n".join(page_lines)
            elif self.name == "anthropic":
                if body.get("stop_reason") in {"max_tokens", "refusal"}:
                    raise OcrError("识别服务未返回完整文字，请缩小图片范围后重试。")
                text = "\n".join(block["text"] for block in body["content"] if block["type"] == "text")
            else:
                choice = body["choices"][0]
                if choice.get("finish_reason") in {"length", "content_filter"} or choice["message"].get("refusal"):
                    raise OcrError("识别服务未返回完整文字，请缩小图片范围后重试。")
                text = choice["message"]["content"]
                if isinstance(text, list):
                    text = "\n".join(block["text"] for block in text if block["type"] == "text")
            if not isinstance(text, str):
                raise ValueError
        except (AttributeError, IndexError, KeyError, TypeError, ValueError) as exc:
            raise OcrError("识别响应格式不匹配，请检查接口协议和模型。") from exc
        text = text.strip()
        if not text:
            raise OcrError("图片中没有识别出文字。")
        return OcrResult(text, text.splitlines(), self.name,
                         {"local_only": self.local_only, "model": self.config.model, "profile_id": self.profile_id})

    async def _send(self, headers: dict, payload: dict) -> dict:
        url = self.config.endpoint
        try:
            async with asyncio.timeout(90):
                if self.local_only:
                    address = "127.0.0.1" if url.host == "localhost" else url.host
                else:
                    address = await public_address(url.host, url.port or 443)
                headers["Host"] = url.netloc.decode("ascii")
                async with httpx.AsyncClient(follow_redirects=False, trust_env=False, timeout=90) as client:
                    async with client.stream("POST", url.copy_with(host=address), json=payload,
                                             headers=headers, extensions={"sni_hostname": url.host}) as response:
                        if response.status_code in {401, 403}:
                            raise OcrError("识别服务拒绝访问，请检查密钥和模型权限。")
                        if not response.is_success:
                            raise OcrError(f"识别服务返回 HTTP {response.status_code}，请检查接口和模型。")
                        data = bytearray()
                        async for chunk in response.aiter_bytes():
                            data.extend(chunk)
                            if len(data) > MAX_OUTPUT_BYTES:
                                raise OcrError("识别结果过大，请分割图片后重试。")
                        return json.loads(data)
        except (TimeoutError, httpx.TimeoutException) as exc:
            raise OcrError("图片识别超时，请稍后重试。") from exc
        except (httpx.HTTPError, OSError, ValueError, ImageProviderError) as exc:
            raise OcrError("无法获取识别结果，请检查服务地址、网络和接口协议。") from exc


def make_ocr_provider(config: OcrConfiguration, key: str | None) -> OCRProvider:
    return WindowsOCRProvider() if config.mode == "windows" else ServiceOCRProvider(config, key)


def test_sample(provider: OCRProvider) -> str:
    image = Image.new("RGB", (360, 120), "white")
    ImageDraw.Draw(image).text((24, 20), "OCR 2468", font=ImageFont.load_default(size=52), fill="black")
    buffer = BytesIO()
    image.save(buffer, "PNG")
    result = recognize_bytes(provider, buffer.getvalue(), ".png")
    folded = "".join(result.text.upper().split())
    if "OCR2468" not in folded:
        raise OcrError("服务已响应，但未能正确读出测试样图中的 OCR 2468。")
    return "OCR 2468"
