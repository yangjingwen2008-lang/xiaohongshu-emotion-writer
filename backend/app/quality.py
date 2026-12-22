"""Local manuscript checks. These functions do not call providers or persist review results."""
from difflib import SequenceMatcher
from typing import Any

from sqlalchemy.orm import Session

from .memory_retrieval import ngram_similarity, ordered_ngrams, search_versions
from .models import Artifact, Content, ContentVersion
from .schemas import OriginalityReport


def active_cultural_references(draft: Artifact, version: ContentVersion) -> list[dict[str, Any]]:
    article_text = f"{version.title}\n{version.body_text}"
    return [
        reference
        for reference in (draft.payload.get("cultural_references") or [])
        if isinstance(reference, dict)
        and any(
            term in article_text
            for field in ("quote", "text", "work", "title")
            if (term := str(reference.get(field) or "").strip())
        )
    ]


def local_originality(db: Session, content: Content, version: ContentVersion) -> OriginalityReport:
    candidates = search_versions(
        db,
        f"{version.title} {version.body_text}",
        exclude_content_id=content.id,
        limit=40,
    )
    matches: list[dict[str, Any]] = []
    max_body_ngram = 0.0
    max_body_sequence = 0.0
    max_title = 0.0
    max_opening = 0.0
    max_ending = 0.0
    max_scene_overlap = 0.0
    current_fingerprint = (version.metadata_json or {}).get("memory_fingerprint", {})
    current_scenes = set(current_fingerprint.get("scenes") or [])
    if candidates:
        body_tokens = set(ordered_ngrams(version.body_text))
        opening_tokens = set(ordered_ngrams(version.body_text[:240]))
        ending_tokens = set(ordered_ngrams(version.body_text[-240:]))
    for candidate in candidates:
        body_ngram = ngram_similarity(body_tokens, candidate.body_text)
        body_sequence = SequenceMatcher(None, version.body_text[:4000], candidate.body_text[:4000]).ratio()
        title_ratio = SequenceMatcher(None, version.title, candidate.title).ratio()
        opening_ratio = ngram_similarity(opening_tokens, candidate.body_text[:240])
        ending_ratio = ngram_similarity(ending_tokens, candidate.body_text[-240:])
        candidate_fingerprint = (candidate.metadata_json or {}).get("memory_fingerprint", {})
        candidate_scenes = set(candidate_fingerprint.get("scenes") or [])
        scene_overlap = (
            len(current_scenes & candidate_scenes) / len(current_scenes | candidate_scenes)
            if current_scenes and candidate_scenes else 0.0
        )
        max_body_ngram = max(max_body_ngram, body_ngram)
        max_body_sequence = max(max_body_sequence, body_sequence)
        max_title = max(max_title, title_ratio)
        max_opening = max(max_opening, opening_ratio)
        max_ending = max(max_ending, ending_ratio)
        max_scene_overlap = max(max_scene_overlap, scene_overlap)
        if body_ngram >= 0.25 or body_sequence >= 0.35 or title_ratio >= 0.65 or opening_ratio >= 0.45:
            matches.append(
                {
                    "content_id": candidate.content_id,
                    "version": candidate.version,
                    "title": candidate.title,
                    "title_similarity": round(title_ratio, 3),
                    "body_ngram_similarity": round(body_ngram, 3),
                    "body_sequence_similarity": round(body_sequence, 3),
                    "opening_similarity": round(opening_ratio, 3),
                    "ending_similarity": round(ending_ratio, 3),
                    "scene_overlap": round(scene_overlap, 3),
                }
            )
    passes = (
        max_body_ngram < 0.42
        and max_body_sequence < 0.55
        and max_title < 0.8
        and max_opening < 0.62
    )
    return OriginalityReport(
        local_history_completed=True,
        public_web_completed=False,
        xiaohongshu_public_completed=False,
        uncovered_sources=["公开网页（需 Tavily 并在下一阶段启用）", "需登录的小红书内容"],
        title_risk="高" if max_title >= 0.8 else "低",
        opening_risk=f"本地 FTS5 候选中的最高 n-gram 相似度 {max_opening:.1%}",
        structure_risk=f"正文 n-gram {max_body_ngram:.1%}；整体序列 {max_body_sequence:.1%}",
        metaphor_risk="检测中文字符 n-gram 和已保存意象标签；不宣称理解全部隐喻",
        scene_risk=f"已保存场景标签最高重合度 {max_scene_overlap:.1%}",
        ending_risk=f"结尾片段最高 n-gram 相似度 {max_ending:.1%}",
        matches=matches,
        suggestions=[] if passes else ["重新设计核心场景、结构与意象，不要只替换同义词"],
        passes_gate=passes,
    )
