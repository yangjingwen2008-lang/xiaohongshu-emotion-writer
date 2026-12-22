import json

from fastapi.testclient import TestClient

from backend.app import porcelain
from backend.app.archives import archive_session
from backend.app.config import settings
from backend.app.database import Base, SessionLocal, engine
from backend.app.main import app
from backend.app.models import AppSetting, Content, StyleArchive
from backend.app.memory_retrieval import search_versions
from backend.tests.test_orchestrator import FakeProvider
from backend.tests.test_style_training import FakeStyleProvider


def test_archives_scope_legacy_data_rules_training_and_cross_archive_writes(monkeypatch):
    inputs = {}

    class RecordingWriter(FakeProvider):
        async def generate_json(self, *, system_prompt, user_prompt, task_type):
            inputs[task_type] = json.loads(user_prompt)
            return await super().generate_json(system_prompt=system_prompt, user_prompt=user_prompt, task_type=task_type)

    monkeypatch.setattr("backend.app.orchestrator.build_llm_provider", lambda db: RecordingWriter())
    monkeypatch.setattr("backend.app.style_training.build_llm_provider", lambda db: FakeStyleProvider())
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        db.add(Content(theme="原有文章", emotion="想念"))
        db.add(AppSetting(key="writing_provider", value="qwen"))
        db.commit()
    with TestClient(app) as client:
        catalog = client.get("/api/style-archives").json()
        assert catalog == [{"id": "default", "name": "默认风格"},
                           {"id": porcelain.ARCHIVE_ID, "name": "薄瓷 · 日本文学"}]
        old = client.get("/api/contents").json()[0]
        response = client.post("/api/style-archives", json={"name": "  城市漫笔  "})
        assert response.status_code == 201 and response.json()["name"] == "城市漫笔"
        key = response.json()["id"]
        scope = {"archive": key}
        assert client.post("/api/style-archives", json={"name": "城市漫笔"}).status_code == 409
        assert client.post("/api/style-archives", json={"name": "  "}).status_code == 422
        assert client.get("/api/contents", params=scope).json() == []
        assert client.get("/api/contents", params={"archive": "missing"}).status_code == 404
        assert client.get(f"/api/contents/{old['id']}", params=scope).status_code == 404
        created = client.post("/api/contents", params=scope, json={"theme": "新档案文章", "emotion": "平静"}).json()
        assert client.get(f"/api/contents/{created['id']}").status_code == 404
        rules = {"core_rules": [f"观察街道的第 {i} 个细节" for i in range(8)], "confirm": True}
        assert client.post("/api/style-training/profile", json=rules, params=scope).json()["version"] == 1
        assert client.get("/api/style-training/profile").json()["version"] == 0
        proposal = client.post("/api/style-training/analyze", params=scope,
                               json={"article": "清早的窗台上还留着昨晚的雨水。" * 20, "source_type": "街头随笔"}).json()
        confirm_url = f"/api/style-training/proposals/{proposal['id']}/confirm"
        assert client.post(confirm_url).status_code == 400
        assert client.get("/api/style-training/proposals").json() == []
        assert client.post(confirm_url, params=scope).json()["status"] == "confirmed"
        profile = client.get("/api/style-training/profile", params=scope).json()
        assert profile["version"] == 2
        assert profile["rules"]["confirmed_training"][0]["proposal_id"] == proposal["id"]
        workflow = f"/api/contents/{created['id']}/workflow"
        assert client.post(f"{workflow}/plans", params=scope).status_code == 200
        trained_rule = proposal["analysis"]["preferred_patterns"][0]
        used = inputs["plan_generation"]["style_memory_used"]
        assert trained_rule in used
        assert f"节奏：{proposal['analysis']['rhythm_summary']}" in used
        assert f"结尾：{proposal['analysis']['ending_summary']}" in used
        assert f"避免：{proposal['analysis']['avoid_patterns'][0]}" in used
        assert client.post(f"{workflow}/select-plan", params=scope, json={"plan_id": "p1"}).status_code == 200
        assert client.post(f"{workflow}/detail-question", params=scope).status_code == 200
        assert trained_rule in inputs["detail_enrichment"]["style_memory_used"]
        assert client.post(f"/api/contents/{old['id']}/workflow/plans").status_code == 200
        assert trained_rule not in inputs["plan_generation"]["style_memory_used"]
        restored = client.post("/api/style-training/profile/rollback/1", params=scope, json={"confirm": True}).json()
        assert restored["version"] == 3 and not restored["rules"]["confirmed_training"]
        assert client.get("/api/style-training/profile/versions").json() == []
        sections = client.get("/api/editorial-constitution").json()["sections"]
        sections["core_principles"].append("只写当天的声音")
        assert client.post("/api/editorial-constitution", params=scope, json={
            "sections": sections, "change_note": "增加听觉规则", "confirm": True,
        }).json()["version"] == 1
        assert client.get("/api/editorial-constitution").json()["version"] == 0
        assert client.patch(f"/api/style-archives/{key}", json={"name": "街巷日记"}).status_code == 200
        assert client.get("/api/contents", params=scope).json()[0]["id"] == created["id"]
        assert client.get("/api/contents").json()[0]["theme"] == "原有文章"
        with archive_session(key) as db:
            assert db.get(AppSetting, "writing_provider").value == "qwen"
            assert search_versions(db, "街巷") == []


def test_porcelain_is_editable_and_used_for_planning_details_writing_and_review(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "data_dir", tmp_path)
    calls = {}

    class Writer(FakeProvider):
        async def generate_json(self, **kwargs):
            calls[kwargs["task_type"]] = json.loads(kwargs["user_prompt"])
            return await super().generate_json(**kwargs)

    monkeypatch.setattr("backend.app.orchestrator.build_llm_provider", lambda db: Writer())
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    scope = {"archive": porcelain.ARCHIVE_ID}
    with TestClient(app) as client:
        catalog = client.get("/api/style-archives").json()
        assert len(catalog) == 2 and client.get("/api/style-archives").json() == catalog
        profile = client.get("/api/style-training/profile", params=scope).json()
        boundary = client.get("/api/editorial-constitution", params=scope).json()
        assert profile["change_type"] == boundary["change_type"] == "preset"
        assert profile["version"] == boundary["version"] == 1
        assert profile["rules"] == {**porcelain.PROFILE, "confirmed_training": []}
        assert boundary["sections"] == porcelain.CONSTITUTION
        assert [len(group) for group in porcelain.PROFILE.values()] == [4, 2, 2]
        assert [len(group) for group in porcelain.CONSTITUTION.values()] == [6, 5, 5, 6]

        created = client.post("/api/contents", params=scope, json={"theme": "旧相册", "emotion": "怀念"}).json()
        url = f"/api/contents/{created['id']}"
        for step, data in (("plans", None), ("select-plan", {"plan_id": "p1"}), ("detail-question", None),
                           ("select-detail", {"mode": "real", "detail": "相纸的背面有铅笔印"}), ("draft", None)):
            assert client.post(f"{url}/workflow/{step}", params=scope, json=data).is_success
        assert client.post(f"{url}/quality", params=scope).is_success
        expected = [*porcelain.PROFILE["manual_preferences"],
                    *("避免：" + rule for rule in porcelain.PROFILE["manual_avoid_patterns"]),
                    *porcelain.PROFILE["core_rules"]]
        for task in ("plan_generation", "detail_enrichment", "draft_generation"):
            assert calls[task]["style_memory_used"] == expected
        for task in ("plan_generation", "draft_generation", "style_review"):
            assert calls[task]["editorial_constitution"]["sections"] == porcelain.CONSTITUTION
        assert calls["style_review"]["confirmed_style_profile"] == profile["rules"]
        assert client.get("/api/contents").json() == []
        assert client.get("/api/style-training/profile").json()["version"] == 0
        assert client.get("/api/editorial-constitution").json()["version"] == 0

        assert client.patch(f"/api/style-archives/{porcelain.ARCHIVE_ID}", json={"name": "我的薄瓷"}).is_success
        assert client.post("/api/style-training/profile", params=scope,
                           json={"core_rules": ["我自己改的规则"], "confirm": True}).json()["version"] == 2
        sections = {**porcelain.CONSTITUTION, "evaluation_dimensions": ["读出来是否自然？"]}
        assert client.post("/api/editorial-constitution", params=scope, json={
            "sections": sections, "change_note": "调整评估", "confirm": True,
        }).json()["version"] == 2
        # Simulate the next cold start against the same database.
        from backend.app.archives import _archive_engine
        _archive_engine.cache_clear()
        assert [item["name"] for item in client.get("/api/style-archives").json()] == ["默认风格", "我的薄瓷"]
        assert client.get("/api/style-training/profile", params=scope).json()["rules"]["core_rules"] == ["我自己改的规则"]
        assert client.get("/api/editorial-constitution", params=scope).json()["sections"] == sections
        assert len(client.get("/api/style-training/profile/versions", params=scope).json()) == 2
        assert len(client.get("/api/editorial-constitution/versions", params=scope).json()) == 3


def test_existing_porcelain_archive_is_not_duplicated_or_overwritten(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "data_dir", tmp_path)
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        existing = StyleArchive(name="薄瓷")
        db.add(existing)
        db.commit()
    with TestClient(app) as client:
        assert client.get("/api/style-archives").json() == [
            {"id": "default", "name": "默认风格"}, {"id": existing.id, "name": "薄瓷"},
        ]
        assert client.get("/api/style-training/profile", params={"archive": existing.id}).json()["version"] == 0
