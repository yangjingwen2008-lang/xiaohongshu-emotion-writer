import asyncio
import json as json_module
from datetime import datetime, timedelta, timezone

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from backend.app.database import Base, SessionLocal, engine
from backend.app.main import app
from backend.app.models import AppSetting, TrendSourceRecord
from backend.app.providers import PublicTrendSourceProvider, ProviderError, SearchHit, SearchResponse, TrendSourceError
from backend.app.trend_topics import (
    DEEPSEEK_SITES, SECTIONS, TrendEvidence, deepseek_trend_query, heat_signals, shortlist,
)
from backend.app.trends import TrendService, selected_sections


@pytest.fixture()
def client():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    return TestClient(app)


def test_dual_search_through_api_and_scheduled_reuse(client, test_credentials, monkeypatch):
    test_credentials.update(deepseek_api_key="ds-test", tavily_api_key="tv-test", openai_api_key="other")
    with SessionLocal() as db:
        db.add(AppSetting(key="writing_provider", value="openai"))
        db.commit()
    calls = []
    now = datetime.now(timezone.utc)
    published = (now - timedelta(hours=2)).isoformat()

    async def post(self, url, *, headers, json):
        calls.append((url, json))
        request = httpx.Request("POST", url)
        if url.endswith("/v1/tools/search"):
            assert headers["Authorization"] == "Bearer ds-test"
            assert json["need_content"] is False and json["count"] == 5
            assert "after:" in json["query"] and "site:" in json["query"]
            result = {"results": [
                {"title": "校园新规", "url": "https://m.weibo.cn/campus?utm_source=test",
                 "summary": "新规登上热搜第一，讨论量超2万", "date": published, "rerank_score": 0.3},
                {"title": "旧闻", "url": "https://m.weibo.cn/old", "snippet": "旧闻登上热搜",
                 "date": (now - timedelta(days=3)).isoformat()},
                {"title": "异常链接", "url": "javascript:alert(1)"},
            ]}
        elif url.endswith("/search"):
            assert headers["Authorization"] == "Bearer tv-test"
            assert json["time_range"] == "day" and json["include_published_date"]
            result = {"request_id": "tv-1", "usage": {"credits": 1}, "results": [
                {"title": "校园新规", "url": "https://m.weibo.cn/campus", "content": "校园新规发布", "score": 1},
                {"title": "AI 工具", "url": "https://b.test/ai", "content": "工具引起讨论",
                 "published_date": published, "score": 1},
            ]}
        else:
            assert url.endswith("/chat/completions") and headers["Authorization"] == "Bearer ds-test"
            payload = json_module.loads(json["messages"][1]["content"])
            if "sources" in payload:
                assert payload["sections"] == ["校园教育", "科技数码"]
                assert len(payload["sources"]) == 2
                pages = {page["title"]: page for page in payload["sources"]}
                assert pages["校园新规"]["engines"] == ["deepseek", "tavily"]
                assert pages["AI 工具"]["published_at"] == published
                output = {"summary": "有两条讨论", "candidates": [
                    {"title": title, "source_ids": [pages[title]["source_id"], "invented"],
                     "trend_signal": "正在讨论", "trend_basis": "可查讨论依据", "confidence": "中",
                     "data_limitations": "有限公开摘要"} for title in ("AI 工具", "校园新规")
                ]}
            else:
                assert [item["title"] for item in payload["trend_candidates"]] == ["校园新规", "AI 工具"]
                output = {"candidates": [
                    {"scout_candidate_index": i, "title": f"选题 {i}", "emotion": "期待",
                     "female_emotional_angle": "在教室里发呆", "account_fit": "高", "homogeneity_risk": "中",
                     "rewrite_logic": "把讨论转化为个体经历"} for i in (1, 0)
                ]}
            result = {"choices": [{"message": {"content": json_module.dumps(output)}}]}
        return httpx.Response(200, request=request, json=result)

    monkeypatch.setattr(httpx.AsyncClient, "post", post)
    scope = ["校园教育", "科技数码"]
    assert client.get("/api/trends/sections").json()["deepseek_platforms"] == ["微博", "X", "今日头条", "抖音"]
    response = client.post("/api/trends/refresh", json={"sections": scope})
    assert response.status_code == 200, response.text
    run = response.json()
    assert run["provider"] == "deepseek+tavily" and run["query_count"] == 10
    assert run["usage_credits"] == 2 and run["candidate_count"] == 2 and run["source_count"] == 2
    assert client.get("/api/trends/sections").json()["selected"] == scope
    candidates = client.get("/api/trends/candidates").json()
    assert [c["title"] for c in candidates] == ["选题 0", "选题 1"]
    assert len(candidates[0]["source_ids"]) == 1
    assert candidates[0]["source_links"][0]["engines"] == ["deepseek", "tavily"]
    assert candidates[1]["source_links"][0]["engines"] == ["tavily"]
    with SessionLocal() as db:
        assert len(db.scalars(select(TrendSourceRecord)).all()) == 2
        db.info["archive"] = "different"
        assert selected_sections(db) != tuple(scope)
        db.info.clear()
        asyncio.run(TrendService(db).refresh(trigger="scheduled", now=now))
    assert len(calls) == 24
    for section in scope:
        assert sum(section in body.get("query", "") for _, body in calls) == 10


def test_scope_validation_and_missing_key(client):
    scope = client.get("/api/trends/sections").json()
    for sections in ([], ["校园教育", "校园教育"], scope["options"][:4], ["未知"]):
        assert client.post("/api/trends/refresh", json={"sections": sections}).status_code == 422
    assert "DeepSeek" in client.post("/api/trends/refresh").json()["detail"]


@pytest.mark.asyncio
async def test_engine_failure_keeps_other_engine_results_and_warns():
    class Broken:
        name = "deepseek"

        async def search(self, query, max_results):
            raise ProviderError("不可用")

    class Working:
        name = "tavily"

        async def search(self, query, max_results):
            return SearchResponse(query, [SearchHit("新话题", "https://a.test", "话题讨论", .2)])

    result = await PublicTrendSourceProvider(Broken(), Working(), sections=("影视娱乐",)).collect()
    assert result.query_count == 1 and "DeepSeek" in result.warning
    assert result.evidence[0].engines == ("tavily",)
    with pytest.raises(TrendSourceError):
        await PublicTrendSourceProvider(Broken(), Broken()).collect()


def test_shortlist_reserves_space_for_each_section_and_prioritizes_engagement():
    assert heat_signals("2.4万条评论") > heat_signals("有100条评论")
    assert heat_signals("搜索相关度 0.98") == (False, 0)
    now = datetime.now(timezone.utc)
    items = [TrendEvidence("网页", str(i), f"https://a.test/{i}", "新话题", 1, ("文化阅读",)) for i in range(18)]
    items.append(TrendEvidence("网页", "阅读", "https://b.test", "点赞数突破3万", .1, ("文化阅读",)))
    items.append(TrendEvidence("网页", "比赛", "https://c.test", "新话题", .1, ("体育赛事",)))
    picked = shortlist(items, ("文化阅读", "体育赛事"), now)
    assert len(picked) == 15 and [hit.title for hit in picked[:2]] == ["阅读", "比赛"]


@pytest.mark.parametrize("section", SECTIONS)
def test_all_sections_cover_the_requested_sites_without_truncating_filters(section):
    today = datetime(2026, 1, 1).date()
    for platform, domains in DEEPSEEK_SITES.items():
        query = deepseek_trend_query(section, platform, today)
        assert section in query and len(query) <= 128
        assert " OR ".join("site:" + domain for domain in domains) in query
        assert query.endswith("after:2025-12-31")
        if platform == "X":
            assert "trending" in query


def test_probe_uses_real_adapter_filters_sites_and_keeps_the_archive_unchanged(client, test_credentials, monkeypatch):
    from backend.app.models import TrendRefreshRun

    test_credentials.update(deepseek_api_key="ds-test", tavily_api_key="tv-test")
    prior = client.get("/api/trends/sections").json()
    requested = []
    sites = {
        "weibo.com": "https://m.weibo.cn/detail/42",
        "x.com": "https://mobile.twitter.com/topic/status/42",
        "toutiao.com": "https://www.toutiao.com/article/42",
        "douyin.com": "https://www.douyin.com/video/42",
    }

    async def post(self, url, *, headers, json):
        assert url.endswith("/v1/tools/search") and headers["Authorization"] == "Bearer ds-test"
        assert "科技数码" in json["query"] and json["need_content"] is False
        site = next(host for host in sites if f"site:{host}" in json["query"])
        requested.append(site)
        return httpx.Response(200, request=httpx.Request("POST", url), json={"results": [
            {"title": "来源", "url": sites[site], "snippet": "讨论量超1万"},
            {"title": "重发", "url": sites[site] + "?utm_campaign=demo"},
            {"title": "仿冒域名", "url": f"https://{site}.example.org/1"},
            {"title": "域名后缀", "url": f"https://not{site}/1"},
            {"title": "错误平台", "url": "https://weibo.com/extra" if site == "x.com" else "https://x.com/extra"},
        ]})

    monkeypatch.setattr(httpx.AsyncClient, "post", post)
    response = client.post("/api/trends/test-search", params={"section": "科技数码"})
    assert response.status_code == 200
    rows = response.json()
    assert {row["platform"]: row["count"] for row in rows} == {"微博": 1, "X": 1, "今日头条": 1, "抖音": 1}
    assert {row["sample"]["url"] for row in rows} == set(sites.values())
    assert client.post("/api/trends/test-search", params={"section": "科技数码 site:example.com"}).status_code == 422
    assert sorted(requested) == sorted(sites)
    assert client.get("/api/trends/sections").json() == prior
    with SessionLocal() as db:
        assert db.scalar(select(TrendRefreshRun)) is None
        assert db.scalar(select(TrendSourceRecord)) is None


def test_probe_distinguishes_empty_results_from_connection_failure(client, test_credentials, monkeypatch):
    test_credentials["deepseek_api_key"] = "ds-test"

    async def post(self, url, *, headers, json):
        if "site:x.com" in json["query"]:
            raise httpx.ConnectError("private error detail")
        return httpx.Response(200, request=httpx.Request("POST", url), json={"results": []})

    monkeypatch.setattr(httpx.AsyncClient, "post", post)
    response = client.post("/api/trends/test-search", params={"section": "情感关系"})
    assert response.status_code == 200 and "private error detail" not in response.text
    for row in response.json():
        assert row["count"] == 0 and row["sample"] is None
        if row["platform"] == "X":
            assert "无法连接" in row["error"]
        else:
            assert row["error"] is None


@pytest.mark.asyncio
async def test_partial_platform_failure_stops_only_that_platform():
    class Search:
        name = "deepseek"
        queries = []

        async def search(self, query, max_results):
            self.queries.append(query)
            if "site:x.com" in query:
                raise ProviderError("HTTP 429")
            host = query.split("site:")[1].split()[0]
            return SearchResponse(query, [SearchHit("新闻", f"https://{host}/42", "今日热议", .7)])

    search = Search()
    result = await PublicTrendSourceProvider(search, sections=("体育赛事", "情感关系")).collect()
    assert len(search.queries) == 7 and result.query_count == 6
    assert "HTTP 429" in result.warning and "X" in result.warning
    assert {page.platform for page in result.evidence} == {"微博", "今日头条", "抖音"}
    assert all(page.sections == ("体育赛事", "情感关系") for page in result.evidence)


def test_shortlist_keeps_all_four_platforms_when_one_has_most_results():
    items = [TrendEvidence("微博", "话题", f"https://weibo.com/{i}", "登上热搜", 1, ("社会民生",)) for i in range(20)]
    for label, domains in DEEPSEEK_SITES.items():
        items.append(TrendEvidence(label, "话题", f"https://{domains[0]}/hot", "讨论", .2, ("社会民生",)))
    picked = shortlist(items, ("社会民生",), datetime.now(timezone.utc))
    assert {item.platform for item in picked[:4]} == set(DEEPSEEK_SITES)
    assert len(picked) == 15
