from datetime import date
from typing import Literal

from pydantic import BaseModel, Field, HttpUrl, field_validator, model_validator

from app.schemas import MAX_TRIP_DAYS, Money, MoneyOut

Tier = Literal["economy", "standard", "comfort"]
Interest = Literal["culture", "nature", "city"]


class RecommendationIn(BaseModel):
    destination_name: str = Field(min_length=1, max_length=200)
    start_date: date
    end_date: date
    travelers_count: int = Field(ge=1, le=20)
    origin: str = Field(min_length=1, max_length=100)
    budget_limit: Money
    flights_total: Money | None = Field(default=None, description="Билеты на всю группу туда и обратно")
    accommodation_total: Money | None = Field(default=None, description="Стоимость жилья за весь срок для всех")
    flight_offer_url: HttpUrl | None = None
    hotel_offer_url: HttpUrl | None = None
    interests: set[Interest] = Field(default_factory=set)

    @field_validator("origin", "destination_name", mode="before")
    @classmethod
    def normalize_city(cls, value):
        return " ".join(value.split()) if isinstance(value, str) else value

    @model_validator(mode="after")
    def check_dates(self):
        if not 0 <= (self.end_date - self.start_date).days < MAX_TRIP_DAYS:
            raise ValueError(f"Даты должны образовывать поездку от 1 до {MAX_TRIP_DAYS} дней")
        return self


class ApplyIn(RecommendationIn):
    tier: Tier


class SuggestedPlace(BaseModel):
    name: str
    latitude: float
    longitude: float
    interest: Interest
    cost: MoneyOut


class SuggestedDay(BaseModel):
    day_number: int
    places: list[SuggestedPlace]


class BookingLinks(BaseModel):
    flights: str
    flights_prefilled: bool
    hotels: str


class Package(BaseModel):
    average_rates: bool
    tier: Tier
    total: MoneyOut
    reserve: MoneyOut
    shortfall: MoneyOut
    breakdown: dict[str, MoneyOut]
    days: list[SuggestedDay]
    booking: BookingLinks
    distance_km: int | None = None
    room_night: MoneyOut
    daily_food: MoneyOut
    daily_transit: MoneyOut
