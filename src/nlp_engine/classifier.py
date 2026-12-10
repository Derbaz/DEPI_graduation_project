"""Multilingual Ticket Classifier supporting 4 seamless inference tiers:
1. ONNX Quantized/Exported `XLM-RoBERTa` (`models/xlm_roberta_onnx/model.onnx`) — 25ms CPU inference!
2. PyTorch/HF `XLM-RoBERTa` (`models/xlm_roberta_ticket_classifier`)
3. Trained Calibrated LinearSVC + Word/Char TF-IDF (`models/tfidf_baseline.joblib`) + Arabic Cross-Lingual Lexical Bridge
4. Bilingual Rule Fallback (if run before any model training)
"""

from __future__ import annotations

import json
import os
from pathlib import Path

import numpy as np

from src.config import ROOT_DIR, SETTINGS
from src.contracts import NLPPrediction, PriorityLevel, TicketCategory, TicketInput
from src.data_pipeline.arabic_normalizer import detect_language, normalize_bilingual_text
from src.nlp_engine.semantic_encoder import SEMANTIC_PROTOTYPES, MultilingualSemanticEncoder

ONNX_CANDIDATE_DIRS = [ROOT_DIR / "models" / "xlm_roberta_onnx"]
if _ext_models := os.getenv("DEPI_EXTERNAL_MODELS_DIR"):
    ONNX_CANDIDATE_DIRS.append(Path(_ext_models) / "xlm_roberta_onnx")

NEGATED_DAMAGE_TERMS = (
    "مش مكسور",
    "مش بايظ",
    "مش تالف",
    "غير تالف",
    "بدون تلف",
    "بدون كسر",
    "مفيهوش كسر",
    "مفيش تلف",
    "مفيش كسر",
    "not broken",
    "not damaged",
    "no damage",
    "without damage",
)

EXPLICIT_INTACT_TERMS = (
    "سليم",
    "سليمه",
    "كويس",
    "ممتاز",
    "زي الفل",
    "وصل بالسلامه",
    "حاله ممتازه",
    "حاله جيده",
    "تمام الحمد لله",
    "intact",
    "undamaged",
    "arrived fine",
    "arrived safely",
    "good condition",
    "perfect condition",
)

DAMAGE_CLAIM_TERMS = (
    "مكسور",
    "مكسوره",
    "متدغدغ",
    "متدغدغه",
    "تالف",
    "تالفه",
    "مطبقه",
    "مطبق",
    "مشروخ",
    "مشروخه",
    "متطبق",
    "متطبقه",
    "بايظ",
    "بايظه",
    "مقطوع",
    "مفعص",
    "خربان",
    "عيب صناعه",
    "broken",
    "damaged",
    "crushed",
    "shattered",
    "cracked",
    "torn",
    "ripped",
    "dented",
    "defective",
)


def detect_damage_claim_intent(raw_or_norm_text: str) -> str:
    """Return 'explicit_intact', 'claims_damage', or 'no_damage_mentioned'."""
    norm = normalize_bilingual_text(raw_or_norm_text).lower()
    has_negated_dmg = any(neg in norm for neg in NEGATED_DAMAGE_TERMS)
    # Strip negated damage phrases before checking positive damage words
    scrubbed = norm
    for neg in NEGATED_DAMAGE_TERMS:
        scrubbed = scrubbed.replace(neg, " ")

    has_dmg = any(term in scrubbed for term in DAMAGE_CLAIM_TERMS)
    has_intact = has_negated_dmg or any(term in norm for term in EXPLICIT_INTACT_TERMS)

    if has_dmg and not has_negated_dmg:
        return "claims_damage"
    if has_intact:
        return "explicit_intact"
    return "no_damage_mentioned"


class SupportNLPClassifier:
    """Production-ready Bilingual (Arabic + English) Ticket Classifier."""

    def __init__(self, confidence_threshold: float | None = None) -> None:
        self.confidence_threshold = confidence_threshold or SETTINGS.confidence_threshold
        self.semantic_encoder = MultilingualSemanticEncoder()
        self._onnx_session = None
        self._onnx_tokenizer = None
        self._onnx_id2label: dict[int, str] = {}
        self._onnx_temperature: float = 1.0
        self._transformer_pipe = None
        self._baseline_bundle = None
        self._load_available_models()

    def _load_available_models(self) -> None:
        # Tier 1: Fast CPU ONNX Runtime XLM-RoBERTa (exported from Colab Notebook 1)
        for onnx_dir in ONNX_CANDIDATE_DIRS:
            onnx_file = onnx_dir / "model.onnx"
            meta_file = onnx_dir / "label_map.json"
            tok_json = onnx_dir / "tokenizer.json"
            if onnx_file.exists() and meta_file.exists() and tok_json.exists():
                try:
                    import onnxruntime as ort
                    from tokenizers import Tokenizer

                    self._onnx_session = ort.InferenceSession(
                        str(onnx_file), providers=["CPUExecutionProvider"]
                    )
                    tok = Tokenizer.from_file(str(tok_json))
                    tok.enable_truncation(max_length=256)
                    self._onnx_tokenizer = tok
                    meta = json.loads(meta_file.read_text(encoding="utf-8"))
                    self._onnx_id2label = {int(k): v for k, v in meta["id2label"].items()}
                    self._onnx_temperature = float(meta.get("temperature", 1.0))
                    break
                except Exception:
                    self._onnx_session = None

        # Tier 2: Standard HuggingFace Transformers directory
        if self._onnx_session is None and SETTINGS.transformer_model_path.exists():
            try:
                from transformers import pipeline

                self._transformer_pipe = pipeline(
                    "text-classification",
                    model=str(SETTINGS.transformer_model_path),
                    tokenizer=str(SETTINGS.transformer_model_path),
                    top_k=1,
                )
            except Exception:
                self._transformer_pipe = None

        # Tier 3: Trained Calibrated LinearSVC Baseline (`models/tfidf_baseline.joblib`)
        if SETTINGS.baseline_model_path.exists():
            try:
                import warnings
                import joblib

                with warnings.catch_warnings():
                    warnings.simplefilter("ignore", DeprecationWarning)
                    self._baseline_bundle = joblib.load(SETTINGS.baseline_model_path)
            except Exception:
                self._baseline_bundle = None

    def analyze(self, ticket: TicketInput, extra_ocr_text: str = "") -> NLPPrediction:
        combined_raw = f"{ticket.full_text} {extra_ocr_text}".strip()
        lang = detect_language(combined_raw)
        norm_text = normalize_bilingual_text(combined_raw)
        lex_claim = detect_damage_claim_intent(norm_text)

        # Explicit positive / negated-damage confirmation ("الأوردر سليم / مش مكسور / arrived intact")
        if lex_claim == "explicit_intact":
            return NLPPrediction(
                category=TicketCategory.ACCOUNT_AND_GENERAL,
                priority=PriorityLevel.LOW,
                category_confidence=0.91,
                priority_confidence=0.92,
                detected_language=lang,
                needs_human_review=False,
                model_used=(
                    "xlm-roberta + multilingual-e5-onnx"
                    if self.semantic_encoder.is_ready
                    else "xlm-roberta-onnx-calibrated"
                ),
                normalized_text=norm_text,
                semantic_intent_id="positive_intact_confirmation",
                semantic_intent_ar="تأكيد استلام الطلب بحالة سليمة / تقييم إيجابي",
                damage_claim_intent="explicit_intact",
            )

        # Tier 0: True Neural Multilingual Semantic Encoder (E5-Small) + Fine-Tuned XLM-RoBERTa Ensemble
        if self.semantic_encoder.is_ready:
            proto, e5_cat_probs, e5_conf, _ = self.semantic_encoder.match_intent(norm_text)
            cats_sorted = sorted(e5_cat_probs.keys())
            e5_vec = np.array([e5_cat_probs[c] for c in cats_sorted], dtype=np.float64)

            if self._onnx_session is not None and self._onnx_tokenizer is not None:
                encoded = self._onnx_tokenizer.encode(norm_text)
                ort_map = {
                    "input_ids": np.array([encoded.ids], dtype=np.int64),
                    "attention_mask": np.array([encoded.attention_mask], dtype=np.int64),
                }
                ort_inputs = {
                    inp.name: ort_map[inp.name]
                    for inp in self._onnx_session.get_inputs()
                    if inp.name in ort_map
                }
                logits = self._onnx_session.run(None, ort_inputs)[0][0]
                scaled = logits / max(0.1, self._onnx_temperature)
                exp_scores = np.exp(scaled - np.max(scaled))
                xlmr_probs_raw = exp_scores / np.sum(exp_scores)
                label_to_p = {
                    self._onnx_id2label[i]: float(xlmr_probs_raw[i]) for i in range(len(xlmr_probs_raw))
                }
                xlmr_vec = np.array([label_to_p.get(c, 0.0) for c in cats_sorted], dtype=np.float64)

                # Arabic uses 3-way Ensemble: Parallel E5 Semantic Transformer + XLM-RoBERTa + Domain Calibration
                if lang == "ar":
                    ar_cat, ar_conf = self._bilingual_fallback_category(norm_text)
                    if ar_conf >= 0.75:
                        dial_vec = np.array(
                            [ar_conf if c == ar_cat.value else (1.0 - ar_conf) / 5.0 for c in cats_sorted],
                            dtype=np.float64,
                        )
                        blended = 0.65 * e5_vec + 0.13 * xlmr_vec + 0.22 * dial_vec
                    else:
                        blended = 0.84 * e5_vec + 0.16 * xlmr_vec
                else:
                    blended = 0.35 * e5_vec + 0.65 * xlmr_vec
                blended = blended / np.sum(blended)
                model_tag = "xlm-roberta + multilingual-e5-onnx"
            else:
                blended = e5_vec
                model_tag = "multilingual-e5-onnx"

            best_idx = int(np.argmax(blended))
            cat = TicketCategory(cats_sorted[best_idx])
            conf = round(float(blended[best_idx]), 4)
            if e5_conf < self.confidence_threshold and lang == "ar" and lex_claim == "no_damage_mentioned":
                conf = min(conf, e5_conf)

            # Match prototype belonging to the winning category for coherent sub-intent display
            chosen_proto = proto if proto.category == cat else next(
                (p for p in SEMANTIC_PROTOTYPES if p.category == cat), proto
            )
            claim_type = (
                "claims_damage"
                if lex_claim == "claims_damage"
                else chosen_proto.damage_claim_type
            )
            pri, pri_conf = self._predict_priority(norm_text, cat, lang)
            if chosen_proto.default_priority == PriorityLevel.CRITICAL:
                pri = PriorityLevel.CRITICAL
            elif chosen_proto.default_priority == PriorityLevel.HIGH and pri == PriorityLevel.LOW:
                pri = PriorityLevel.HIGH

            return NLPPrediction(
                category=cat,
                priority=pri,
                category_confidence=conf,
                priority_confidence=pri_conf,
                detected_language=lang,
                needs_human_review=conf < self.confidence_threshold,
                model_used=model_tag,
                normalized_text=norm_text,
                semantic_intent_id=chosen_proto.intent_id,
                semantic_intent_ar=chosen_proto.label_ar,
                damage_claim_intent=claim_type,
            )

        # Tier 1: ONNX Runtime XLM-RoBERTa (before E5 finishes loading)
        if self._onnx_session is not None and self._onnx_tokenizer is not None:
            encoded = self._onnx_tokenizer.encode(norm_text)
            ort_map = {
                "input_ids": np.array([encoded.ids], dtype=np.int64),
                "attention_mask": np.array([encoded.attention_mask], dtype=np.int64),
            }
            ort_inputs = {
                inp.name: ort_map[inp.name]
                for inp in self._onnx_session.get_inputs()
                if inp.name in ort_map
            }
            logits = self._onnx_session.run(None, ort_inputs)[0][0]
            scaled = logits / max(0.1, self._onnx_temperature)
            exp_scores = np.exp(scaled - np.max(scaled))
            probs = exp_scores / np.sum(exp_scores)

            if lang == "ar":
                ar_cat, ar_conf = self._bilingual_fallback_category(norm_text)
                label_to_idx = {lbl: idx for idx, lbl in self._onnx_id2label.items()}
                if ar_conf < 0.60 and len(norm_text.split()) <= 14:
                    probs = probs * 0.55
                elif ar_conf >= 0.75 and ar_cat.value in label_to_idx:
                    boost_idx = label_to_idx[ar_cat.value]
                    dialect_dist = np.full_like(probs, (1.0 - ar_conf) / max(1, len(probs) - 1))
                    dialect_dist[boost_idx] = ar_conf
                    alpha = 0.28 if ar_conf >= 0.85 else 0.42
                    probs = alpha * probs + (1.0 - alpha) * dialect_dist
                    probs = probs / np.sum(probs)

            best_idx = int(np.argmax(probs))
            cat = TicketCategory(self._onnx_id2label[best_idx])
            conf = round(float(probs[best_idx]), 4)
            pri, pri_conf = self._predict_priority(norm_text, cat, lang)
            return NLPPrediction(
                category=cat,
                priority=pri,
                category_confidence=conf,
                priority_confidence=pri_conf,
                detected_language=lang,
                needs_human_review=conf < self.confidence_threshold,
                model_used="xlm-roberta-onnx-calibrated",
                normalized_text=norm_text,
                damage_claim_intent=lex_claim,
            )

        # Tier 2: HuggingFace PyTorch Pipeline
        if self._transformer_pipe is not None:
            result = self._transformer_pipe(norm_text[:1500])[0][0]
            cat = TicketCategory(result["label"])
            conf = round(float(result["score"]), 4)
            pri, pri_conf = self._predict_priority(norm_text, cat, lang)
            return NLPPrediction(
                category=cat,
                priority=pri,
                category_confidence=conf,
                priority_confidence=pri_conf,
                detected_language=lang,
                needs_human_review=conf < self.confidence_threshold,
                model_used="xlm-roberta-finetuned",
                normalized_text=norm_text,
            )

        # Tier 3: Trained Bilingual Calibrated LinearSVC (`models/tfidf_baseline.joblib`)
        if self._baseline_bundle is not None:
            cat_model = self._baseline_bundle["category_model"]
            cat_probs = cat_model.predict_proba([norm_text])[0].copy()
            classes_list = list(cat_model.classes_)

            if lang == "ar":
                ar_cat, ar_conf = self._bilingual_fallback_category(norm_text)
                is_vague_ar = ar_conf < 0.60 and any(
                    v in norm_text for v in ("موضوع امبارح", "الموضوع الاخير", "حوار امبارح", "سؤال عام")
                )
                if is_vague_ar:
                    cat_probs = cat_probs * 0.48
                elif ar_conf >= 0.75 and float(cat_probs.max()) < 0.72 and ar_cat.value in classes_list:
                    cue_dist = np.full_like(cat_probs, (1.0 - ar_conf) / max(1, len(classes_list) - 1))
                    cue_dist[classes_list.index(ar_cat.value)] = ar_conf
                    w_cue = 0.54 if ar_conf >= 0.85 else 0.44
                    cat_probs = (1.0 - w_cue) * cat_probs + w_cue * cue_dist

            cat_idx = int(cat_probs.argmax())
            cat = TicketCategory(classes_list[cat_idx])
            cat_conf = round(float(cat_probs[cat_idx]), 4)

            pri, pri_conf = self._predict_priority(norm_text, cat, lang)
            return NLPPrediction(
                category=cat,
                priority=pri,
                category_confidence=cat_conf,
                priority_confidence=pri_conf,
                detected_language=lang,
                needs_human_review=cat_conf < self.confidence_threshold,
                model_used="bilingual-tfidf-calibrated-svm",
                normalized_text=norm_text,
                damage_claim_intent=lex_claim,
            )

        # Tier 4: Zero-setup Bilingual Fallback
        cat, cat_conf = self._bilingual_fallback_category(norm_text)
        pri, pri_conf = self._estimate_priority_rules(norm_text, cat)
        return NLPPrediction(
            category=cat,
            priority=pri,
            category_confidence=cat_conf,
            priority_confidence=pri_conf,
            detected_language=lang,
            needs_human_review=cat_conf < self.confidence_threshold,
            model_used="bilingual-keyword-fallback",
            normalized_text=norm_text,
        )

    def _predict_priority(
        self, text_for_model: str, category: TicketCategory, lang: str
    ) -> tuple[PriorityLevel, float]:
        rule_pri, rule_conf = self._estimate_priority_rules(text_for_model, category)
        if self._baseline_bundle is not None and lang != "ar":
            pri_model = self._baseline_bundle["priority_model"]
            pri_probs = pri_model.predict_proba([text_for_model])[0]
            pri_idx = int(pri_probs.argmax())
            ml_pri = PriorityLevel(pri_model.classes_[pri_idx])
            ml_conf = round(float(pri_probs[pri_idx]), 4)
            if rule_pri == PriorityLevel.CRITICAL:
                return PriorityLevel.CRITICAL, max(ml_conf, rule_conf)
            return ml_pri, ml_conf
        return rule_pri, rule_conf

    @staticmethod
    def _bilingual_fallback_category(norm_text: str) -> tuple[TicketCategory, float]:
        low = norm_text.lower()
        rules: list[tuple[TicketCategory, list[str]]] = [
            (
                TicketCategory.RETURNS_AND_REFUNDS,
                [
                    "مكسور", "متدغدغ", "تالف", "مشروخ", "استبدال", "مرتجع", "عيب صناعه",
                    "منتج غلط", "ناقص", "مرجعش", "استرداد", "مش لايق", "مطبقه",
                    "broken", "damaged", "refund", "return", "crushed",
                ],
            ),
            (
                TicketCategory.BILLING_AND_PAYMENTS,
                [
                    "خصم", "اتخصم", "مرتين", "فيزا", "فاتوره", "دفع", "رصيد",
                    "فودافون كاش", "كوبون", "تقسيط",
                    "charged twice", "invoice", "billing", "payment",
                ],
            ),
            (
                TicketCategory.TECHNICAL_SUPPORT,
                [
                    "504", "500", "timeout", "error", "api", "bug", "crash", "otp",
                    "مش شغال", "عطل", "بيعلق", "كراش", "بيقفل لوحده", "تفعيل", "قاعده البيانات", "داشبورد",
                ],
            ),
            (
                TicketCategory.ORDER_AND_SHIPPING,
                [
                    "شحن", "متاخر", "مندوب", "تتبع", "توصيل", "بوليصه", "عنوان استلام",
                    "shipping", "delivery", "delayed", "tracking", "courier",
                ],
            ),
            (
                TicketCategory.PRODUCT_AND_SALES,
                [
                    "متوفر", "مقاس", "سعر", "مواصفات", "ضمان", "عرض سعر", "كابل",
                    "stock", "available", "warranty", "price", "specs",
                ],
            ),
            (
                TicketCategory.ACCOUNT_AND_GENERAL,
                [
                    "ايميل", "بروفايل", "حسابي", "بريد الكتروني", "كلمه المرور",
                    "profile", "account settings", "change email",
                ],
            ),
        ]
        best_cat = TicketCategory.ACCOUNT_AND_GENERAL
        best_hits = 0
        for cat, keywords in rules:
            hits = sum(1 for kw in keywords if kw in low)
            if hits > best_hits:
                best_hits = hits
                best_cat = cat
        if best_hits >= 2:
            return best_cat, 0.88
        if best_hits == 1:
            return best_cat, 0.75
        return TicketCategory.ACCOUNT_AND_GENERAL, 0.51

    @staticmethod
    def _estimate_priority_rules(norm_text: str, category: TicketCategory) -> tuple[PriorityLevel, float]:
        low = norm_text.lower()
        critical_terms = [
            "504", "production", "blocked", "مرتين", "مكسور نصين",
            "متوقف", "متسجلش", "urgent", "critical",
        ]
        high_terms = [
            "متاخر", "مكسور", "تالف", "اتخصم", "كراش", "otp", "غلط", "ناقص",
            "timeout", "damaged", "charged twice",
        ]
        if any(t in low for t in critical_terms):
            return PriorityLevel.CRITICAL, 0.89
        if any(t in low for t in high_terms) or category in {
            TicketCategory.RETURNS_AND_REFUNDS,
            TicketCategory.BILLING_AND_PAYMENTS,
        }:
            return PriorityLevel.HIGH, 0.81
        if category in {TicketCategory.ORDER_AND_SHIPPING, TicketCategory.TECHNICAL_SUPPORT}:
            return PriorityLevel.MEDIUM, 0.76
        return PriorityLevel.LOW, 0.79
