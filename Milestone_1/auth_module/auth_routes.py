from datetime import datetime
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from shared.database.db import get_db
from shared.database.models import User, AuditLog
from shared.schemas.schemas import UserCreate, UserLogin, UserOut, Token
from Milestone_1.auth_module.security import hash_password, verify_password, create_access_token
from Milestone_1.auth_module.rbac import get_current_user, require_roles, ROLE_ADMIN, ALL_ROLES

router = APIRouter(prefix="/auth", tags=["Authentication & Access Control"])

@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def register_user(user_in: UserCreate, db: Session = Depends(get_db)):
    # Check if username exists
    existing = db.query(User).filter(User.username == user_in.username).first()
    if existing:
        raise HTTPException(status_code=400, detail="Username already registered")

    existing_email = db.query(User).filter(User.email == user_in.email).first()
    if existing_email:
        raise HTTPException(status_code=400, detail="Email already registered")

    if user_in.role not in ALL_ROLES:
        user_in.role = "Infrastructure Inspector"

    new_user = User(
        username=user_in.username,
        email=user_in.email,
        hashed_password=hash_password(user_in.password),
        full_name=user_in.full_name,
        role=user_in.role,
        department=user_in.department,
        is_active=True
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    # Audit log
    audit = AuditLog(
        user_id=new_user.id,
        username=new_user.username,
        action="USER_REGISTERED",
        entity_type="User",
        entity_id=new_user.id,
        details_json=f'{{"role": "{new_user.role}", "email": "{new_user.email}"}}'
    )
    db.add(audit)
    db.commit()

    return new_user

@router.post("/login", response_model=Token)
def login_user(login_in: UserLogin, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.username == login_in.username).first()
    if not user or not verify_password(login_in.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password"
        )
    if not user.is_active:
        raise HTTPException(status_code=400, detail="User account is inactive")

    token_data = {"sub": user.username, "role": user.role, "id": user.id}
    access_token = create_access_token(data=token_data)

    # Audit log
    audit = AuditLog(
        user_id=user.id,
        username=user.username,
        action="USER_LOGIN",
        entity_type="Session",
        entity_id=user.id,
        details_json=f'{{"role": "{user.role}"}}'
    )
    db.add(audit)
    db.commit()

    return {
        "access_token": access_token,
        "token_type": "bearer",
        "user": user
    }

@router.get("/me", response_model=UserOut)
def get_current_user_profile(current_user: User = Depends(get_current_user)):
    return current_user

@router.post("/logout")
def logout_user(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Logs user out, terminates session context, and appends an audit event."""
    audit = AuditLog(
        user_id=current_user.id,
        username=current_user.username,
        action="USER_LOGOUT",
        entity_type="Session",
        entity_id=current_user.id,
        details_json=f'{{"role": "{current_user.role}"}}'
    )
    db.add(audit)
    db.commit()
    return {"message": "Logged out successfully", "status": "success"}

@router.post("/oauth2-mock", response_model=Token)
def mock_oauth2_sso_login(provider: str = "Google-Civil-Enterprise", db: Session = Depends(get_db)):
    """Simulates enterprise OAuth2/SSO token exchange for civil engineering consortia."""
    username = "inspector"  # Default field inspector SSO persona
    user = db.query(User).filter(User.username == username).first()
    if not user:
        raise HTTPException(status_code=404, detail="SSO User profile not found")

    token_data = {"sub": user.username, "role": user.role, "id": user.id, "auth_provider": provider}
    access_token = create_access_token(data=token_data)
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "user": user
    }

@router.get("/users", response_model=List[UserOut])
def list_system_users(
    role: str = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(User)
    if role:
        query = query.filter(User.role == role)
    return query.all()
