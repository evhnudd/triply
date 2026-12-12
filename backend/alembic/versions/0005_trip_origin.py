"""Хранить город отправления отдельно от пользовательского описания."""

import sqlalchemy as sa

from alembic import op

revision = "0005_trip_origin"
down_revision = "0004_city_cost_profiles"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("trips", sa.Column("origin", sa.String(100)))
    op.execute("""
        UPDATE trips SET origin = substring(description FROM '^Город отправления — (.{1,100})$')
        WHERE description LIKE 'Город отправления — %'
    """)


def downgrade() -> None:
    op.drop_column("trips", "origin")
