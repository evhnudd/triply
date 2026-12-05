from app.main import app
from app.services.routing import Router, get_router, optimal_order
from tests.conftest import make_trip, register

API = "/api/v1"


class FakeRouter(Router):
    def get(self, points, mode, action):
        if action == "table":
            return {"durations": [[0, 100, 10], [100, 0, 50], [10, 5, 0]]}
        return {
            "routes": [{
                "legs": [{"distance": 900, "duration": 120 if mode == "taxi" else 600}] * (len(points) - 1),
                "geometry": {"coordinates": [[lng, lat] for lat, lng in points]},
            }],
        }


class OfflineRouter(Router):
    def get(self, points, mode, action):
        return None


def add_places(client, auth, trip_id):
    places = []
    for index in range(3):
        response = client.post(f"{API}/trips/{trip_id}/places", headers=auth, json={
            "name": f"Точка {index}", "lat": f"54.70{index}", "lng": f"20.50{index}",
        })
        assert response.status_code == 201
        places.append(response.json()["id"])
    return places


def test_route_optimizes_order_and_provides_three_options(client, auth):
    app.dependency_overrides[get_router] = FakeRouter
    trip = make_trip(client, auth, travelers_count=2)["id"]
    points = add_places(client, auth, trip)
    response = client.post(f"{API}/trips/{trip}/route", headers=auth, json={"place_ids": points})
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["order"] == [points[0], points[2], points[1]]
    assert result["optimized_by"] == "time"
    assert result["geometry_estimated"] is False
    assert result["geometry"][0] == [20.5, 54.7]
    walk, transit, taxi = result["legs"][0]["options"]
    assert (walk["minutes"], transit["cost_rub"], taxi["minutes"]) == (10, 110, 2)
    assert "rtt=mt" in result["legs"][0]["transit_url"]


def test_route_fallback_validates_permission_and_place_scope(client, auth):
    app.dependency_overrides[get_router] = OfflineRouter
    trip = make_trip(client, auth)["id"]
    points = add_places(client, auth, trip)
    route = f"{API}/trips/{trip}/route"
    response = client.post(route, headers=auth, json={"place_ids": points[:2], "optimize": False})
    assert response.status_code == 200, response.text
    assert response.json()["geometry_estimated"] is True
    assert response.json()["order"] == points[:2]
    guest = register(client, "other@example.com")
    assert client.post(route, headers=guest, json={"place_ids": points[:2]}).status_code == 404
    assert client.post(route, headers=auth, json={"place_ids": [points[0], 9999]}).status_code == 404
    assert client.post(route, headers=auth, json={"place_ids": [points[0]] * 2}).status_code == 422


def test_asymmetric_matrix_can_require_non_greedy_order():
    assert optimal_order([[0, 1, 2], [1, 0, 100], [100, 1, 0]]) == (0, 2, 1)
