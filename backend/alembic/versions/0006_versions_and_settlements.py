"""Версии маршрута и бюджета, возвраты между участниками."""

from alembic import op

revision = "0006_versions_and_settlements"
down_revision = "0005_trip_origin"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
    ALTER TABLE trips ADD COLUMN plan_version BIGINT NOT NULL DEFAULT 1,
                      ADD COLUMN budget_version BIGINT NOT NULL DEFAULT 1;
    CREATE TABLE settlements (
        id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        trip_id BIGINT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
        from_user_id BIGINT NOT NULL,
        to_user_id BIGINT NOT NULL,
        amount NUMERIC(20,2) NOT NULL CHECK (amount > 0),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CHECK (from_user_id <> to_user_id),
        FOREIGN KEY (trip_id, from_user_id) REFERENCES trip_members(trip_id, user_id) DEFERRABLE INITIALLY DEFERRED,
        FOREIGN KEY (trip_id, to_user_id) REFERENCES trip_members(trip_id, user_id) DEFERRABLE INITIALLY DEFERRED
    );
    CREATE INDEX ix_settlements_trip ON settlements(trip_id, id);
    """)


def downgrade() -> None:
    op.execute("""
    DROP TABLE settlements;
    ALTER TABLE trips DROP COLUMN plan_version, DROP COLUMN budget_version;
    """)
