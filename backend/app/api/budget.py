from typing import Annotated

from fastapi import APIRouter, Path, Response
from sqlalchemy import delete, func, select

from app.core.deps import DbSession, EditorAccess, ViewerAccess
from app.core.errors import ApiError, not_found
from app.models import Activity, BudgetPlan, Expense, ExpenseCategory, ExpenseShare, Trip, TripMember
from app.schemas.budget import (
    BalanceOut,
    BudgetPlanIn,
    BudgetSummary,
    CategorySummary,
    ExpenseIn,
    ExpenseOut,
    ShareOut,
    TransferOut,
)
from app.services.budget_math import ZERO, settle, split_evenly

router = APIRouter(prefix="/trips/{trip_id}/budget", tags=["Бюджет"])
ExpenseId = Annotated[int, Path(ge=1, le=2**63 - 1)]


def get_expense(db: DbSession, trip_id: int, expense_id: int) -> Expense:
    expense = db.scalar(
        select(Expense).where(Expense.trip_id == trip_id, Expense.id == expense_id).with_for_update()
    )
    if expense is None:
        raise not_found("Расход не найден")
    return expense


def expense_output(expense: Expense, shares: list[ShareOut]) -> ExpenseOut:
    return ExpenseOut(
        id=expense.id, title=expense.title, category=expense.category, amount=expense.amount,
        paid_by=expense.paid_by, activity_id=expense.activity_id, created_at=expense.created_at, shares=shares,
    )


def read_expenses(db: DbSession, trip_id: int) -> list[ExpenseOut]:
    rows = db.execute(
        select(Expense, ExpenseShare)
        .join(ExpenseShare, (ExpenseShare.expense_id == Expense.id) & (ExpenseShare.trip_id == Expense.trip_id))
        .where(Expense.trip_id == trip_id)
        .order_by(Expense.id, ExpenseShare.user_id)
    )
    expenses: dict[int, ExpenseOut] = {}
    for expense, share in rows:
        if expense.id not in expenses:
            expenses[expense.id] = expense_output(expense, [])
        expenses[expense.id].shares.append(ShareOut(user_id=share.user_id, amount=share.amount))
    return list(expenses.values())


def save_expense(db: DbSession, expense: Expense, data: ExpenseIn) -> ExpenseOut:
    participants = set(data.split_between) | {data.paid_by}
    active = set(db.scalars(
        select(TripMember.user_id)
        .where(
            TripMember.trip_id == expense.trip_id,
            TripMember.user_id.in_(participants),
            TripMember.left_at.is_(None),
        )
        .order_by(TripMember.user_id)
        .with_for_update(read=True)
    ))
    if active != participants:
        raise ApiError(422, "invalid_expense_members", "Плательщик и получатели долей должны быть участниками")
    if data.activity_id is not None:
        activity_id = db.scalar(
            select(Activity.id).where(Activity.id == data.activity_id, Activity.trip_id == expense.trip_id)
            .with_for_update(key_share=True, read=True)
        )
        if activity_id is None:
            raise not_found("Активность не найдена")
    for field, value in data.model_dump(exclude={"split_between"}).items():
        setattr(expense, field, value)
    db.add(expense)
    db.flush()
    db.execute(delete(ExpenseShare).where(ExpenseShare.expense_id == expense.id))
    shares = [
        ShareOut(user_id=user_id, amount=amount)
        for user_id, amount in sorted(split_evenly(data.amount, data.split_between).items())
    ]
    db.add_all(
        ExpenseShare(expense_id=expense.id, trip_id=expense.trip_id, **share.model_dump()) for share in shares
    )
    db.commit()
    return expense_output(expense, shares)


@router.get("/expenses", response_model=list[ExpenseOut])
def list_expenses(access: ViewerAccess, db: DbSession):
    return read_expenses(db, access.trip.id)


@router.post("/expenses", response_model=ExpenseOut, status_code=201)
def create_expense(data: ExpenseIn, access: EditorAccess, db: DbSession):
    return save_expense(db, Expense(trip_id=access.trip.id), data)


@router.put("/expenses/{expense_id}", response_model=ExpenseOut)
def replace_expense(expense_id: ExpenseId, data: ExpenseIn, access: EditorAccess, db: DbSession):
    return save_expense(db, get_expense(db, access.trip.id, expense_id), data)


@router.delete("/expenses/{expense_id}", status_code=204)
def delete_expense(expense_id: ExpenseId, access: EditorAccess, db: DbSession):
    db.delete(get_expense(db, access.trip.id, expense_id))
    db.commit()
    return Response(status_code=204)


@router.put("/plan", response_model=BudgetPlanIn)
def replace_plan(data: BudgetPlanIn, access: EditorAccess, db: DbSession):
    trip_id = access.trip.id
    db.execute(select(Trip.id).where(Trip.id == trip_id).with_for_update())
    db.execute(delete(BudgetPlan).where(BudgetPlan.trip_id == trip_id))
    db.add_all(
        BudgetPlan(trip_id=trip_id, category=category, amount=amount)
        for category, amount in data.amounts.items()
    )
    db.commit()
    return data


@router.get("/summary", response_model=BudgetSummary)
def budget_summary(access: ViewerAccess, db: DbSession):
    trip = access.trip
    plan = dict(db.execute(
        select(BudgetPlan.category, BudgetPlan.amount).where(BudgetPlan.trip_id == trip.id)
    ).all())
    balances = dict.fromkeys(
        db.scalars(select(TripMember.user_id).where(TripMember.trip_id == trip.id, TripMember.left_at.is_(None))),
        ZERO,
    )
    actual = dict.fromkeys(ExpenseCategory, ZERO)
    paid_activities = set()
    for expense in read_expenses(db, trip.id):
        actual[expense.category] += expense.amount
        balances[expense.paid_by] = balances.get(expense.paid_by, ZERO) + expense.amount
        for share in expense.shares:
            balances[share.user_id] = balances.get(share.user_id, ZERO) - share.amount
        if expense.activity_id is not None:
            paid_activities.add(expense.activity_id)

    unpaid_estimate = db.scalar(
        select(func.sum(Activity.estimated_cost)).where(
            Activity.trip_id == trip.id, Activity.id.not_in(paid_activities),
        )
    ) or ZERO
    total_actual = sum(actual.values(), ZERO)
    planned = sum(plan.values(), ZERO)
    forecast = total_actual + unpaid_estimate
    return BudgetSummary(
        budget_limit=trip.budget_limit, planned=planned, actual=total_actual,
        unpaid_estimate=unpaid_estimate,
        limit_remaining=None if trip.budget_limit is None else trip.budget_limit - total_actual,
        plan_remaining=planned - total_actual if planned else None,
        forecast=forecast, remaining=None if trip.budget_limit is None else trip.budget_limit - forecast,
        categories=[
            CategorySummary(category=category, planned=plan.get(category, ZERO), actual=actual[category])
            for category in ExpenseCategory
        ],
        balances=[BalanceOut(user_id=user_id, amount=amount) for user_id, amount in sorted(balances.items())],
        transfers=[
            TransferOut(from_user_id=payer, to_user_id=recipient, amount=amount)
            for payer, recipient, amount in settle(balances)
        ],
    )
