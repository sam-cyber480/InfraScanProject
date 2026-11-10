from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from shared.database.db import get_db
from shared.database.models import Inspection, InfrastructureAsset, User, Notification
from shared.schemas.schemas import InspectionCreate, InspectionUpdate, InspectionOut
from Milestone_1.auth_module.rbac import get_current_user, require_roles, ROLE_CIVIL_ENGINEER, ROLE_ADMIN, ROLE_INSPECTOR

router = APIRouter(prefix="/inspections", tags=["Inspection Management"])

@router.get("", response_model=List[InspectionOut])
def list_inspections(
    asset_id: Optional[int] = Query(None, description="Filter by asset ID"),
    status_filter: Optional[str] = Query(None, alias="status"),
    db: Session = Depends(get_db)
):
    query = db.query(Inspection)
    if asset_id:
        query = query.filter(Inspection.asset_id == asset_id)
    if status_filter:
        query = query.filter(Inspection.status == status_filter)
    return query.order_by(Inspection.inspection_date.desc()).all()

@router.post("", response_model=InspectionOut, status_code=status.HTTP_201_CREATED)
def create_inspection(
    insp_in: InspectionCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # Verify asset exists
    asset = db.query(InfrastructureAsset).filter(InfrastructureAsset.id == insp_in.asset_id).first()
    if not asset:
        raise HTTPException(status_code=404, detail="Target infrastructure asset not found")

    inspector_id = insp_in.inspector_id if insp_in.inspector_id else current_user.id
    timestamp = datetime.utcnow().strftime("%Y%m%d%H%M%S")
    inspection_uid = insp_in.inspection_uid or f"INSP-{asset.asset_uid[:6]}-{timestamp[-6:]}"

    new_insp = Inspection(
        inspection_uid=inspection_uid,
        asset_id=insp_in.asset_id,
        inspector_id=inspector_id,
        inspection_date=insp_in.inspection_date or datetime.utcnow(),
        status="Completed",
        notes=insp_in.notes or "",
        weather_conditions=insp_in.weather_conditions or "Clear / Dry",
        review_status="Pending"
    )
    db.add(new_insp)
    db.commit()
    db.refresh(new_insp)

    # Trigger notification
    notif = Notification(
        user_id=inspector_id,
        title="Inspection Scheduled / Created",
        message=f"Inspection {new_insp.inspection_uid} created for {asset.name}.",
        alert_level="Informational",
        event_type="Inspection Assigned",
        related_entity_type="Inspection",
        related_entity_id=new_insp.id
    )
    db.add(notif)
    db.commit()

    return new_insp

@router.get("/{inspection_id}", response_model=InspectionOut)
def get_inspection(inspection_id: int, db: Session = Depends(get_db)):
    insp = db.query(Inspection).filter(Inspection.id == inspection_id).first()
    if not insp:
        raise HTTPException(status_code=404, detail="Inspection record not found")
    return insp

@router.put("/{inspection_id}/review", response_model=InspectionOut)
def review_inspection(
    inspection_id: int,
    review_status: str = Query(..., description="'Approved' or 'Needs Engineering Review'"),
    review_notes: Optional[str] = None,
    current_user: User = Depends(require_roles([ROLE_CIVIL_ENGINEER, ROLE_ADMIN])),
    db: Session = Depends(get_db)
):
    insp = db.query(Inspection).filter(Inspection.id == inspection_id).first()
    if not insp:
        raise HTTPException(status_code=404, detail="Inspection record not found")

    insp.review_status = review_status
    insp.reviewed_by_id = current_user.id
    insp.reviewed_at = datetime.utcnow()
    if review_notes:
        insp.notes = (insp.notes or "") + f"\n[Engineer Review]: {review_notes}"

    # Notification to inspector
    notif = Notification(
        user_id=insp.inspector_id,
        title=f"Inspection Review: {review_status}",
        message=f"Inspection {insp.inspection_uid} reviewed by {current_user.full_name}.",
        alert_level="Low" if review_status == "Approved" else "High",
        event_type="Engineering Review Required",
        related_entity_type="Inspection",
        related_entity_id=insp.id
    )
    db.add(notif)
    db.commit()
    db.refresh(insp)
    return insp
