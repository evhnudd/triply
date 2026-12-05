from decimal import ROUND_UP, Decimal
from math import cos, radians

from app.schemas.recommendations import Package, RecommendationIn, SuggestedDay, SuggestedPlace, Tier
from app.services.booking import booking_links
from app.services.budget_math import CENT, ZERO
from app.services.city_profiles import City

TIERS: dict[Tier, Decimal] = {
    "economy": Decimal("1.00"), "standard": Decimal("1.35"), "comfort": Decimal("1.80"),
}


def build_package(data: RecommendationIn, city: City, tier: Tier) -> Package:
    days = (data.end_date - data.start_date).days + 1
    people = data.travelers_count
    multiplier = TIERS[tier]
    reserve = (data.budget_limit * Decimal("0.10")).quantize(CENT, rounding=ROUND_UP)
    limit = data.budget_limit - reserve

    def scaled(value: int) -> Decimal:
        return (Decimal(value) * multiplier).quantize(CENT)

    lodging = data.accommodation_total
    if lodging is None:
        lodging = scaled(city.room * (days - 1) * ((people + 1) // 2))

    breakdown = {
        "flights": data.flights_total.quantize(CENT),
        "accommodation": lodging.quantize(CENT),
        "food": scaled(city.food * days * people),
        "transport": scaled(city.transit * days * people),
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
        tier=tier, total=sum(breakdown.values(), ZERO), reserve=reserve,
        shortfall=shortfall, breakdown=breakdown, days=schedule, booking=booking_links(data),
    )
