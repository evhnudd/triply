from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal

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
    split_mode: Literal["equal", "amount", "percent"] = "equal"
    split_values: dict[PositiveId, Money] | None = None

    @model_validator(mode="after")
    def unique_participants(self):
        if len(set(self.split_between)) != len(self.split_between):
            raise ValueError("Участники для деления должны быть уникальны")
        if self.split_mode == "equal":
            if self.split_values is not None:
                raise ValueError("Для равного деления отдельные доли не нужны")
        else:
            if not self.split_values or set(self.split_values) != set(self.split_between):
                raise ValueError("Укажи долю каждого выбранного участника")
            expected = self.amount if self.split_mode == "amount" else Decimal(100)
            if sum(self.split_values.values()) != expected:
                raise ValueError("Сумма долей должна совпадать с расходом или составлять 100 %")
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


class SettlementIn(BaseModel):
    from_user_id: PositiveId
    to_user_id: PositiveId
    amount: Decimal = Field(gt=0, max_digits=20, decimal_places=2)


class SettlementOut(TransferOut):
    id: int
    created_at: datetime


class BudgetSummary(BaseModel):
    budget_version: int
    settlements: list[SettlementOut]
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
