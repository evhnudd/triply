from decimal import Decimal

from app.services.budget_math import settle, split_evenly
from tests.conftest import make_trip, register

API = "/api/v1"


def invite(client, trip, headers, role):
    response = client.post(f"{trip}/invitations", headers=headers, json={"role": role})
    assert response.status_code == 201, response.text
    return response.json()


def accept(client, invitation, headers):
    return client.post(f"{API}{invitation['invite_path']}/accept", headers=headers)


def test_invitation_permissions_and_removal(client, auth):
    trip = f"{API}/trips/{make_trip(client, auth)['id']}"
    guest = register(client, "guest@example.com")
    assert client.get(trip, headers=guest).status_code == 404
    invitation = invite(client, trip, auth, "viewer")
    assert accept(client, invitation, guest).json()["my_role"] == "viewer"
    assert client.patch(trip, headers=guest, json={"title": "Изменение"}).status_code == 403
    assert client.put(f"{trip}/budget/plan", headers=guest, json={"amounts": {}}).status_code == 403
    assert client.post(f"{trip}/invitations", headers=guest, json={"role": "editor"}).status_code == 403

    members = client.get(f"{trip}/members", headers=guest).json()
    member_id = next(member["user_id"] for member in members if member["role"] == "viewer")
    member_path = f"{trip}/members/{member_id}"
    assert client.patch(member_path, headers=auth, json={"role": "editor"}).status_code == 200
    assert accept(client, invitation, guest).json()["my_role"] == "editor"
    assert client.delete(member_path, headers=auth).status_code == 204
    assert client.get(trip, headers=guest).status_code == 404
    assert accept(client, invitation, guest).status_code == 403

    new_invitation = invite(client, trip, auth, "editor")
    assert accept(client, new_invitation, guest).json()["my_role"] == "editor"
    assert client.delete(f"{trip}/invitations/{new_invitation['id']}", headers=auth).status_code == 204
    assert accept(client, new_invitation, guest).status_code == 404


def test_budget_from_two_accounts(client, auth):
    trip_data = make_trip(client, auth, budget_limit="1000.00")
    trip = f"{API}/trips/{trip_data['id']}"
    budget = f"{trip}/budget"
    guest = register(client, "guest@example.com")
    assert accept(client, invite(client, trip, auth, "editor"), guest).status_code == 200
    owner_id, guest_id = [member["user_id"] for member in client.get(f"{trip}/members", headers=guest).json()]
    activity = client.post(
        f"{trip}/activities", headers=guest, json={"title": "Музей", "estimated_cost": "300.00"}
    )
    assert activity.status_code == 201, activity.text
    activity_id = activity.json()["id"]
    assert client.put(f"{budget}/plan", headers=guest, json={"amounts": {"activities": "450.00"}}).status_code == 200
    summary = client.get(f"{budget}/summary", headers=auth).json()
    assert summary["forecast"] == "300.00"
    assert summary["unpaid_estimate"] == "300.00"
    assert summary["limit_remaining"] == "1000.00"
    assert summary["plan_remaining"] == "450.00"
    data = {
        "title": "Музей", "category": "activities", "amount": "101.01",
        "paid_by": owner_id, "split_between": [guest_id, owner_id], "activity_id": activity_id,
    }
    assert client.post(
        f"{budget}/expenses", headers=guest, json={**data, "split_between": [owner_id, owner_id]},
    ).status_code == 422
    assert client.post(
        f"{budget}/expenses", headers=guest, json={**data, "paid_by": 999_999},
    ).status_code == 422
    expense = client.post(f"{budget}/expenses", headers=guest, json=data)
    assert expense.status_code == 201, expense.text
    expense_id = expense.json()["id"]
    summary = client.get(f"{budget}/summary", headers=auth).json()
    assert summary["planned"] == "450.00"
    assert summary["actual"] == "101.01"
    assert summary["forecast"] == "300.00"
    assert summary["unpaid_estimate"] == "198.99"
    assert summary["limit_remaining"] == "898.99"
    assert summary["plan_remaining"] == "348.99"
    assert summary["remaining"] == "700.00"
    assert summary["transfers"] == [{"from_user_id": guest_id, "to_user_id": owner_id, "amount": "50.51"}]

    assert client.put(f"{budget}/expenses/{expense_id}", headers=guest, json={
        **data, "amount": "99.00",
    }).status_code == 200
    assert client.delete(f"{trip}/members/{guest_id}", headers=auth).status_code == 204
    assert client.get(f"{budget}/summary", headers=guest).status_code == 404
    summary = client.get(f"{budget}/summary", headers=auth).json()
    assert summary["transfers"][0]["amount"] == "49.50"
    assert client.delete(f"{trip}/activities/{activity_id}", headers=auth).status_code == 204
    assert client.get(f"{budget}/expenses", headers=auth).json()[0]["activity_id"] is None
    assert client.delete(trip, headers=auth).status_code == 204


def test_settlement_greedily_matches_largest_balances():
    balances = {1: Decimal("9.00"), 2: Decimal("4.00"), 3: Decimal("-7.00"), 4: Decimal("-6.00")}
    assert settle(balances) == [
        (3, 1, Decimal("7.00")), (4, 2, Decimal("4.00")), (4, 1, Decimal("2.00")),
    ]


def test_split_keeps_total_when_there_are_fewer_cents_than_people():
    assert split_evenly(Decimal("0.01"), [3, 2, 1]) == {
        3: Decimal("0.01"), 2: Decimal("0.00"), 1: Decimal("0.00"),
    }
