"""Comprehensive 11-Point Portable End-to-End Health Audit across NLP, External Arabic Holdout, Vision, OCR, RAG & FastAPI."""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from fastapi.testclient import TestClient  # noqa: E402
from api.main import app  # noqa: E402
from src.contracts import TicketInput  # noqa: E402
from src.pipeline import SupportTriagePipeline  # noqa: E402


def main() -> None:
    pipe = SupportTriagePipeline(enable_vision=True)
    probe = pipe.nlp.analyze(TicketInput("P", "تجربة", "فاتورة"))
    print("1. NLP Engine:", probe.model_used)
    print("2. E5 Semantic Ready:", pipe.nlp.semantic_encoder.is_ready)
    print("3. Vision Engine:", pipe.vision.active_model_name)

    ar_6 = [
        ("RETURNS_AND_REFUNDS", "الكرتونة قديمة وشكلها مش لايق والشاشة مشروخة"),
        ("BILLING_AND_PAYMENTS", "اتخصم مني المبلغ مرتين من الفيزا"),
        ("TECHNICAL_SUPPORT", "التطبيق بيقفل لوحده وبيطلع خطأ 504"),
        ("ORDER_AND_SHIPPING", "الشحنة متأخرة بقالها اسبوع ورقم التتبع واقف"),
        ("PRODUCT_AND_SALES", "محتاجين عرض سعر لشراء 25 شاشة للشركة ومعرفة الضمان"),
        ("ACCOUNT_AND_GENERAL", "عايز اغير الايميل ورقم الموبايل في البروفايل"),
    ]
    for exp, txt in ar_6:
        d = pipe.run(TicketInput("C", txt, txt))
        status = "OK" if d.final_category.value == exp else f"MISMATCH -> {d.final_category.value}"
        print(f"   Category [{exp}]: {status} (conf={d.nlp.category_confidence:.2%})")

    eval_file = ROOT_DIR / "data" / "eval" / "arabic_holdout_benchmark.jsonl"
    rows = [json.loads(x) for x in eval_file.read_text(encoding="utf-8").splitlines() if x.strip()]
    ar24_ok = sum(
        1
        for r in rows
        if pipe.run(TicketInput(r["ticket_id"], r["subject"], r["body"])).final_category.value
        == r["expected_category"]
    )
    print(f"4. Internal Diagnostic Suite (24 Cases): {ar24_ok}/{len(rows)} ({ar24_ok / len(rows):.1%})")

    ext_file = ROOT_DIR / "data" / "eval" / "external_arabic_holdout_test.jsonl"
    if ext_file.exists():
        ext_rows = [json.loads(x) for x in ext_file.read_text(encoding="utf-8").splitlines() if x.strip()]
        ext_ok = sum(
            1
            for r in ext_rows
            if pipe.nlp.analyze(TicketInput(r["ticket_id"], "", r["text"])).category.value
            == r["expected_category"]
        )
        print(
            f"5. Official External Unseen Arabic Holdout (Suplyd + ArBanking77): "
            f"{ext_ok}/{len(ext_rows)} ({ext_ok / len(ext_rows):.2%})"
        )

    img_dir = ROOT_DIR / "presentation" / "demo_test_images"
    d_ocr = pipe.run(
        TicketInput(
            "OCR1",
            "مشكلة في الصورة",
            "شوف السكرين شوت",
            attachment_path=str(img_dir / "05_ocr_error_504_screenshot.png"),
        )
    )
    print("6. OCR Extraction OK:", "504" in d_ocr.vision.extracted_ocr_text, "-> Routed:", d_ocr.final_category.value)

    d_dmg = pipe.run(
        TicketInput(
            "V1",
            "الأوردر مكسور",
            "الكرتونة متطبقة",
            attachment_path=str(img_dir / "01_damaged_box_sample1.jpg"),
        )
    )
    d_int = pipe.run(
        TicketInput(
            "V2",
            "الأوردر مكسور",
            "الكرتونة متطبقة",
            attachment_path=str(img_dir / "03_intact_clean_box_sample1.jpg"),
        )
    )
    d_pos = pipe.run(
        TicketInput(
            "V3",
            "الأوردر سليم",
            "الكرتونة سليمة",
            attachment_path=str(img_dir / "03_intact_clean_box_sample1.jpg"),
        )
    )
    d_ood = pipe.run(
        TicketInput(
            "V4",
            "اتخصم مني المبلغ مرتين",
            "تم سحب المبلغ مرتين من الفيزا",
            attachment_path=str(img_dir / "12_unrelated_cat_ood_test.jpg"),
        )
    )
    print("7. Vision Damaged Match OK:", d_dmg.vision.is_package_damaged is True and d_dmg.vision.consistency_status == "consistent")
    print("8. Vision Intact Mismatch OK:", d_int.vision.is_package_damaged is False and d_int.vision.consistency_status == "mismatch_review")
    print("9. Positive Intact Match OK:", d_pos.vision.consistency_status == "consistent_intact")
    print("10. OOD Cat Neutralized OK:", d_ood.vision.attachment_type == "unrelated_photo" and d_ood.final_category.value == "BILLING_AND_PAYMENTS")

    client = TestClient(app)
    r_h = client.get("/api/v1/health")
    r_t = client.post("/api/v1/triage", json={"ticket_id": "API1", "subject": "اتخصم مرتين", "body": "تم سحب المبلغ مرتين من البطاقة"})
    r_n = client.post("/api/v1/nlp/analyze", json={"ticket_id": "API2", "subject": "Invoice request", "body": "Please send my tax invoice PDF"})
    print("11. FastAPI Endpoints:", r_h.status_code, r_t.status_code, r_n.status_code)


if __name__ == "__main__":
    main()
