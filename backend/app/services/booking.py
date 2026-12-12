from urllib.parse import urlencode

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
}


def booking_links(data: RecommendationIn) -> dict[str, str | bool]:
    origin = AIRPORTS.get(data.origin.strip().lower())
    destination = AIRPORTS.get(data.destination_name.lower())
    flights = "https://www.aviasales.ru/"
    prefilled = bool(origin and destination and origin != destination and data.travelers_count <= 9)
    if prefilled:
        # Aviasales search links use IATA codes and day/month. The booking site displays the inferred year.
        flights += (
            f"search/{origin}{data.start_date:%d%m}{destination}{data.end_date:%d%m}{data.travelers_count}"
        )
    city = HOTEL_DESTINATIONS.get(data.destination_name)
    hotels = f"https://travel.yandex.ru/hotels/{city}/?" + urlencode({
        "checkinDate": data.start_date.isoformat(),
        "checkoutDate": data.end_date.isoformat(),
        "adults": data.travelers_count,
    }) if city else "https://travel.yandex.ru/hotels/"
    return {"flights": flights, "flights_prefilled": prefilled, "hotels": hotels}
