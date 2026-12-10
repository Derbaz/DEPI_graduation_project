"""True Neural Multilingual Semantic Encoder (`intfloat/multilingual-e5-small` ONNX).

Provides genuine 100-language (Egyptian Dialect + MSA Arabic + English) semantic understanding
via 384-dimensional Transformer sentence embeddings — NO fragile keyword matching required!
Understands paraphrased, colloquial, and unseen phrasings (e.g., 'كرتونة قديمة وشكلها مش لايق',
'العلبة مبهدلة', 'المندوب رماها ومشي', 'الأبلكيشن بيخرجني') and computes dense semantic embeddings
for Policy RAG and Cross-Lingual Duplicate Incident Clustering.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from src.config import ROOT_DIR
from src.contracts import PriorityLevel, TicketCategory

E5_CANDIDATE_DIRS = [ROOT_DIR / "models" / "e5_onnx"]
if _ext_models := os.getenv("DEPI_EXTERNAL_MODELS_DIR"):
    E5_CANDIDATE_DIRS.append(Path(_ext_models) / "e5_onnx")


@dataclass(frozen=True)
class SemanticPrototype:
    intent_id: str
    category: TicketCategory
    default_priority: PriorityLevel
    label_ar: str
    damage_claim_type: str  # 'claims_damage' | 'explicit_intact' | 'no_damage_mentioned'
    reply_opening_ar: str
    passage_text: str


SEMANTIC_PROTOTYPES: list[SemanticPrototype] = [
    SemanticPrototype(
        intent_id="packaging_poor_or_worn",
        category=TicketCategory.RETURNS_AND_REFUNDS,
        default_priority=PriorityLevel.HIGH,
        label_ar="شكوى من سوء حالة الكرتونة أو التغليف الخارجي غير اللائق",
        damage_claim_type="claims_damage",
        reply_opening_ar="نعتذر بشدة عن وصول الشحنة بتغليف خارجي غير لائق أو كرتونة قديمة ومتهالكة؛ جودة التغليف جزء أساسي من معاييرنا.",
        passage_text=(
            "passage: شكوى من سوء حالة الكرتونة أو التغليف الخارجي قديم ومبهدل وشكله مش لايق أو العلبة مفتوحة ومتطبقة عند الاستلام "
            "poor old worn out ugly damaged cardboard box packaging appearance upon delivery"
        ),
    ),
    SemanticPrototype(
        intent_id="product_broken_or_defective",
        category=TicketCategory.RETURNS_AND_REFUNDS,
        default_priority=PriorityLevel.CRITICAL,
        label_ar="تلف أو كسر في المنتج أو عيب صناعة",
        damage_claim_type="claims_damage",
        reply_opening_ar="نعتذر بشدة عن وصول المنتج مكسوراً أو به عيب؛ يحق لك استبدال فوري مجاني أو استرداد كامل المبلغ.",
        passage_text=(
            "passage: المنتج وصل مكسور نصين أو مشروخ أو تالف أو بايظ ومش شغال أو فيه عيب صناعة وعايز استبدال "
            "received broken shattered cracked defective damaged non-working product requesting replacement"
        ),
    ),
    SemanticPrototype(
        intent_id="wrong_or_missing_item",
        category=TicketCategory.RETURNS_AND_REFUNDS,
        default_priority=PriorityLevel.HIGH,
        label_ar="استلام منتج مختلف أو نقص قطع من الطلب",
        damage_claim_type="no_damage_mentioned",
        reply_opening_ar="نعتذر عن هذا الخطأ في تجهيز محتويات الطلب؛ تم تسجيل طلب إرسال القطعة الصحيحة/الناقصة مجاناً.",
        passage_text=(
            "passage: بعتولي منتج غلط غير اللي طلبته أو الأوردر ناقص قطعة من الطلبية ومحتويات الشحنة غير مطابقة "
            "received wrong incorrect item different product or missing piece from my order"
        ),
    ),
    SemanticPrototype(
        intent_id="return_or_refund_status",
        category=TicketCategory.RETURNS_AND_REFUNDS,
        default_priority=PriorityLevel.MEDIUM,
        label_ar="طلب إرجاع منتج أو متابعة استرداد مبلغ مرتجع",
        damage_claim_type="no_damage_mentioned",
        reply_opening_ar="بخصوص طلب الإرجاع واسترداد المبلغ، جاري مراجعة حالة المرتجع وتحويل القيمة لوسيلة الدفع.",
        passage_text=(
            "passage: عايز أرجع المنتج وأعمل مرتجع أو سلمت المرتجع للمندوب وفلوسي لسه مرجعتش واسترداد المبلغ متأخر "
            "how to return an item for refund or check pending refund reimbursement money status"
        ),
    ),
    SemanticPrototype(
        intent_id="double_charge_or_failed_debit",
        category=TicketCategory.BILLING_AND_PAYMENTS,
        default_priority=PriorityLevel.CRITICAL,
        label_ar="خصم المبلغ مرتين أو سحب رصيد بدون تسجيل الطلب",
        damage_claim_type="no_damage_mentioned",
        reply_opening_ar="نعتذر عن تكرار الخصم البنكي؛ تم تصعيد المعاملة فوراً لقسم الحسابات لرد المبلغ المخصوم بالخطأ.",
        passage_text=(
            "passage: اتخصم مني المبلغ مرتين من الفيزا أو فودافون كاش والمحفظة والفلوس اتسحبت والطلب متسجلش "
            "charged twice duplicate payment money deducted from credit card or wallet without order confirmation"
        ),
    ),
    SemanticPrototype(
        intent_id="invoice_or_tax_receipt",
        category=TicketCategory.BILLING_AND_PAYMENTS,
        default_priority=PriorityLevel.LOW,
        label_ar="طلب فاتورة ضريبية أو إيصال مدفوعات",
        damage_claim_type="no_damage_mentioned",
        reply_opening_ar="بخصوص طلب الفاتورة الضريبية الرسمية، يمكنك تحميلها مباشرة أو سنرسل نسخة مختومة لبريدك.",
        passage_text=(
            "passage: محتاج الفاتورة الضريبية الرسمية مختومة باسم الشركة أو كشف حساب وإيصال الدفع للطلب "
            "request download official VAT tax invoice billing receipt statement"
        ),
    ),
    SemanticPrototype(
        intent_id="promo_or_installment_issue",
        category=TicketCategory.BILLING_AND_PAYMENTS,
        default_priority=PriorityLevel.MEDIUM,
        label_ar="مشكلة في كود الخصم أو رسوم التقسيط ووسيلة الدفع",
        damage_claim_type="no_damage_mentioned",
        reply_opening_ar="بخصوص استفسارك المالي حول كود الخصم / نظام الدفع والتقسيط، جاري مراجعة تفاصيل الفاتورة.",
        passage_text=(
            "passage: كود الخصم والكوبون مش بيسمع في الدفع أو فيه مصاريف إدارية ورسوم تقسيط زيادة أو تغيير وسيلة الدفع "
            "promo discount coupon code not working installment fees or change payment method"
        ),
    ),
    SemanticPrototype(
        intent_id="server_api_outage_5xx",
        category=TicketCategory.TECHNICAL_SUPPORT,
        default_priority=PriorityLevel.CRITICAL,
        label_ar="عطل حرج في السيرفر أو توقف بوابة الدفع والـ API",
        damage_claim_type="no_damage_mentioned",
        reply_opening_ar="تم رصد العطل التقني الحرج وتوجيهه فوراً لفريق الهندسة والبنية التحتية للتدخل العاجل.",
        passage_text=(
            "passage: السيرفر واقع وبيطلع رسالة خطأ 504 أو 500 وتوقف النظام ومشكلة في ربط الـ API وبوابة الدفع "
            "HTTP 504 502 500 gateway timeout server outage API integration blocked production failure"
        ),
    ),
    SemanticPrototype(
        intent_id="app_crash_or_bug",
        category=TicketCategory.TECHNICAL_SUPPORT,
        default_priority=PriorityLevel.HIGH,
        label_ar="تهنيج أو إغلاق مفاجئ في التطبيق أو الموقع",
        damage_claim_type="no_damage_mentioned",
        reply_opening_ar="نعتذر عن المشكلة التقنية في استخدام التطبيق/الموقع؛ تم إبلاغ فريق التطوير لفحص العطل.",
        passage_text=(
            "passage: الأبلكيشن والموقع بيهنج وبيعلق وبيقفل لوحده كراش أول ما أفتح السلة أو الداشبورد بطيئة ومبتحملش "
            "mobile app crashing closing unexpectedly website freezing slow dashboard loading bug database error"
        ),
    ),
    SemanticPrototype(
        intent_id="login_otp_auth_issue",
        category=TicketCategory.TECHNICAL_SUPPORT,
        default_priority=PriorityLevel.HIGH,
        label_ar="مشكلة تسجيل الدخول أو عدم وصول كود التحقق OTP",
        damage_claim_type="no_damage_mentioned",
        reply_opening_ar="بخصوص تعذر تسجيل الدخول ووصول رمز التفعيل (OTP)، جاري فحص بوابة الرسائل لحسابك فوراً.",
        passage_text=(
            "passage: مش عارف أسجل دخول على حسابي وكود التحقق أو رسالة التفعيل OTP مش بتوصل على الموبايل "
            "cannot sign in login failed OTP verification SMS code not arriving authentication error"
        ),
    ),
    SemanticPrototype(
        intent_id="shipping_delay_or_tracking",
        category=TicketCategory.ORDER_AND_SHIPPING,
        default_priority=PriorityLevel.HIGH,
        label_ar="تأخر توصيل الشحنة أو توقف تحديث رقم التتبع",
        damage_claim_type="no_damage_mentioned",
        reply_opening_ar="نعتذر عن تأخر وصول شحنتك عن الموعد المقدر؛ جاري استعجال شركة الشحن وتحديث مسار البوليصة.",
        passage_text=(
            "passage: الأوردر والشحنة متأخرة بقالها أيام موصلتش ورقم التتبع أو بوليصة الشحن مش شغال ومفيش تحديث "
            "order delivery delayed shipment late tracking number waybill status not updating"
        ),
    ),
    SemanticPrototype(
        intent_id="courier_behavior_or_fake_attempt",
        category=TicketCategory.ORDER_AND_SHIPPING,
        default_priority=PriorityLevel.HIGH,
        label_ar="شكوى من مندوب التوصيل أو تسجيل محاولة استلام غير حقيقية",
        damage_claim_type="no_damage_mentioned",
        reply_opening_ar="نعتذر جداً عن تصرف مندوب الشحن؛ تم تسجيل شكوى رسمية وإعادة جدولة توصيل عاجلة لطلبك.",
        passage_text=(
            "passage: مندوب الشحن اسلوبه وحش أو رما الطلب أو سجل إن العميل لم يرد وهو متصلش ولا رن عليا أصلاً "
            "delivery courier driver rude unprofessional or marked fake failed delivery attempt without calling"
        ),
    ),
    SemanticPrototype(
        intent_id="change_address_or_delivery_time",
        category=TicketCategory.ORDER_AND_SHIPPING,
        default_priority=PriorityLevel.MEDIUM,
        label_ar="طلب تعديل عنوان أو موعد استلام الشحنة",
        damage_claim_type="no_damage_mentioned",
        reply_opening_ar="بخصوص طلب تعديل عنوان أو موعد التوصيل، جاري تحديث بيانات الاستلام مع مسؤول التوزيع.",
        passage_text=(
            "passage: عايز أغير وأعدل عنوان التوصيل ومكان استلام الشحنة لفرع أو منطقة تانية قبل خروج المندوب "
            "change update delivery shipping address or reschedule delivery time window"
        ),
    ),
    SemanticPrototype(
        intent_id="product_specs_stock_warranty",
        category=TicketCategory.PRODUCT_AND_SALES,
        default_priority=PriorityLevel.LOW,
        label_ar="استفسار عن مواصفات منتج أو توفره أو الضمان",
        damage_claim_type="no_damage_mentioned",
        reply_opening_ar="يسعدنا الرد على استفسارك بخصوص مواصفات المنتج وتوفره وتفاصيل الضمان المعتمد.",
        passage_text=(
            "passage: سؤال واستفسار قبل الشراء هل المنتج أو المقاس واللون متوفر وسعره كام وفترة الضمان ومحتويات الكرتونة "
            "product inquiry about specifications features stock size color availability warranty cables included"
        ),
    ),
    SemanticPrototype(
        intent_id="corporate_bulk_quote",
        category=TicketCategory.PRODUCT_AND_SALES,
        default_priority=PriorityLevel.MEDIUM,
        label_ar="طلب عرض سعر للشركات والكميات الكبيرة",
        damage_claim_type="no_damage_mentioned",
        reply_opening_ar="أهلاً بك في قسم مبيعات الشركات؛ تم تحويل طلبك لمختص التعاقدات لإرسال عرض السعر والخصم التجاري.",
        passage_text=(
            "passage: محتاجين نشتري كمية كبيرة للشركة وعايزين عرض سعر خاص للشركات وتوريد أجهزة بالجملة "
            "corporate B2B bulk order enterprise price quote volume discount inquiry"
        ),
    ),
    SemanticPrototype(
        intent_id="account_profile_update",
        category=TicketCategory.ACCOUNT_AND_GENERAL,
        default_priority=PriorityLevel.LOW,
        label_ar="تحديث بيانات الحساب الشخصي (الإيميل / الهاتف / كلمة المرور)",
        damage_claim_type="no_damage_mentioned",
        reply_opening_ar="بخصوص تحديث بيانات حسابك الشخصي، يمكنك تعديلها من الإعدادات أو سيساعدك فريق خدمة العملاء.",
        passage_text=(
            "passage: عايز أغير الإيميل البريد الإلكتروني ورقم الموبايل القديم وكلمة المرور في إعدادات حسابي والبروفايل "
            "update change account email address phone number password profile settings delete old data"
        ),
    ),
    SemanticPrototype(
        intent_id="positive_intact_confirmation",
        category=TicketCategory.ACCOUNT_AND_GENERAL,
        default_priority=PriorityLevel.LOW,
        label_ar="تأكيد استلام الطلب بحالة سليمة / تقييم إيجابي",
        damage_claim_type="explicit_intact",
        reply_opening_ar="سعداء جداً بتأكيدك وصول الطلب بحالة سليمة ورضاك عن الخدمة!",
        passage_text=(
            "passage: شكر وتقدير الخدمة ممتازة واستلمت الطلب بحالة جيدة ورائعة وشكراً جزيلاً لكم "
            "positive feedback great service order arrived safely in excellent condition thank you"
        ),
    ),
]


class MultilingualSemanticEncoder:
    """Runs `multilingual-e5-small` ONNX sentence embeddings on CPU in ~18ms."""

    def __init__(self) -> None:
        self._session = None
        self._tokenizer = None
        self._input_names: set[str] = set()
        self._prototype_matrix: np.ndarray | None = None
        self._load_model()

    @property
    def is_ready(self) -> bool:
        return self._session is not None and self._prototype_matrix is not None

    def _load_model(self) -> None:
        for cand in E5_CANDIDATE_DIRS:
            onnx_file = cand / "model_quantized.onnx"
            if not onnx_file.exists():
                onnx_file = cand / "onnx" / "model_quantized.onnx"
            tok_file = cand / "tokenizer.json"
            if onnx_file.exists() and tok_file.exists():
                try:
                    import onnxruntime as ort
                    from tokenizers import Tokenizer

                    self._session = ort.InferenceSession(
                        str(onnx_file), providers=["CPUExecutionProvider"]
                    )
                    self._input_names = {inp.name for inp in self._session.get_inputs()}
                    tok = Tokenizer.from_file(str(tok_file))
                    tok.enable_padding(pad_id=1, pad_token="<pad>")
                    tok.enable_truncation(max_length=192)
                    self._tokenizer = tok
                    self._prototype_matrix = self.encode_texts(
                        [p.passage_text for p in SEMANTIC_PROTOTYPES]
                    )
                    break
                except Exception:
                    self._session = None
                    self._prototype_matrix = None

    def encode_texts(self, texts: list[str]) -> np.ndarray:
        if self._session is None or self._tokenizer is None:
            raise RuntimeError("Multilingual E5 ONNX model is not loaded")

        encs = self._tokenizer.encode_batch(texts)
        input_ids = np.array([e.ids for e in encs], dtype=np.int64)
        attention_mask = np.array([e.attention_mask for e in encs], dtype=np.int64)

        feed: dict[str, np.ndarray] = {
            "input_ids": input_ids,
            "attention_mask": attention_mask,
        }
        if "token_type_ids" in self._input_names:
            feed["token_type_ids"] = np.zeros_like(input_ids, dtype=np.int64)

        outputs = self._session.run(None, feed)
        token_embs = outputs[0]  # (batch, seq_len, 384)
        mask_exp = attention_mask[:, :, None].astype(np.float32)
        summed = np.sum(token_embs * mask_exp, axis=1)
        counts = np.clip(np.sum(mask_exp, axis=1), 1e-9, None)
        pooled = summed / counts
        norms = np.linalg.norm(pooled, axis=1, keepdims=True)
        norms[norms == 0] = 1.0
        return (pooled / norms).astype(np.float32)

    def match_intent(self, text: str) -> tuple[SemanticPrototype, dict[str, float], float, np.ndarray]:
        """Return (best_prototype, 6-class probability dict, calibrated_confidence, query_embedding)."""
        q_vec = self.encode_texts([f"query: {text}"])[0]  # (384,)
        sims = (self._prototype_matrix @ q_vec)  # (num_prototypes,)

        best_idx = int(np.argmax(sims))
        best_proto = SEMANTIC_PROTOTYPES[best_idx]
        best_sim = float(sims[best_idx])

        # Aggregate max similarity per unified category, then temperature-scaled softmax (temp = 0.032 for E5 cosine space)
        cat_max_sim: dict[str, float] = {}
        for proto, sim_val in zip(SEMANTIC_PROTOTYPES, sims):
            cid = proto.category.value
            if cid not in cat_max_sim or float(sim_val) > cat_max_sim[cid]:
                cat_max_sim[cid] = float(sim_val)

        cats = sorted(cat_max_sim.keys())
        raw_arr = np.array([cat_max_sim[c] for c in cats], dtype=np.float64)
        scaled = (raw_arr - np.max(raw_arr)) / 0.014
        exp_s = np.exp(scaled)
        probs = exp_s / np.sum(exp_s)
        cat_probs = {c: float(p) for c, p in zip(cats, probs)}

        # Dampen confidence if E5 cosine similarity or top1-vs-top2 margin is weak (vague text like "حوار امبارح")
        sorted_sims = np.sort(raw_arr)[::-1]
        sim_margin = float(sorted_sims[0] - sorted_sims[1]) if len(sorted_sims) > 1 else 0.0
        top_cat_prob = float(np.max(probs))
        if best_sim < 0.805 or sim_margin < 0.0045:
            top_cat_prob = min(top_cat_prob, 0.54)

        return best_proto, cat_probs, round(top_cat_prob, 4), q_vec
