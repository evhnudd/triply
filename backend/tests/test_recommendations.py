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
