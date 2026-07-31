"""add per-segment session recordings

Revision ID: f3c17b7e4a20
Revises: 69b15e610a2c
Create Date: 2026-07-24 16:30:00
"""

from alembic import op
import sqlalchemy as sa


revision = "f3c17b7e4a20"
down_revision = "69b15e610a2c"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    session_columns = {column["name"] for column in inspector.get_columns("sessions")}
    if "recording_enabled" not in session_columns:
        op.add_column(
            "sessions",
            sa.Column(
                "recording_enabled",
                sa.Boolean(),
                nullable=False,
                server_default=sa.true(),
            ),
        )
    if "recording_count" not in session_columns:
        op.add_column(
            "sessions",
            sa.Column("recording_count", sa.Integer(), nullable=False, server_default="0"),
        )
    if "audio_recordings" not in inspector.get_table_names():
        op.create_table(
            "audio_recordings",
            sa.Column("id", sa.String(length=36), nullable=False),
            sa.Column("session_id", sa.String(length=36), nullable=False),
            sa.Column("transcript_segment_id", sa.String(length=36), nullable=False),
            sa.Column("relative_path", sa.Text(), nullable=False),
            sa.Column("mime_type", sa.String(length=100), nullable=False),
            sa.Column("codec", sa.String(length=30), nullable=False),
            sa.Column("duration_ms", sa.Integer(), nullable=False),
            sa.Column("size_bytes", sa.Integer(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["session_id"], ["sessions.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(
                ["transcript_segment_id"],
                ["transcript_segments.id"],
                ondelete="CASCADE",
            ),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("transcript_segment_id"),
        )
    inspector = sa.inspect(bind)
    index_names = {
        index["name"] for index in inspector.get_indexes("audio_recordings")
    }
    session_index = op.f("ix_audio_recordings_session_id")
    segment_index = op.f("ix_audio_recordings_transcript_segment_id")
    if session_index not in index_names:
        op.create_index(
            session_index,
            "audio_recordings",
            ["session_id"],
            unique=False,
        )
    if segment_index not in index_names:
        op.create_index(
            segment_index,
            "audio_recordings",
            ["transcript_segment_id"],
            unique=True,
        )


def downgrade() -> None:
    op.drop_index(
        op.f("ix_audio_recordings_transcript_segment_id"),
        table_name="audio_recordings",
    )
    op.drop_index(op.f("ix_audio_recordings_session_id"), table_name="audio_recordings")
    op.drop_table("audio_recordings")
    op.drop_column("sessions", "recording_count")
    op.drop_column("sessions", "recording_enabled")
