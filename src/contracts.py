"""Unified Data Contracts (Single Source of Truth) across all 5 team modules.

Every team member builds against these exact input/output schemas so that:
- Task 1 (Data & Baseline)
- Task 2 (Multilingual Transformer NLP)
- Task 3 (RAG & Duplicate Clustering)
- Task 4 (Optional Vision Package Damage & OCR)
- Task 5 (FastAPI & Streamlit UI)
plug together seamlessly without integration conflicts.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from enum import Enum
from typing import Any


class PriorityLevel(str, Enum):
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


class TicketCategory(str, Enum):
    TECHNICAL_SUPPORT = "TECHNICAL_SUPPORT"
    BILLING_AND_PAYMENTS = "BILLING_AND_PAYMENTS"
    RETURNS_AND_REFUNDS = "RETURNS_AND_REFUNDS"
    ORDER_AND_SHIPPING = "ORDER_AND_SHIPPING"
    PRODUCT_AND_SALES = "PRODUCT_AND_SALES"
    ACCOUNT_AND_GENERAL = "ACCOUNT_AND_GENERAL"


@dataclass
class TicketInput:
    """Raw incoming customer support ticket (Arabic or English, optional image attachment)."""

    ticket_id: str
    subject: str
    body: str
    customer_id: str | None = None
    attachment_path: str | None = None  # Optional package photo or error screenshot

    @property
    def full_text(self) -> str:
        return f"{self.subject.strip()} — {self.body.strip()}".strip(" —")


@dataclass
class NLPPrediction:
    """Output contract for Task 1 (Baseline) & Task 2 (Multilingual Transformer)."""

    category: TicketCategory
    priority: PriorityLevel
    category_confidence: float
    priority_confidence: float
    detected_language: str  # 'ar' or 'en'
    needs_human_review: bool
    model_used: str  # e.g., 'xlm-roberta + e5-multilingual-onnx'
    normalized_text: str = ""
    semantic_intent_id: str = ""
    semantic_intent_ar: str = ""
    damage_claim_intent: str = "no_damage_mentioned"


@dataclass
class VisionResult:
    """Output contract for Task 4 (Package Damage CV, Spatial Bounding-Box Localization & Screenshot OCR)."""

    enabled: bool
    has_attachment: bool
    attachment_type: str = "none"  # 'package_photo' | 'screenshot' | 'unrelated_photo' | 'none'
    is_package_damaged: bool | None = None
    damage_confidence: float | None = None
    damage_severity_score: int = 0
    damage_severity_tier: str = "NONE"  # 'NONE' | 'MINOR_COSMETIC' | 'MODERATE' | 'SEVERE_STRUCTURAL'
    item_safety_assessment: str = "NOT_APPLICABLE"  # 'ITEM_SAFE' | 'COSMETIC_ONLY_ITEM_SAFE' | 'INSPECTION_REQUIRED' | 'ITEM_COMPROMISED'
    affected_area_pct: float = 0.0
    damage_regions: list[dict[str, Any]] = field(default_factory=list)
    extracted_ocr_text: str = ""
    consistency_status: str = "not_applicable"


@dataclass
class RAGAndClusterResult:
    """Output contract for Task 3 (Bilingual Policy RAG + Duplicate Incident Clustering)."""

    suggested_reply: str
    matched_policy_section: str
    retrieval_score: float
    is_duplicate_incident: bool = False
    similar_ticket_ids: list[str] = field(default_factory=list)
    max_similarity_score: float = 0.0


@dataclass
class TriageDecision:
    """Final Master Pipeline output consumed by FastAPI (Task 5A) & Streamlit UI (Task 5B)."""

    ticket_id: str
    final_category: TicketCategory
    assigned_department: str
    final_priority: PriorityLevel
    sla_target_hours: int
    needs_human_review: bool
    escalation_reason: str | None
    nlp: NLPPrediction
    rag: RAGAndClusterResult
    vision: VisionResult

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)
