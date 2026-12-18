from decimal import Decimal
from heapq import heapify, heappop, heappush

ZERO = Decimal("0.00")
CENT = Decimal("0.01")


def split_evenly(amount: Decimal, user_ids: list[int]) -> dict[int, Decimal]:
    cents, remainder = divmod(int(amount / CENT), len(user_ids))
    return {user_id: (cents + (index < remainder)) * CENT for index, user_id in enumerate(user_ids)}


def split_percentages(amount: Decimal, percentages: dict[int, Decimal]) -> dict[int, Decimal]:
    """Целые копейки распределяем по наибольшим дробным остаткам, затем в порядке выбора."""
    cents = int(amount / CENT)
    parts = {uid: divmod(cents * int(percent * 100), 10000) for uid, percent in percentages.items()}
    leftover = cents - sum(whole for whole, _ in parts.values())
    extra = set(sorted(parts, key=lambda uid: -parts[uid][1])[:leftover])
    return {uid: (whole + (uid in extra)) * CENT for uid, (whole, _) in parts.items()}


def settle(balances: dict[int, Decimal]) -> list[tuple[int, int, Decimal]]:
    debtors = [(amount, user_id) for user_id, amount in balances.items() if amount < ZERO]
    creditors = [(-amount, user_id) for user_id, amount in balances.items() if amount > ZERO]
    heapify(debtors)
    heapify(creditors)

    transfers = []
    while debtors and creditors:
        debt, payer = heappop(debtors)
        credit, recipient = heappop(creditors)
        amount = min(-debt, -credit)
        transfers.append((payer, recipient, amount))
        if debt + amount < ZERO:
            heappush(debtors, (debt + amount, payer))
        if credit + amount < ZERO:
            heappush(creditors, (credit + amount, recipient))
    return transfers
