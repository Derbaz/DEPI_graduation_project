"""Bilingual Policy RAG & FAISS Vector Duplicate Incident Detector (Task 3).

Uses `FAISS` (`IndexFlatIP` inner-product cosine search) + Multilingual Word/Char N-gram Vectorizer
when `faiss-cpu` & `scikit-learn` are available (sub-millisecond CPU latency for Arabic + English),
with automatic pure-Python fallback if run in minimal environments.
"""

from __future__ import annotations

import math
import re
from collections import Counter
from pathlib import Path

import numpy as np

from src.config import SETTINGS
from src.contracts import NLPPrediction, RAGAndClusterResult, TicketCategory, TicketInput, VisionResult
from src.data_pipeline.arabic_normalizer import normalize_bilingual_text

TOKEN_RE = re.compile(r"[\w\u0600-\u06FF]{2,}")


def _tokenize(text: str) -> Counter[str]:
    norm = normalize_bilingual_text(text).lower()
    return Counter(TOKEN_RE.findall(norm))


def _cosine_counter(a: Counter[str], b: Counter[str]) -> float:
    if not a or not b:
        return 0.0
    dot = sum(a[k] * b[k] for k in (a.keys() & b.keys()))
    norm_a = math.sqrt(sum(v * v for v in a.values()))
    norm_b = math.sqrt(sum(v * v for v in b.values()))
    return dot / (norm_a * norm_b) if (norm_a and norm_b) else 0.0


class PolicyRAGAndClusterEngine:
    """Retrieves grounded bilingual policy sections via FAISS & detects duplicate mass outages."""

    def __init__(
        self,
        kb_dir: Path | None = None,
        duplicate_threshold: float | None = None,
    ) -> None:
        self.kb_dir = kb_dir or SETTINGS.knowledge_base_dir
        self.duplicate_threshold = duplicate_threshold or SETTINGS.duplicate_similarity_threshold
        self._sections: dict[str, list[tuple[str, str, Counter[str]]]] = {"ar": [], "en": []}
        self._faiss_indices: dict[str, object] = {}
        self._vectorizers: dict[str, object] = {}
        self._recent_tickets: list[tuple[str, str, str, Counter[str]]] = []
        self._load_knowledge_base()
        self._build_faiss_kb_indices()

    def _load_knowledge_base(self) -> None:
        mapping = {
            "ar": self.kb_dir / "company_policies_ar.md",
            "en": self.kb_dir / "company_policies_en.md",
        }
        for lang, path in mapping.items():
            if not path.exists():
                continue
            raw = path.read_text(encoding="utf-8")
            chunks = re.split(r"\n##\s+", raw)
            for chunk in chunks[1:]:
                lines = chunk.strip().splitlines()
                heading = lines[0].strip()
                body = "\n".join(lines[1:]).strip()
                self._sections[lang].append(
                    (heading, body, _tokenize(f"{heading} {body}"))
                )

    def _build_faiss_kb_indices(self) -> None:
        """Build normalized vector indices per language (FAISS if installed, else sklearn SVD/TF-IDF vector index)."""
        try:
            from sklearn.feature_extraction.text import TfidfVectorizer

            for lang, items in self._sections.items():
                if not items:
                    continue
                corpus = [normalize_bilingual_text(f"{h} {b}") for h, b, _ in items]
                vec = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True)
                mat = vec.fit_transform(corpus).toarray().astype("float32")
                norms = np.linalg.norm(mat, axis=1, keepdims=True)
                norms[norms == 0] = 1.0
                mat = mat / norms
                self._vectorizers[lang] = vec
                try:
                    import faiss

                    index = faiss.IndexFlatIP(mat.shape[1])
                    index.add(mat)
                    self._faiss_indices[lang] = ("faiss", index)
                except ImportError:
                    self._faiss_indices[lang] = ("numpy_dense", mat)
        except Exception:
            self._faiss_indices = {}
            self._vectorizers = {}

    def process(
        self,
        ticket: TicketInput,
        nlp: NLPPrediction,
        vision: VisionResult | None = None,
    ) -> RAGAndClusterResult:
        lang = "ar" if nlp.detected_language == "ar" else "en"
        sections = self._sections.get(lang, [])

        best_heading = "General Policy"
        best_body = ""
        best_score = 0.0

        # 1. Vector Retrieval (FAISS or Dense L2 Inner-Product) + Category Policy Boost
        if lang in self._faiss_indices and sections:
            vec = self._vectorizers[lang]
            backend, idx_obj = self._faiss_indices[lang]
            q_mat = vec.transform([f"{nlp.normalized_text} {nlp.category.value}"]).toarray().astype("float32")
            q_norm = np.linalg.norm(q_mat)
            if q_norm > 0:
                q_mat = q_mat / q_norm
            if backend == "faiss":
                scores, idxs = idx_obj.search(q_mat, len(sections))
                pairs = zip(scores[0], idxs[0])
            else:
                sims = (q_mat @ idx_obj.T)[0]
                order = np.argsort(-sims)
                pairs = [(float(sims[i]), int(i)) for i in order]
            for raw_score, idx in pairs:
                if idx < 0:
                    continue
                heading, body, _ = sections[int(idx)]
                boosted = float(raw_score) + (0.45 if nlp.category.value in heading else 0.0)
                boosted = min(0.99, boosted)
                if boosted > best_score:
                    best_score = boosted
                    best_heading = heading
                    best_body = body
        else:
            query_vec = _tokenize(f"{nlp.normalized_text} {nlp.category.value}")
            for heading, body, sec_vec in sections:
                score = _cosine_counter(query_vec, sec_vec)
                if nlp.category.value in heading:
                    score = min(0.99, score + 0.45)
                if score > best_score:
                    best_score = score
                    best_heading = heading
                    best_body = body

        suggested_reply = self._draft_grounded_reply(
            ticket,
            nlp.category,
            lang,
            best_body,
            nlp.normalized_text,
            vision,
            nlp.semantic_intent_id,
        )

        # 2. Duplicate / Mass Outage Incident Clustering
        similar_ids: list[str] = []
        max_sim = 0.0
        ticket_vec = _tokenize(nlp.normalized_text)
        for prev_id, prev_lang, prev_text, prev_vec in self._recent_tickets:
            if prev_id == ticket.ticket_id:
                continue
            sim = _cosine_counter(ticket_vec, prev_vec)
            if sim > max_sim:
                max_sim = sim
            if sim >= self.duplicate_threshold:
                similar_ids.append(prev_id)

        self._recent_tickets.append((ticket.ticket_id, lang, nlp.normalized_text, ticket_vec))

        return RAGAndClusterResult(
            suggested_reply=suggested_reply,
            matched_policy_section=best_heading,
            retrieval_score=round(best_score, 4),
            is_duplicate_incident=len(similar_ids) > 0,
            similar_ticket_ids=similar_ids,
            max_similarity_score=round(max_sim, 4),
        )

    @staticmethod
    def _draft_grounded_reply(
        ticket: TicketInput,
        category: TicketCategory,
        lang: str,
        policy_excerpt: str,
        norm_text: str = "",
        vision: VisionResult | None = None,
        semantic_intent_id: str = "",
    ) -> str:
        from src.nlp_engine.semantic_encoder import SEMANTIC_PROTOTYPES

        proto_map = {p.intent_id: p for p in SEMANTIC_PROTOTYPES}
        matched_proto = proto_map.get(semantic_intent_id)
        clean_policy = policy_excerpt.replace("- ", "• ")
        v_status = vision.consistency_status if vision is not None else "not_applicable"
        dmg_pct = round((vision.damage_confidence or 0.0) * 100, 1) if vision is not None else 0.0

        if lang == "ar":
            proto_opening = matched_proto.reply_opening_ar if matched_proto else ""
            # Dynamic Multimodal-Aware Reply Opening & Action Plan
            if v_status == "consistent_intact":
                return (
                    f"مرحباً بك عميلنا العزيز (تذكرة {ticket.ticket_id})،\n"
                    f"شكراً جزيلاً لتواصلك وتأكيدك استلام الطلب بحالة سليمة! تم أيضاً التحقق من سلامة الكرتونة في الصورة المرفقة ({dmg_pct}% سليمة).\n"
                    f"لا يلزم اتخاذ أي إجراء إضافي، ونذكرك بأن ضمان الاستبدال ساري لمدة 14 يوماً في حال احتجت أي مساعدة لاحقاً."
                )
            if v_status == "mismatch_damaged_photo":
                return (
                    f"مرحباً بك عميلنا العزيز (تذكرة {ticket.ticket_id})،\n"
                    f"لاحظنا أنك ذكرت في رسالتك أن الطلب/الكرتونة سليمة، ولكن نظام الفحص البصري رصد انبعاجاً أو تلفاً ظاهرياً في صورة الكرتونة المرفقة بنسبة ({dmg_pct}%).\n"
                    f"للاطمئنان على حقك، قمنا بتحويل التذكرة لموظف الدعم للتأكد معك من سلامة المنتج الداخلي. طبقاً لسياسة الشركة:\n"
                    f"{clean_policy}"
                )
            if v_status == "consistent":
                lead = proto_opening or "نعتذر بشدة عن وصول الشحنة متضررة!"
                return (
                    f"مرحباً بك عميلنا العزيز (تذكرة {ticket.ticket_id})،\n"
                    f"{lead}\n"
                    f"تم التحقق تلقائياً من حالة الطرد/التغليف في الصورة المرفقة ({dmg_pct}%) ومطابقتها لرسالتك، وتم رفع أولوية طلبك فوراً إلى قصوى (CRITICAL — خلال 6 ساعات).\n"
                    f"الإجراء المعتمد طبقاً لسياسة الشركة:\n{clean_policy}"
                )
            if v_status == "mismatch_review":
                lead = proto_opening or "نأسف لوجود مشكلة في طلبك."
                return (
                    f"مرحباً بك عميلنا العزيز (تذكرة {ticket.ticket_id})،\n"
                    f"{lead}\n"
                    f"عند فحص الصورة المرفقة تبين أن الكرتونة الخارجية تبدو سليمة ظاهرياً ({dmg_pct}%)، لذا تم تحويل طلبك لموظف مختص للمراجعة اليدوية.\n"
                    f"يرجى إرفاق صورة إضافية توضح موضع المشكلة لإتمام الإجراء وفق سياسة الشركة:\n{clean_policy}"
                )
            if v_status == "unreported_visual_damage":
                lead = proto_opening or f"بخصوص استفسارك في قسم ({category.value}):"
                return (
                    f"مرحباً بك عميلنا العزيز (تذكرة {ticket.ticket_id})،\n"
                    f"{lead}\n"
                    f"ملاحظة إضافية: لاحظ نظامنا البصري أيضاً وجود تلف ظاهري في صورة الطرد المرفقة ({dmg_pct}%). طبقاً للسياسة المعتمدة:\n{clean_policy}"
                )

            if proto_opening:
                return (
                    f"مرحباً بك عميلنا العزيز (تذكرة {ticket.ticket_id})،\n"
                    f"{proto_opening}\n"
                    f"بناءً على سياسة الشركة المعتمدة:\n{clean_policy}\n"
                    f"جاري المتابعة وسنوافيك بالتحديث."
                )

            # Text-only dynamic tailoring based on specific Arabic sub-issue
            if "مرتين" in norm_text or "اتخصم" in norm_text:
                intro = "نعتذر عن تكرار خصم المبلغ؛ تم تصعيد معاملتك لقسم الحسابات والمدفوعات لمراجعة حركة البطاقة ورد المبلغ الزائد."
            elif "غلط" in norm_text or "ناقص" in norm_text:
                intro = "نعتذر عن الخطأ في محتويات الشحنة؛ تم تسجيل طلب شحن القطعة الصحيحة/الناقصة مجاناً."
            elif "متاخر" in norm_text or "تتبع" in norm_text:
                intro = "نعتذر عن تأخر التوصيل؛ جاري المتابعة العاجلة مع شركة الشحن وتفعيل قسيمة التعويض في حال تجاوز المدة."
            elif "سليم" in norm_text or "سليمه" in norm_text:
                return (
                    f"مرحباً بك عميلنا العزيز (تذكرة {ticket.ticket_id})،\n"
                    f"سعداء جداً بتأكيدك أن الطلب وصلك بحالة سليمة! تم تسجيل ملاحظتك الإيجابية وإغلاق التذكرة، ونسعد بخدمتك دائماً."
                )
            else:
                intro = f"تم استلام طلبك بخصوص ({ticket.subject}) وتوجيهه إلى القسم المختص ({category.value})."

            return (
                f"مرحباً بك عميلنا العزيز (تذكرة {ticket.ticket_id})،\n"
                f"{intro}\n"
                f"بناءً على سياسة الشركة المعتمدة:\n{clean_policy}\n"
                f"جاري المتابعة وسنوافيك بالتحديث."
            )

        # English Dynamic Replies
        if v_status == "consistent_intact":
            return (
                f"Hello (Ticket {ticket.ticket_id}),\n"
                f"Thank you for confirming your order arrived in good condition! Visual inspection also confirmed an intact parcel ({dmg_pct}%). No further action is needed."
            )
        if v_status == "mismatch_damaged_photo":
            return (
                f"Hello (Ticket {ticket.ticket_id}),\n"
                f"You noted the parcel is fine, however our visual inspector detected exterior box damage ({dmg_pct}%). An agent will verify the interior item with you per our policy:\n{clean_policy}"
            )
        if v_status == "consistent":
            return (
                f"Hello (Ticket {ticket.ticket_id}),\n"
                f"We sincerely apologize for the shipping damage. Visual inspection confirmed parcel damage ({dmg_pct}%), escalating your claim to CRITICAL (6-hour SLA):\n{clean_policy}"
            )
        if v_status == "mismatch_review":
            return (
                f"Hello (Ticket {ticket.ticket_id}),\n"
                f"Your damage claim has been assigned for human specialist review because the attached exterior box photo appears intact ({dmg_pct}%). Please share a photo of the inner item damage:\n{clean_policy}"
            )

        return (
            f"Hello regarding ticket ({ticket.ticket_id} — {ticket.subject}),\n"
            f"Your request has been routed to ({category.value}). Per our official support policy:\n"
            f"{clean_policy}\n"
            f"Our specialist team is actively handling your case."
        )
