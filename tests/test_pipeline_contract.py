"""Comprehensive End-to-End Contract, Arabic Benchmark & FastAPI Integration Tests."""

from __future__ import annotations

import json
import unittest
from pathlib import Path

from src.contracts import PriorityLevel, TicketCategory, TicketInput
from src.pipeline import SupportTriagePipeline

ROOT_DIR = Path(__file__).resolve().parent.parent
SAMPLE_TICKETS_PATH = ROOT_DIR / "data" / "sample_tickets.jsonl"
ARABIC_BENCHMARK_PATH = ROOT_DIR / "data" / "eval" / "arabic_holdout_benchmark.jsonl"


class TestSupportTriagePipeline(unittest.TestCase):
    def test_arabic_damaged_package_consistency_escalates_to_critical(self) -> None:
        pipe = SupportTriagePipeline(enable_vision=True)
        ticket = TicketInput(
            ticket_id="TCK-AR-1",
            subject="الأوردر وصل مكسور والكرتونة متدغدغة",
            body="الشاشة جوه الكرتونة مكسورة نصين والعلبة مطبقة خالص",
            attachment_path="sample_damaged_box.jpg",
        )
        decision = pipe.run(ticket)
        self.assertEqual(decision.nlp.detected_language, "ar")
        self.assertEqual(decision.final_category, TicketCategory.RETURNS_AND_REFUNDS)
        self.assertEqual(decision.vision.consistency_status, "consistent")
        self.assertEqual(decision.final_priority, PriorityLevel.CRITICAL)
        self.assertIn("RETURNS_AND_REFUNDS", decision.rag.matched_policy_section)

    def test_mismatch_between_damage_claim_and_intact_photo_flags_human_review(self) -> None:
        pipe = SupportTriagePipeline(enable_vision=True)
        ticket = TicketInput(
            ticket_id="TCK-AR-2",
            subject="المنتج وصل تالف ومكسور",
            body="أطالب باستبدال فوري لأن العلبة متدغدغة",
            attachment_path="clean_intact_box.jpg",
        )
        decision = pipe.run(ticket)
        self.assertEqual(decision.vision.consistency_status, "mismatch_review")
        self.assertTrue(decision.needs_human_review)

    def test_english_duplicate_outage_clustering_and_vision_disabled_mode(self) -> None:
        pipe = SupportTriagePipeline(enable_vision=False)
        t1 = TicketInput(
            ticket_id="TCK-EN-1",
            subject="Payment gateway timeout 504 on checkout",
            body="Receiving HTTP 504 Gateway Timeout during checkout API calls.",
        )
        t2 = TicketInput(
            ticket_id="TCK-EN-2",
            subject="Checkout failing with 504 Gateway Timeout",
            body="Cannot complete payment checkout since morning due to 504 Gateway Timeout.",
        )
        d1 = pipe.run(t1)
        d2 = pipe.run(t2)

        self.assertFalse(d1.vision.enabled)
        self.assertEqual(d1.final_category, TicketCategory.TECHNICAL_SUPPORT)
        self.assertTrue(d2.rag.is_duplicate_incident)
        self.assertIn("TCK-EN-1", d2.rag.similar_ticket_ids)
        self.assertEqual(d2.final_priority, PriorityLevel.CRITICAL)

    def test_ambiguous_ticket_triggers_human_review(self) -> None:
        pipe = SupportTriagePipeline(enable_vision=False)
        ambiguous = TicketInput(
            ticket_id="TCK-AMB-1",
            subject="سؤال عام",
            body="ممكن حد يتواصل معايا ضروري بخصوص موضوع امبارح؟",
        )
        decision = pipe.run(ambiguous)
        self.assertTrue(decision.needs_human_review)

    def test_arabic_24_ticket_holdout_benchmark_accuracy(self) -> None:
        pipe = SupportTriagePipeline(enable_vision=False)
        rows = [
            json.loads(line)
            for line in ARABIC_BENCHMARK_PATH.read_text(encoding="utf-8").splitlines()
            if line.strip()
        ]
        self.assertEqual(len(rows), 24)
        correct = 0
        for row in rows:
            d = pipe.run(TicketInput(ticket_id=row["ticket_id"], subject=row["subject"], body=row["body"]))
            if d.final_category.value == row["expected_category"]:
                correct += 1
        accuracy = correct / len(rows)
        self.assertGreaterEqual(accuracy, 0.85, f"Arabic benchmark accuracy too low: {accuracy:.2%}")

    def test_fastapi_endpoints_if_installed(self) -> None:
        try:
            from fastapi.testclient import TestClient
            from api.main import app
        except ImportError:
            self.skipTest("fastapi/httpx not installed in active interpreter")

        client = TestClient(app)
        health = client.get("/api/v1/health")
        self.assertEqual(health.status_code, 200)

        resp = client.post(
            "/api/v1/triage",
            json={
                "ticket_id": "API-TCK-1",
                "subject": "اتخصم مني المبلغ مرتين من الفيزا",
                "body": "تم سحب 2400 جنيه مرتين أثناء الدفع",
            },
        )
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(body["final_category"], "BILLING_AND_PAYMENTS")

    def test_spatial_damage_bounding_boxes_and_cosmetic_item_safety_tiers(self) -> None:
        pipe = SupportTriagePipeline(enable_vision=True)
        demo_dir = ROOT_DIR / "presentation" / "demo_test_images"

        # 1. Minor cosmetic outer dent -> COSMETIC_ONLY_ITEM_SAFE -> MEDIUM priority (not false CRITICAL!)
        cosmetic_img = demo_dir / "14_minor_cosmetic_dent_box.jpg"
        d_cos = pipe.run(
            TicketInput(
                ticket_id="TCK-COS-1",
                subject="الكرتونة الخارجية واخدة خبطة من الجنب",
                body="استلمت الطرد النهاردة ولاحظت خبطة سطحية في جدار الكرتونة الخارجية",
                attachment_path=str(cosmetic_img) if cosmetic_img.exists() else "minor_cosmetic_dent.jpg",
            )
        )
        self.assertEqual(d_cos.vision.damage_severity_tier, "MINOR_COSMETIC")
        self.assertEqual(d_cos.vision.item_safety_assessment, "COSMETIC_ONLY_ITEM_SAFE")
        self.assertGreaterEqual(len(d_cos.vision.damage_regions), 1)
        self.assertEqual(d_cos.final_priority, PriorityLevel.MEDIUM)

        # 2. Severe cracked phone screen -> SEVERE_STRUCTURAL -> CRITICAL priority + localized bounding box
        severe_img = demo_dir / "10_damaged_cracked_phone_screen.jpg"
        if severe_img.exists():
            d_sev = pipe.run(
                TicketInput(
                    ticket_id="TCK-SEV-1",
                    subject="شاشة الموبايل وصلت مكسورة نصين",
                    body="فتحت العلبة لقيت زجاج الشاشة مكسور بالكامل ومحتاج استبدال فوري",
                    attachment_path=str(severe_img),
                )
            )
            self.assertEqual(d_sev.vision.damage_severity_tier, "SEVERE_STRUCTURAL")
            self.assertEqual(d_sev.vision.item_safety_assessment, "ITEM_COMPROMISED")
            self.assertGreaterEqual(len(d_sev.vision.damage_regions), 1)
            self.assertEqual(d_sev.final_priority, PriorityLevel.CRITICAL)

        # 3. Intact clean carton -> 0 bounding boxes & ITEM_SAFE
        intact_img = demo_dir / "08_intact_shipping_carton.jpg"
        if intact_img.exists():
            d_int = pipe.run(
                TicketInput(
                    ticket_id="TCK-INT-1",
                    subject="الأوردر وصل سليم تماماً",
                    body="الكرتونة سليمة ومش مكسورة والطلب ممتاز شكراً لكم",
                    attachment_path=str(intact_img),
                )
            )
            self.assertEqual(d_int.vision.damage_severity_tier, "NONE")
            self.assertEqual(d_int.vision.item_safety_assessment, "ITEM_SAFE")
            self.assertEqual(len(d_int.vision.damage_regions), 0)


if __name__ == "__main__":
    unittest.main()
