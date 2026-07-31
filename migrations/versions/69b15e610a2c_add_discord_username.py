"""add Discord username to speakers

Revision ID: 69b15e610a2c
Revises: 284d5f47dbc8
Create Date: 2026-07-24 11:21:00
"""

from alembic import op
import sqlalchemy as sa


revision = "69b15e610a2c"
down_revision = "284d5f47dbc8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("speakers", sa.Column("username", sa.String(length=200), nullable=True))


def downgrade() -> None:
    op.drop_column("speakers", "username")
