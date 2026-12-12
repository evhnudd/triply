from dataclasses import dataclass
from decimal import ROUND_UP, Decimal
from math import asin, cos, radians, sin, sqrt

from app.schemas.recommendations import Package, RecommendationIn, SuggestedDay, SuggestedPlace, Tier
from app.services.booking import booking_links
from app.services.budget_math import CENT, ZERO
from app.services.city_profiles import City

TIERS: dict[Tier, Decimal] = {
    "economy": Decimal("1.00"), "standard": Decimal("1.35"), "comfort": Decimal("1.80"),
}


@dataclass(frozen=True)
class Rates:
    room: Decimal
    food: Decimal
    transit: Decimal


def route_distance(origin: City, destination: City) -> int:
    lat1, lat2 = radians(origin.latitude), radians(destination.latitude)
    longitude = radians(destination.longitude - origin.longitude)
    chord = sin((lat2 - lat1) / 2) ** 2 + cos(lat1) * cos(lat2) * sin(longitude / 2) ** 2
    return round(12742 * asin(sqrt(min(1, chord))))


def build_package(data: RecommendationIn, city: City, tier: Tier, origin: City | None, rates: Rates) -> Package:
    days = (data.end_date - data.start_date).days + 1
    people = data.travelers_count
    reserve = (data.budget_limit * Decimal("0.10")).quantize(CENT, rounding=ROUND_UP)
    limit = data.budget_limit - reserve

    lodging = data.accommodation_total
    if lodging is None:
        lodging = rates.room * (days - 1) * ((people + 1) // 2)

    flights = data.flights_total
    distance = None
    if flights is None and origin is not None:
        distance = route_distance(origin, city)
        # Offline planning assumption, per passenger and direction. No live fare feed.
        flights = Decimal((1800 + 3 * distance) * 2 * people) if distance else ZERO

    breakdown = {
        "flights": flights.quantize(CENT),
        "accommodation": lodging.quantize(CENT),
        "food": rates.food * days * people,
        "transport": rates.transit * days * people,
        "activities": ZERO,
    }
    fixed = sum(breakdown.values(), ZERO)
    shortfall = max(ZERO, fixed - limit)
    places = []
    available = limit - fixed
    if not shortfall:
        candidates = sorted(city.places, key=lambda place: (place[3] not in data.interests, place[4] != 0))
        for name, lat, lng, interest, price in candidates:
            cost = Decimal(price * people).quantize(CENT)
            if cost <= available and len(places) < days * 3:
                places.append(SuggestedPlace(name=name, latitude=lat, longitude=lng, interest=interest, cost=cost))
                available -= cost
                breakdown["activities"] += cost

    ordered = []
    latitude, longitude = city.latitude, city.longitude
    longitude_factor = cos(radians(city.latitude))
    while places:
        closest = min(
            places,
            key=lambda place: (place.latitude - latitude) ** 2
            + ((place.longitude - longitude) * longitude_factor) ** 2,
        )
        places.remove(closest)
        ordered.append(closest)
        latitude, longitude = closest.latitude, closest.longitude

    per_day, extra = divmod(len(ordered), days)
    schedule = []
    offset = 0
    for index in range(days):
        count = per_day + (index < extra)
        schedule.append(SuggestedDay(day_number=index + 1, places=ordered[offset:offset + count]))
        offset += count

    return Package(
        average_rates=not city.places,
        tier=tier, total=sum(breakdown.values(), ZERO), reserve=reserve,
        shortfall=shortfall, breakdown=breakdown, days=schedule, booking=booking_links(data),
        distance_km=distance, room_night=rates.room,
        daily_food=rates.food, daily_transit=rates.transit,
    )
