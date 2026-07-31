"""add outbound API usage ledger

Revision ID: 5b8d2a6f130c
Revises: c572abf0d21e
Create Date: 2026-07-26 23:35:00
"""

from alembic import op
import sqlalchemy as sa


revision = "5b8d2a6f130c"
down_revision = "c572abf0d21e"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    if "api_usage_events" in sa.inspect(bind).get_table_names():
        return
    op.create_table(
        "api_usage_events",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("provider", sa.String(length=40), nullable=False),
        sa.Column("operation", sa.String(length=40), nullable=False),
        sa.Column("model_name", sa.String(length=150), nullable=True),
        sa.Column("session_id", sa.String(length=36), nullable=True),
        sa.Column("segment_id", sa.String(length=36), nullable=True),
        sa.Column("translation_id", sa.String(length=36), nullable=True),
        sa.Column("source_language", sa.String(length=20), nullable=True),
        sa.Column("target_language", sa.String(length=20), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("http_status", sa.Integer(), nullable=True),
        sa.Column("source_characters", sa.Integer(), nullable=False),
        sa.Column("request_characters", sa.Integer(), nullable=False),
        sa.Column("response_characters", sa.Integer(), nullable=False),
        sa.Column("request_bytes", sa.Integer(), nullable=False),
        sa.Column("response_bytes", sa.Integer(), nullable=False),
        sa.Column("prompt_tokens", sa.Integer(), nullable=True),
        sa.Column("completion_tokens", sa.Integer(), nullable=True),
        sa.Column("total_tokens", sa.Integer(), nullable=True),
        sa.Column("latency_ms", sa.Float(), nullable=False),
        sa.Column("error_type", sa.String(length=120), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_api_usage_events_created_at", "api_usage_events", ["created_at"])
    op.create_index(
        "ix_api_usage_provider_created",
        "api_usage_events",
        ["provider", "created_at"],
    )
    op.create_index(
        "ix_api_usage_session_created",
        "api_usage_events",
        ["session_id", "created_at"],
    )
    op.create_index(
        "ix_api_usage_status_created",
        "api_usage_events",
        ["status", "created_at"],
    )


def downgrade() -> None:
    op.drop_table("api_usage_events")
