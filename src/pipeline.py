"""Master End-to-End Orchestrator connecting Tasks 1, 2, 3, and 4 into one TriageDecision."""

from __future__ import annotations

from src.config import load_taxonomy
from src.contracts import PriorityLevel, TicketCategory, TicketInput, TriageDecision
from src.nlp_engine.classifier import SupportNLPClassifier
from src.rag_clustering.rag_assistant import PolicyRAGAndClusterEngine
from src.vision_triage.inspector import VisionAttachmentInspector

INFRA_OUTAGE_SIGNATURES = (
    "504",
    "502",
    "503",
    "gateway timeout",
    "internal server error",
    "database connection",
    "قاعده البيانات",
)


class SupportTriagePipeline:
    """Single entry point used by both FastAPI (`api/main.py`) and Streamlit (`app/streamlit_app.py`)."""

    def __init__(self, enable_vision: bool | None = None) -> None:
        self.taxonomy = {c["id"]: c for c in load_taxonomy()["categories"]}
        self.nlp = SupportNLPClassifier()
        self.rag = PolicyRAGAndClusterEngine()
        self.vision = VisionAttachmentInspector(enabled=enable_vision)

    def run(self, ticket: TicketInput) -> TriageDecision:
        # Step 1: Inspect optional image attachment (extracts OCR text if screenshot, or checks box damage)
        vision_res = self.vision.inspect(ticket)

        # Step 2: Run Bilingual NLP Classification on customer's written complaint first
        base_nlp = self.nlp.analyze(ticket, extra_ocr_text="")
        if (
            vision_res.attachment_type == "screenshot"
            and vision_res.extracted_ocr_text
            and base_nlp.damage_claim_intent != "claims_damage"
        ):
            nlp_res = self.nlp.analyze(ticket, extra_ocr_text=vision_res.extracted_ocr_text)
        else:
            nlp_res = base_nlp
        reasons: list[str] = []

        # Deterministic Infrastructure Outage Guardrail (only when not a physical parcel damage claim)
        low_norm = nlp_res.normalized_text.lower()
        if nlp_res.damage_claim_intent != "claims_damage" and any(sig in low_norm for sig in INFRA_OUTAGE_SIGNATURES):
            if nlp_res.category != TicketCategory.TECHNICAL_SUPPORT:
                nlp_res.category = TicketCategory.TECHNICAL_SUPPORT
            nlp_res.priority = PriorityLevel.CRITICAL
            reasons.append("تصعيد حرج (CRITICAL): رصد كود عطل سيرفر / توقف خدمة يتطلب تدخل فريق الهندسة")

        # Step 3: Full 2x2 Multimodal Consistency Check (Neural Text Intent <-> Package Photo + 4-Tier Severity)
        vision_res.consistency_status = self.vision.evaluate_multimodal_consistency(
            nlp_res.category,
            vision_res,
            normalized_text=nlp_res.normalized_text,
            damage_claim_intent=nlp_res.damage_claim_intent,
            semantic_intent_id=nlp_res.semantic_intent_id,
        )

        # Step 4: Run Bilingual Policy RAG + Duplicate Outage Detection (Multimodal-Context Aware!)
        rag_res = self.rag.process(ticket, nlp_res, vision=vision_res)

        # Step 5: Final Priority, SLA & Human Review Fusion Logic
        final_priority = nlp_res.priority
        needs_review = nlp_res.needs_human_review

        if nlp_res.needs_human_review:
            reasons.append(f"انخفاض ثقة تصنيف النص ({nlp_res.category_confidence:.0%})")

        if vision_res.consistency_status == "consistent":
            final_priority = PriorityLevel.CRITICAL
            reasons.append(
                f"تطابق التلف الهيكلي في الصورة ({vision_res.damage_severity_score}%) مع شكوى العميل -> رفع الأولوية لقصوى (CRITICAL)"
            )
        elif vision_res.consistency_status == "consistent_moderate":
            final_priority = PriorityLevel.HIGH
            reasons.append(
                f"انبعاج متوسط بجدار العبوة ({vision_res.damage_severity_score}%) -> توجيه بأولوية عالية (HIGH) لفحص سلامة المنتج"
            )
        elif vision_res.consistency_status == "cosmetic_damage_item_safe":
            needs_review = False
            final_priority = PriorityLevel.MEDIUM
            reasons.append(
                f"ضرر سطحي محدود بالعبوة الخارجية فقط ({vision_res.damage_severity_score}%) والمنتج الداخلي سليم غالباً -> توجيه متوازن (MEDIUM) دون تصعيد حرج"
            )
        elif vision_res.consistency_status == "cosmetic_box_inner_claim_review":
            needs_review = True
            final_priority = PriorityLevel.HIGH
            reasons.append(
                f"النص يفيد بكسر المنتج بينما الصورة تُظهر ضرراً سطحياً فقط بالعبوة ({vision_res.damage_severity_score}%) -> مراجعة بشرية"
            )
        elif vision_res.consistency_status == "mismatch_review":
            needs_review = True
            final_priority = PriorityLevel.MEDIUM
            reasons.append("تعارض: العميل يدّعي وجود كسر لكن صورة الكرتونة المرفقة سليمة")
        elif vision_res.consistency_status == "mismatch_damaged_photo":
            needs_review = True
            final_priority = PriorityLevel.HIGH
            reasons.append("تعارض عكسي: العميل كتب أن الطرد سليم لكن الصورة المرفقة بها تلف واضح في الكرتونة!")
        elif vision_res.consistency_status == "consistent_intact":
            needs_review = False
            final_priority = PriorityLevel.LOW
            reasons.append("تأكيد مزدوج (نص + صورة): الطلب والكرتونة بحالة سليمة تماماً")
        elif vision_res.consistency_status == "unreported_visual_damage":
            needs_review = True
            reasons.append("تنبيه: الصورة المرفقة تُظهر تلفاً في الكرتونة رغم عدم ذكره صراحةً في النص")
        elif vision_res.consistency_status == "unrelated_attachment":
            needs_review = True
            reasons.append("الصورة المرفقة غير مرتبطة بطرود الشحن أو لقطات الأعطال — تم الاعتماد على النص وتحويلها لمراجعة بشرية")

        if rag_res.is_duplicate_incident and final_priority in {PriorityLevel.MEDIUM, PriorityLevel.HIGH}:
            final_priority = PriorityLevel.CRITICAL
            reasons.append(
                f"تصعيد حرج (CRITICAL): اكتشاف عطل جماعي متكرر مع ({', '.join(rag_res.similar_ticket_ids)})"
            )

        # Hard invariant: CRITICAL priority ALWAYS carries an explicit written escalation reason
        if final_priority == PriorityLevel.CRITICAL and not any("CRITICAL" in r or "حرج" in r for r in reasons):
            reasons.insert(
                0,
                f"تصعيد حرج (CRITICAL): شكوى حرجة ({nlp_res.semantic_intent_ar or nlp_res.category.value}) تستوجب تدخلاً فورياً",
            )

        cat_meta = self.taxonomy[nlp_res.category.value]
        return TriageDecision(
            ticket_id=ticket.ticket_id,
            final_category=nlp_res.category,
            assigned_department=cat_meta["department"],
            final_priority=final_priority,
            sla_target_hours=int(cat_meta["default_sla_hours"]),
            needs_human_review=needs_review,
            escalation_reason=" | ".join(reasons) if reasons else None,
            nlp=nlp_res,
            rag=rag_res,
            vision=vision_res,
        )
