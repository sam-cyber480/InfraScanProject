import os
import hashlib
from typing import Dict, Any, List
import cv2
import numpy as np
from sqlalchemy.orm import Session
from shared.config.settings import settings
from shared.database.models import InspectionImage

SUPPORTED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp", ".tiff", ".webp"}

def validate_image_file(
    file_bytes: bytes,
    filename: str,
    db: Session = None,
    allow_duplicates: bool = False
) -> Dict[str, Any]:
    """
    Module 3 Image Validation:
    - Supported format validation
    - File size validation
    - Resolution validation
    - Blur detection (Laplacian variance)
    - Low-light detection (Mean luminance)
    - Duplicate image detection
    """
    errors: List[str] = []
    warnings: List[str] = []

    # 1. Format check
    ext = os.path.splitext(filename.lower())[1]
    if ext not in SUPPORTED_EXTENSIONS:
        errors.append(f"Unsupported file format '{ext}'. Must be one of: {list(SUPPORTED_EXTENSIONS)}")

    # 2. File size check
    size_mb = len(file_bytes) / (1024 * 1024)
    if size_mb > settings.MAX_IMAGE_SIZE_MB:
        errors.append(f"File size ({size_mb:.2f} MB) exceeds maximum allowed {settings.MAX_IMAGE_SIZE_MB} MB")

    # 3. Decode image
    nparr = np.frombuffer(file_bytes, np.uint8)
    img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    if img is None:
        errors.append("Invalid or corrupted image stream.")
        return {
            "is_valid": False,
            "errors": errors,
            "warnings": warnings,
            "blur_score": 0.0,
            "is_blurry": False,
            "brightness_score": 0.0,
            "is_low_light": False,
            "width": 0,
            "height": 0,
            "file_size_kb": len(file_bytes) / 1024.0
        }

    h, w = img.shape[:2]

    # 4. Resolution check
    if w < settings.MIN_IMAGE_DIMENSION or h < settings.MIN_IMAGE_DIMENSION:
        errors.append(f"Image resolution {w}x{h} is below minimum requirement {settings.MIN_IMAGE_DIMENSION}x{settings.MIN_IMAGE_DIMENSION}px")

    # 5. Blur detection (Laplacian variance)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    blur_score = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    is_blurry = blur_score < settings.BLUR_THRESHOLD
    if is_blurry:
        warnings.append(f"Image may be blurry (Laplacian score {blur_score:.1f} < threshold {settings.BLUR_THRESHOLD})")

    # 6. Low-light detection (Mean luminance)
    brightness_score = float(np.mean(gray))
    is_low_light = brightness_score < settings.LOW_LIGHT_THRESHOLD
    if is_low_light:
        warnings.append(f"Image exhibits low-light conditions (Mean luminance {brightness_score:.1f} < threshold {settings.LOW_LIGHT_THRESHOLD})")

    # 7. Duplicate image detection
    file_hash = hashlib.md5(file_bytes).hexdigest()
    is_duplicate = False
    if db and not allow_duplicates:
        # Check against existing filenames or hash
        match = db.query(InspectionImage).filter(InspectionImage.original_filename == filename).first()
        if match:
            warnings.append(f"Potential duplicate upload detected: '{filename}' previously uploaded.")
            is_duplicate = True

    is_valid = len(errors) == 0

    return {
        "is_valid": is_valid,
        "errors": errors,
        "warnings": warnings,
        "blur_score": round(blur_score, 2),
        "is_blurry": is_blurry,
        "brightness_score": round(brightness_score, 2),
        "is_low_light": is_low_light,
        "is_duplicate": is_duplicate,
        "width": w,
        "height": h,
        "file_size_kb": round(len(file_bytes) / 1024.0, 2),
        "image_hash": file_hash
    }
