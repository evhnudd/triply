"""Ссылки на выбранные билеты и жильё."""

import sqlalchemy as sa

from alembic import op

revision = "0003_trip_booking_links"
down_revision = "0002_collaboration_budget"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("trips", sa.Column("flight_offer_url", sa.String(2083), nullable=True))
    op.add_column("trips", sa.Column("hotel_offer_url", sa.String(2083), nullable=True))


def downgrade() -> None:
    op.drop_column("trips", "hotel_offer_url")
    op.drop_column("trips", "flight_offer_url")
