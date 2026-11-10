"""
Milestone 3: Maintenance Prioritization & Recommendation Engine
Implements automated repair task generation from PDF Section 5 Module 16:
- Priority Categories: Routine Monitoring, Low Priority, Medium Priority, High Priority, Urgent Engineering Review
- Automated work order synthesis
- Engineering deadline scheduling
- Maintenance engineer assignment
"""

from typing import Dict, Any, Optional
from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session
from shared.database.models import (
    MaintenanceTask, InfrastructureAsset, Inspection, AnalysisResult,
    User, Notification
)

PRIORITY_DEADLINES_DAYS = {
    "Urgent Engineering Review": 3,
    "High Priority": 14,
    "Medium Priority": 60,
    "Low Priority": 180,
    "Routine Monitoring": 365
}

def create_maintenance_task_from_assessment(
    db: Session,
    asset_id: int,
    inspection_id: int,
    analysis_id: int,
    severity: str,
    priority: str,
    recommendation: str,
    created_by_user_id: int
) -> MaintenanceTask:
    """
    Synthesizes and records a formal maintenance work order based on AI assessment.
    Dispatches notifications to the Maintenance Engineer.
    """
    asset = db.query(InfrastructureAsset).filter(InfrastructureAsset.id == asset_id).first()
    deadline_days = PRIORITY_DEADLINES_DAYS.get(priority, 60)
    deadline = datetime.now(timezone.utc) + timedelta(days=deadline_days)

    task_title = f"[{priority.upper()}] Repair & Rehabilitation: {asset.name if asset else 'Asset'}"
    description = (
        f"Automated maintenance dispatch generated from inspection finding.\n"
        f"Assessed Severity: {severity}\n"
        f"Assigned Priority: {priority}\n"
        f"Recommended Engineering Action: {recommendation}\n"
        f"Resolution Target Deadline: {deadline.strftime('%Y-%m-%d')}"
    )

    # Find maintenance engineer
    maint_user = db.query(User).filter(User.role == "Maintenance Engineer").first()
    assigned_to_id = maint_user.id if maint_user else created_by_user_id

    task = MaintenanceTask(
        asset_id=asset_id,
        inspection_id=inspection_id,
        analysis_id=analysis_id,
        task_title=task_title,
        description=description,
        priority=priority,
        status="Assigned" if maint_user else "Pending",
        assigned_to_id=assigned_to_id,
        created_by_id=created_by_user_id,
        deadline=deadline
    )
    db.add(task)
    db.commit()
    db.refresh(task)

    # Notification
    if maint_user:
        alert_level = "Critical" if priority == "Urgent Engineering Review" else ("High" if priority == "High Priority" else "Medium")
        notif = Notification(
            user_id=maint_user.id,
            title=f"Maintenance Task Assigned: {priority}",
            message=f"Work order '{task_title}' assigned for {asset.name if asset else 'infrastructure asset'}.",
            alert_level=alert_level,
            event_type="Maintenance Task Assigned",
            related_entity_type="MaintenanceTask",
            related_entity_id=task.id
        )
        db.add(notif)
        db.commit()

    return task
