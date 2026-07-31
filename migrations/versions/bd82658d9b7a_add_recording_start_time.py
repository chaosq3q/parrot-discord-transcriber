"""add recording start time

Revision ID: bd82658d9b7a
Revises: f3c17b7e4a20
Create Date: 2026-07-24 20:30:00
"""

from alembic import op
import sqlalchemy as sa


revision = "bd82658d9b7a"
down_revision = "f3c17b7e4a20"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    session_columns = {column["name"] for column in inspector.get_columns("sessions")}
    if "recording_started_at" not in session_columns:
        op.add_column(
            "sessions",
            sa.Column("recording_started_at", sa.DateTime(timezone=True), nullable=True),
        )
        op.execute(
            sa.text(
                "UPDATE sessions "
                "SET recording_started_at = started_at "
                "WHERE recording_enabled = 1"
            )
        )


def downgrade() -> None:
    op.drop_column("sessions", "recording_started_at")
