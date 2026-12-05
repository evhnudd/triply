from datetime import UTC, datetime, timedelta
from hashlib import sha256
from secrets import token_urlsafe
from typing import Annotated, Literal

from fastapi import APIRouter, Path, Response
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from app.core.deps import CurrentUser, DbSession, OwnerAccess, ViewerAccess
from app.core.errors import forbidden, not_found
from app.models import TripInvitation, TripMember, TripRole, User
from app.schemas import ORM

router = APIRouter(tags=["Участники и приглашения"])
MemberId = Annotated[int, Path(ge=1, le=2**63 - 1)]
INVITE_LIFETIME = timedelta(days=7)
InviteToken = Annotated[str, Path(min_length=43, max_length=43, pattern=r"^[A-Za-z0-9_-]+$")]


class RoleIn(BaseModel):
    role: Literal[TripRole.editor, TripRole.viewer]


class MemberOut(BaseModel):
    user_id: int
    display_name: str
    role: TripRole
    joined_at: datetime
    left_at: datetime | None


class InvitationOut(ORM):
    id: int
    role: TripRole
    expires_at: datetime
    revoked_at: datetime | None


class CreatedInvitation(InvitationOut):
    token: str
    invite_path: str


class JoinedTrip(BaseModel):
    trip_id: int
    my_role: TripRole


@router.get("/trips/{trip_id}/members", response_model=list[MemberOut])
def list_members(access: ViewerAccess, db: DbSession):
    return db.execute(
        select(TripMember.user_id, User.display_name, TripMember.role, TripMember.joined_at, TripMember.left_at)
        .join(User, User.id == TripMember.user_id)
        .where(TripMember.trip_id == access.trip.id)
        .order_by(TripMember.joined_at, TripMember.user_id)
    ).mappings().all()


def editable_member(db: DbSession, trip_id: int, user_id: int) -> TripMember:
    member = db.get(TripMember, (trip_id, user_id), with_for_update=True)
    if member is None or member.left_at is not None:
        raise not_found("Участник не найден")
    if member.role == TripRole.owner:
        raise forbidden("Роль владельца изменить или удалить нельзя")
    return member


@router.patch("/trips/{trip_id}/members/{user_id}", response_model=MemberOut)
def update_member(user_id: MemberId, data: RoleIn, access: OwnerAccess, db: DbSession):
    member = editable_member(db, access.trip.id, user_id)
    member.role = data.role
    db.commit()
    return MemberOut(
        user_id=member.user_id, display_name=db.get(User, user_id).display_name,
        role=member.role, joined_at=member.joined_at, left_at=member.left_at,
    )


@router.delete("/trips/{trip_id}/members/{user_id}", status_code=204)
def remove_member(user_id: MemberId, access: OwnerAccess, db: DbSession):
    member = editable_member(db, access.trip.id, user_id)
    member.left_at = datetime.now(UTC)
    db.commit()
    return Response(status_code=204)


@router.post("/trips/{trip_id}/invitations", response_model=CreatedInvitation, status_code=201)
def create_invitation(data: RoleIn, access: OwnerAccess, db: DbSession):
    token = token_urlsafe(32)
    invitation = TripInvitation(
        trip_id=access.trip.id, role=data.role, token_hash=sha256(token.encode()).hexdigest(),
        expires_at=datetime.now(UTC) + INVITE_LIFETIME,
    )
    db.add(invitation)
    db.commit()
    return CreatedInvitation(
        **InvitationOut.model_validate(invitation).model_dump(), token=token, invite_path=f"/invite/{token}",
    )


@router.get("/trips/{trip_id}/invitations", response_model=list[InvitationOut])
def list_invitations(access: OwnerAccess, db: DbSession):
    return list(db.scalars(
        select(TripInvitation).where(TripInvitation.trip_id == access.trip.id).order_by(TripInvitation.id)
    ))


@router.delete("/trips/{trip_id}/invitations/{invitation_id}", status_code=204)
def revoke_invitation(invitation_id: MemberId, access: OwnerAccess, db: DbSession):
    invitation = db.scalar(
        select(TripInvitation)
        .where(TripInvitation.trip_id == access.trip.id, TripInvitation.id == invitation_id)
        .with_for_update()
    )
    if invitation is None:
        raise not_found("Приглашение не найдено")
    if invitation.revoked_at is None:
        invitation.revoked_at = datetime.now(UTC)
    db.commit()
    return Response(status_code=204)


@router.post("/invite/{token}/accept", response_model=JoinedTrip)
def accept_invitation(token: InviteToken, user: CurrentUser, db: DbSession):
    invitation = db.scalar(
        select(TripInvitation).where(TripInvitation.token_hash == sha256(token.encode()).hexdigest())
        .with_for_update(read=True)
    )
    now = datetime.now(UTC)
    if invitation is None or invitation.revoked_at is not None or invitation.expires_at <= now:
        raise not_found("Приглашение недействительно или истекло")

    trip_id = invitation.trip_id
    db.execute(
        insert(TripMember).values(trip_id=trip_id, user_id=user.id, role=invitation.role)
        .on_conflict_do_update(
            index_elements=[TripMember.trip_id, TripMember.user_id],
            set_={"left_at": None, "role": invitation.role, "joined_at": now},
            where=TripMember.left_at < invitation.expires_at - INVITE_LIFETIME,
        )
    )
    member = db.get(TripMember, (trip_id, user.id))
    if member.left_at is not None:
        raise forbidden("Это приглашение выпущено до удаления участника")
    db.commit()
    return JoinedTrip(trip_id=trip_id, my_role=member.role)
