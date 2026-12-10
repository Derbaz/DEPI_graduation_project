"""Task 5B: Intuitive, Visual Bilingual (Arabic + English) Streamlit Platform (DEPI Graduation Project)."""

from __future__ import annotations

import json
import sys
import tempfile
from pathlib import Path

import pandas as pd
import streamlit as st

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from src.contracts import TicketInput  # noqa: E402
from src.pipeline import SupportTriagePipeline  # noqa: E402

st.set_page_config(
    page_title="منصة فرز وحل شكاوى العملاء بالذكاء الاصطناعي — DEPI",
    page_icon="🎯",
    layout="wide",
)

CATEGORY_LABELS_AR = {
    "TECHNICAL_SUPPORT": "🛠️ الدعم الفني والأعطال التقنية",
    "BILLING_AND_PAYMENTS": "💳 الفواتير والمدفوعات",
    "RETURNS_AND_REFUNDS": "📦 المرتجعات وتلف المنتجات",
    "ORDER_AND_SHIPPING": "🚚 الطلبات والشحن والتوصيل",
    "PRODUCT_AND_SALES": "🛍️ استفسارات المنتجات والمبيعات",
    "ACCOUNT_AND_GENERAL": "👤 إدارة الحساب والاستفسارات العامة",
}

PRIORITY_BADGES_AR = {
    "CRITICAL": "🔴 قصوى وعاجلة (CRITICAL)",
    "HIGH": "🟠 عالية (HIGH)",
    "MEDIUM": "🟡 متوسطة (MEDIUM)",
    "LOW": "🟢 عادية (LOW)",
}


@st.cache_resource
def get_pipeline(enable_vision: bool) -> SupportTriagePipeline:
    return SupportTriagePipeline(enable_vision=enable_vision)


PRESETS = {
    "✍️ كتابة شكوى يدوية / تجربة حرة": {
        "id": "TCK-2050",
        "subject": "الأوردر وصل مكسور والكرتونة متدغدغة",
        "body": "استلمت النهاردة الطلب والشاشة جوه العلبة مكسورة نصين والكرتونة مطبقة خالص.",
    },
    "1️⃣ [المرتجعات وتلف الشحن] شكوى كسر بالعربي (جرب ترفع معاها كرتونة مكسورة أو سليمة)": {
        "id": "TCK-AR-101",
        "subject": "الشاشة وصلت مكسورة والكرتونة متدغدغة",
        "body": "لسه مستلم شحنة رقم 99421 ولما فتحت العلبة لقيت الشاشة مكسورة نصين بسبب سوء الشحن.",
    },
    "2️⃣ [الفواتير والمدفوعات] سحب المبلغ مرتين من الفيزا": {
        "id": "TCK-AR-102",
        "subject": "اتخصم مني المبلغ مرتين من الفيزا",
        "body": "وأنا بدفع تمن الأوردر الصفحة هنجت واتسحب من حسابي 3200 جنيه مرتين لنفس الطلب!",
    },
    "3️⃣ [الطلبات والشحن والتوصيل] تأخير الشحنة وعدم تحديث رقم التتبع": {
        "id": "TCK-AR-103",
        "subject": "الشحنة متأخرة بقالها 6 أيام والمندوب متصلش",
        "body": "المفروض استلم الطلب من يوم الاتنين ورقم بوليصة الشحن مش بيتحدث على الموقع ومحدش كلمني.",
    },
    "4️⃣ [المبيعات واستفسارات المنتجات] سؤال عن المواصفات والضمان وعرض سعر": {
        "id": "TCK-AR-104",
        "subject": "هل الشاشة متوفرة باللون الأسود ومعاها ضمان سنتين؟",
        "body": "محتاجين نشتري 15 شاشة لمقر الشركة، هل متاح عرض سعر خاص للشركات وهل الكرتونة معاها كابل HDMI؟",
    },
    "5️⃣ [إدارة الحساب والاستفسارات العامة] تغيير الإيميل ورقم الموبايل": {
        "id": "TCK-AR-105",
        "subject": "تعديل البريد الإلكتروني المسجل على حسابي",
        "body": "فقدت الخط القديم وعايز أحدث الإيميل وكلمة المرور في إعدادات البروفايل بتاعي.",
    },
    "6️⃣ [الدعم الفني + عطل جماعي 1] عميل أول يبلغ عن خطأ 504 (شغّل ده الأول ثم رقم 7 بعده!)": {
        "id": "TCK-EN-301",
        "subject": "Payment gateway timeout 504 on checkout",
        "body": "Every time our users attempt checkout via API or web, they receive HTTP 504 Gateway Timeout.",
    },
    "7️⃣ [كشف العطل المتكرر Duplicate Cluster] عميل تاني يبلغ عن نفس العطل 504!": {
        "id": "TCK-EN-302",
        "subject": "Checkout failing with 504 Gateway Timeout",
        "body": "We cannot complete payment checkout since morning, getting HTTP 504 Gateway Timeout screen.",
    },
    "8️⃣ [قراءة سكرين شوت بـ OCR] العميل كاتب سطر فاضي ورافع صورة الإيرور بس! (ارفع ocr_error_504_screenshot.png)": {
        "id": "TCK-OCR-501",
        "subject": "بتطلعلي الرسالة اللي في الصورة دي",
        "body": "مش عارف أكمل بسبب الشاشة اللي في السكرين شوت المرفقة.",
    },
    "9️⃣ [تحويل لمراجعة بشرية Needs Human Review] شكوى غامضة بدون تفاصيل": {
        "id": "TCK-AMB-404",
        "subject": "استفسار بخصوص موضوع امبارح",
        "body": "ممكن حد من المسؤولين يتواصل معايا ضروري بخصوص الموضوع الأخير؟",
    },
}

st.title("🎯 منصة فرز وحل شكاوى خدمة العملاء الذكية (Multimodal AI Support)")
st.caption(
    "يفهم الشكوى (عربي وإنجليزي) • يحدد القسم والأولوية • يفحص الصورة المرفقة ويتأكد إنها مطابقة لكلام العميل • ويكتب رد جاهز من سياسة الشركة"
)

with st.sidebar:
    st.header("⚙️ إعدادات النظام")
    enable_vision = st.toggle("تفعيل فحص الصور المرفقة والـ OCR", value=True)
    st.divider()
    pipe = get_pipeline(enable_vision)
    sample_probe = pipe.nlp.analyze(TicketInput(ticket_id="PROBE", subject="test", body="billing invoice"))
    st.markdown("### 🧠 حالة الموديلات الشغالة")
    st.success(f"**موديل النصوص (NLP):**\n`{sample_probe.model_used}`")
    st.success(
        f"**موديل فحص الصور (CV):**\n`{pipe.vision.active_model_name}`"
    )
    st.info(f"**حد الثقة للمراجعة البشرية:** `{pipe.nlp.confidence_threshold:.0%}`")

tab_live, tab_batch, tab_dash, tab_kb = st.tabs(
    [
        "🎯 تجربة شكوى لايف (العميل + الموظف)",
        "📦 اختبار 24 شكوى عربي واكتشاف الأعطال",
        "📊 دقة الموديلات والرسومات البيانية",
        "📚 سياسات الشركة (مصدر الـ RAG)",
    ]
)

with tab_live:
    col_in, col_out = st.columns([1, 1.25], gap="large")

    with col_in:
        st.subheader("1️⃣ بيانات شكوى العميل")
        chosen_preset = st.selectbox("اختر مثال جاهز أو اكتب بنفسك:", list(PRESETS.keys()))
        preset = PRESETS[chosen_preset]

        ticket_id = st.text_input("رقم التذكرة (Ticket ID)", value=preset["id"])
        subject = st.text_input("عنوان الشكوى", value=preset["subject"])
        body = st.text_area("تفاصيل المشكلة اللي كتبها العميل", height=120, value=preset["body"])
        uploaded = st.file_uploader(
            "📸 إرفاق صورة اختيارية (صورة الكرتونة/الطرد أو سكرين شوت لرسالة خطأ)",
            type=["jpg", "jpeg", "png"],
        )
        if uploaded is not None:
            st.image(uploaded, caption=f"الصورة المرفوعة: {uploaded.name}", width=300)

        submit = st.button("🚀 حلّل الشكوى وخد قرار ذكي", type="primary", use_container_width=True)

    with col_out:
        st.subheader("2️⃣ قرار الذكاء الاصطناعي ومساعد الموظف")
        if not submit:
            st.info("👈 اكتب الشكوى على الشمال (وارفع صورة لو حابب) ودوس **حلّل الشكوى وخد قرار ذكي** عشان تشوف النتيجة هنا.")
        else:
            att_path = None
            if uploaded is not None:
                saved = Path(tempfile.gettempdir()) / uploaded.name
                saved.write_bytes(uploaded.getvalue())
                att_path = str(saved)

            decision = pipe.run(
                TicketInput(
                    ticket_id=ticket_id,
                    subject=subject,
                    body=body,
                    attachment_path=att_path,
                )
            )

            cat_ar = CATEGORY_LABELS_AR.get(decision.final_category.value, decision.final_category.value)
            pri_ar = PRIORITY_BADGES_AR.get(decision.final_priority.value, decision.final_priority.value)

            intent_line = (
                f'<p style="margin:4px 0;font-size:16px;color:#fde047;"><b>🧠 فهم الـ NLP لمعنى رسالتك:</b> {decision.nlp.semantic_intent_ar}</p>'
                if decision.nlp.semantic_intent_ar
                else ""
            )

            # Clear Summary Box
            st.markdown(
                f"""
                <div dir="rtl" style="background:#1e293b;padding:18px;border-radius:12px;border-right:6px solid #3b82f6;margin-bottom:14px;">
                    <h4 style="margin:0 0 10px 0;color:#93c5fd;">📋 ملخص توجيه التذكرة ({decision.ticket_id})</h4>
                    {intent_line}
                    <p style="margin:4px 0;font-size:16px;"><b>القسم المختص:</b> {cat_ar} <span style="color:#94a3b8;">({decision.assigned_department})</span></p>
                    <p style="margin:4px 0;font-size:16px;"><b>درجة الأولوية:</b> {pri_ar}</p>
                    <p style="margin:4px 0;font-size:16px;"><b>الوقت المستهدف للحل (SLA):</b> خلال <b>{decision.sla_target_hours} ساعات</b> كحد أقصى</p>
                    <p style="margin:4px 0;font-size:16px;"><b>ثقة موديل النصوص:</b> <b>{decision.nlp.category_confidence:.1%}</b> (اللغة المكتشفة: <code>{decision.nlp.detected_language.upper()}</code>)</p>
                </div>
                """,
                unsafe_allow_html=True,
            )

            # Human Review or Smart Escalation Explanation
            if decision.needs_human_review:
                st.warning(
                    f"⚠️ **تحتاج مراجعة موظف بشري (Needs Human Review):**\n"
                    f"السبب: {decision.escalation_reason}"
                )
            elif decision.escalation_reason:
                st.success(f"⚡ **قرار تصعيد ذكي تلقائي:** {decision.escalation_reason}")

            # Visual Inspection Card (if user uploaded an image!)
            if decision.vision.has_attachment:
                st.markdown("#### 🖼️ نتيجة فحص الصورة المرفقة ومطابقتها مع كلام العميل")
                if decision.vision.attachment_type == "package_photo":
                    dmg_pct = (decision.vision.damage_confidence or 0.0) * 100
                    if decision.vision.is_package_damaged:
                        st.error(
                            f"📦 **حالة الطرد في الصورة:** الموديل اكتشف **تلف / كسر في الطرد** بثقة **{dmg_pct:.1f}%**"
                        )
                    else:
                        st.info(
                            f"📦 **حالة الطرد في الصورة:** الموديل شايف **الكرتونة سليمة (Intact)** بثقة **{dmg_pct:.1f}%**"
                        )

                    if decision.vision.consistency_status == "consistent":
                        st.success(
                            "✅ **فحص التطابق (Multimodal Check): تلف مؤكد!** العميل بيشتكي من تلف/كسر والصورة فعلاً بتثبت التلف -> تم رفع الأولوية إلى **CRITICAL** أوتوماتيك!"
                        )
                    elif decision.vision.consistency_status == "mismatch_review":
                        st.warning(
                            "🚨 **فحص التطابق (Multimodal Check): تعارض!** العميل بيشتكي من كسر/تلف لكن الكرتونة في الصورة طالعة سليمة -> تم خفض الأولوية وتحويلها **لمراجعة موظف بشري**!"
                        )
                    elif decision.vision.consistency_status == "mismatch_damaged_photo":
                        st.warning(
                            "⚠️ **فحص التطابق (Multimodal Check): تعارض عكسي!** العميل كاتب في النص إن الأوردر/الكرتونة سليمة، لكن الذكاء الاصطناعي اكتشف تلف واضح في صورة الكرتونة -> تم تحويلها **لموظف يتطمن على المنتج الداخلي**!"
                        )
                    elif decision.vision.consistency_status == "consistent_intact":
                        st.success(
                            "🟢 **فحص التطابق (Multimodal Check): استلام سليم 100%!** النص بيأكد إن الأوردر سليم والصورة كمان بتثبت إن الكرتونة سليمة -> لا توجد أي مشكلة (أولوية LOW)!"
                        )
                    elif decision.vision.consistency_status == "unreported_visual_damage":
                        st.warning(
                            "⚠️ **تنبيه بصري إضافي:** العميل مذكرش كسر في النص، لكن الصورة المرفقة فيها تلف في الكرتونة!"
                        )
                else:
                    st.info(
                        f"📄 **لقطة شاشة / فاتورة (OCR):** النص المستخرج: `{decision.vision.extracted_ocr_text or 'تم فحص المرفق'}`"
                    )

            # Grounded RAG Reply in clean RTL wrapped card
            st.markdown("#### 💬 الرد المقترح الجاهز لموظف خدمة العملاء (مسحوب من سياسة الشركة بـ RAG)")
            st.text_area(
                f"المصدر المطابق: {decision.rag.matched_policy_section}",
                value=decision.rag.suggested_reply,
                height=165,
            )

            if decision.rag.is_duplicate_incident:
                st.error(
                    f"🚨 **تنبيه عطل جماعي متكرر:** نفس المشكلة دي اتبعتت في تذاكر تانية قريبة: "
                    f"`{', '.join(decision.rag.similar_ticket_ids)}`"
                )

            with st.expander("🔧 عرض الـ JSON التقني الكامل (للمطورين والـ API)"):
                st.json(decision.to_dict())

with tab_batch:
    st.subheader("📦 اختبار دفعة تذاكر كاملة ومعيار اللهجة المصرية والفصحى")
    bcol1, bcol2, bcol3 = st.columns(3)
    run_sample_btn = bcol1.button("▶️ تجربة 6 تذاكر متنوعة (عربي + إنجليزي + عطل متكرر)", use_container_width=True)
    run_ar_eval_btn = bcol2.button("🇪🇬 فحص تشخيصي داخلي (24 سيناريو عامية ونفي)", use_container_width=True)
    run_ext_ar_btn = bcol3.button("🌍 تقييم خارجي مستقل: 580 تذكرة عربية حقيقية (Suplyd + ArBanking77)", use_container_width=True)

    if run_sample_btn:
        batch_pipe = SupportTriagePipeline(enable_vision=enable_vision)
        sample_path = ROOT_DIR / "data" / "sample_tickets.jsonl"
        rows = [json.loads(line) for line in sample_path.read_text(encoding="utf-8").splitlines() if line.strip()]
        records = []
        for r in rows:
            d = batch_pipe.run(TicketInput(**r))
            records.append(
                {
                    "رقم التذكرة": d.ticket_id,
                    "اللغة": d.nlp.detected_language.upper(),
                    "القسم المتوقع": CATEGORY_LABELS_AR.get(d.final_category.value, d.final_category.value),
                    "الأولوية": d.final_priority.value,
                    "الثقة": f"{d.nlp.category_confidence:.1%}",
                    "عطل متكرر مع": ", ".join(d.rag.similar_ticket_ids) if d.rag.is_duplicate_incident else "—",
                    "تطابق الصورة": d.vision.consistency_status,
                }
            )
        st.dataframe(pd.DataFrame(records), use_container_width=True)

    if run_ar_eval_btn:
        eval_pipe = SupportTriagePipeline(enable_vision=False)
        eval_path = ROOT_DIR / "data" / "eval" / "arabic_holdout_benchmark.jsonl"
        rows = [json.loads(line) for line in eval_path.read_text(encoding="utf-8").splitlines() if line.strip()]
        eval_rows = []
        correct = 0
        for r in rows:
            d = eval_pipe.run(TicketInput(ticket_id=r["ticket_id"], subject=r["subject"], body=r["body"]))
            is_ok = d.final_category.value == r["expected_category"]
            correct += int(is_ok)
            eval_rows.append(
                {
                    "ID": r["ticket_id"],
                    "عنوان الشكوى": r["subject"],
                    "التصنيف الصحيح": CATEGORY_LABELS_AR.get(r["expected_category"], r["expected_category"]),
                    "توقع الموديل": CATEGORY_LABELS_AR.get(d.final_category.value, d.final_category.value),
                    "النتيجة": "✅ صح" if is_ok else "❌",
                    "الثقة": f"{d.nlp.category_confidence:.1%}",
                }
            )
        acc = correct / max(1, len(rows))
        st.metric("نتيجة الفحص التشخيصي الداخلي (24 تذكرة)", f"{acc:.1%} ({correct}/{len(rows)})")
        st.dataframe(pd.DataFrame(eval_rows), use_container_width=True)

    if run_ext_ar_btn:
        ext_path = ROOT_DIR / "data" / "eval" / "external_arabic_holdout_test.jsonl"
        if ext_path.exists():
            ext_pipe = SupportTriagePipeline(enable_vision=False)
            ext_rows = [json.loads(line) for line in ext_path.read_text(encoding="utf-8").splitlines() if line.strip()]
            ext_records = []
            ext_correct = 0
            for r in ext_rows:
                pred = ext_pipe.nlp.analyze(TicketInput(ticket_id=r["ticket_id"], subject="", body=r["text"]))
                ok = pred.category.value == r["expected_category"]
                ext_correct += int(ok)
                ext_records.append(
                    {
                        "ID": r["ticket_id"],
                        "المصدر": f"{r['source']} ({r['dialect']})",
                        "نص التذكرة الحقيقية": r["text"],
                        "القسم الفعلي": CATEGORY_LABELS_AR.get(r["expected_category"], r["expected_category"]),
                        "توقع الموديل": CATEGORY_LABELS_AR.get(pred.category.value, pred.category.value),
                        "النتيجة": "✅" if ok else "❌",
                    }
                )
            ext_acc = ext_correct / max(1, len(ext_rows))
            st.metric(
                f"دقة الاختبار الخارجي المستقل ({len(ext_rows)} تذكرة عربية غير مرئية)",
                f"{ext_acc:.2%} ({ext_correct}/{len(ext_rows)})",
            )
            st.dataframe(pd.DataFrame(ext_records), use_container_width=True)

with tab_dash:
    st.subheader("📊 نتائج تدريب ومقارنة الـ 4 موديلات والرسومات البيانية")
    report_path = ROOT_DIR / "reports" / "eda_and_benchmark_report.json"
    fig_dir = ROOT_DIR / "reports" / "figures"

    if report_path.exists():
        rep = json.loads(report_path.read_text(encoding="utf-8"))
        audit = rep["data_audit"]
        best_svm = rep["category_model_benchmarks"]["Calibrated_LinearSVC"]
        xlmr_m = rep["category_model_benchmarks"].get("XLM_RoBERTa_ONNX_INT8_Multilingual", best_svm)

        k1, k2, k3, k4 = st.columns(4)
        k1.metric("إجمالي التذاكر النظيفة", f"{audit['clean_modeling_rows']:,}")
        k2.metric("دقة Calibrated SVM", f"{best_svm['test_accuracy']:.2%}")
        k3.metric("دقة XLM-RoBERTa ONNX", f"{xlmr_m['test_accuracy']:.2%}")
        k4.metric("دقة تحديد الأولوية", f"{rep['priority_model_metrics']['test_accuracy']:.2%}")

        st.markdown("#### 🏆 جدول مقارنة الموديلات الأربعة على نفس تقسيمة الاختبار (70/15/15)")
        st.dataframe(pd.DataFrame(rep["category_model_benchmarks"]).T, use_container_width=True)

        fcol1, fcol2 = st.columns(2)
        if (fig_dir / "01_category_and_priority_distribution.png").exists():
            fcol1.image(str(fig_dir / "01_category_and_priority_distribution.png"), use_container_width=True)
        if (fig_dir / "02_language_and_length_distribution.png").exists():
            fcol2.image(str(fig_dir / "02_language_and_length_distribution.png"), use_container_width=True)

        fcol3, fcol4 = st.columns([1, 1.4])
        if (fig_dir / "03_model_comparison_ci.png").exists():
            fcol3.image(str(fig_dir / "03_model_comparison_ci.png"), use_container_width=True)
        if (fig_dir / "04_confusion_and_calibration.png").exists():
            fcol4.image(str(fig_dir / "04_confusion_and_calibration.png"), use_container_width=True)

with tab_kb:
    st.subheader("📚 سياسات الشركة المعتمدة (المصدر اللي الـ RAG بيكتب منه الردود)")
    kcol1, kcol2 = st.columns(2)
    ar_kb = (ROOT_DIR / "data" / "knowledge_base" / "company_policies_ar.md").read_text(encoding="utf-8")
    en_kb = (ROOT_DIR / "data" / "knowledge_base" / "company_policies_en.md").read_text(encoding="utf-8")
    with kcol1:
        st.markdown(ar_kb)
    with kcol2:
        st.markdown(en_kb)
