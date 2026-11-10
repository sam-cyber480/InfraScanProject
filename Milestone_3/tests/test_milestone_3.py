import unittest
import numpy as np
import cv2
from Milestone_3.surface_damage_engine.defect_detector import SurfaceDamageDetector
from Milestone_3.severity_assessment.severity_engine import DamageSeverityEngine
from Milestone_3.explainable_ai.gradcam_engine import ExplainableAIEngine
from Milestone_3.damage_mapping.mapping_engine import generate_geospatial_geojson, calculate_damage_hotspots
from Milestone_3.historical_progression.progression_analyzer import DamageProgressionAnalyzer
from Milestone_3.maintenance_prioritization.workflow_engine import create_maintenance_task_from_assessment
from shared.database.db import SessionLocal, init_db
from shared.database.models import User, InfrastructureAsset, MaintenanceTask

class TestMilestone3(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        init_db()

    def test_01_surface_damage_detector(self):
        detector = SurfaceDamageDetector()
        # Synthetic spalling image with dark cavity and rust
        test_img = np.full((400, 400, 3), 160, dtype=np.uint8)
        # Add dark cavity
        cv2.circle(test_img, (200, 200), 50, (30, 30, 30), -1)
        # Add rust stain (brown/orange in BGR)
        cv2.rectangle(test_img, (80, 80), (140, 140), (25, 60, 180), -1)

        res = detector.detect_surface_defects(test_img)
        self.assertGreater(res["defects_detected_count"], 0)
        categories = res["defect_categories_found"]
        self.assertTrue(any(c in ["Surface corrosion", "Potholes", "Concrete spalling"] for c in categories))

    def test_02_damage_severity_assessment(self):
        engine = DamageSeverityEngine()

        # 1. Minor hairline crack
        minor_geom = {
            "length_mm": 45.0,
            "max_width_mm": 0.25,
            "avg_width_mm": 0.18,
            "branching_points": 0,
            "crack_density_percent": 0.35,
            "surface_area_px": 409600.0,
            "total_crack_area_px": 1400.0
        }
        res_minor = engine.assess_damage(True, minor_geom, [])
        self.assertEqual(res_minor["overall_severity"], "Minor")
        self.assertEqual(res_minor["priority_category"], "Low Priority")

        # 2. Critical structural failure with wide fissure and exposed rebar
        critical_geom = {
            "length_mm": 350.0,
            "max_width_mm": 3.80,
            "avg_width_mm": 2.90,
            "branching_points": 5,
            "crack_density_percent": 6.80,
            "surface_area_px": 409600.0,
            "total_crack_area_px": 28000.0
        }
        critical_defects = [{"defect_category": "Exposed reinforcement", "severity_level": "Severe"}]
        res_crit = engine.assess_damage(True, critical_geom, critical_defects)
        self.assertEqual(res_crit["overall_severity"], "Critical")
        self.assertEqual(res_crit["priority_category"], "Urgent Engineering Review")
        self.assertIn("IMMEDIATE ACTION REQUIRED", res_crit["engineering_recommendation"])

    def test_03_explainable_ai_gradcam(self):
        explainer = ExplainableAIEngine()
        dummy_img = np.full((300, 300, 3), 150, dtype=np.uint8)
        dummy_mask = np.zeros((300, 300), dtype=np.uint8)
        dummy_mask[140:160, 50:250] = 255
        dummy_bboxes = [{"x": 50, "y": 140, "w": 200, "h": 20, "label": "Crack", "conf": 0.94}]

        vis = explainer.generate_all_visualizations(
            dummy_img, dummy_img, dummy_mask, dummy_bboxes
        )
        self.assertEqual(vis["original"].shape, (300, 300, 3))
        self.assertEqual(vis["detection_overlay"].shape, (300, 300, 3))
        self.assertEqual(vis["gradcam_overlay"].shape, (300, 300, 3))
        self.assertEqual(vis["saliency_raw"].shape, (300, 300))
        self.assertTrue(vis["saliency_raw"].max() <= 255)

    def test_04_damage_mapping_geojson(self):
        db = SessionLocal()
        try:
            geojson = generate_geospatial_geojson(db)
            self.assertEqual(geojson["type"], "FeatureCollection")
            self.assertGreater(geojson["total_assets_mapped"], 0)
            feat = geojson["features"][0]
            self.assertEqual(feat["geometry"]["type"], "Point")
            self.assertEqual(len(feat["geometry"]["coordinates"]), 2)
            self.assertIn("asset_uid", feat["properties"])
            self.assertIn("marker_color", feat["properties"])

            hotspots = calculate_damage_hotspots(db)
            self.assertGreater(len(hotspots), 0)
        finally:
            db.close()

    def test_05_historical_progression(self):
        analyzer = DamageProgressionAnalyzer()
        prev_geom = {"length_mm": 100.0, "max_width_mm": 1.0, "avg_width_mm": 0.7, "crack_area_cm2": 0.7, "crack_density_percent": 1.0}
        curr_geom = {"length_mm": 140.0, "max_width_mm": 1.6, "avg_width_mm": 1.1, "crack_area_cm2": 1.5, "crack_density_percent": 2.2}

        res = analyzer.compare_inspections(prev_geom, curr_geom, "Moderate", "Severe", days_between=180)
        self.assertEqual(res["progression_trend"], "Accelerating Deterioration")
        self.assertEqual(res["deltas"]["length_increase_percent"], 40.0)
        self.assertEqual(res["deltas"]["max_width_increase_percent"], 60.0)
        self.assertGreater(res["growth_rates"]["length_mm_per_month"], 0.0)

    def test_06_maintenance_prioritization_workflow(self):
        db = SessionLocal()
        try:
            asset = db.query(InfrastructureAsset).first()
            admin = db.query(User).filter(User.username == "admin").first()

            task = create_maintenance_task_from_assessment(
                db=db,
                asset_id=asset.id,
                inspection_id=None,
                analysis_id=None,
                severity="Critical",
                priority="Urgent Engineering Review",
                recommendation="Install hydraulic shoring and conduct Ultrasonic Pulse Velocity testing.",
                created_by_user_id=admin.id
            )
            self.assertIsNotNone(task.id)
            self.assertEqual(task.priority, "Urgent Engineering Review")
            self.assertIn("URGENT", task.task_title)
            self.assertIsNotNone(task.deadline)
        finally:
            db.close()

    def test_07_gradcam_highres_dimension_broadcast_compatibility(self):
        """
        Validates fix for: ValueError: operands could not be broadcast together with shapes (2160,3840) (640,640)
        Ensures high-resolution, non-square drone/SLR images (2160x3840, 1080x1920) can be visualized
        with 640x640 masks and bounding boxes without crashing and with exact shape preservation.
        """
        explainer = ExplainableAIEngine()

        # Simulate 4K camera capture: 2160 height, 3840 width
        h_orig, w_orig = 2160, 3840
        highres_img = np.full((h_orig, w_orig, 3), 128, dtype=np.uint8)

        # Draw a crack feature on the high-res image
        cv2.line(highres_img, (500, 1000), (3300, 1200), (40, 40, 40), 10)

        # Standard preprocessed 640x640 mask and preprocessed image
        prep_bgr = np.full((640, 640, 3), 128, dtype=np.uint8)
        mask_640 = np.zeros((640, 640), dtype=np.uint8)
        # Bounding box and mask in 640x640 space
        mask_640[180:220, 80:560] = 255
        bboxes_640 = [{"x": 80, "y": 180, "w": 480, "h": 40, "label": "Transverse crack", "conf": 0.96}]

        # This call previously crashed with:
        # ValueError: operands could not be broadcast together with shapes (2160,3840) (640,640)
        vis = explainer.generate_all_visualizations(
            original_bgr=highres_img,
            preprocessed_bgr=prep_bgr,
            binary_mask=mask_640,
            bboxes=bboxes_640
        )

        self.assertEqual(vis["original"].shape, (2160, 3840, 3))
        self.assertEqual(vis["preprocessed"].shape, (640, 640, 3))
        self.assertEqual(vis["detection_overlay"].shape, (2160, 3840, 3))
        self.assertEqual(vis["gradcam_overlay"].shape, (2160, 3840, 3))
        self.assertEqual(vis["saliency_raw"].shape, (2160, 3840))

        # Check also an extreme vertical aspect ratio: 1920x1080
        vert_img = np.full((1920, 1080, 3), 110, dtype=np.uint8)
        vis_vert = explainer.generate_all_visualizations(
            original_bgr=vert_img,
            preprocessed_bgr=prep_bgr,
            binary_mask=mask_640,
            bboxes=bboxes_640
        )
        self.assertEqual(vis_vert["detection_overlay"].shape, (1920, 1080, 3))
        self.assertEqual(vis_vert["gradcam_overlay"].shape, (1920, 1080, 3))

if __name__ == "__main__":
    unittest.main()
