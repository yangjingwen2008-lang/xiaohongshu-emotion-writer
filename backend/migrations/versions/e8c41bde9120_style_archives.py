"""Named writing archives. The original database remains the default archive."""
import sqlalchemy as sa
from alembic import op

revision = "e8c41bde9120"
down_revision = "d6f8a0b2c416"
branch_labels = None
depends_on = None


def upgrade() -> None:
    if not sa.inspect(op.get_bind()).has_table("style_archives"):
        op.create_table(
            "style_archives",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("name", sa.String(60, collation="NOCASE"), nullable=False, unique=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
    op.execute("INSERT OR IGNORE INTO style_archives (id, name, created_at) VALUES ('default', '默认风格', CURRENT_TIMESTAMP)")


def downgrade() -> None:
    op.drop_table("style_archives")
