from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import select

from app.core.deps import DbSession, ViewerAccess
from app.core.errors import not_found
from app.models import Place
from app.services.routing import Mode, Router, cached_route, get_router

router = APIRouter(tags=["Маршруты"])
PlaceId = Annotated[int, Field(gt=0, le=2**63 - 1)]
RouteProvider = Annotated[Router, Depends(get_router)]


class RouteIn(BaseModel):
    place_ids: list[PlaceId] = Field(min_length=2, max_length=25)
    mode: Mode = "walk"
    optimize: bool = True

    @model_validator(mode="after")
    def unique_places(self):
        if len(set(self.place_ids)) != len(self.place_ids):
            raise ValueError("Точки маршрута должны быть уникальны")
        return self


class TransportOption(BaseModel):
    mode: Literal["walk", "transit", "taxi"]
    distance_km: float
    minutes: int
    cost_rub: int
    estimated: bool


class RouteLeg(BaseModel):
    options: list[TransportOption]
    transit_url: str


class RouteOut(BaseModel):
    order: list[int]
    legs: list[RouteLeg]
    geometry: list[tuple[float, float]]
    geometry_estimated: bool
    optimized_by: Literal["time", "distance"] | None
    approximate_order: bool


@router.post("/trips/{trip_id}/route", response_model=RouteOut)
def trip_route(data: RouteIn, access: ViewerAccess, db: DbSession, provider: RouteProvider):
    places = {
        place.id: (float(place.lat), float(place.lng))
        for place in db.scalars(select(Place).where(Place.trip_id == access.trip.id, Place.id.in_(data.place_ids)))
    }
    if len(places) != len(data.place_ids):
        raise not_found("Одна или несколько точек не найдены в поездке")
    result = cached_route(db, provider, [places[i] for i in data.place_ids], data.mode, data.optimize,
                          access.trip.travelers_count)
    return {**result, "order": [data.place_ids[i] for i in result["order"]]}
