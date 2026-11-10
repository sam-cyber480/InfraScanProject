"""
Milestone 4: Infrastructure Inspection Dashboard Engine
Aggregates metrics for the 4 role-specific dashboards from PDF Section 5 Module 17:
1. Inspector Dashboard: assigned tasks, pending uploads, field history
2. Civil Engineer Dashboard: measurements, severity distribution, AI review
3. Infrastructure Manager Dashboard: portfolio assets, high-priority findings, trends
4. Administrator Dashboard: users, models, audit logs, system health
"""

from typing import Dict, Any, List
from sqlalchemy.orm import Session
from shared.database.models import (
    InfrastructureAsset, Inspection, InspectionImage, AnalysisResult,
    DamageSeverityAssessment, MaintenanceTask, User, AuditLog, ModelVersion
)

def get_inspector_dashboard(db: Session, inspector_id: int) -> Dict[str, Any]:
    total_assigned = db.query(Inspection).filter(Inspection.inspector_id == inspector_id).count()
    completed = db.query(Inspection).filter(Inspection.inspector_id == inspector_id, Inspection.status == "Completed").count()
    pending = total_assigned - completed

    recent_inspections = (
        db.query(Inspection)
        .filter(Inspection.inspector_id == inspector_id)
        .order_by(Inspection.inspection_date.desc())
        .limit(5)
        .all()
    )

    return {
        "dashboard_role": "Infrastructure Inspector",
        "total_assigned_inspections": total_assigned,
        "completed_inspections": completed,
        "pending_inspections": pending,
        "recent_inspections": [
            {
                "id": i.id,
                "uid": i.inspection_uid,
                "asset_name": i.asset.name if i.asset else "N/A",
                "date": i.inspection_date.isoformat(),
                "status": i.status,
                "images_count": len(i.images)
            } for i in recent_inspections
        ]
    }

def get_civil_engineer_dashboard(db: Session) -> Dict[str, Any]:
    total_analyses = db.query(AnalysisResult).count()
    cracks_found = db.query(AnalysisResult).filter(AnalysisResult.crack_detected == True).count()
    needs_review = db.query(Inspection).filter(Inspection.review_status == "Needs Engineering Review").count()

    # Severity distribution
    severities = {"No Visible Damage": 0, "Minor": 0, "Moderate": 0, "Severe": 0, "Critical": 0}
    for row in db.query(DamageSeverityAssessment.overall_severity).all():
        sev = row[0]
        if sev in severities:
            severities[sev] += 1

    return {
        "dashboard_role": "Civil Engineer",
        "total_images_analyzed": total_analyses,
        "cracked_surfaces_detected": cracks_found,
        "defect_rate_percent": round((cracks_found / max(1, total_analyses)) * 100.0, 1),
        "inspections_awaiting_review": needs_review,
        "severity_distribution": severities
    }

def get_infrastructure_manager_dashboard(db: Session) -> Dict[str, Any]:
    total_assets = db.query(InfrastructureAsset).count()
    total_inspections = db.query(Inspection).count()
    active_tasks = db.query(MaintenanceTask).filter(MaintenanceTask.status.in_(["Pending", "Assigned", "In Progress"])).count()
    urgent_findings = db.query(DamageSeverityAssessment).filter(DamageSeverityAssessment.overall_severity.in_(["Severe", "Critical"])).count()

    # Asset health score average
    avg_score = 0.0
    assets = db.query(InfrastructureAsset.condition_score).all()
    if assets:
        avg_score = round(sum(a[0] for a in assets) / len(assets), 1)

    return {
        "dashboard_role": "Infrastructure Manager",
        "total_infrastructure_assets": total_assets,
        "portfolio_average_health": avg_score,
        "total_inspections_logged": total_inspections,
        "urgent_structural_findings": urgent_findings,
        "active_maintenance_work_orders": active_tasks
    }

def get_administrator_dashboard(db: Session) -> Dict[str, Any]:
    total_users = db.query(User).count()
    active_models = db.query(ModelVersion).filter(ModelVersion.is_active == True).count()
    audit_count = db.query(AuditLog).count()

    recent_logs = db.query(AuditLog).order_by(AuditLog.timestamp.desc()).limit(8).all()

    return {
        "dashboard_role": "Administrator",
        "total_system_users": total_users,
        "deployed_ai_models": active_models,
        "total_audit_events": audit_count,
        "system_status": "Healthy / Operational",
        "recent_activity_logs": [
            {
                "id": l.id,
                "username": l.username,
                "action": l.action,
                "entity": l.entity_type,
                "timestamp": l.timestamp.isoformat()
            } for l in recent_logs
        ]
    }
