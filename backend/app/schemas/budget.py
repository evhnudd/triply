from datetime import datetime
from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, Field, model_validator

from app.models import ExpenseCategory
from app.schemas import Money, MoneyOut

PositiveId = Annotated[int, Field(gt=0, le=2**63 - 1)]


class ExpenseIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    category: ExpenseCategory
    amount: Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=2)]
    paid_by: PositiveId
    split_between: list[PositiveId] = Field(min_length=1, max_length=100)
    activity_id: PositiveId | None = None

    @model_validator(mode="after")
    def unique_participants(self):
        if len(set(self.split_between)) != len(self.split_between):
            raise ValueError("Участники для деления должны быть уникальны")
        return self


class ShareOut(BaseModel):
    user_id: int
    amount: MoneyOut


class ExpenseOut(BaseModel):
    id: int
    title: str
    category: ExpenseCategory
    amount: MoneyOut
    paid_by: int
    activity_id: int | None
    created_at: datetime
    shares: list[ShareOut]


class BudgetPlanIn(BaseModel):
    amounts: dict[ExpenseCategory, Money]


class CategorySummary(BaseModel):
    category: ExpenseCategory
    planned: MoneyOut
    actual: MoneyOut


class BalanceOut(BaseModel):
    user_id: int
    amount: MoneyOut


class TransferOut(BaseModel):
    from_user_id: int
    to_user_id: int
    amount: MoneyOut


class BudgetSummary(BaseModel):
    currency: str = "RUB"
    budget_limit: MoneyOut | None
    planned: MoneyOut
    actual: MoneyOut
    forecast: MoneyOut
    unpaid_estimate: MoneyOut
    limit_remaining: MoneyOut | None
    plan_remaining: MoneyOut | None
    remaining: MoneyOut | None
    categories: list[CategorySummary]
    balances: list[BalanceOut]
    transfers: list[TransferOut]
