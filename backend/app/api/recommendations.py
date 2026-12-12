from decimal import Decimal

from fastapi import APIRouter, Query
from sqlalchemy import func, select

from app.api.geo import Provider
from app.api.trips import build_detail
from app.core.deps import CurrentUser, DbSession
from app.core.errors import ApiError
from app.models import (
    Activity,
    BudgetPlan,
    CityCostProfile,
    ExpenseCategory,
    ItineraryDay,
    Place,
    PlaceCategory,
    Trip,
    TripMember,
    TripRole,
)
from app.schemas import TripDetail
from app.schemas.recommendations import ApplyIn, BookingLinks, Package, RecommendationIn
from app.services.booking import booking_links
from app.services.city_profiles import CITIES, City
from app.services.geo import CachedGeo
from app.services.locations import resolve, suggest
from app.services.recommender import TIERS, Rates, build_package
from app.services.trips import create_days

router = APIRouter(tags=["Подбор поездки"])


def rates_for(db: DbSession, city: City) -> dict[str, Rates]:
    profile = CityCostProfile
    name = next((name for name, item in CITIES.items() if city == item), None)
    if name:
        rows = db.scalars(select(profile).where(profile.city_name == name))
        return {r.tier: Rates(r.stay_per_night, r.food_per_day, r.local_transport_per_day) for r in rows}
    fields = (profile.stay_per_night, profile.food_per_day, profile.local_transport_per_day)
    base = db.execute(select(*(func.avg(f) for f in fields)).where(profile.tier == "economy")).one()
    return {tier: Rates(*(round(rate) * factor for rate in base)) for tier, factor in TIERS.items()}


def route(data: RecommendationIn, db: DbSession, provider: Provider) -> tuple[City | None, City]:
    geo = CachedGeo(db, provider)
    origin = resolve(data.origin, geo) if data.flights_total is None else None
    city = resolve(data.destination_name, geo)
    if city == origin:
        raise ApiError(422, "same_city", "Укажи разные города отправления и назначения.")
    return origin, city


@router.get("/recommendations/cities", response_model=list[str])
def cities(user: CurrentUser, q: str = Query("", max_length=100)):
    return suggest(q) if q else list(CITIES)


@router.post("/recommendations/booking", response_model=BookingLinks)
def booking(data: RecommendationIn, user: CurrentUser):
    return booking_links(data)


@router.post("/recommendations", response_model=list[Package])
def recommendations(data: RecommendationIn, user: CurrentUser, db: DbSession, provider: Provider):
    origin, city = route(data, db, provider)
    rates = rates_for(db, city)
    return [build_package(data, city, tier, origin, rates[tier]) for tier in TIERS]


@router.post("/recommendations/apply", response_model=TripDetail, status_code=201)
def apply_package(data: ApplyIn, user: CurrentUser, db: DbSession, provider: Provider):
    origin, city = route(data, db, provider)
    package = build_package(data, city, data.tier, origin, rates_for(db, city)[data.tier])
    if package.shortfall:
        raise ApiError(422, "over_budget", "Пакет превышает бюджет с учётом резерва")

    trip = Trip(
        title=f"Поездка в {data.destination_name}"[:120], destination_name=data.destination_name,
        description=f"Город отправления — {data.origin}",
        start_date=data.start_date, end_date=data.end_date, travelers_count=data.travelers_count,
        flight_offer_url=str(data.flight_offer_url) if data.flight_offer_url else None,
        hotel_offer_url=str(data.hotel_offer_url) if data.hotel_offer_url else None,
        budget_limit=data.budget_limit, center_lat=Decimal(str(city.latitude)), center_lng=Decimal(str(city.longitude)),
    )
    db.add(trip)
    db.flush()
    db.add(TripMember(trip_id=trip.id, user_id=user.id, role=TripRole.owner))
    create_days(db, trip)
    db.flush()
    days = db.scalars(select(ItineraryDay).where(ItineraryDay.trip_id == trip.id).order_by(ItineraryDay.day_date)).all()
    for day, suggested in zip(days, package.days, strict=True):
        for position, candidate in enumerate(suggested.places):
            place = Place(
                trip_id=trip.id, name=candidate.name, lat=Decimal(str(candidate.latitude)),
                lng=Decimal(str(candidate.longitude)), created_by=user.id,
                category=PlaceCategory.nature if candidate.interest == "nature" else PlaceCategory.sight,
            )
            db.add(place)
            db.flush()
            db.add(Activity(
                trip_id=trip.id, day_id=day.id, place_id=place.id, title=place.name,
                position=position, estimated_cost=candidate.cost, created_by=user.id,
            ))

    for category in ("accommodation", "food", "transport", "activities"):
        amount = package.breakdown[category]
        if category == "transport":
            amount += package.breakdown["flights"]
        db.add(BudgetPlan(trip_id=trip.id, category=ExpenseCategory(category), amount=amount))

    db.commit()
    return build_detail(db, trip, TripRole.owner)
