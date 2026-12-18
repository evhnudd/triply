from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from tests.conftest import make_trip, register
from tests.test_kt2 import accept, invite


def test_partial_payments_are_capped_per_activity(client, auth):
    trip = "/api/v1/trips/" + str(make_trip(client, auth)["id"])
    budget = trip + "/budget"
    owner = client.get(trip + "/members", headers=auth).json()[0]["user_id"]

    def activity(title, cost):
        return client.post(trip + "/activities", headers=auth, json={
            "title": title, "estimated_cost": cost,
        }).json()["id"]

    def check(actual, unpaid, forecast):
        result = client.get(budget + "/summary", headers=auth).json()
        assert (result["actual"], result["unpaid_estimate"], result["forecast"]) == (actual, unpaid, forecast)

    museum = activity("Музей", "300")
    walk = activity("Прогулка", "100")
    payment = {"title": "Билеты", "category": "activities", "amount": "125.50",
               "paid_by": owner, "activity_id": museum, "split_between": [owner]}
    path = budget + "/expenses"
    first = client.post(path, headers=auth, json=payment).json()
    check("125.50", "274.50", "400.00")
    client.post(path, headers=auth, json=payment)
    check("251.00", "149.00", "400.00")
    client.post(path, headers=auth, json={**payment, "amount": "49"})
    check("300.00", "100.00", "400.00")
    client.post(path, headers=auth, json={**payment, "amount": "50"})
    check("350.00", "100.00", "450.00")
    client.put(f"{path}/{first['id']}", headers=auth, json={**payment, "activity_id": walk})
    check("350.00", "75.50", "425.50")
    client.delete(f"{path}/{first['id']}", headers=auth)
    check("224.50", "175.50", "400.00")
    client.patch(f"{trip}/activities/{museum}", headers=auth, json={"estimated_cost": None})
    check("224.50", "100.00", "324.50")


def test_custom_shares_and_settlement_history(client, auth):
    trip = "/api/v1/trips/" + str(make_trip(client, auth)["id"])
    guest = register(client, "friend@example.com")
    accept(client, invite(client, trip, auth, "editor"), guest)
    a, b = [m["user_id"] for m in client.get(trip + "/members", headers=auth).json()]
    path = trip + "/budget"

    def summary():
        return client.get(path + "/summary", headers=auth).json()

    data = {"title": "Ужин", "category": "food", "amount": "10.01", "paid_by": a,
            "split_between": [b, a], "split_mode": "amount", "split_values": {a: "3.01", b: "7"}}
    for values in ({a: "3", b: "7"}, {a: "10.01"}, {a: "11.01", b: "-1"}, {a: "10", 987: "0.01"}):
        assert client.post(path + "/expenses", headers=auth, json={**data, "split_values": values}).status_code == 422
    expense = client.post(path + "/expenses", headers=auth, json=data).json()
    assert summary()["transfers"][0]["amount"] == "7.00"
    item = f"{path}/expenses/{expense['id']}"
    data["split_mode"] = "percent"
    assert client.put(item, headers=auth, json=data).status_code == 422
    data["split_values"] = {a: "33.33", b: "66.67"}
    assert client.put(item, headers=auth, json=data).status_code == 200
    debt = summary()["transfers"][0]
    assert debt == {"from_user_id": b, "to_user_id": a, "amount": "6.67"}
    url = path + "/settlements"
    assert client.post(url, headers=guest, json={**debt, "amount": "20"}).status_code == 409
    paid = client.post(url, headers=guest, json=debt)
    assert paid.status_code == 201
    assert client.post(url, headers=auth, json=debt).status_code == 409
    result = summary()
    assert result["transfers"] == [] and result["settlements"] == [paid.json()]
    assert result["actual"] == result["forecast"] == "10.01"
    client.patch(f"{trip}/members/{b}", headers=auth, json={"role": "viewer"})
    record = f"{url}/{paid.json()['id']}"
    assert client.delete(record, headers=guest).status_code == 403
    assert client.post(url, headers=guest, json=debt).status_code == 403
    assert client.delete(record, headers=auth).status_code == 204
    assert summary()["transfers"] == [debt]
    assert client.delete(trip, headers=auth).status_code == 204


def test_plan_conflict_and_place_editing(client, auth):
    data = make_trip(client, auth)
    trip = f"/api/v1/trips/{data['id']}"
    guest = register(client, "friend@example.com")
    accept(client, invite(client, trip, auth, "editor"), guest)
    day = data["days"][0]["id"]
    place = client.post(trip + "/places", headers=auth, json={"name": "Парк", "lat": 54, "lng": 20}).json()
    first = client.post(trip + "/activities", headers=auth, json={
        "title": place["name"], "place_id": place["id"], "day_id": day, "start_time": "12:30",
    }).json()
    last = client.post(trip + "/activities", headers=auth, json={"title": "Кафе", "day_id": day}).json()
    version = client.get(trip, headers=guest).json()["plan_version"]
    stale = {**auth, "X-Plan-Version": str(version)}
    url = f"{trip}/activities/{first['id']}"
    changes = {"title": "Пикник", "day_id": day, "start_time": "14:00", "estimated_cost": "25.50",
               "place_id": None, "note": "Плед"}
    result = client.patch(url, headers={**guest, "X-Plan-Version": str(version)}, json=changes).json()
    assert result["position"] == 0 and result["start_time"] == "14:00:00"
    assert result["note"] == "Плед" and result["place_id"] is None and result["estimated_cost"] == "25.50"
    assert client.patch(url, headers=stale, json={"title": "Старое"}).status_code == 409
    assert client.delete(url, headers=stale).status_code == 409
    assert client.put(f"{trip}/days/{day}/order", headers=stale,
                      json={"activity_ids": [last["id"], first["id"]]}).status_code == 409
    assert client.patch(url, headers=auth, json={"title": "   "}).status_code == 422
    current = client.get(trip, headers=guest).json()
    assert current["plan_version"] == version + 1
    assert current["days"][0]["activities"][0]["title"] == "Пикник"
    headers = {**auth, "X-Budget-Version": "1"}
    assert client.put(trip + "/budget/plan", headers=headers, json={"amounts": {"food": 10}}).status_code == 200
    assert client.put(trip + "/budget/plan", headers=headers, json={"amounts": {}}).status_code == 409


def test_two_writers_can_only_save_one_copy(client, auth):
    data = make_trip(client, auth)
    trip = f"/api/v1/trips/{data['id']}"
    guest = register(client, "concurrent@example.com")
    accept(client, invite(client, trip, auth, "editor"), guest)
    activity = client.post(trip + "/activities", headers=auth, json={"title": "Начало"}).json()
    path = f"{trip}/activities/{activity['id']}"
    version = client.get(trip, headers=auth).json()["plan_version"]
    barrier = Barrier(2)

    def update(user, title):
        barrier.wait(timeout=5)
        return client.patch(path, headers={**user, "X-Plan-Version": str(version)}, json={"title": title})

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(update, [auth, guest], ["Первая версия", "Вторая версия"]))
    assert sorted(response.status_code for response in results) == [200, 409]
    saved = next(response.json() for response in results if response.status_code == 200)
    final = client.get(trip, headers=guest).json()
    assert final["unassigned"] == [saved]
    assert final["plan_version"] == version + 1
