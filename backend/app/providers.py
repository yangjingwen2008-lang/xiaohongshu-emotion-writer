import asyncio
import json
import math
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Protocol

import httpx
from sqlalchemy.orm import Session

from .config import settings
from .models import ApiUsage, AppSetting
from .security import secret_store
from .trend_topics import (
    CHINA_TIME, DEEPSEEK_SITES, DEFAULT_SECTIONS, SECTIONS, TrendEvidence,
    canonical_url, deepseek_trend_query, published_time, shortlist, trend_platform,
)


class ProviderError(RuntimeError):
    pass


@dataclass
class ProviderResult:
    payload: dict[str, Any]
    model: str
    input_tokens: int = 0
    output_tokens: int = 0
    provider: str = "deepseek"


@dataclass(frozen=True)
class SearchHit:
    title: str
    url: str
    content: str
    score: float
    published_at: datetime | None = None


@dataclass(frozen=True)
class SearchResponse:
    query: str
    results: list[SearchHit]
    request_id: str | None = None
    usage_credits: int | None = None


@dataclass(frozen=True)
class TrendCollectionResult:
    evidence: list[TrendEvidence]
    query_count: int
    request_ids: list[str]
    usage_credits: int | None = None
    warning: str | None = None


class TrendSourceError(ProviderError):
    def __init__(self, message: str, partial_result: TrendCollectionResult) -> None:
        super().__init__(message)
        self.partial_result = partial_result


class LLMProvider(Protocol):
    async def generate_json(self, *, system_prompt: str, user_prompt: str, task_type: str) -> ProviderResult: ...


class SearchProvider(Protocol):
    name: str

    async def search(self, query: str, max_results: int = 5) -> SearchResponse: ...


class TrendSourceProvider(Protocol):
    name: str

    async def collect(self) -> TrendCollectionResult: ...


def _strip_json_fence(text: str) -> str:
    value = text.strip()
    if value.startswith("```"):
        value = value.removeprefix("```json").removeprefix("```")
        if value.endswith("```"):
            value = value[:-3]
    return value.strip()


@dataclass(frozen=True)
class WritingPreset:
    label: str
    base_url: str
    model: str


WRITING_PRESETS = {
    "deepseek": WritingPreset("DeepSeek", settings.deepseek_base_url, settings.deepseek_model),
    "openai": WritingPreset("OpenAI", "https://api.openai.com/v1", "gpt-4o-mini"),
    "qwen": WritingPreset("通义千问（中国大陆）", "https://dashscope.aliyuncs.com/compatible-mode/v1", "qwen-plus"),
}


def _token_count(value: Any) -> int:
    # Usage is optional metadata. Malformed counters must not discard a valid paid response.
    try:
        count = int(value or 0)
    except (TypeError, ValueError, OverflowError):
        return 0
    return count if 0 <= count <= 2_147_483_647 else 0


class ChatCompletionProvider:
    def __init__(self, api_key: str, model: str, provider: str) -> None:
        self.api_key = api_key
        self.model = model
        self.provider = provider

    async def generate_json(self, *, system_prompt: str, user_prompt: str, task_type: str) -> ProviderResult:
        preset = WRITING_PRESETS[self.provider]
        body: dict[str, Any] = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": f"{system_prompt}\n请输出一个 JSON 对象。"},
                {"role": "user", "content": user_prompt},
            ],
            "response_format": {"type": "json_object"},
            "temperature": 0.8,
        }
        if self.provider == "deepseek":
            body["thinking"] = {"type": "disabled"}
        elif self.provider == "qwen":
            body["enable_thinking"] = False
        try:
            async with httpx.AsyncClient(timeout=settings.request_timeout_seconds) as client:
                response = await client.post(
                    f"{preset.base_url.rstrip('/')}/chat/completions",
                    headers={"Authorization": f"Bearer {self.api_key}"},
                    json=body,
                )
                response.raise_for_status()
                data = response.json()
            content = data["choices"][0]["message"]["content"]
            payload = json.loads(_strip_json_fence(content))
            if not isinstance(payload, dict):
                raise ValueError("Expected a JSON object")
        except httpx.HTTPStatusError as exc:
            raise ProviderError(f"{preset.label} 调用失败（HTTP {exc.response.status_code}）") from exc
        except (httpx.HTTPError, KeyError, IndexError, AttributeError, TypeError, ValueError) as exc:
            raise ProviderError(f"{preset.label} 调用失败：{type(exc).__name__}") from exc
        usage = data.get("usage")
        if not isinstance(usage, dict):
            usage = {}
        return ProviderResult(
            payload=payload,
            model=self.model,
            input_tokens=_token_count(usage.get("prompt_tokens")),
            output_tokens=_token_count(usage.get("completion_tokens")),
            provider=self.provider,
        )


class DeepSeekProvider(ChatCompletionProvider):
    def __init__(self, api_key: str, model: str) -> None:
        super().__init__(api_key, model, "deepseek")


class DeepSeekSearchProvider:
    name = "deepseek"

    def __init__(self, api_key: str) -> None:
        self.api_key = api_key

    async def search(self, query: str, max_results: int = 5) -> SearchResponse:
        base = settings.deepseek_base_url.rstrip("/").removesuffix("/v1")
        if not query.strip() or len(query) > 128:
            raise ProviderError("DeepSeek 搜索词应为 1 至 128 个字符。")
        count = max(1, min(max_results, 5))
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                response = await client.post(
                    f"{base}/v1/tools/search",
                    headers={"Authorization": f"Bearer {self.api_key}"},
                    json={"query": query, "count": count, "need_content": False},
                )
                response.raise_for_status()
                data = response.json()
            if not isinstance(data, dict) or data.get("error") or not isinstance(data.get("results"), list):
                raise ProviderError("DeepSeek 搜索返回格式异常。")
            hits = []
            for item in data["results"][:count]:
                if not isinstance(item, dict):
                    continue
                score = float(item.get("rerank_score") or 0) / 3
                hits.append(SearchHit(
                    title=str(item.get("title") or "")[:240],
                    url=str(item.get("url") or "")[:1000],
                    content=str(item.get("summary") or item.get("snippet") or "")[:500],
                    score=score if math.isfinite(score) else 0.0,
                    published_at=published_time(item.get("date")),
                ))
            return SearchResponse(query, hits, response.headers.get("x-request-id"))
        except httpx.HTTPStatusError as exc:
            raise ProviderError(f"DeepSeek 搜索失败（HTTP {exc.response.status_code}）") from exc
        except httpx.ConnectError as exc:
            raise ProviderError("无法连接 DeepSeek 网页搜索，请检查网络或代理设置。") from exc
        except (httpx.HTTPError, ValueError, TypeError, OverflowError) as exc:
            raise ProviderError(f"DeepSeek 搜索失败：{type(exc).__name__}") from exc


class TavilySearchProvider:
    name = "tavily"

    def __init__(self, api_key: str, *, recent: bool = False) -> None:
        self.api_key = api_key
        self.recent = recent

    async def search(self, query: str, max_results: int = 5) -> SearchResponse:
        query = query.strip()[:399]
        max_results = max(1, min(int(max_results), 5))
        if not query:
            raise ProviderError("Tavily 搜索词不能为空")
        if not self.api_key:
            raise ProviderError("尚未配置 Tavily API Key")
        data: dict[str, Any]
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                response = await client.post(
                    f"{settings.tavily_base_url.rstrip('/')}/search",
                    headers={"Authorization": f"Bearer {self.api_key}"},
                    json={
                        "query": query,
                        "search_depth": "basic",
                        "max_results": max_results,
                        "include_answer": False,
                        "include_raw_content": False,
                        **({"time_range": "day", "include_published_date": True, "include_usage": True}
                           if self.recent else {}),
                    },
                )
                response.raise_for_status()
                data = response.json()
            return self._parse_response(data, query, max_results)
        except httpx.HTTPStatusError as exc:
            raise ProviderError(f"Tavily 调用失败（HTTP {exc.response.status_code}）") from exc
        except (httpx.HTTPError, ValueError, TypeError, OverflowError) as exc:
            raise ProviderError(f"Tavily 调用失败：{type(exc).__name__}") from exc

    @staticmethod
    def _parse_response(data: dict[str, Any], query: str, max_results: int) -> SearchResponse:
        if not isinstance(data, dict) or data.get("error") or not isinstance(data.get("results"), list):
            raise ProviderError("Tavily 返回格式异常，请检查密钥和服务配置。")
        hits = []
        for item in data["results"][:max_results]:
            if not isinstance(item, dict):
                continue
            score = float(item.get("score") or 0)
            hits.append(SearchHit(
                title=str(item.get("title") or "")[:240],
                url=str(item.get("url") or "")[:1000],
                content=str(item.get("content") or "")[:500],
                score=score if math.isfinite(score) else 0.0,
                published_at=published_time(item.get("published_date")),
            ))
        usage = data.get("usage") or {}
        credits = usage.get("credits") if isinstance(usage, dict) else None
        return SearchResponse(
            query=query,
            results=hits,
            request_id=str(data["request_id"]) if data.get("request_id") else None,
            usage_credits=int(credits) if isinstance(credits, (int, float)) else None,
        )


class PublicTrendSourceProvider:
    def __init__(
        self, search: SearchProvider, *others: SearchProvider,
        sections: tuple[str, ...] = DEFAULT_SECTIONS, now: datetime | None = None,
    ) -> None:
        self.searches = (search, *others)
        self.sections = sections
        self.now = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
        self.name = "+".join(engine.name for engine in self.searches)

    async def _collect_engine(self, engine: SearchProvider, platform: str | None = None) -> TrendCollectionResult:
        evidence: list[TrendEvidence] = []
        request_ids: list[str] = []
        credits = 0
        completed = 0
        error = None
        today = self.now.astimezone(CHINA_TIME).date()
        # Windows strftime may reject Chinese literals under a non-Chinese locale.
        date_label = f"{today.year:04d}年{today.month:02d}月{today.day:02d}日"
        for section in self.sections:
            query = (deepseek_trend_query(section, platform, today) if platform else
                     f"{date_label} {section} {SECTIONS[section]} 今日热搜 热议话题")
            try:
                response = await engine.search(query, max_results=5)
            except ProviderError as exc:
                label = f"DeepSeek · {platform}" if platform else engine.name
                error = f"{label} 在「{section}」停止：{exc}"
                break
            completed += 1
            if response.request_id:
                request_ids.append(response.request_id)
            credits += response.usage_credits or 0
            for hit in response.results:
                if not canonical_url(hit.url):
                    continue
                actual = trend_platform(hit.url)
                if platform and platform != actual:
                    continue
                evidence.append(TrendEvidence(
                    platform=actual, title=hit.title, url=hit.url,
                    snippet=hit.content, provider_score=hit.score, sections=(section,),
                    engines=(engine.name,), published_at=hit.published_at,
                ))
        return TrendCollectionResult(evidence, completed, request_ids, credits or None, error)

    async def collect_batches(self) -> list[TrendCollectionResult]:
        return await asyncio.gather(*(
            self._collect_engine(engine, platform)
            for engine in self.searches
            for platform in (DEEPSEEK_SITES if engine.name == "deepseek" else (None,))
        ))

    async def collect(self) -> TrendCollectionResult:
        batches = await self.collect_batches()
        errors = [batch.warning for batch in batches if batch.warning]
        result = TrendCollectionResult(
            evidence=shortlist([item for batch in batches for item in batch.evidence], self.sections, self.now),
            query_count=sum(batch.query_count for batch in batches),
            request_ids=[rid for batch in batches for rid in batch.request_ids],
            usage_credits=sum(batch.usage_credits or 0 for batch in batches) or None,
            warning="。".join(errors) or None,
        )
        if errors and (len(errors) == len(batches) or not result.evidence):
            raise TrendSourceError("。".join(errors), result)
        return result


# Older integrations instantiate the single-engine collector by this name.
TavilyTrendSourceProvider = PublicTrendSourceProvider


def get_app_setting(db: Session, key: str, default: Any = None) -> Any:
    record = db.get(AppSetting, key)
    return record.value if record else default


def resolve_writing_provider(provider: object) -> str:
    return provider if isinstance(provider, str) and provider in WRITING_PRESETS else "deepseek"


def active_writing_provider(db: Session) -> str:
    return resolve_writing_provider(get_app_setting(db, "writing_provider"))


def writing_model(db: Session, provider: str) -> str:
    if provider == "deepseek":
        return str(get_app_setting(db, "deepseek_model", settings.deepseek_model))
    return WRITING_PRESETS[provider].model


def build_llm_provider(db: Session, provider: str | None = None) -> LLMProvider:
    provider = provider or active_writing_provider(db)
    api_key = secret_store.get(provider)
    if not api_key:
        raise ProviderError("请在设置中为写作服务填写 API Key。")
    return ChatCompletionProvider(api_key, writing_model(db, provider), provider)


def build_search_provider() -> SearchProvider:
    api_key = secret_store.get("tavily")
    if not api_key:
        raise ProviderError("尚未配置 Tavily API Key")
    return TavilySearchProvider(api_key)


def build_deepseek_search_provider() -> DeepSeekSearchProvider:
    key = secret_store.get("deepseek")
    if not key:
        raise ProviderError("请在设置中填写 DeepSeek API Key，用于热点搜索与选题。")
    return DeepSeekSearchProvider(key)


async def probe_trend_platforms(section: str) -> list[dict[str, Any]]:
    collector = PublicTrendSourceProvider(build_deepseek_search_provider(), sections=(section,))
    batches = await collector.collect_batches()
    results = []
    for name, batch in zip(DEEPSEEK_SITES, batches, strict=True):
        pages = shortlist(batch.evidence, collector.sections, collector.now)
        results.append({
            "platform": name, "error": batch.warning, "count": len(pages),
            "sample": {"title": pages[0].title, "url": pages[0].url} if pages else None,
        })
    return results


def build_trend_source_provider(
    sections: tuple[str, ...] = DEFAULT_SECTIONS, now: datetime | None = None,
) -> TrendSourceProvider:
    engines: list[SearchProvider] = [build_deepseek_search_provider()]
    tavily = secret_store.get("tavily")
    if tavily:
        engines.append(TavilySearchProvider(tavily, recent=True))
    return PublicTrendSourceProvider(*engines, sections=sections, now=now)


def record_usage(db: Session, content_id: str | None, task_type: str, result: ProviderResult) -> None:
    db.add(
        ApiUsage(
            content_id=content_id,
            provider=result.provider,
            task_type=task_type,
            model_name=result.model,
            input_tokens=result.input_tokens,
            output_tokens=result.output_tokens,
            total_tokens=result.input_tokens + result.output_tokens,
        )
    )
