"""Координаты из GeoNames, затем поиск небольших населённых пунктов через Photon."""

from functools import lru_cache
from threading import Lock

from geonamescache import GeonamesCache

from app.core.errors import ApiError
from app.services.city_profiles import CITIES, City
from app.services.geo import CachedGeo

_index_lock = Lock()


def key(name: str) -> str:
    return " ".join(name.casefold().replace("ё", "е").split())


_profiles = {key(name): name for name in CITIES}


@lru_cache(maxsize=1)
def _index():
    towns = GeonamesCache().get_cities().values()
    aliases = {}
    suggestions = {}
    for town in sorted(towns, key=lambda x: -x["population"]):
        name = town["name"]
        country = town["countrycode"]
        point = (country, town["latitude"], town["longitude"])
        for label in [name, *town["alternatenames"]]:
            if len(label) < 2 or not label[0].isalpha():
                continue
            normalized = key(label)
            cyrillic = "а" <= normalized[0] <= "я"
            if label == name or normalized[0].isascii() or cyrillic:
                place = aliases.setdefault(normalized, {}).setdefault(country, point)
                if (label == name or cyrillic) and normalized not in _profiles:
                    suggestions.setdefault((normalized, place), label)
    return aliases, suggestions


def index():
    with _index_lock:
        return _index()


def suggest(query: str) -> list[str]:
    prefix = key(query)
    matches = [name for name in CITIES if key(name).startswith(prefix)]
    if len(prefix) < 2:
        return matches
    _, names = index()
    options = {}
    for (normalized, point), name in names.items():
        if normalized.startswith(prefix):
            if point not in options or len(name) < len(options[point]):
                options[point] = name
    for point, name in sorted(options.items(), key=lambda item: key(item[1]) != prefix):
        country, lat, lng = point
        profile = local_profile(lat, lng)
        if profile:
            if profile not in matches:
                matches.append(profile)
        else:
            matches.append(f"{name}, {country}")
        if len(matches) >= 10:
            break
    return matches


def local_profile(lat, lng):
    for name, city in CITIES.items():
        if abs(lat - city.latitude) < 0.05 and abs(lng - city.longitude) < 0.05:
            return name
    return None


def resolve(name: str, geo: CachedGeo | None = None) -> City | None:
    normalized = key(name)
    if normalized in _profiles:
        return CITIES[_profiles[normalized]]
    label, _, code = normalized.partition(",")
    options = index()[0].get(label.strip(), {})
    point = options.get(code.strip().upper()) if code else next(iter(options.values()), None)
    if point:
        _, lat, lng = point
    elif geo is None:
        return None
    else:
        results = geo.cities(name)
        if not results:
            raise ApiError(422, "unknown_city", f"Город «{name}» не найден. Проверь название или уточни регион.")
        lat, lng = results[0]["lat"], results[0]["lng"]
    profile = local_profile(lat, lng)
    return CITIES[profile] if profile else City(lat, lng, places=())
