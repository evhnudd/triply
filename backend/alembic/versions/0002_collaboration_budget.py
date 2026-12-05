"""Приглашения, план бюджета и расходы для КТ-2."""

from alembic import op

revision = "0002_collaboration_budget"
down_revision = "0001_initial"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
    CREATE TYPE expense_category AS ENUM (
        'transport', 'accommodation', 'food', 'activities', 'shopping', 'other'
    );
    CREATE TABLE trip_invitations (
        id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        trip_id BIGINT NOT NULL REFERENCES trips (id) ON DELETE CASCADE,
        token_hash VARCHAR(64) NOT NULL UNIQUE,
        role trip_role NOT NULL CHECK (role <> 'owner'),
        expires_at TIMESTAMPTZ NOT NULL,
        revoked_at TIMESTAMPTZ
    );
    CREATE INDEX ix_trip_invitations_trip ON trip_invitations (trip_id, id);
    CREATE TABLE budget_plans (
        trip_id BIGINT NOT NULL REFERENCES trips (id) ON DELETE CASCADE,
        category expense_category NOT NULL,
        amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
        PRIMARY KEY (trip_id, category)
    );
    ALTER TABLE activities ADD CONSTRAINT uq_activities_id_trip UNIQUE (id, trip_id);
    CREATE TABLE expenses (
        id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        trip_id BIGINT NOT NULL REFERENCES trips (id) ON DELETE CASCADE,
        paid_by BIGINT NOT NULL,
        activity_id BIGINT,
        title VARCHAR(200) NOT NULL,
        category expense_category NOT NULL,
        amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (id, trip_id),
        FOREIGN KEY (trip_id, paid_by) REFERENCES trip_members (trip_id, user_id) DEFERRABLE INITIALLY DEFERRED,
        FOREIGN KEY (activity_id, trip_id) REFERENCES activities (id, trip_id)
            ON DELETE SET NULL (activity_id)
    );
    CREATE INDEX ix_expenses_trip ON expenses (trip_id, id);
    CREATE INDEX ix_expenses_activity ON expenses (activity_id, trip_id);
    CREATE TABLE expense_shares (
        expense_id BIGINT NOT NULL,
        trip_id BIGINT NOT NULL,
        user_id BIGINT NOT NULL,
        amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
        PRIMARY KEY (expense_id, user_id),
        FOREIGN KEY (expense_id, trip_id) REFERENCES expenses (id, trip_id) ON DELETE CASCADE,
        FOREIGN KEY (trip_id, user_id) REFERENCES trip_members (trip_id, user_id) DEFERRABLE INITIALLY DEFERRED
    );
    """)


def downgrade() -> None:
    op.execute("""
    DROP TABLE expense_shares, expenses, budget_plans, trip_invitations;
    ALTER TABLE activities DROP CONSTRAINT uq_activities_id_trip;
    DROP TYPE expense_category;
    """)
