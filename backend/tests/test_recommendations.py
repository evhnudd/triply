from decimal import Decimal

from tests.conftest import register

API = "/api/v1"
TRIP = {
    "origin": "Москва", "destination_name": "Калининград",
    "start_date": "2027-05-01", "end_date": "2027-05-04", "travelers_count": 2,
    "budget_limit": "60000.00", "flights_total": "18000.00", "interests": ["nature"],
}


def test_recommendations_and_apply(client, auth):
    assert "Калининград" in client.get(f"{API}/recommendations/cities", headers=auth).json()
    response = client.post(f"{API}/recommendations", headers=auth, json=TRIP)
    assert response.status_code == 200, response.text
    packages = response.json()
    assert [package["tier"] for package in packages] == ["economy", "standard", "comfort"]
    for package in packages:
        total = Decimal(package["total"])
        assert Decimal(package["reserve"]) == Decimal("6000.00")
        assert total + Decimal(package["reserve"]) <= Decimal(TRIP["budget_limit"])
        assert sum(Decimal(value) for value in package["breakdown"].values()) == total
        assert len(package["days"]) == 4
        assert all(len(day["places"]) <= 3 for day in package["days"])
    assert client.get(f"{API}/trips", headers=auth).json() == []

    response = client.post(f"{API}/recommendations/apply", headers=auth, json={**TRIP, "tier": "standard"})
    assert response.status_code == 201, response.text
    trip = response.json()
    assert trip["my_role"] == "owner"
    assert len(trip["days"]) == 4
    assert {place["name"] for place in trip["places"]} == {
        place["name"] for day in packages[1]["days"] for place in day["places"]
    }
    summary = client.get(f"{API}/trips/{trip['id']}/budget/summary", headers=auth).json()
    assert summary["planned"] == packages[1]["total"]
    assert client.get(f"{API}/trips/{trip['id']}", headers=register(client, "other@example.com")).status_code == 404


def test_recommendation_rejects_over_budget_and_bad_inputs(client, auth):
    data = {**TRIP, "budget_limit": "20000.00"}
    packages = client.post(f"{API}/recommendations", headers=auth, json=data).json()
    assert all(Decimal(package["shortfall"]) > 0 for package in packages)
    for change in ({"destination_name": "Неизвестный"}, {"end_date": "2027-01-01"}, {"tier": "unknown"}):
        response = client.post(f"{API}/recommendations/apply", headers=auth, json={
            **TRIP, "tier": "economy", **change,
        })
        assert response.status_code == 422
    response = client.post(f"{API}/recommendations/apply", headers=auth, json={**data, "tier": "economy"})
    assert response.status_code == 422
    assert response.json()["code"] == "over_budget"
    assert client.get(f"{API}/trips", headers=auth).json() == []
    assert client.post(f"{API}/recommendations", json=TRIP).status_code == 401


def test_booking_links_and_actual_hotel_quote(client, auth):
    data = {**TRIP, "accommodation_total": "12345.67"}
    links = client.post(f"{API}/recommendations/booking", headers=auth, json=data).json()
    assert links["flights"] == "https://www.aviasales.ru/search/MOW0105KGD04052"
    assert links["flights_prefilled"] is True
    assert "checkinDate=2027-05-01" in links["hotels"]
    packages = client.post(f"{API}/recommendations", headers=auth, json=data).json()
    assert all(package["breakdown"]["accommodation"] == "12345.67" for package in packages)
    assert all(package["booking"] == links for package in packages)
    data["flight_offer_url"] = "https://example.com/flights/123"
    data["hotel_offer_url"] = "https://example.com/hotels/456"
    response = client.post(f"{API}/recommendations/apply", headers=auth, json={**data, "tier": "economy"})
    assert response.status_code == 201, response.text
    trip = response.json()
    assert trip["flight_offer_url"] == data["flight_offer_url"]
    assert trip["hotel_offer_url"] == data["hotel_offer_url"]
    response = client.patch(f"{API}/trips/{trip['id']}", headers=auth, json={"hotel_offer_url": None})
    assert response.json()["hotel_offer_url"] is None
    response = client.patch(f"{API}/trips/{trip['id']}", headers=auth, json={"hotel_offer_url": "javascript:alert(1)"})
    assert response.status_code == 422


def test_budget_only_estimate_and_apply(client, auth):
    data = {key: value for key, value in TRIP.items() if key != "flights_total"}
    data.update(destination_name="Сочи", budget_limit="150000", travelers_count=3)
    response = client.post(f"{API}/recommendations", headers=auth, json=data)
    assert response.status_code == 200
    economy = response.json()[0]
    assert 1300 < economy["distance_km"] < 1500
    assert Decimal(economy["breakdown"]["flights"]) == (1800 + 3 * economy["distance_km"]) * 6
    assert Decimal(economy["breakdown"]["accommodation"]) == 2700 * 3 * 2
    trip = client.post(f"{API}/recommendations/apply", headers=auth, json={**data, "tier": "economy"})
    assert trip.status_code == 201
    summary = client.get(f"{API}/trips/{trip.json()['id']}/budget/summary", headers=auth).json()
    assert summary["planned"] == economy["total"]
    data.update(end_date=data["start_date"], budget_limit="1")
    option = client.post(f"{API}/recommendations", headers=auth, json=data).json()[0]
    assert Decimal(option["breakdown"]["accommodation"]) == 0
    assert Decimal(option["shortfall"]) > 0


def test_free_city_names_and_average_rates(client, auth):
    suggestions = client.get(f"{API}/recommendations/cities", headers=auth, params={"q": "новосиб"}).json()
    assert "Новосибирск, RU" in suggestions
    data = {**TRIP, "origin": "  Новосибирск, RU ", "destination_name": "Париж", "budget_limit": "250000"}
    del data["flights_total"]
    packages = client.post(f"{API}/recommendations", headers=auth, json=data).json()
    assert len(packages) == 3
    assert packages[0]["average_rates"] and 5000 < packages[0]["distance_km"] < 6500
    assert all(not day["places"] for day in packages[0]["days"])
    trip = client.post(f"{API}/recommendations/apply", headers=auth, json={**data, "tier": "economy"}).json()
    assert trip["destination_name"] == "Париж" and 48 < float(trip["center_lat"]) < 49
    summary = client.get(f"{API}/trips/{trip['id']}/budget/summary", headers=auth).json()
    assert summary["planned"] == packages[0]["total"]
    for destination in (" ", "Новосибирск", "Novosibirsk"):
        assert client.post(f"{API}/recommendations", headers=auth, json={
            **data, "destination_name": destination
        }).status_code == 422


def test_city_outside_local_directory(client, auth, monkeypatch):
    from tests.conftest import FakeGeo

    monkeypatch.setattr(FakeGeo, "cities", lambda self, q: [{"lat": 50.12, "lng": 34.11}])
    data = {**TRIP, "destination_name": "Посёлок у моря"}
    response = client.post(f"{API}/recommendations", headers=auth, json=data)
    assert response.status_code == 200 and response.json()[0]["average_rates"]


def test_anapa_with_free_input(client, auth):
    data = {
        "origin": "Москва", "destination_name": "Анапа",
        "start_date": "2026-12-14", "end_date": "2026-12-20",
        "travelers_count": 1, "budget_limit": "100000",
    }
    response = client.post(f"{API}/recommendations", headers=auth, json=data)
    assert response.status_code == 200
    packages = response.json()
    assert [item["total"] for item in packages] == ["33543.00", "41486.25", "51699.00"]
    assert all(item["average_rates"] and len(item["days"]) == 7 for item in packages)
    assert all(item["reserve"] == "10000.00" for item in packages)


def test_search_links_follow_saved_trip_edits(client, auth):
    data = {**TRIP, "destination_name": "Анапа, RU", "tier": "economy"}
    trip = client.post(f"{API}/recommendations/apply", headers=auth, json=data).json()
    assert trip["origin"] == "Москва"
    assert "MOW0105AAQ04052" in trip["booking"]["flights"]
    assert "/anapa/" in trip["booking"]["hotels"]
    changed = client.patch(f"{API}/trips/{trip['id']}", headers=auth, json={
        "origin": "Екатеринбург", "destination_name": "Казань", "travelers_count": 3, "end_date": "2027-05-05",
    }).json()
    assert "SVX0105KZN05053" in changed["booking"]["flights"]
    assert "/kazan/" in changed["booking"]["hotels"] and "adults=3" in changed["booking"]["hotels"]
    links = client.patch(f"{API}/trips/{trip['id']}", headers=auth, json={
        "origin": None, "destination_name": "Томск",
    }).json()["booking"]
    assert not links["flights_prefilled"] and not links["hotels_prefilled"]
