"""
Milestone 4: Notification & Alert System Engine
Implements event-driven notifications from PDF Section 5 Module 20:
- 5 Alert Levels: Informational, Low, Medium, High, Critical
- Event Triggers:
  * Inspection assigned / completed
  * Damage detected / Severe damage identified
  * Engineering review required
  * Maintenance task assigned / deadline approaching
  * Inspection report generated
"""

from typing import List, Dict, Any, Optional
from datetime import datetime
from sqlalchemy.orm import Session
from shared.database.models import Notification, User

ALERT_LEVELS = ["Informational", "Low", "Medium", "High", "Critical"]

def create_system_alert(
    db: Session,
    user_id: int,
    title: str,
    message: str,
    alert_level: str = "Informational",
    event_type: str = "General System Notification",
    related_entity_type: Optional[str] = None,
    related_entity_id: Optional[int] = None
) -> Notification:
    if alert_level not in ALERT_LEVELS:
        alert_level = "Informational"

    notif = Notification(
        user_id=user_id,
        title=title,
        message=message,
        alert_level=alert_level,
        event_type=event_type,
        is_read=False,
        related_entity_type=related_entity_type,
        related_entity_id=related_entity_id
    )
    db.add(notif)
    db.commit()
    db.refresh(notif)
    return notif

def broadcast_alert_to_role(
    db: Session,
    target_role: str,
    title: str,
    message: str,
    alert_level: str = "Medium",
    event_type: str = "Role Broadcast"
) -> int:
    users = db.query(User).filter(User.role == target_role, User.is_active == True).all()
    count = 0
    for u in users:
        create_system_alert(
            db=db,
            user_id=u.id,
            title=title,
            message=message,
            alert_level=alert_level,
            event_type=event_type
        )
        count += 1
    return count

def get_user_notifications(db: Session, user_id: int, unread_only: bool = False) -> List[Notification]:
    query = db.query(Notification).filter(Notification.user_id == user_id)
    if unread_only:
        query = query.filter(Notification.is_read == False)
    return query.order_by(Notification.created_at.desc()).all()

def mark_notification_read(db: Session, notif_id: int) -> bool:
    notif = db.query(Notification).filter(Notification.id == notif_id).first()
    if notif:
        notif.is_read = True
        db.commit()
        return True
    return False
