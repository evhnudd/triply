"""Travel-time routing against public OpenStreetMap OSRM profiles, with an offline fallback."""

import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from math import asin, ceil, cos, isfinite, radians, sin, sqrt
from typing import Literal
from urllib.parse import urlencode

import httpx
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import ExternalCache

Mode = Literal["walk", "taxi"]
Point = tuple[float, float]


@dataclass(frozen=True)
class Road:
    geometry: list[list[float]]
    legs: list[tuple[float, float]]  # meters, seconds


def distance(a: Point, b: Point) -> float:
    lat_a, lat_b = radians(a[0]), radians(b[0])
    delta = sin((lat_b - lat_a) / 2) ** 2 + cos(lat_a) * cos(lat_b) * sin(radians(b[1] - a[1]) / 2) ** 2
    return 12_742_000 * asin(sqrt(min(1, delta)))


class Router:
    def get(self, points: list[Point], mode: Mode, action: str) -> dict | None:
        if not settings.routing_url:
            return None
        profile = "foot" if mode == "walk" else "car"
        coords = ";".join(f"{lng:.6f},{lat:.6f}" for lat, lng in points)
        params = {"overview": "full", "geometries": "geojson"} if action == "route" else {"annotations": "duration"}
        try:
            response = httpx.get(
                f"{settings.routing_url.rstrip('/')}/routed-{profile}/{action}/v1/driving/{coords}",
                params=params, timeout=3.0, headers={"User-Agent": settings.geo_user_agent},
            )
            response.raise_for_status()
            payload = response.json()
            return payload if isinstance(payload, dict) and payload.get("code") == "Ok" else None
        except (httpx.HTTPError, ValueError):
            return None


def get_router() -> Router:
    return Router()


def valid_metric(value) -> bool:
    return isinstance(value, (int, float)) and isfinite(value) and value >= 0


def parse_matrix(payload: dict | None, size: int) -> list[list[float]] | None:
    rows = (payload or {}).get("durations")
    if not isinstance(rows, list) or len(rows) != size:
        return None
    if not all(isinstance(row, list) and len(row) == size and all(map(valid_metric, row)) for row in rows):
        return None
    return rows


def parse_road(payload: dict | None, size: int) -> Road | None:
    try:
        route = payload["routes"][0]
        geometry = route["geometry"]["coordinates"]
        legs = [(leg["distance"], leg["duration"]) for leg in route["legs"]]
        if len(legs) == size - 1 and len(geometry) >= 2 and all(
            valid_metric(meters) and valid_metric(seconds) for meters, seconds in legs
        ) and all(len(point) == 2 and -180 <= point[0] <= 180 and -90 <= point[1] <= 90 for point in geometry):
            return Road(geometry, legs)
    except (KeyError, IndexError, TypeError):
        pass
    return None


def optimal_order(matrix: list[list[float]]) -> tuple[int, ...]:
    """Shortest open path with fixed first stop. Use the nearest next stop above 10 points."""
    size = len(matrix)
    if size > 10:
        remaining = set(range(1, size))
        order = [0]
        while remaining:
            next_stop = min(remaining, key=lambda stop: (matrix[order[-1]][stop], stop))
            remaining.remove(next_stop)
            order.append(next_stop)
        return tuple(order)
    states = {(1, 0): (0.0, (0,))}
    for mask in range(1, 1 << size, 2):
        for end in range(size):
            entry = states.get((mask, end))
            if entry is None:
                continue
            cost, path = entry
            for target in range(1, size):
                if mask & (1 << target):
                    continue
                key = (mask | (1 << target), target)
                candidate = (cost + matrix[end][target], (*path, target))
                if key not in states or candidate < states[key]:
                    states[key] = candidate
    complete = (1 << size) - 1
    return min(states[complete, i] for i in range(1, size))[1]


def option(mode: str, meters: float, seconds: float, cost: int, estimated: bool) -> dict:
    return {
        "mode": mode, "distance_km": round(meters / 1000, 2),
        "minutes": max(1, ceil(seconds / 60)), "cost_rub": cost, "estimated": estimated,
    }


def plan_route(router: Router, points: list[Point], mode: Mode, optimize: bool, travelers: int) -> dict:
    size = len(points)
    matrix = parse_matrix(router.get(points, mode, "table"), size) if optimize and size > 2 else None
    order = tuple(range(size))
    if optimize:
        order = optimal_order(matrix or [[distance(a, b) for b in points] for a in points])
    points = [points[index] for index in order]
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda profile: router.get(points, profile, "route"), ("walk", "taxi")))
    walk, car = (parse_road(payload, size) for payload in results)
    legs = []
    for index, (start, end) in enumerate(zip(points, points[1:], strict=False)):
        direct = distance(start, end)
        walk_meters, walk_seconds = walk.legs[index] if walk else (direct * 1.25, direct * 1.25 / 1.25)
        car_meters, car_seconds = car.legs[index] if car else (direct * 1.35, direct * 1.35 / 7)
        taxi = (180 + ceil(car_meters / 1000 * 28)) * ceil(travelers / 4)
        links = urlencode({"rtext": f"{start[0]},{start[1]}~{end[0]},{end[1]}", "rtt": "mt"})
        legs.append({
            "options": [
                option("walk", walk_meters, walk_seconds, 0, walk is None),
                option("transit", car_meters, car_seconds * 1.5 + 480, 55 * travelers, True),
                option("taxi", car_meters, car_seconds, taxi, car is None),
            ],
            "transit_url": "https://yandex.ru/maps/?" + links,
        })
    selected = walk if mode == "walk" else car
    geometry = selected.geometry if selected else [[lng, lat] for lat, lng in points]
    optimized_by = "time" if matrix else "distance"
    return {
        "order": order, "legs": legs, "geometry": geometry,
        "geometry_estimated": selected is None, "optimized_by": optimized_by if optimize else None,
        "approximate_order": optimize and size > 10,
    }


def cached_route(db: Session, router: Router, points: list[Point], mode: Mode, optimize: bool, travelers: int) -> dict:
    data = json.dumps(["route-v1", points, mode, optimize, travelers, settings.routing_url])
    key = hashlib.sha256(data.encode()).hexdigest()
    now = datetime.now(UTC)
    existing = db.get(ExternalCache, key)
    if existing is not None and existing.expires_at > now:
        return existing.response
    result = plan_route(router, points, mode, optimize, travelers)
    expires = now + (timedelta(minutes=2) if result["geometry_estimated"] else timedelta(hours=12))
    insert_query = insert(ExternalCache).values(cache_key=key, response=result, expires_at=expires)
    db.execute(insert_query.on_conflict_do_update(
        index_elements=[ExternalCache.cache_key], set_={"response": result, "expires_at": expires},
    ))
    db.commit()
    return result
