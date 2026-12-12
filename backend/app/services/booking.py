from urllib.parse import urlencode

from app.models import Trip
from app.schemas.recommendations import RecommendationIn

AIRPORTS = {
    "москва": "MOW",
    "санкт-петербург": "LED",
    "казань": "KZN",
    "калининград": "KGD",
    "нижний новгород": "GOJ",
    "екатеринбург": "SVX",
    "сочи": "AER",
    "ярославль": "IAR",
    "новосибирск": "OVB",
    "уфа": "UFA",
    "самара": "KUF",
    "пермь": "PEE",
    "красноярск": "KJA",
    "тюмень": "TJM",
    "мурманск": "MMK",
    "владивосток": "VVO",
    "анапа": "AAQ",
}


HOTEL_DESTINATIONS = {
    "Калининград": "kaliningrad",
    "Москва": "moscow",
    "Санкт-Петербург": "saint-petersburg",
    "Казань": "kazan",
    "Нижний Новгород": "nizhny-novgorod",
    "Екатеринбург": "yekaterinburg",
    "Сочи": "sochi",
    "Ярославль": "yaroslavl",
    "Анапа": "anapa",
    "Новосибирск": "novosibirsk",
    "Уфа": "ufa",
    "Самара": "samara",
    "Пермь": "perm",
    "Красноярск": "krasnoyarsk",
    "Тюмень": "tyumen",
    "Мурманск": "murmansk",
    "Владивосток": "vladivostok",
}


def city_key(value: str | None) -> str:
    return (value or "").strip().lower().removesuffix(", ru").strip()


def booking_links(data: RecommendationIn | Trip) -> dict[str, str | bool]:
    origin = AIRPORTS.get(city_key(data.origin))
    name = city_key(data.destination_name)
    destination = AIRPORTS.get(name)
    flights = "https://www.aviasales.ru/"
    prefilled = bool(origin and destination and origin != destination and data.travelers_count <= 9)
    if prefilled:
        # Aviasales search links use IATA codes and day/month. The booking site displays the inferred year.
        flights += (
            f"search/{origin}{data.start_date:%d%m}{destination}{data.end_date:%d%m}{data.travelers_count}"
        )
    city = next((slug for label, slug in HOTEL_DESTINATIONS.items() if label.lower() == name), None)
    if data.start_date == data.end_date:
        city = None
    hotels = f"https://travel.yandex.ru/hotels/{city}/?" + urlencode({
        "checkinDate": data.start_date.isoformat(),
        "checkoutDate": data.end_date.isoformat(),
        "adults": data.travelers_count,
    }) if city else "https://travel.yandex.ru/hotels/"
    return {"flights": flights, "flights_prefilled": prefilled, "hotels": hotels, "hotels_prefilled": bool(city)}
