"""Ставки для трёх уровней бюджета. Фиксированный снимок начальных данных."""

import sqlalchemy as sa

from alembic import op

revision = "0004_city_cost_profiles"
down_revision = "0003_trip_booking_links"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("CREATE TYPE cost_tier AS ENUM ('economy','standard','comfort')")
    op.execute("""
        CREATE TABLE city_cost_profiles (
            id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            city_name VARCHAR(120) NOT NULL,
            iata CHAR(3),
            center_lat NUMERIC(9,6) NOT NULL,
            center_lng NUMERIC(9,6) NOT NULL,
            tier cost_tier NOT NULL,
            stay_per_night NUMERIC(12,2) NOT NULL CHECK (stay_per_night >= 0),
            food_per_day NUMERIC(12,2) NOT NULL CHECK (food_per_day >= 0),
            local_transport_per_day NUMERIC(12,2) NOT NULL CHECK (local_transport_per_day >= 0),
            avg_ticket NUMERIC(12,2) NOT NULL CHECK (avg_ticket >= 0),
            UNIQUE(city_name, tier)
        )
    """)
    op.execute(sa.text("""
        INSERT INTO city_cost_profiles
            (city_name,iata,center_lat,center_lng,tier,stay_per_night,food_per_day,local_transport_per_day,avg_ticket)
        SELECT city, code, lat, lng, CAST(tier AS cost_tier), room*k, food*k, transit*k, ticket
        FROM (VALUES
            ('Калининград','KGD',54.7104,20.4522,2200,900,200,433.33),
            ('Москва','MOW',55.7558,37.6176,3200,1200,250,700),
            ('Санкт-Петербург','LED',59.9343,30.3351,2600,1050,230,700),
            ('Казань','KZN',55.7961,49.1064,2200,900,180,0),
            ('Нижний Новгород','GOJ',56.3269,44.0059,2100,950,180,0),
            ('Екатеринбург','SVX',56.8389,60.6057,2200,900,200,450),
            ('Сочи','AER',43.5855,39.7231,2700,1100,240,500),
            ('Ярославль','IAR',57.6261,39.8845,2000,850,150,350)
        ) AS base(city, code, lat, lng, room, food, transit, ticket)
        CROSS JOIN (VALUES ('economy',1.0), ('standard',1.35), ('comfort',1.8)) AS levels(tier,k)
    """))


def downgrade() -> None:
    op.drop_table("city_cost_profiles")
    op.execute("DROP TYPE cost_tier")
