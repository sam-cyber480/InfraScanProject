from typing import List, Optional
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session
from shared.database.db import get_db
from shared.database.models import User
from Milestone_1.auth_module.security import decode_access_token

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login", auto_error=False)

ROLE_ADMIN = "Administrator"
ROLE_CIVIL_ENGINEER = "Civil Engineer"
ROLE_INSPECTOR = "Infrastructure Inspector"
ROLE_MAINTENANCE = "Maintenance Engineer"
ROLE_MANAGER = "Infrastructure Manager"

ALL_ROLES = [
    ROLE_ADMIN,
    ROLE_CIVIL_ENGINEER,
    ROLE_INSPECTOR,
    ROLE_MAINTENANCE,
    ROLE_MANAGER
]

def get_current_user(
    token: Optional[str] = Depends(oauth2_scheme),
    db: Session = Depends(get_db)
) -> User:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials or token expired",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if not token:
        raise credentials_exception

    payload = decode_access_token(token)
    if payload is None:
        raise credentials_exception

    username: str = payload.get("sub")
    if username is None:
        raise credentials_exception

    user = db.query(User).filter(User.username == username).first()
    if user is None or not user.is_active:
        raise credentials_exception
    return user

def require_roles(allowed_roles: List[str]):
    def role_checker(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role == ROLE_ADMIN:
            return current_user  # Administrator has global override
        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied. Requires one of roles: {allowed_roles}. Current role: {current_user.role}"
            )
        return current_user
    return role_checker
