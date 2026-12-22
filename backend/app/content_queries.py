"""Shared lookups for writing, covers, exports and publication records."""
from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Artifact, Content, ContentVersion


def has_version(db: Session, content_id: str) -> bool:
    return db.scalar(select(ContentVersion.id).where(ContentVersion.content_id == content_id).limit(1)) is not None


def latest_version(db: Session, content_id: str) -> ContentVersion | None:
    return db.scalar(
        select(ContentVersion)
        .where(ContentVersion.content_id == content_id)
        .order_by(ContentVersion.version.desc())
        .limit(1)
    )


def latest_artifact(
    db: Session, content_id: str, artifact_type: str, *, by_creation: bool = False,
) -> Artifact | None:
    # Preserve the ordering of each caller for older records with repeated version numbers.
    order = Artifact.created_at if by_creation else Artifact.version
    return db.scalar(
        select(Artifact)
        .where(Artifact.content_id == content_id, Artifact.artifact_type == artifact_type)
        .order_by(order.desc())
        .limit(1)
    )


def visible_artifacts(db: Session, content: Content) -> list[Artifact]:
    artifacts = list(
        db.scalars(select(Artifact).where(Artifact.content_id == content.id).order_by(Artifact.created_at, Artifact.version))
    )
    # Keep prior attempts for history and cache reuse, without offering stale choices after a failed request.
    if content.current_step in {"idea_intake", "plan_selection", "detail_enrichment", "draft_generation"}:
        selected = next((item for item in reversed(artifacts) if item.artifact_type == "SelectedPlan"), None)
        artifacts = [
            item for item in artifacts
            if (item.artifact_type != "NarrativePlanSet" or content.current_step != "idea_intake")
            and (item.artifact_type != "SelectedPlan" or (content.selected_plan_id and item == selected))
            and (item.artifact_type != "DetailQuestion" or (
                content.selected_plan_id and selected and selected.id in item.source_artifact_ids
            ))
            and (item.artifact_type != "SelectedDetail" or content.selected_detail)
        ]
    return artifacts


def draft_tags(draft: dict) -> list[str]:
    return [
        tag.lstrip("#")
        for group in ("core_tags", "trend_tags", "long_tail_tags")
        for tag in draft.get(group, [])
    ]
