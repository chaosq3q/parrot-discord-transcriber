"""add Mandarin pinyin viewer preference

Revision ID: c572abf0d21e
Revises: bd82658d9b7a
Create Date: 2026-07-26 23:15:00
"""

from alembic import op
import sqlalchemy as sa


revision = "c572abf0d21e"
down_revision = "bd82658d9b7a"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    columns = {
        column["name"]
        for column in sa.inspect(bind).get_columns("viewer_preferences")
    }
    if "show_mandarin_pinyin" not in columns:
        op.add_column(
            "viewer_preferences",
            sa.Column(
                "show_mandarin_pinyin",
                sa.Boolean(),
                nullable=False,
                server_default=sa.false(),
            ),
        )


def downgrade() -> None:
    bind = op.get_bind()
    columns = {
        column["name"]
        for column in sa.inspect(bind).get_columns("viewer_preferences")
    }
    if "show_mandarin_pinyin" in columns:
        op.drop_column("viewer_preferences", "show_mandarin_pinyin")
