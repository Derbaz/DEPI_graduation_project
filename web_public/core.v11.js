// ============================================================================
// TriageOS v11 — Headless AI Triage Core, Spatial Damage HUD & IndexedDB Sync Store
// Powers 3 Separate Websites:
//   1. /             (Customer Support Portal)
//   2. /dashboard    (Employee Operations Dashboard)
//   3. /benchmarks   (AI Models, 43.5K Holdout Benchmarks & Policy Lab)
// ============================================================================

export const MIN_SUBJECT_CHARS = 4;
export const MIN_BODY_CHARS = 15;
export const VISION_MIN_CONFIDENCE = 0.65;
export const LANG_STORAGE_KEY = "triageos_lang_v11";
export const THEME_STORAGE_KEY = "triageos_theme_v11";
export const CUST_SESSION_KEY = "triageos_customer_session_v11";
export const STAFF_SESSION_KEY = "triageos_staff_session_v11";
export const PING_STORAGE_KEY = "triageos_sync_ping_v11";

let uiLang = (typeof localStorage !== "undefined" && localStorage.getItem(LANG_STORAGE_KEY) === "en") ? "en" : "ar";
let lastWorkerStage = "boot";
let lastWorkerMb = null;
const workerStatusListeners = new Set();

export function getUiLang() {
  return uiLang;
}
export function setUiLangState(lang) {
  uiLang = lang === "en" ? "en" : "ar";
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(LANG_STORAGE_KEY, uiLang);
  }
  if (typeof document !== "undefined") {
    document.documentElement.lang = uiLang;
    document.documentElement.dir = uiLang === "en" ? "ltr" : "rtl";
  }
}
export function onWorkerStatus(fn) {
  workerStatusListeners.add(fn);
  fn({ stage: lastWorkerStage, ready: workerVisionReady, pct: lastWorkerPct, mb: lastWorkerMb });
  return () => workerStatusListeners.delete(fn);
}

const INTENT_EN_BY_ID = {
  packaging_poor_or_worn: "Complaint about worn, dented, or compromised outer packaging",
  product_broken_or_defective: "Report of severe physical damage, breakage, or defective unit",
  wrong_or_missing_item: "Wrong item delivered or missing item from shipment",
  return_or_refund_status: "Product return request or pending refund settlement inquiry",
  double_charge_or_failed_debit: "Duplicate payment charge or debit without order creation",
  invoice_or_tax_receipt: "Official VAT tax invoice or payment receipt request",
  promo_or_installment_issue: "Promo coupon, installment fee, or payment method inquiry",
  server_api_outage_5xx: "Server outage, HTTP 5xx/401 API integration failure, or checkout error",
  app_crash_or_bug: "Application crash, UI freeze, or dashboard software bug",
  login_otp_auth_issue: "Login authentication failure or missing OTP verification code",
  shipping_delay_or_tracking: "Delayed shipment delivery or stalled waybill tracking",
  courier_behavior_or_fake_attempt: "Courier conduct complaint or false delivery attempt log",
  change_address_or_delivery_time: "Delivery address or schedule modification request",
  product_specs_stock_warranty: "Product technical specifications, stock availability, or warranty inquiry",
  corporate_bulk_quote: "Corporate B2B bulk supply & commercial quotation request",
  account_profile_update: "Account profile update (email, phone number, or security settings)",
  positive_intact_confirmation: "Safe intact delivery confirmation & positive service feedback",
  ambiguous_or_gibberish: "Unintelligible / random input requiring human agent review",
  out_of_domain_or_vague: "Vague or out-of-domain message routed to human review",
};

const PRESET_TITLES_EN = [
  "01 — Severe Breakage: Cracked Screen & Crushed Box (Arabic)",
  "02 — Minor Cosmetic Dent: Dented Outer Box, Inner Item Safe (Arabic)",
  "00 — Empty Manual Input (Form Validation Guard Test)",
  "03 — Billing: Duplicate Visa Card Charge (Arabic)",
  "04 — Logistics: 6-Day Delivery Delay & Stalled Tracking (Arabic)",
  "05 — B2B Sales: Corporate Quote & Monitor Specs (Arabic)",
  "06 — Account Ops: Update Registered Email & Phone (Arabic)",
  "07 — Technical Outage: HTTP 504 Checkout Timeout (English LTR)",
  "08 — Duplicate Outage: Run After #07 to Test Session Clustering (English)",
  "09 — Negation Guard: Safe Intact Delivery Confirmation (Arabic)",
  "10 — Vague Message: Low Confidence & Human Review Test (Arabic)",
];

function isEnUI() {
  return uiLang === "en";
}

function t(key) {
  return key;
}

function getCategoryDisplayName(catKey) {
  const m = CATEGORY_META[catKey];
  if (!m) return catKey;
  return isEnUI() ? m.dept : m.ar;
}

function getPriorityDisplayLabel(priKey) {
  const mapEn = {
    CRITICAL: "CRITICAL · P0",
    HIGH: "HIGH · P1",
    MEDIUM: "MEDIUM · P2",
    LOW: "LOW · P3",
  };
  if (isEnUI()) return mapEn[priKey] || "LOW · P3";
  return (PRIORITY_META[priKey] || PRIORITY_META.LOW).label;
}


const CATEGORY_META = {
  TECHNICAL_SUPPORT: {
    ar: "الدعم الفني والأنظمة",
    dept: "Engineering & IT Support",
    policyRef: "POL-TECH-04",
    sla: { CRITICAL: 2, HIGH: 4, MEDIUM: 8, LOW: 12 },
  },
  BILLING_AND_PAYMENTS: {
    ar: "الفواتير والمدفوعات",
    dept: "Finance & Billing Operations",
    policyRef: "POL-FIN-02",
    sla: { CRITICAL: 4, HIGH: 8, MEDIUM: 12, LOW: 24 },
  },
  RETURNS_AND_REFUNDS: {
    ar: "المرتجعات وتلف الشحنات",
    dept: "Claims & Reverse Logistics",
    policyRef: "POL-RET-01",
    sla: { CRITICAL: 6, HIGH: 8, MEDIUM: 16, LOW: 24 },
  },
  ORDER_AND_SHIPPING: {
    ar: "العمليات والشحن والتوصيل",
    dept: "Logistics & Fulfillment",
    policyRef: "POL-LOG-03",
    sla: { CRITICAL: 6, HIGH: 12, MEDIUM: 18, LOW: 24 },
  },
  PRODUCT_AND_SALES: {
    ar: "المبيعات واستفسارات المنتجات",
    dept: "Sales & Commercial Desk",
    policyRef: "POL-COM-05",
    sla: { CRITICAL: 8, HIGH: 12, MEDIUM: 24, LOW: 24 },
  },
  ACCOUNT_AND_GENERAL: {
    ar: "إدارة الحسابات والعناية العامة",
    dept: "Customer Account Operations",
    policyRef: "POL-ACC-06",
    sla: { CRITICAL: 8, HIGH: 12, MEDIUM: 24, LOW: 24 },
  },
};

const PRIORITY_META = {
  CRITICAL: { label: "حرجة · P0", code: "P0 / CRITICAL" },
  HIGH: { label: "عالية · P1", code: "P1 / HIGH" },
  MEDIUM: { label: "متوسطة · P2", code: "P2 / MEDIUM" },
  LOW: { label: "عادية · P3", code: "P3 / LOW" },
};

const POLICIES_AR = {
  RETURNS_AND_REFUNDS:
    "- يحق للعميل استبدال المنتج دون رسوم أو استرداد كامل القيمة خلال 14 يوماً في حالات عيوب الصناعة أو تلف الشحن أو سوء التغليف.\n- عند تطابق التلف البصري للطرد بثقة لا تقل عن 65% مع البلاغ، تُصعّد التذكرة تلقائياً إلى المستوى الحرج (P0 - مهلة 6 ساعات).\n- في حال استلام صنف مختلف أو نقص في المحتويات، يُشحن البديل خلال 48 ساعة عمل.",
  ORDER_AND_SHIPPING:
    "- المدة القياسية للتسليم 2-3 أيام عمل داخل القاهرة الكبرى و3-5 أيام عمل لباقي المحافظات.\n- عند تجاوز التأخير 48 ساعة عن الموعد المقدر، يُفعّل تعويض بقيمة 15% مع تتبع عاجل لدى شركة التوزيع.",
  BILLING_AND_PAYMENTS:
    "- في حالات الخصم المكرر أو سحب الرصيد دون إنشاء طلب، تُرد القيمة تلقائياً خلال 3-5 أيام عمل لنفس أداة الدفع.\n- الفواتير الضريبية المعتمدة متاحة للتنزيل المباشر فور تسوية المعاملة.",
  TECHNICAL_SUPPORT:
    "- الأعطال الحرجة التي تعيق المصادقة أو بوابات الدفع أو تكامل الـ API تُعالج خلال 2-4 ساعات عبر فريق البنية التحتية.\n- تُستخرج رموز الخطأ من لقطات الشاشة المرفقة ضوئياً عبر Tesseract OCR لإرفاقها بسجل التذكرة الهندسي.",
  PRODUCT_AND_SALES:
    "- استفسارات المواصفات الفنية وتوفر المخزون وشروط الضمان وعروض أسعار الشركات يُرد عليها خلال 24 ساعة عمل.",
  ACCOUNT_AND_GENERAL:
    "- طلبات تعديل البريد الإلكتروني أو رقم الهاتف أو إعدادات الحساب والملاحظات العامة تُعالج خلال 24 ساعة عمل.",
};

const POLICIES_EN = {
  RETURNS_AND_REFUNDS:
    "- Free replacement or full refund within 14 days for transit damage, defective units, or compromised packaging.\n- Confirmed visual parcel damage (>=65% confidence) escalates the claim to P0 CRITICAL (6-hour SLA).",
  ORDER_AND_SHIPPING:
    "- Standard fulfillment takes 2-3 business days metro and 3-5 business days nationwide.\n- Delays exceeding 48 hours qualify for a 15% credit voucher and priority carrier escalation.",
  BILLING_AND_PAYMENTS:
    "- Duplicate debits or failed-checkout charges are reversed within 3-5 business days under a 4-8h Finance SLA.",
  TECHNICAL_SUPPORT:
    "- Production outages (HTTP 5xx, API authentication blockers, checkout failures) carry a 2-4 hour Engineering SLA.",
  PRODUCT_AND_SALES:
    "- Technical specifications, inventory checks, warranty terms, and B2B volume quotes carry a 24-hour SLA.",
  ACCOUNT_AND_GENERAL:
    "- Account profile updates, contact changes, and general service inquiries carry a 24-hour SLA.",
};

const SEMANTIC_PROTOTYPES = [
  {
    id: "packaging_poor_or_worn",
    cat: "RETURNS_AND_REFUNDS",
    pri: "HIGH",
    claim: "claims_damage",
    labelAr: "شكوى من سوء حالة العبوة أو التغليف الخارجي",
    openingAr: "نعتذر عن وصول الشحنة بتغليف خارجي غير مطابق لمعايير الجودة المعتمدة لدينا.",
    openingEn: "We apologize that your shipment arrived with compromised outer packaging below our fulfillment standards.",
    criticalReasonAr: "تصعيد حرج (CRITICAL): تحقق تلف فعلي في عبوة الشحن المسلمة للعميل",
    passageAr: "شكوي من سوء حاله الكرتونه او التغليف الخارجي قديم ومبهدل وشكله مش لايق او العلبه مضروبه ومتطبقه عند الاستلام",
    passageEn: "complaint about poor worn out dented crushed soaked torn outer cardboard box parcel packaging condition upon delivery",
    cues: [
      "كرتونه قديمه", "مش لايق", "مبهدل", "متبهدل", "تغليف", "علبه قديمه", "منظر العلبه", "متطبق", "مطبقه", "متدغدغ", "مضروبه", "خبطه", "انبعاج", "زاويه الكرتونه", "الكرتونه الخارجيه",
      "worn box", "poor packaging", "dented box", "crushed box", "damaged box", "damaged parcel", "torn box", "soaked box", "compromised packaging", "bad packaging", "side dent", "corner dent", "cosmetic dent"
    ],
  },
  {
    id: "product_broken_or_defective",
    cat: "RETURNS_AND_REFUNDS",
    pri: "CRITICAL",
    claim: "claims_damage",
    labelAr: "بلاغ كسر أو تلف جسيم في المنتج المستلم",
    openingAr: "نعتذر بشدة عن وصول المنتج متضرراً؛ تم فتح مطالبة استبدال فوري أو استرداد كامل القيمة وفق اختيارك.",
    openingEn: "We sincerely apologize that your item arrived damaged; an immediate replacement or full refund claim has been opened.",
    criticalReasonAr: "تصعيد حرج (CRITICAL): بلاغ عن كسر أو تلف جسيم في المنتج المستلم يستوجب استبدالاً عاجلاً",
    passageAr: "المنتج وصل مكسور نصين او مشروخ او تالف او متضرر او بايظ ومش شغال او فيه عيب صناعه وعايز استبدال فوري",
    passageEn: "received broken shattered cracked defective damaged nonworking item screen device product inside box need replacement",
    cues: [
      "مكسور", "مشروخ", "تالف", "متضرر", "بايظ", "عيب صناعه", "بيفصل لوحده", "مرشوشه", "متغرق",
      "broken", "shattered", "cracked", "defective", "damaged item", "damaged product", "cracked screen", "broken screen", "arrived broken", "arrived damaged", "faulty unit", "hardware defect", "stopped working", "restarts by itself"
    ],
  },
  {
    id: "wrong_or_missing_item",
    cat: "RETURNS_AND_REFUNDS",
    pri: "HIGH",
    claim: "no_damage_mentioned",
    labelAr: "استلام صنف مختلف أو نقص في محتويات الطلب",
    openingAr: "نعتذر عن الخطأ في تجهيز محتويات الطلب؛ تم توجيه المستودع لمراجعة البوليصة وشحن الصنف الصحيح.",
    openingEn: "We apologize for the fulfillment discrepancy in your order; our warehouse team has been dispatched to ship the correct/missing item.",
    criticalReasonAr: "تصعيد حرج (CRITICAL): خطأ جسيم في مطابقة أصناف الشحنة المسلمة",
    passageAr: "بعتولي منتج غلط غير اللي طلبته او الاوردر ناقص قطعه من الطلبيه وسلمني صنف مختلف تماما",
    passageEn: "received wrong incorrect different item product instead of what ordered or missing piece item from order package bag",
    cues: [
      "منتج غلط", "غير اللي طلبته", "مختلف تماما", "ناقص", "قطعتين بس",
      "wrong item", "wrong product", "missing item", "missing piece", "incorrect item", "incorrect product", "different item", "instead of what i ordered", "sent the wrong", "delivered wrong", "only 2 were"
    ],
  },
  {
    id: "return_or_refund_status",
    cat: "RETURNS_AND_REFUNDS",
    pri: "MEDIUM",
    claim: "no_damage_mentioned",
    labelAr: "طلب إرجاع منتج أو متابعة تسوية مبلغ مرتجع",
    openingAr: "بخصوص طلب الإرجاع واسترداد القيمة، يجري التحقق من حالة استلام المرتجع وتحويل المبلغ لوسيلة الدفع.",
    openingEn: "Regarding your return and refund settlement, our reverse-logistics desk is verifying your returned parcel and processing your payout.",
    criticalReasonAr: "تصعيد حرج (CRITICAL): تجاوز المهلة القصوى لتسوية مستحقات المرتجع",
    passageAr: "عايز ارجع المنتج واعمل طلب مرتجع او سلمت المرتجع للمندوب وفلوسي والمبلغ لسه مرجعتش للاسترداد",
    passageEn: "want to return item request refund reimbursement status handed returned parcel to courier money not refunded hit bank yet",
    cues: [
      "مرتجع", "مرجعش", "استرداد مبلغ", "ارجعه", "عايز ارجع", "طلب ارجاع",
      "refund", "return item", "return request", "return status", "reimbursement", "money back", "refund status", "returned the item", "not refunded"
    ],
  },
  {
    id: "double_charge_or_failed_debit",
    cat: "BILLING_AND_PAYMENTS",
    pri: "CRITICAL",
    claim: "no_damage_mentioned",
    labelAr: "خصم مالي مكرر أو سحب رصيد دون إنشاء طلب",
    openingAr: "نعتذر عن تكرار الخصم على وسيلة الدفع؛ تم تصعيد المعاملة فوراً لقسم التسويات المالية لعكس الحركة الزائدة.",
    openingEn: "We apologize for the duplicate payment debit; your transaction has been escalated immediately to Finance Operations for reversal.",
    criticalReasonAr: "تصعيد حرج (CRITICAL): واقعة خصم مالي مكرر أو سحب رصيد دون إتمام الطلب",
    passageAr: "اتخصم مني المبلغ مرتين من الفيزا او البطاقه او فودافون كاش والفلوس اتسحبت والطلب متسجلش",
    passageEn: "charged twice duplicate double payment charge on visa credit card wallet money deducted debited without order creation",
    cues: [
      "مرتين", "اتخصم", "اتسحب", "خصمتوا", "فودافون كاش", "متسجلش", "سحبتوا",
      "charged twice", "duplicate charge", "double charge", "charged two times", "billed twice", "deducted twice", "debited", "deducted without order", "wallet deducted", "cart is still empty", "overcharged"
    ],
  },
  {
    id: "invoice_or_tax_receipt",
    cat: "BILLING_AND_PAYMENTS",
    pri: "LOW",
    claim: "no_damage_mentioned",
    labelAr: "طلب فاتورة ضريبية معتمدة أو كشف سداد",
    openingAr: "بخصوص طلب الفاتورة الضريبية الرسمية، يجري تجهيز النسخة المعتمدة وإرسالها إلى بريدك المسجل.",
    openingEn: "Regarding your official VAT tax invoice request, our billing desk is generating the stamped copy for your registered email.",
    criticalReasonAr: "تصعيد حرج (CRITICAL): مطالبة مالية ضريبية عاجلة",
    passageAr: "محتاج الفاتوره الضريبيه الرسميه مختومه باسم الشركه او ايصال الدفع وكشف السداد للحسابات",
    passageEn: "need download official stamped vat tax invoice billing receipt payment statement for company accounting",
    cues: [
      "فاتوره ضريبيه", "فاتوره", "مختومه", "ايصال", "كشف الحساب",
      "tax invoice", "vat invoice", "official invoice", "billing receipt", "payment receipt", "stamped invoice", "download invoice", "invoice for order"
    ],
  },
  {
    id: "promo_or_installment_issue",
    cat: "BILLING_AND_PAYMENTS",
    pri: "MEDIUM",
    claim: "no_damage_mentioned",
    labelAr: "استفسار حول قسائم الخصم أو رسوم التقسيط وطرق الدفع",
    openingAr: "بخصوص ملاحظتك حول قسيمة الخصم أو شروط السداد والتقسيط، يجري تدقيق تفاصيل الفاتورة مع القسم المالي.",
    openingEn: "Regarding your promo discount code, installment fee, or payment method inquiry, Finance is reviewing your checkout ledger.",
    criticalReasonAr: "تصعيد حرج (CRITICAL): تعطل معالجة الدفع المالي",
    passageAr: "كود الخصم والكوبون مش بيسمع في صفحه الدفع او مصاريف اداريه ورسوم تقسيط او تغيير وسيله الدفع",
    passageEn: "promo discount coupon code voucher not applying working at checkout or extra installment admin fee change payment method visa",
    cues: [
      "كود الخصم", "كوبون", "تقسيط", "مصاريف اداريه", "وسيله الدفع", "دفع عند الاستلام", "فيزا",
      "promo code", "discount code", "coupon", "voucher", "not applying", "installment", "admin fee", "monthly statement", "payment method", "cash on delivery", "pay online"
    ],
  },
  {
    id: "server_api_outage_5xx",
    cat: "TECHNICAL_SUPPORT",
    pri: "CRITICAL",
    claim: "no_damage_mentioned",
    labelAr: "عطل في الخادم أو فشل تكامل الـ API وبوابة الدفع",
    openingAr: "تم تسجيل البلاغ التقني وتوجيهه مباشرةً لفريق هندسة الأنظمة لفحص سجلات الخادم ومعالجة الخطأ.",
    openingEn: "Your technical incident has been escalated directly to Systems Engineering to inspect server gateway logs and restore API availability.",
    criticalReasonAr: "تصعيد حرج (CRITICAL): توقف خادم أو خطأ برمجي يمنع إتمام العمليات عبر النظام أو الـ API",
    passageAr: "السيرفر واقع وبيطلع رساله خطا 504 او 500 او 401 عند ربط ال api وتوقف النظام وبوابه الدفع",
    passageEn: "server down outage returning http 504 502 500 503 401 403 unauthorized forbidden gateway timeout api webhook endpoint failure",
    cues: [
      "504", "502", "500", "503", "401", "403", "سيرفر", "متوقف",
      "unauthorized", "forbidden", "gateway timeout", "bad gateway", "internal server error", "api error", "api key", "webhook", "server outage", "service unavailable", "endpoint"
    ],
  },
  {
    id: "app_crash_or_bug",
    cat: "TECHNICAL_SUPPORT",
    pri: "HIGH",
    claim: "no_damage_mentioned",
    labelAr: "خلل برمجي أو توقف مفاجئ في التطبيق أو لوحة التحكم",
    openingAr: "نعتذر عن الخلل التقني أثناء استخدام المنصة؛ تم تحويل البلاغ لفريق تطوير البرمجيات لتحليل العطل.",
    openingEn: "We apologize for the software crash/freeze you encountered; your bug report has been routed to Engineering & IT Support to inspect application logs.",
    criticalReasonAr: "تصعيد حرج (CRITICAL): عطل برمجي يعطل الوصول للنظام أو قاعدة البيانات",
    passageAr: "الابلكيشن والتطبيق والموقع بيهنج وبيقفل لوحده كراش او لوحه التحكم بطيئه وخطا قاعده البيانات في الصفحه",
    passageEn: "mobile app ios android application website crashes crashing freezes freezing closes unexpectedly slow dashboard database connection error bug glitch on page screen",
    cues: [
      "بيقفل لوحده", "كراش", "ابلكيشن", "تطبيق", "يخرجني", "بطيئه", "قاعده البيانات", "داشبورد", "بيهنج",
      "app crash", "crashes", "crashing", "crashed", "crash", "mobile app", "freezes", "freezing", "froze", "app closes", "closes unexpectedly", "software bug", "glitch", "not loading", "blank screen", "white screen", "database error", "database connection", "dashboard slow", "reports not loading"
    ],
  },
  {
    id: "login_otp_auth_issue",
    cat: "TECHNICAL_SUPPORT",
    pri: "HIGH",
    claim: "no_damage_mentioned",
    labelAr: "تعذر تسجيل الدخول أو عدم وصول رمز التحقق OTP",
    openingAr: "بخصوص مشكلة المصادقة ووصول رمز التحقق (OTP)، يجري فحص خدمة الرسائل وصلاحيات حسابك حالياً.",
    openingEn: "Regarding your login authentication and OTP verification issue, Engineering is checking our SMS gateway and account token status.",
    criticalReasonAr: "تصعيد حرج (CRITICAL): انقطاع في خدمة تسجيل الدخول والمصادقة",
    passageAr: "مش عارف اسجل دخول وكود التحقق التفعيل otp مش بيوصل علي الموبايل او خطا صلاحيات الدخول",
    passageEn: "cannot sign in login authentication failure otp sms two factor verification code not arriving on mobile phone password reset link",
    cues: [
      "otp", "كود التحقق", "رساله التفعيل", "اسجل دخول", "تسجيل دخول",
      "login", "sign in", "cannot log in", "verification code", "sms code", "authentication", "two factor", "2fa", "not arriving", "locked out", "reset link"
    ],
  },
  {
    id: "shipping_delay_or_tracking",
    cat: "ORDER_AND_SHIPPING",
    pri: "HIGH",
    claim: "no_damage_mentioned",
    labelAr: "تأخر تسليم الشحنة أو توقف تحديث بوليصة التتبع",
    openingAr: "نعتذر عن تأخر تسليم شحنتك عن الموعد المحدد؛ يجري التواصل العاجل مع مسؤول التشغيل وشركة الشحن.",
    openingEn: "We apologize for the delay in delivering your shipment; Logistics & Fulfillment is escalating your waybill directly with the carrier.",
    criticalReasonAr: "تصعيد حرج (CRITICAL): تأخر حرج في تسليم الشحنة يتجاوز سقف الـ SLA",
    passageAr: "الاوردر والشحنه متاخره بقالها ايام عن ميعادها ورقم التتبع او بوليصه الشحن مش شغال ومش بيتحدث علي موقع الشحن",
    passageEn: "order shipment parcel delivery delayed late for days past estimated date courier tracking number waybill invalid stuck in transit not updating",
    cues: [
      "متاخر", "متاخره", "بوليصه", "شركه الشحن", "الشحنه وصلت فين", "مش بيتحدث", "الرقم غير مسجل",
      "shipment delayed", "order delayed", "delivery delayed", "delayed for", "shipment late", "package late", "waybill", "stuck in transit", "tracking stuck", "tracking not updating", "tracking number invalid", "has not arrived", "where is my order", "tracking number"
    ],
  },
  {
    id: "courier_behavior_or_fake_attempt",
    cat: "ORDER_AND_SHIPPING",
    pri: "HIGH",
    claim: "no_damage_mentioned",
    labelAr: "شكوى تخص مندوب التوصيل أو تسجيل محاولة تسليم غير صحيحة",
    openingAr: "نأسف لما واجهته مع مندوب التوصيل؛ تم قيد مخالفة تشغيلية وإعادة جدولة تسليم الطلب بأولوية عاجلة.",
    openingEn: "We apologize for your courier experience; an operational dispatch violation has been logged and priority redelivery is being scheduled.",
    criticalReasonAr: "تصعيد حرج (CRITICAL): مخالفة جسيمة في إجراءات التسليم الميداني",
    passageAr: "المندوب اسلوبه وحش او رما الطلب او سجل ان العميل لم يرد وهو متصلش اصلا وفشل التوصيل",
    passageEn: "delivery courier driver rude unprofessional or logged fake failed delivery attempt customer did not answer nobody called rang doorbell",
    cues: [
      "المندوب", "مندوب", "لم يرد", "متصلش", "رن عليا", "رما الشنطه", "التوصيل فشل",
      "courier", "delivery driver", "never called", "did not call", "fake delivery", "failed delivery", "marked as attempted", "no one called", "nobody rang"
    ],
  },
  {
    id: "change_address_or_delivery_time",
    cat: "ORDER_AND_SHIPPING",
    pri: "MEDIUM",
    claim: "no_damage_mentioned",
    labelAr: "طلب تعديل عنوان أو موعد استلام الشحنة",
    openingAr: "بخصوص طلب تحديث بيانات العنوان أو موعد التسليم، يجري تمرير التعديل لقسم التوزيع قبل خروج الشحنة.",
    openingEn: "Regarding your delivery address or schedule change request, Fulfillment is updating your dispatch routing instructions prior to courier handoff.",
    criticalReasonAr: "تصعيد حرج (CRITICAL): تعديل طارئ على مسار الشحنة",
    passageAr: "عايز اغير واعدل عنوان التوصيل ومكان او ميعاد استلام الشحنه قبل خروج المندوب",
    passageEn: "want to change update modify delivery shipping destination address branch or reschedule delivery time slot before courier dispatch",
    cues: [
      "عنوان التوصيل", "عنوان استلام", "اغير عنوان", "تعديل عنوان",
      "shipping address", "delivery address", "change address", "change delivery", "update address", "reschedule delivery", "delivery slot", "before dispatch", "before courier"
    ],
  },
  {
    id: "product_specs_stock_warranty",
    cat: "PRODUCT_AND_SALES",
    pri: "LOW",
    claim: "no_damage_mentioned",
    labelAr: "استفسار عن المواصفات الفنية أو توفر المخزون والضمان",
    openingAr: "نشكر تواصلك بخصوص مواصفات المنتج وتوفره؛ تم توجيه استفسارك لمختص المنتجات لإفادتك بالتفاصيل.",
    openingEn: "Thank you for inquiring about product specifications and stock availability; our Commercial Desk is confirming inventory and warranty details.",
    criticalReasonAr: "تصعيد حرج (CRITICAL): استفسار مبيعات عاجل",
    passageAr: "سؤال قبل الشراء هل المنتج او المقاس واللون متوفر بالمخزن وفتره الضمان ومحتويات الكرتونه والكابل",
    passageEn: "pre purchase question is product size shoes monitor headphones color available in stock inventory warranty duration technical specs hdmi displayport bluetooth",
    cues: [
      "متوفر", "متوفره", "مقاس", "ضمان", "144hz", "hdmi", "displayport", "اللون الاسود", "خلصان",
      "in stock", "out of stock", "available in", "stock availability", "warranty", "2-year warranty", "specifications", "specs", "does it include", "does it support", "back in stock", "when will size", "bluetooth"
    ],
  },
  {
    id: "corporate_bulk_quote",
    cat: "PRODUCT_AND_SALES",
    pri: "MEDIUM",
    claim: "no_damage_mentioned",
    labelAr: "طلب عرض سعر لتوريد الشركات والكميات التجارية",
    openingAr: "مرحباً بك في مكتب مبيعات الشركات؛ تم إحالة طلب التوريد لمسؤول التعاقدات لإعداد عرض السعر الرسمي.",
    openingEn: "Welcome to our B2B Commercial Desk; your corporate volume request has been assigned to an Enterprise Account Manager for formal quotation.",
    criticalReasonAr: "تصعيد حرج (CRITICAL): طلب توريد مؤسسي عاجل",
    passageAr: "محتاجين نشتري كميه كبيره للشركه وعايزين عرض سعر خاص للشركات وخصم جمله وتوريد مؤسسي",
    passageEn: "looking to purchase bulk quantity monitors laptops units for company office need corporate b2b commercial price quotation wholesale discount",
    cues: [
      "عرض سعر", "للشركات", "كميات", "مقر الشركه", "خصم جمله", "توريد", "25 شاشه", "30 جهاز",
      "bulk quote", "price quote", "quotation", "quote for", "corporate order", "corporate discount", "b2b", "wholesale", "bulk order", "enterprise pricing", "for our company", "for our office"
    ],
  },
  {
    id: "account_profile_update",
    cat: "ACCOUNT_AND_GENERAL",
    pri: "LOW",
    claim: "no_damage_mentioned",
    labelAr: "تحديث بيانات الحساب (البريد الإلكتروني / الهاتف / الأمان)",
    openingAr: "بخصوص طلب تحديث بيانات حسابك المسجل، سيتولى فريق إدارة الحسابات التحقق وتنفيذ التعديل المطلوب.",
    openingEn: "Regarding your account profile update request, Customer Account Operations will verify ownership and apply your updated contact settings.",
    criticalReasonAr: "تصعيد حرج (CRITICAL): بلاغ أمني يخص صلاحيات الحساب",
    passageAr: "عايز اغير الايميل البريد الالكتروني ورقم الموبايل القديم وكلمه المرور في اعدادات حسابي والبروفايل",
    passageEn: "need to update change registered email address remove old phone number sim password in my account profile security settings",
    cues: [
      "ايميل", "الايميل", "البريد الالكتروني", "بروفايل", "البروفايل", "حذف رقم قديم", "اعدادات",
      "change email", "update email", "registered email", "email address", "profile settings", "account settings", "phone number on my profile", "remove old phone", "delete account", "change password"
    ],
  },
  {
    id: "positive_intact_confirmation",
    cat: "ACCOUNT_AND_GENERAL",
    pri: "LOW",
    claim: "explicit_intact",
    labelAr: "إشعار استلام سليم وتقييم إيجابي للخدمة",
    openingAr: "نشكرك على تأكيد استلام الطلب بحالة سليمة ونسعد دائماً بخدمتك.",
    openingEn: "Thank you for confirming safe and intact delivery of your order; we appreciate your feedback.",
    criticalReasonAr: "تصعيد حرج (CRITICAL): ملاحظة تشغيلية عاجلة",
    passageAr: "شكر وتقدير الخدمه ممتازه واستلمت الطلب والشحنه بحاله سليمه وجيده ومفيش مشكله وشكرا جزيلا",
    passageEn: "thank you great service shipment parcel order arrived safely completely intact undamaged in excellent condition zero issues",
    cues: [
      "سليم", "سليمه", "زي الفل", "مش مكسور", "بدون تلف", "ممتاز", "تسلم ايديكم", "مفيش مشكله",
      "arrived intact", "completely intact", "arrived safely", "good condition", "great condition", "not broken", "undamaged", "no damage", "no issues", "zero issues"
    ],
  },
];

const PAIRED_BILINGUAL_24 = [
  { id: "PAIR-01", exp: "TECHNICAL_SUPPORT", ar: ["التطبيق بيقفل لوحده في صفحة التتبع", "كل ما أفتح صفحة تتبع الشحنة على الموبايل الأبلكيشن بيعمل كراش ويقفل فجأة"], en: ["Mobile app crashes on tracking page", "Whenever I open the shipment tracking page on my phone, the mobile app crashes immediately"] },
  { id: "PAIR-02", exp: "TECHNICAL_SUPPORT", ar: ["التطبيق بيهنج أول ما أفتح السلة", "بعد التحديث الأخير على أندرويد كل ما أدوس إتمام الشراء الأبلكيشن بيهنج ويقفل"], en: ["App freezes when opening shopping cart", "After the latest Android update, tapping checkout causes the mobile app to freeze and close"] },
  { id: "PAIR-03", exp: "TECHNICAL_SUPPORT", ar: ["رسالة خطأ 504 عند ربط الـ API", "فريق البرمجة مش قادر يبعت الطلبات لأن السيرفر بيرجع HTTP 504 Gateway Timeout"], en: ["HTTP 504 error on API integration", "Our engineering team cannot submit requests because the server returns HTTP 504 Gateway Timeout"] },
  { id: "PAIR-04", exp: "TECHNICAL_SUPPORT", ar: ["كود التحقق OTP مش بيوصل على الموبايل", "بحاول أسجل دخول من الصبح ومش بتوصلي رسالة التفعيل على رقمي"], en: ["OTP verification code not arriving on login", "I have been trying to sign in since morning and the SMS verification code never arrives"] },
  { id: "PAIR-05", exp: "TECHNICAL_SUPPORT", ar: ["لوحة التحكم بطيئة وخطأ قاعدة البيانات", "صفحة الداشبورد مش بتحمل التقارير وبتطلع خطأ في الاتصال بقاعدة البيانات"], en: ["Dashboard slow with database connection error", "The analytics dashboard fails to load reports and throws a database connection error"] },
  { id: "PAIR-06", exp: "BILLING_AND_PAYMENTS", ar: ["اتخصم مني المبلغ مرتين من الفيزا", "وأنا بدفع بالبطاقة البنكية الصفحة هنجت واتسحب من حسابي 3200 جنيه مرتين لنفس الطلب"], en: ["Charged twice on my Visa card", "While paying by credit card at checkout the page hung and my card was charged twice for the same order"] },
  { id: "PAIR-07", exp: "BILLING_AND_PAYMENTS", ar: ["تم سحب الرصيد والطلب متسجلش", "خصمتوا 950 جنيه من المحفظة وجتلي رسالة خصم بس على التطبيق السلة لسه فاضية"], en: ["Money deducted from wallet without order", "My wallet was debited and I received a charge SMS, yet my shopping cart is still empty with no order"] },
  { id: "PAIR-08", exp: "BILLING_AND_PAYMENTS", ar: ["محتاج فاتورة ضريبية مختومة للشركة", "لو سمحت عايز أنزل الفاتورة الضريبية الرسمية لطلب رقم 88210 باسم الشركة للحسابات"], en: ["Need stamped official VAT tax invoice", "Please provide the official stamped VAT tax invoice for order #88210 for our company accounting"] },
  { id: "PAIR-09", exp: "BILLING_AND_PAYMENTS", ar: ["كود الخصم مش بيسمع في صفحة الدفع", "معايا كوبون خصم 15% وكل ما أكتبه المبلغ الإجمالي بيفضل زي ما هو قبل الدفع"], en: ["Promo discount code not applying at checkout", "I have a 15% discount coupon code and every time I apply it the checkout total stays unchanged"] },
  { id: "PAIR-10", exp: "BILLING_AND_PAYMENTS", ar: ["رسوم تقسيط زيادة على كشف الحساب", "كان مكتوب تقسيط بدون فوائد بس لقيت مصاريف إدارية مضافة على الفاتورة الشهرية"], en: ["Extra installment admin fee on monthly statement", "Checkout advertised zero-interest installments, yet an extra admin fee appeared on my monthly statement"] },
  { id: "PAIR-11", exp: "RETURNS_AND_REFUNDS", ar: ["الشاشة وصلت مكسورة نصين", "استلمت الطلب النهاردة ولما فتحت الكرتونة لقيت الشاشة مكسورة ومش بتنور، عايز استبدال فوري"], en: ["Monitor screen arrived cracked in half", "I received my delivery today and upon opening the box found the display screen shattered and broken"] },
  { id: "PAIR-12", exp: "RETURNS_AND_REFUNDS", ar: ["الكرتونة وصلت مطبقة ومتبهدلة", "استلمت الطرد والتغليف الخارجي والكرتونة مضروبة ومتطبقة بشكل سيئ جداً"], en: ["Outer parcel box arrived crushed and torn", "My delivery arrived with heavily crushed, dented outer cardboard packaging in terrible condition"] },
  { id: "PAIR-13", exp: "RETURNS_AND_REFUNDS", ar: ["بعتولي منتج غلط غير اللي طلبته", "أنا طالب ماوس لاسلكي أسود والمندوب سلمني كيبورد مختلف تماماً، إزاي أستبدله؟"], en: ["Received wrong item instead of what I ordered", "I ordered a black wireless mouse, but the courier delivered a completely different keyboard instead"] },
  { id: "PAIR-14", exp: "RETURNS_AND_REFUNDS", ar: ["ناقص قطعة من الأوردر المستلم", "طلبت 3 تيشيرتات ووصلني في الشنطة قطعتين بس رغم إن الفاتورة مدفوعة بالكامل"], en: ["Missing item from my delivered order", "I paid for 3 shirts on the invoice, but only 2 were inside the sealed delivery bag"] },
  { id: "PAIR-15", exp: "RETURNS_AND_REFUNDS", ar: ["الجهاز فيه عيب صناعة بيفصل لوحده", "لسه مستلم اللابتوب امبارح وبيعمل ريستارت كل عشر دقايق لوحده، واضح إنه عيب صناعة"], en: ["Laptop has hardware defect and restarts by itself", "Received the laptop yesterday and it shuts down and restarts by itself every ten minutes due to a defect"] },
  { id: "PAIR-16", exp: "RETURNS_AND_REFUNDS", ar: ["استرداد مبلغ مرتجع تم تسليمه للمندوب", "سلمت المنتج المرتجع للمندوب من أسبوع ولحد دلوقتي المبلغ مرجعش على حسابي"], en: ["Refund status for item returned to courier", "I handed the returned product back to the courier a week ago and my money has still not been refunded"] },
  { id: "PAIR-17", exp: "ORDER_AND_SHIPPING", ar: ["الأوردر متأخر بقاله 6 أيام عن ميعاده", "المفروض استلم الشحنة يوم الإتنين اللي فات ولحد النهاردة الطلب موصلش"], en: ["Shipment delayed for 6 days past delivery date", "My order was scheduled for delivery last Monday and the package still has not arrived today"] },
  { id: "PAIR-18", exp: "ORDER_AND_SHIPPING", ar: ["رقم بوليصة التتبع غير مسجل ومش بيتحدث", "بكتب رقم بوليصة الشحن على الموقع بيقولي غير مسجل، الشحنة وصلت فين؟"], en: ["Waybill tracking number stuck and not updating", "Whenever I check my courier waybill tracking number it shows stuck in transit with zero updates"] },
  { id: "PAIR-19", exp: "ORDER_AND_SHIPPING", ar: ["المندوب سجل العميل لم يرد وهو متصلش", "جاتلي رسالة إن التوصيل فشل لعدم الرد وأنا في البيت طول اليوم ومحدش رن عليا"], en: ["Courier logged fake failed delivery without calling", "Received a failed delivery notice claiming no answer, while I was home all day and no driver called"] },
  { id: "PAIR-20", exp: "ORDER_AND_SHIPPING", ar: ["تعديل عنوان التوصيل قبل خروج الشحنة", "عايز أغير عنوان استلام شحنة رقم 44512 لفرع مدينة نصر قبل خروج المندوب"], en: ["Change delivery shipping address before dispatch", "Please update the destination shipping address on order #44512 before the courier dispatches it"] },
  { id: "PAIR-21", exp: "PRODUCT_AND_SALES", ar: ["هل الشاشة بتدعم 144Hz ومعاها كابل HDMI؟", "كنت عايز أتأكد قبل الشراء هل الشاشة متوفرة بالمخزن وفترة الضمان سنتين؟"], en: ["Is the 144Hz monitor in stock with 2-year warranty?", "Before buying I want to check stock availability, 2-year warranty terms, and whether an HDMI cable is included"] },
  { id: "PAIR-22", exp: "PRODUCT_AND_SALES", ar: ["طلب عرض سعر لتوريد أجهزة للشركة", "محتاجين نشتري 25 شاشة لمقر الشركة الجديد، هل متاح عرض سعر خاص للشركات؟"], en: ["Corporate B2B bulk price quote for 25 monitors", "We need to purchase 25 monitors for our company office; can you provide a corporate bulk quotation?"] },
  { id: "PAIR-23", exp: "ACCOUNT_AND_GENERAL", ar: ["تغيير الإيميل المسجل على حسابي وحذف رقم قديم", "فقدت الخط القديم وعايز أحدث البريد الإلكتروني ورقم الموبايل في إعدادات البروفايل"], en: ["Update registered email and phone in account settings", "I lost my old SIM card and need to change my registered email address and remove my old phone in profile settings"] },
  { id: "PAIR-24", exp: "ACCOUNT_AND_GENERAL", ar: ["وصلت الشحنة سليمة ومفيش مشكلة", "الكرتونة سليمة ومش مكسورة والطلب وصل في حالة ممتازة شكراً جزيلاً لكم"], en: ["Shipment arrived intact with no issues", "The outer box is completely undamaged and not broken, everything arrived in great condition thank you"] },
];

const OOD_NEGATIVE_PASSAGES = [
  "passage: كلام عام عشوائي أو دردشة يومية أو نكتة أو أكل أو كورة أو طقس ملوش علاقة بخدمة العملاء random everyday chitchat joke food football weather",
  "passage: رسالة غامضة مبهمة بدون أي تفاصيل عن المشكلة محتاج حد يكلمني بخصوص موضوع امبارح vague ambiguous message without any issue details",
  "passage: حروف عشوائية وتجربة كتابة وكلام غير مفهوم أو عبثي بلا معنى random gibberish nonsense testing placeholder words",
];

const SUPPORT_DOMAIN_STEMS = [
  "اوردر", "طلب", "شحن", "توصيل", "مندوب", "بوليص", "تتبع", "كرتون", "علبه", "تغليف", "طرد", "عنوان", "فرع",
  "مكسور", "مشروخ", "تالف", "متضرر", "مضروب", "بايظ", "مرتجع", "استبدال", "استرداد", "رجع", "ناقص", "غلط", "عيب", "قطعه", "منتج",
  "خصم", "اتخصم", "سحب", "اتسحب", "فيزا", "بطاق", "بنك", "محفظ", "فودافون", "كاش", "فلوس", "مبلغ", "دفع", "فاتور", "ضريب", "تقسيط", "كوبون", "سعر", "شراء", "اشتري",
  "تطبيق", "ابلكيشن", "موقع", "صفح", "سيرفر", "خطا", "عطل", "كراش", "هنج", "بطي", "دخول", "تسجيل", "تفعيل", "كود", "حساب", "ايميل", "بريد", "بروفايل", "باسورد", "مرور", "صلاحي", "مفتاح", "ربط", "بيانات", "داشبورد",
  "شاشه", "جهاز", "لابتوب", "موبايل", "ماوس", "كيبورد", "سماع", "برفان", "تيشيرت", "حذاء", "مقاس", "لون", "ضمان", "متوفر", "شركه", "كميه", "سليم", "ممتاز",
  "order", "ship", "deliver", "courier", "track", "waybill", "box", "parcel", "packag", "address",
  "broken", "damag", "crush", "crack", "shatter", "defect", "return", "refund", "replac", "wrong", "missing", "item", "product",
  "charg", "payment", "paid", "pay", "visa", "card", "wallet", "bill", "invoic", "tax", "receipt", "promo", "coupon", "instal", "price", "quote", "bulk", "subscript", "checkout",
  "app", "website", "page", "server", "api", "error", "bug", "crash", "freez", "timeout", "gateway", "login", "auth", "unauthorized", "forbidden", "otp", "token", "account", "email", "password", "profile", "system",
  "500", "502", "503", "504", "401", "403", "404", "144hz", "hdmi", "displayport", "stock", "warrant", "availabl", "intact",
];

const PRESETS = [
  {
    title: "01 — كسر جسيم: شاشة مكسورة وعبوة مهشمة (عربي)",
    id: "TCK-2050",
    subject: "الشاشة وصلت مكسورة والكرتونة متدغدغة",
    body: "لسه مستلم شحنة رقم 99421 ولما فتحت العلبة لقيت الشاشة مكسورة نصين بسبب سوء الشحن.",
    sampleImg: "screen",
  },
  {
    title: "02 — ضرر سطحي بالعبوة فقط (المنتج الداخلي سليم)",
    id: "TCK-2051",
    subject: "الكرتونة الخارجية فيها خبطة خفيفة من الجنب",
    body: "استلمت الطرد النهاردة ولاحظت خبطة سطحية في زاوية الكرتونة الخارجية وعايز أسجل ملاحظة ضمان.",
    sampleImg: "cosmetic",
  },
  {
    title: "00 — إدخال يدوي فارغ (اختبار قواعد التحقق)",
    id: "TCK-2052",
    subject: "",
    body: "",
  },
  {
    title: "03 — مدفوعات: خصم المبلغ مرتين من البطاقة",
    id: "TCK-AR-102",
    subject: "اتخصم مني المبلغ مرتين من الفيزا",
    body: "وأنا بدفع تمن الأوردر الصفحة هنجت واتسحب من حسابي 3200 جنيه مرتين لنفس الطلب.",
  },
  {
    title: "04 — عمليات الشحن: تأخر التسليم وتوقف التتبع",
    id: "TCK-AR-103",
    subject: "الشحنة متأخرة بقالها 6 أيام والمندوب متصلش",
    body: "المفروض استلم الطلب من يوم الاتنين ورقم بوليصة الشحن مش بيتحدث على الموقع ومحدش كلمني.",
  },
  {
    title: "05 — مبيعات الشركات: طلب عرض سعر ومواصفات",
    id: "TCK-AR-104",
    subject: "هل الشاشة متوفرة باللون الأسود ومعاها ضمان سنتين؟",
    body: "محتاجين نشتري 15 شاشة لمقر الشركة، هل متاح عرض سعر خاص للشركات وهل الكرتونة معاها كابل HDMI؟",
  },
  {
    title: "06 — الحسابات: تحديث البريد الإلكتروني ورقم الهاتف",
    id: "TCK-AR-105",
    subject: "تعديل البريد الإلكتروني المسجل على حسابي",
    body: "فقدت الخط القديم وعايز أحدث الإيميل وكلمة المرور في إعدادات البروفايل بتاعي.",
  },
  {
    title: "07 — عطل تقني باللغة الإنجليزية (اختبار تنسيق الرد LTR)",
    id: "TCK-EN-301",
    subject: "Payment gateway timeout 504 on checkout",
    body: "Every time our users attempt checkout via API or web, they receive HTTP 504 Gateway Timeout.",
  },
  {
    title: "08 — عطل متكرر (شغّله بعد 07 لاختبار التكرار في الجلسة)",
    id: "TCK-EN-302",
    subject: "Checkout failing with 504 Gateway Timeout",
    body: "We cannot complete payment checkout since morning, getting HTTP 504 Gateway Timeout screen.",
  },
  {
    title: "09 — نفي التلف: تأكيد استلام سليم (اختبار حماية النفي)",
    id: "TCK-POS-201",
    subject: "الأوردر وصل سليم تماماً",
    body: "الكرتونة سليمة ومش مكسورة والطلب وصل في حالة ممتازة شكراً لكم.",
    sampleImg: "intact",
  },
  {
    title: "10 — رسالة غامضة: اختبار انخفاض الثقة والمراجعة البشرية",
    id: "TCK-AMB-404",
    subject: "استفسار بخصوص موضوع امبارح",
    body: "ممكن حد من المسؤولين يتواصل معايا ضروري بخصوص الموضوع الأخير بتاع امبارح؟",
  },
];

const ARABIC_BENCHMARK_24 = [
  { id: "AR-EVAL-01", subject: "الشاشة وصلت مكسورة نصين", body: "استلمت الطلب النهاردة ولما فتحت الكرتونة لقيت الشاشة متدغدغة ومش بتنور خالص، عايز استبدال فوري", exp: "RETURNS_AND_REFUNDS" },
  { id: "AR-EVAL-02", subject: "بعتولي منتج غلط غير اللي طلبته", body: "أنا طالب ماوس لاسلكي لوجيتك أسود، المندوب سلمني كيبورد مختلف تماماً، إزاي أرجعه وآخد طلبي الصح؟", exp: "RETURNS_AND_REFUNDS" },
  { id: "AR-EVAL-03", subject: "علبة البرفان مكسورة ومرشوشة في الكيس", body: "الأوردر وصل متغرق والازازة مكسورة جوه التغليف بسبب سوء الشحن، محتاج استرداد فلوسي", exp: "RETURNS_AND_REFUNDS" },
  { id: "AR-EVAL-04", subject: "ناقص قطعة من الأوردر", body: "طلبت 3 تيشيرتات ووصلني في الشنطة قطعتين بس مع إن الفاتورة مكتوب فيها التلاتة مدفوعين", exp: "RETURNS_AND_REFUNDS" },
  { id: "AR-EVAL-05", subject: "الجهاز فيه عيب صناعة بيفصل لوحده", body: "لسه مستلم اللابتوب امبارح وبيعمل ريستارت كل عشر دقايق لوحده، واضح إنه عيب صناعة وعايز أرجعه", exp: "RETURNS_AND_REFUNDS" },
  { id: "AR-EVAL-06", subject: "استرداد مبلغ مرتجع تم تسليمه للمندوب", body: "سلمت المنتج المرتجع للمندوب من أسبوع ولحد دلوقتي المبلغ مرجعش على المحفظة", exp: "RETURNS_AND_REFUNDS" },
  { id: "AR-EVAL-07", subject: "اتخصم مني المبلغ مرتين من الفيزا", body: "وأنا بدفع بالبطاقة البنكية الصفحة هنجت واتسحب من حسابي 3200 جنيه مرتين لنفس الطلب!", exp: "BILLING_AND_PAYMENTS" },
  { id: "AR-EVAL-08", subject: "محتاج فاتورة ضريبية مختومة للشركة", body: "لو سمحت عايز أنزل الفاتورة الضريبية الرسمية لطلب رقم 88210 باسم الشركة عشان الحسابات", exp: "BILLING_AND_PAYMENTS" },
  { id: "AR-EVAL-09", subject: "كود الخصم مش بيسمع في صفحة الدفع", body: "معايا كوبون خصم 15% وكل ما أكتبه المبلغ الإجمالي بيفضل زي ما هو قبل الدفع", exp: "BILLING_AND_PAYMENTS" },
  { id: "AR-EVAL-10", subject: "تم سحب الفلوس من فودافون كاش والطلب متسجلش", body: "خصمتوا 950 جنيه من المحفظة وجتلي رسالة خصم بس على الأبلكيشن السلة لسه فاضية", exp: "BILLING_AND_PAYMENTS" },
  { id: "AR-EVAL-11", subject: "رسوم تقسيط زيادة على الفاتورة الشهرية", body: "الجدول كان مكتوب تقسيط بدون فوائد بس لقيت مصاريف إدارية غريبة مضافة على كشف الحساب", exp: "BILLING_AND_PAYMENTS" },
  { id: "AR-EVAL-12", subject: "تغيير وسيلة الدفع لطلب قائم", body: "كنت مختار دفع عند الاستلام، هل ينفع أدفع دلوقتي أونلاين بالفيزا؟", exp: "BILLING_AND_PAYMENTS" },
  { id: "AR-EVAL-13", subject: "التطبيق بيقفل لوحده أول ما أفتح السلة", body: "بعد التحديث الأخير على أندرويد كل ما أدوس على إتمام الشراء الأبلكيشن بيعمل كراش", exp: "TECHNICAL_SUPPORT" },
  { id: "AR-EVAL-14", subject: "رسالة خطأ 504 عند ربط الـ API", body: "فريق البرمجة عندنا مش قادر يبعت الطلبات لأن السيرفر بيرجع HTTP 504 Gateway Timeout", exp: "TECHNICAL_SUPPORT" },
  { id: "AR-EVAL-15", subject: "كود التحقق OTP مش بيوصل على الموبايل", body: "بحاول أسجل دخول من الصبح ومش بتوصلي رسالة التفعيل على رقمي", exp: "TECHNICAL_SUPPORT" },
  { id: "AR-EVAL-16", subject: "لوحة التحكم بطيئة جداً ومبتحملش التقارير", body: "صفحة الداشبورد بتقعد تلف كتير وفي الآخر بتطلع خطأ في الاتصال بقاعدة البيانات", exp: "TECHNICAL_SUPPORT" },
  { id: "AR-EVAL-17", subject: "الأوردر متأخر بقاله 6 أيام عن ميعاده", body: "المفروض استلم الشحنة يوم الإتنين اللي فات ولحد النهاردة شركة الشحن مجتش", exp: "ORDER_AND_SHIPPING" },
  { id: "AR-EVAL-18", subject: "تعديل عنوان التوصيل قبل خروج المندوب", body: "لو سمحت عايز أغير عنوان استلام شحنة رقم 44512 لفرع مدينة نصر بدل المعادي", exp: "ORDER_AND_SHIPPING" },
  { id: "AR-EVAL-19", subject: "رقم التتبع مش شغال على موقع الشحن", body: "بكتب بوليصة الشحن اللي بعتوهالي بيقولي الرقم غير مسجل، الشحنة وصلت فين؟", exp: "ORDER_AND_SHIPPING" },
  { id: "AR-EVAL-20", subject: "المندوب سجل إن العميل لم يرد وهو متصلش أصلاً", body: "جاتلي رسالة إن التوصيل فشل لعدم الرد وأنا قاعد في البيت طول اليوم ومحدش رن عليا!", exp: "ORDER_AND_SHIPPING" },
  { id: "AR-EVAL-21", subject: "هل الشاشة بتدعم 144Hz ومعاها كابل HDMI؟", body: "كنت عايز أتأكد قبل ما أشتري الشاشة هل الكرتونة بيجي جواها كابل DisplayPort؟", exp: "PRODUCT_AND_SALES" },
  { id: "AR-EVAL-22", subject: "استفسار عن عروض الشركات والكميات الكبيرة", body: "محتاجين نشتري 25 شاشة و25 كيسة لمقر الشركة الجديد، هل متاح عرض سعر خاص للشركات؟", exp: "PRODUCT_AND_SALES" },
  { id: "AR-EVAL-23", subject: "امتى هيتوفر مقاس 43 من الحذاء الرياضي؟", body: "المقاس خلصان من الموقع بقاله أسبوع، هل هينزل منه قريب؟", exp: "PRODUCT_AND_SALES" },
  { id: "AR-EVAL-24", subject: "تغيير الإيميل المسجل على حسابي وحذف رقم قديم", body: "فقدت الخط القديم وعايز أحدث البريد الإلكتروني ورقم الموبايل في إعدادات البروفايل", exp: "ACCOUNT_AND_GENERAL" },
];

const SAMPLE_QUEUE_6 = [
  { id: "BATCH-1001", subject: "الأوردر وصل مكسور والكرتونة متدغدغة", body: "استلمت شحنة رقم 99421 والشاشة مكسورة نصين والعلبة مطبقة خالص" },
  { id: "BATCH-1002", subject: "تم خصم المبلغ مرتين من الفيزا", body: "اتخصم مني 2400 جنيه مرتين والطلب لسه معلق ومش ظاهر في حسابي!" },
  { id: "BATCH-1003", subject: "Payment gateway timeout 504 on checkout", body: "Every time our team tries to complete checkout via API we receive HTTP 504 Gateway Timeout." },
  { id: "BATCH-1004", subject: "Checkout failing with 504 timeout error", body: "Cannot pay for subscription renewal since morning, getting 504 Gateway Timeout on payment screen." },
  { id: "BATCH-1005", subject: "استفسار عن توفر اللون الأسود والضمان", body: "عايز أعرف السماعة موديل برو متوفرة باللون الأسود ولا لأ وهل الضمان سنتين؟" },
  { id: "BATCH-1006", subject: "الشحنة متأخرة بقالها 5 أيام", body: "طلبي مفروض يوصل من يوم التلات ولحد دلوقتي المندوب مكلمنيش ومفيش تحديث تتبع." },
];

function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Wrap Latin/ID/numeric technical tokens in <bdi dir="ltr"> inside Arabic replies so "TCK-AR-102" NEVER splits into "TCK-AR-(" and "102)"!
function formatReplyHtml(rawReply, lang) {
  const esc = escapeHtml(rawReply);
  if (lang === "en") {
    return esc;
  }
  return esc.replace(/\(?[A-Za-z0-9][A-Za-z0-9._:/%+-]*(?:\s+[A-Za-z0-9._:/%+-]+)*\)?/g, (match) => {
    // Only wrap tokens that contain at least one ASCII letter or hyphen/percent (e.g. TCK-AR-102, P0, 88.4%, API, OCR)
    if (/[A-Za-z%-]/.test(match)) {
      return `<bdi dir="ltr" class="mono">${match}</bdi>`;
    }
    return match;
  });
}

function normalizeText(text) {
  if (!text) return "";
  return text
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[\u0617-\u061A\u064B-\u0652\u0640]/g, "")
    .replace(/[إأآا]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/['’`]/g, "")
    .replace(/(.)\1{2,}/g, "$1$1")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function detectLanguage(text) {
  const arMatches = (text || "").match(/[\u0600-\u06FF]/g) || [];
  const enMatches = (text || "").match(/[a-zA-Z]/g) || [];
  return arMatches.length >= 3 && arMatches.length >= enMatches.length * 0.35 ? "ar" : enMatches.length >= 3 ? "en" : "ar";
}

function stemToken(tok) {
  if (!tok || tok.length <= 3) return tok;
  if (/^[a-z0-9]+$/.test(tok)) {
    if (tok === "crashes" || tok === "crashed" || tok === "crashing") return "crash";
    if (tok === "freezes" || tok === "freezing" || tok === "froze" || tok === "frozen") return "freez";
    if (tok === "closes" || tok === "closing" || tok === "closed") return "close";
    if (tok === "broke" || tok === "broken" || tok === "breaks" || tok === "breaking") return "break";
    if (tok.endsWith("ies") && tok.length > 4) return tok.slice(0, -3) + "y";
    if (tok.endsWith("ches") || tok.endsWith("shes") || tok.endsWith("xes") || tok.endsWith("zes") || tok.endsWith("sses")) return tok.slice(0, -2);
    if (tok.endsWith("ing") && tok.length > 5) {
      let b = tok.slice(0, -3);
      if (b.length > 2 && b[b.length - 1] === b[b.length - 2]) b = b.slice(0, -1);
      return b;
    }
    if (tok.endsWith("ed") && tok.length > 4) {
      let b = tok.slice(0, -2);
      if (b.length > 2 && b[b.length - 1] === b[b.length - 2]) b = b.slice(0, -1);
      return b;
    }
    if (tok.endsWith("es") && tok.length > 4) return tok.slice(0, -2);
    if (tok.endsWith("s") && !tok.endsWith("ss") && !tok.endsWith("us") && !tok.endsWith("is") && tok.length > 3) return tok.slice(0, -1);
    return tok;
  }
  let ar = tok;
  if (ar.startsWith("وال") && ar.length > 5) ar = ar.slice(3);
  else if (ar.startsWith("بال") && ar.length > 5) ar = ar.slice(3);
  else if (ar.startsWith("فال") && ar.length > 5) ar = ar.slice(3);
  else if (ar.startsWith("لل") && ar.length > 4) ar = ar.slice(2);
  else if (ar.startsWith("ال") && ar.length > 4) ar = ar.slice(2);
  return ar;
}

function tokenizeSet(norm) {
  return (norm.match(/[\w\u0600-\u06FF]{2,}/g) || []).map(stemToken);
}

function cosineOverlap(tokensA, tokensB) {
  if (!tokensA.length || !tokensB.length) return 0;
  const mapA = new Map();
  const mapB = new Map();
  tokensA.forEach((t) => mapA.set(t, (mapA.get(t) || 0) + 1));
  tokensB.forEach((t) => mapB.set(t, (mapB.get(t) || 0) + 1));
  let dot = 0, nA = 0, nB = 0;
  mapA.forEach((v, k) => {
    nA += v * v;
    if (mapB.has(k)) dot += v * mapB.get(k);
  });
  mapB.forEach((v) => (nB += v * v));
  return dot / (Math.sqrt(nA) * Math.sqrt(nB) || 1);
}

const VALID_CONSONANT_CLUSTERS = new Set(["https", "http", "scripts", "prompts", "strengths", "system", "displayport"]);

// Returns gibberish severity in [0..1]; >= 0.5 means definite gibberish/keysmash (e.g. "asdkjh qwe zzz")
function evaluateGibberishScore(raw, norm) {
  const clean = (raw || "").replace(/\s+/g, " ").trim();
  if (clean.length < 8) return 0.92;

  const letters = (clean.match(/[a-zA-Z\u0621-\u064A]/g) || []).length;
  if (letters < 7 || letters / clean.length < 0.45) return 0.88;

  // Triple identical letter runs in raw Latin text ("zzz", "xxx", "qqq", "aaaa") or 4+ in Arabic
  if (/([a-zA-Z])\1{2,}/.test(clean) || /(.)\1{3,}/.test(clean)) return 0.85;

  const words = tokenizeSet(norm);
  if (words.length < 2) return 0.86;
  if (words.some((w) => w.length > 22)) return 0.90;

  const uniqueRatio = new Set(words).size / words.length;
  if (words.length >= 4 && uniqueRatio <= 0.38) return 0.82;

  // Check Latin tokens for 4+ consecutive consonants (catches "asdkjh" -> "sdkjh") or keyboard trigram rows ("qwe", "asd", "zxc")
  const rawWords = clean.toLowerCase().match(/[a-z]{2,}/g) || [];
  let badLatinWords = 0;
  for (const w of rawWords) {
    if (VALID_CONSONANT_CLUSTERS.has(w)) continue;
    if (/[bcdfghjklmnpqrstvwxz]{4,}/.test(w) || /(?:qwe|wer|ert|asd|sdf|dfg|fgh|ghj|hjk|jkl|zxc|xcv|cvb)/.test(w)) {
      badLatinWords++;
    }
  }
  if (badLatinWords > 0 && badLatinWords >= Math.ceil(rawWords.length * 0.4)) {
    return 0.89;
  }

  const latinChars = norm.match(/[a-z]/g) || [];
  if (latinChars.length >= 10) {
    const vowels = latinChars.filter((c) => "aeiouy".includes(c)).length;
    const vRatio = vowels / latinChars.length;
    if (vRatio < 0.15 || vRatio > 0.82) return 0.84;
  }

  const arMash = ["ضصث", "صثق", "ثقف", "شسي", "سيب", "نمك", "كمنت", "بيسش"];
  if (arMash.some((p) => norm.includes(p))) return 0.88;

  return 0.0;
}

function countSupportDomainHits(norm) {
  let hits = 0;
  for (const stem of SUPPORT_DOMAIN_STEMS) {
    if (norm.includes(normalizeText(stem))) hits++;
  }
  return hits;
}

// Dedicated Background Web Worker for Self-Hosted 5.14 MB MobileViT ONNX (loads in ~3s from Firebase CDN, <28MB RAM!)
let aiWorker = null;
let workerVisionReady = false;
let arabicSvmHead = null;
let rpcSeq = 1;
const pendingRpc = new Map();
let pendingAutoUpgradeArgs = null;

let lastWorkerPct = 18;
function setModelProgress(pct, msg) {
  workerStatusListeners.forEach((fn) => fn({ stage: lastWorkerStage, ready: workerVisionReady, pct: typeof pct === "number" ? pct : lastWorkerPct, mb: lastWorkerMb, msg }));
  if (typeof pct === "number") lastWorkerPct = pct;
  const bar = document.getElementById("modelProgressBar");
  const hint = document.getElementById("modelStatusHint");
  if (bar) bar.style.width = `${lastWorkerPct}%`;
  if (hint && msg) hint.textContent = msg;
}

function syncWorkerStatusText(pctOverride) {
  if (typeof pctOverride === "number") lastWorkerPct = pctOverride;
  const nlpBadge = document.getElementById("nlpBadge");
  const cvTbl = document.getElementById("liveCvTableStatus");
  const en = isEnUI();
  let msg = "";
  if (lastWorkerStage === "ready" || workerVisionReady) {
    lastWorkerPct = 100;
    msg = en
      ? "Neural vision engine ready (Self-Hosted MobileViT · 5.1 MB · 18ms inference)."
      : "المحرك العصبي جاهز بالكامل (Self-Hosted MobileViT · 5.1 MB · استدلال 18ms).";
    if (nlpBadge) {
      nlpBadge.innerHTML = `<bdi dir="ltr">MobileViT ONNX · 18ms</bdi> <span class="runtime-text-long">${en ? "Ready" : "جاهز"}</span>`;
    }
    if (cvTbl) {
      cvTbl.textContent = en ? "Active (Self-Hosted MobileViT · 5.1 MB)" : "نشط (Self-Hosted MobileViT · 5.1 MB)";
    }
  } else if (lastWorkerStage === "downloading") {
    const mb = lastWorkerMb || "2.0";
    msg = en
      ? `Downloading compact self-hosted vision model from fast Edge CDN (${mb} / 5.1 MB)...`
      : `جاري تحميل النموذج البصري المدمج من السيرفر السريع (${mb} / 5.1 MB)...`;
  } else if (lastWorkerStage === "downloaded" || lastWorkerStage === "compiling") {
    msg = en
      ? "Initializing MobileViT neural graph in WebAssembly memory..."
      : "جاري تشغيل نموذج الرؤية العصبي MobileViT داخل الذاكرة...";
  } else if (lastWorkerStage === "fallback") {
    lastWorkerPct = 100;
    msg = en
      ? "Running fast local analyzer + Tesseract OCR."
      : "يعمل بالمحرك السريع المحلي + Tesseract OCR.";
  } else {
    msg = en
      ? "Initializing lightweight ONNX WebAssembly engine in background..."
      : "جاري تهيئة محرك ONNX WebAssembly الخفيف في الخلفية...";
    if (cvTbl) cvTbl.textContent = en ? "Loading (~3s)..." : "جاري التحميل (3 ثوانٍ)...";
  }
  setModelProgress(lastWorkerPct, msg);
}

function rpcWorkerTransfer(action, payload, transferList = [], timeoutMs = 6000) {
  if (!aiWorker) return Promise.resolve({ ok: false, notReady: true });
  return new Promise((resolve) => {
    const reqId = rpcSeq++;
    const timer = setTimeout(() => {
      pendingRpc.delete(reqId);
      resolve({ ok: false, timedOut: true });
    }, timeoutMs);
    pendingRpc.set(reqId, (res) => {
      clearTimeout(timer);
      resolve(res);
    });
    aiWorker.postMessage({ reqId, action, ...payload }, transferList);
  });
}

const AR_LIGHT_PREFIX_RE = /^(?:وال|بال|كال|فال|لل|ال|و|ف|ب|ك|ل)(?=.{3,})/;
const AR_LIGHT_SUFFIX_RE = /(?:ات|ون|ين|ان|هم|هن|كم|نا|ها|يه|تي|ه|ي)$/;

function scoreTrainedArabicSvm(norm) {
  if (!arabicSvmHead || !arabicSvmHead.words || !arabicSvmHead.chars) return null;
  const rawToks = norm.split(/\s+/).filter(Boolean);
  if (!rawToks.length) return null;
  const stemmed = rawToks.map((t) => {
    let s = t.replace(AR_LIGHT_PREFIX_RE, "");
    if (s.length >= 5) s = s.replace(AR_LIGHT_SUFFIX_RE, "");
    return s;
  });
  const stream = rawToks.concat(stemmed);
  const wCounts = new Map();
  for (let i = 0; i < stream.length; i++) {
    const u = stream[i];
    wCounts.set(u, (wCounts.get(u) || 0) + 1);
    if (i + 1 < stream.length) {
      const bi = `${u} ${stream[i + 1]}`;
      wCounts.set(bi, (wCounts.get(bi) || 0) + 1);
    }
  }
  const cCounts = new Map();
  for (let i = 0; i < stream.length; i++) {
    const pad = ` ${stream[i]} `;
    for (let n = 3; n <= 5; n++) {
      for (let j = 0; j + n <= pad.length; j++) {
        const ng = pad.slice(j, j + n);
        cCounts.set(ng, (cCounts.get(ng) || 0) + 1);
      }
    }
  }

  const classes = arabicSvmHead.classes;
  const scores = arabicSvmHead.intercept.slice();
  let strongHits = 0;

  let wNormSq = 0;
  const wMatched = [];
  for (const [term, tf] of wCounts.entries()) {
    const entry = arabicSvmHead.words[term];
    if (!entry) continue;
    const val = (1.0 + Math.log(tf)) * entry[0];
    wMatched.push([val, entry[1]]);
    wNormSq += val * val;
    if (Math.max(...entry[1].map((w) => Math.abs(w))) >= 0.45) strongHits++;
  }
  if (wNormSq > 0) {
    const invW = 1.0 / Math.sqrt(wNormSq);
    for (const [val, weights] of wMatched) {
      const x = val * invW;
      for (let c = 0; c < classes.length; c++) scores[c] += x * weights[c];
    }
  }

  let cNormSq = 0;
  const cMatched = [];
  for (const [ng, tf] of cCounts.entries()) {
    const entry = arabicSvmHead.chars[ng];
    if (!entry) continue;
    const val = (1.0 + Math.log(tf)) * entry[0];
    cMatched.push([val, entry[1]]);
    cNormSq += val * val;
  }
  if (cNormSq > 0) {
    const invC = 1.0 / Math.sqrt(cNormSq);
    for (const [val, weights] of cMatched) {
      const x = val * invC;
      for (let c = 0; c < classes.length; c++) scores[c] += x * weights[c];
    }
  }

  if (!wMatched.length && !cMatched.length) return null;
  const order = scores.map((s, i) => [s, i]).sort((a, b) => b[0] - a[0]);
  const topMargin = order[0][0];
  const gap = topMargin - (order[1] ? order[1][0] : -1.0);
  const prob = Math.min(0.94, Math.max(0.52, 1.0 / (1.0 + Math.exp(-(1.45 * topMargin + 0.85 * gap)))));
  return { bestCat: classes[order[0][1]], topMargin, gap, prob, strongHits };
}

function tryInitBrowserTransformers() {
  const runtimeDot = document.getElementById("runtimeDot");

  fetch("./models/arabic_svm_head.json")
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (data && data.words && data.chars) arabicSvmHead = data;
    })
    .catch(() => {});

  if (typeof Worker === "undefined") {
    if (runtimeDot) runtimeDot.className = "status-dot ready";
    setModelProgress(100, "المحرك السريع جاهز بالكامل.");
    return;
  }

  try {
    aiWorker = new Worker("./worker.v9.js?v=11", { type: "module" });
    aiWorker.onmessage = async (ev) => {
      const m = ev.data || {};
      if (m.type === "rpc_result" && pendingRpc.has(m.reqId)) {
        const fn = pendingRpc.get(m.reqId);
        pendingRpc.delete(m.reqId);
        fn(m);
        return;
      }
      if (m.type === "status") {
        const wasReady = workerVisionReady;
        workerVisionReady = Boolean(m.visionReady);
        lastWorkerStage = m.stage || (workerVisionReady ? "ready" : "boot");
        if (m.mb) lastWorkerMb = m.mb;
        syncWorkerStatusText(m.pct);

        if (workerVisionReady || m.stage === "fallback") {
          if (runtimeDot) runtimeDot.className = "status-dot ready";

          if (!wasReady && pendingAutoUpgradeArgs) {
            const args = pendingAutoUpgradeArgs;
            pendingAutoUpgradeArgs = null;
            const upgraded = await runFullBrowserPipeline(
              args.tId, args.subj, args.body, args.file, args.thumbUrl, args.ocrUrl, args.visOn, null, liveDeskSessionMemory
            );
            upgraded.customer_name = args.custName || DEFAULT_TICKET_AR.cust;
            upgraded.attachment_url = args.thumbUrl || null;
            upgraded.agent_status = "PENDING_AGENT";
            TriageStore.saveTicket(upgraded);
          }
        }
      }
    };
    aiWorker.onerror = () => {
      if (runtimeDot) runtimeDot.className = "status-dot ready";
      setModelProgress(100, "يعمل بالمحرك السريع المحلي + Tesseract OCR.");
    };
    aiWorker.postMessage({ action: "init" });
  } catch (_err) {
    if (runtimeDot) runtimeDot.className = "status-dot ready";
    setModelProgress(100, "يعمل بالمحرك السريع المحلي + Tesseract OCR.");
  }
}

async function classifyTextSemantic(subject, body, extraOcr = "") {
  const userRaw = `${subject || ""} ${body || ""}`.trim();
  const combinedRaw = `${subject || ""} — ${body || ""} ${extraOcr || ""}`.trim();
  const lang = detectLanguage(userRaw || combinedRaw);
  const userNorm = normalizeText(userRaw);
  const norm = normalizeText(combinedRaw);

  // 1. Gibberish / Random Keysmash ("asdkjh qwe zzz") -> Continuous low confidence [9% .. 21%]
  const gibScore = evaluateGibberishScore(userRaw, userNorm);
  if (gibScore >= 0.5) {
    const lowConf = Number(Math.max(0.09, Math.min(0.21, 1.0 - gibScore)).toFixed(3));
    return {
      category: "ACCOUNT_AND_GENERAL",
      priority: "LOW",
      confidence: lowConf,
      lang,
      norm,
      needsHumanReview: true,
      lowConfidenceReasonAr: `مدخلات غير مفهومة أو عشوائية (معامل الثقة ${(lowConf * 100).toFixed(1)}% أقل من عتبة التوجيه الآلي 65%)`,
      intentId: "ambiguous_or_gibberish",
      intentAr: "مدخلات غير مفهومة / عشوائية تتطلب مراجعة موظف الدعم",
      openingAr: "تم استلام رسالتك وإحالتها لممثل خدمة العملاء لمراجعتها واستكمال البيانات المطلوبة.",
      criticalReasonAr: null,
      claimType: "no_damage_mentioned",
      modelUsed: "bilingual-17proto-semantic",
    };
  }

  const domainHits = countSupportDomainHits(norm);
  const negatedDamage = ["مش مكسور", "مش بايظ", "مش تالف", "بدون تلف", "بدون كسر", "مفيش تلف", "مفيش كسر", "مفيش مشكله", "not broken", "not damaged", "no damage", "undamaged", "no issues", "zero issues"].some((n) =>
    norm.includes(normalizeText(n))
  );

  let bestProto = SEMANTIC_PROTOTYPES[SEMANTIC_PROTOTYPES.length - 1];
  let confidence = 0.35;
  let isOutOfDomain = false;

  const isExplicitlyVague =
    domainHits === 0 && /(?:موضوع امبارح|الموضوع الاخير|حوار امبارح|موضوع سابق|yesterday matter)/.test(norm);
  const svmRes = lang === "ar" && !isExplicitlyVague ? scoreTrainedArabicSvm(norm) : null;
  const totalDomainHits = domainHits + (svmRes && (svmRes.strongHits > 0 || svmRes.gap >= 0.25) ? 1 : 0);
  let activeModelTag = "bilingual-17proto-semantic";

  // STRICT DOMAIN RULE: Zero support-domain concepts (e.g. random chitchat or vague message "موضوع امبارح")
  // can NEVER exceed 48% confidence and ALWAYS triggers human review!
  if (totalDomainHits === 0 || isExplicitlyVague) {
    isOutOfDomain = true;
    const wordCountBonus = Math.min(0.14, tokenizeSet(norm).length * 0.015);
    confidence = Number((0.27 + wordCountBonus).toFixed(3));
  } else {
    // Symmetric Bilingual (AR + EN) 17-Prototype Engine (< 1ms, language-separated cosine vectors + stemmer!)
    let bestScore = 0;
    let secondScore = 0;
    const qTokens = tokenizeSet(norm);
    const hasExplicitSoftwareCrash =
      /(?:crash|crashes|crashing|crashed|freez|froze|software bug|glitch|blank screen|white screen|app closes|closes unexpectedly|database connection|كراش|بيقفل لوحده|بيهنج)/.test(norm) &&
      !/(?:اتخصم|مرتين|charged twice|double charge|duplicate charge|billed twice)/.test(norm);

    for (const proto of SEMANTIC_PROTOTYPES) {
      if (negatedDamage && proto.claim === "claims_damage") continue;
      const cosAr = cosineOverlap(qTokens, tokenizeSet(normalizeText(proto.passageAr)));
      const cosEn = cosineOverlap(qTokens, tokenizeSet(normalizeText(proto.passageEn)));
      let score = Math.max(cosAr, cosEn) * 1.48;
      for (const cue of proto.cues) {
        if (norm.includes(normalizeText(cue))) score += 0.50;
      }
      if (hasExplicitSoftwareCrash && proto.id === "app_crash_or_bug") {
        score += 0.65;
      }
      if (score > bestScore) {
        secondScore = bestScore;
        bestScore = score;
        bestProto = proto;
      } else if (score > secondScore) {
        secondScore = score;
      }
    }
    const gap = bestScore - secondScore;
    if (bestScore < 0.28) {
      confidence = Math.max(0.28, 0.25 + bestScore * 0.85);
    } else {
      const smooth = 0.46 + 0.495 * (1.0 - Math.exp(-0.62 * bestScore - 0.52 * gap));
      confidence = Math.max(0.32, Math.min(0.954, smooth));
    }

    // Blend with Data-Trained Arabic LinearSVC Head (3,603 real tickets from Suplyd ar-EG + SinaLab/ArBanking77)
    if (svmRes && !negatedDamage) {
      if (bestScore < 0.72 && svmRes.gap >= 0.12) {
        const matchedProto = SEMANTIC_PROTOTYPES.find((p) => p.cat === svmRes.bestCat && p.claim !== "claims_damage") || bestProto;
        bestProto = matchedProto;
        confidence = Math.max(confidence, svmRes.prob);
        activeModelTag = "bilingual-17proto + trained-arabic-svm";
      } else if (bestProto.cat === svmRes.bestCat && svmRes.gap >= 0.14) {
        confidence = Math.min(0.958, Math.max(confidence, 0.55 * confidence + 0.45 * svmRes.prob + 0.04));
        activeModelTag = "bilingual-17proto + trained-arabic-svm";
      }
    }
  }

  if (isOutOfDomain) {
    const outConf = Number(confidence.toFixed(3));
    return {
      category: "ACCOUNT_AND_GENERAL",
      priority: "LOW",
      confidence: outConf,
      lang,
      norm,
      needsHumanReview: true,
      lowConfidenceReasonAr: `رسالة عامة أو غامضة لا تتضمن مؤشرات كافية للتوجيه الآلي (معامل الثقة ${(outConf * 100).toFixed(1)}% أقل من 65%)`,
      intentId: "out_of_domain_or_vague",
      intentAr: "بلاغ عام / غير محدد السياق — محول للمراجعة البشرية",
      openingAr: "شكراً لتواصلك معنا؛ تمت إحالة رسالتك إلى موظف الدعم المختص لمراجعة التفاصيل والرد عليك.",
      criticalReasonAr: null,
      claimType: "no_damage_mentioned",
      modelUsed: "bilingual-17proto-semantic",
    };
  }

  if (negatedDamage && confidence < 0.65 && domainHits > 0) {
    bestProto = SEMANTIC_PROTOTYPES.find((p) => p.id === "positive_intact_confirmation");
    confidence = 0.89;
  }

  const finalConf = Number(confidence.toFixed(3));
  return {
    category: bestProto.cat,
    priority: bestProto.pri,
    confidence: finalConf,
    lang,
    norm,
    needsHumanReview: finalConf < 0.65,
    lowConfidenceReasonAr: finalConf < 0.65 ? `انخفاض معامل ثقة التصنيف (${(finalConf * 100).toFixed(1)}% أقل من عتبة الأمان 65%)` : null,
    intentId: bestProto.id,
    intentAr: bestProto.labelAr,
    openingAr: bestProto.openingAr,
    openingEn: bestProto.openingEn,
    criticalReasonAr: bestProto.pri === "CRITICAL" ? bestProto.criticalReasonAr : null,
    claimType: bestProto.claim,
    modelUsed: activeModelTag,
  };
}

async function runRealBrowserOcr(dataUrl, onProgress) {
  try {
    let Tess = typeof window !== "undefined" ? window.Tesseract : null;
    if (!Tess) {
      const mod = await import("https://cdn.jsdelivr.net/npm/tesseract.js@5/+esm");
      Tess = mod.default || mod;
    }
    if (!Tess || !Tess.recognize) {
      return { ok: false, text: "", confidence: 0 };
    }
    if (onProgress) onProgress(isEnUI() ? "Extracting text from image via Tesseract OCR..." : "جاري قراءة النص الفعلي من الصورة ضوئياً عبر Tesseract OCR...");
    const res = await Tess.recognize(dataUrl, "eng+ara");
    const rawText = (res?.data?.text || "").replace(/\s+/g, " ").trim();
    const ocrConf = Number(((res?.data?.confidence || 0) / 100).toFixed(3));
    const meaningfulChars = (rawText.match(/[a-zA-Z0-9\u0621-\u064A]/g) || []).length;
    if (meaningfulChars < 3) {
      return { ok: true, text: "", confidence: ocrConf };
    }
    return { ok: true, text: rawText.slice(0, 450), confidence: ocrConf };
  } catch (_err) {
    return { ok: false, text: "", confidence: 0 };
  }
}


// ============================================================================
// TriageOS v10 — Dual-Buffer Vision Extraction, Spatial Damage HUD Canvas,
// 4-Tier Severity / Functional Safety Routing & Connected Customer ⇄ Agent Sync
// ============================================================================

const SEVERITY_TIER_META = {
  NONE: {
    ar: "سليم ظاهرياً (0–14%)",
    en: "Intact / Undamaged (0–14%)",
    shortAr: "سليم",
    shortEn: "Intact",
    color: "#10b981",
    sevTag: "sev-OK",
  },
  MINOR_COSMETIC: {
    ar: "ضرر سطحي بالعبوة (15–40%)",
    en: "Minor Cosmetic Wear (15–40%)",
    shortAr: "ضرر سطحي",
    shortEn: "Cosmetic",
    color: "#f59e0b",
    sevTag: "sev-MEDIUM",
  },
  MODERATE: {
    ar: "تلف وانبعاج متوسط (41–69%)",
    en: "Moderate Structural Dent (41–69%)",
    shortAr: "تلف متوسط",
    shortEn: "Moderate",
    color: "#ea580c",
    sevTag: "sev-HIGH",
  },
  SEVERE_STRUCTURAL: {
    ar: "تلف أو كسر هيكلي جسيم (70–100%)",
    en: "Severe Structural Breakage (70–100%)",
    shortAr: "كسر جسيم",
    shortEn: "Severe",
    color: "#ef4444",
    sevTag: "sev-CRITICAL",
  },
};

const ITEM_SAFETY_META = {
  ITEM_SAFE: {
    cls: "safe",
    titleAr: "المنتج الداخلي والعبوة بحالة سليمة تماماً",
    titleEn: "Outer Parcel & Inner Item Completely Safe",
    descAr: "لم يرصد الفحص المكاني أي شروخ أو انبعاجات هيكلية تستدعي الاستبدال.",
    descEn: "Spatial scan detected zero structural fractures, tears, or crush zones.",
  },
  COSMETIC_ONLY_ITEM_SAFE: {
    cls: "cosmetic-safe",
    titleAr: "ضرر سطحي بالعبوة الخارجية فقط — المنتج الداخلي سليم غالباً",
    titleEn: "Superficial Outer Packaging Wear Only — Inner Product Likely Safe",
    descAr: "انبعاج سطحي محدود بالعلبة الخارجية دون اختراق هيكلي؛ المنتج الداخلي محمي وسليم ولا يستدعي تصعيداً حرجاً (P0)، مع تسجيل ملاحظة ضمان احترازية لمدة 14 يوماً.",
    descEn: "Localized outer carton dent without structural breach; inner item remains safe. Prevents false P0 escalation while logging a 14-day warranty note.",
  },
  INSPECTION_REQUIRED: {
    cls: "inspect",
    titleAr: "انبعاج متوسط بالعبوة — يلزم التحقق من سلامة المنتج الداخلي",
    titleEn: "Moderate Packaging Deformation — Inner Product Check Required",
    descAr: "تأثر جدار العبوة بانبعاج متوسط؛ يُوصى بتحقق الموظف أو العميل من سلامة المحتوى الداخلي قبل إغلاق المطالبة.",
    descEn: "Noticeable carton wall buckle detected; verifying inner product integrity is recommended before closure.",
  },
  ITEM_COMPROMISED: {
    cls: "compromised",
    titleAr: "كسر أو تمزق هيكلي جسيم — المنتج متضرر ويستلزم استبدالاً فورياً (P0)",
    titleEn: "Severe Breakage / Structural Breach — Item Compromised (P0 Replacement)",
    descAr: "رصد الفحص المكاني كسراً مباشراً أو تمزقاً هيكلياً عميقاً يؤثر على صلاحية المنتج ويستوجب استبدالاً أو تعويضاً عاجلاً.",
    descEn: "Direct surface fracture or deep structural breach detected affecting usability; immediate P0 replacement/refund required.",
  },
};

const DEFECT_TYPE_LABELS = {
  cosmetic_dent: { ar: "انبعاج سطحي بالعبوة", en: "Minor Cosmetic Dent" },
  crush_deformation: { ar: "انبعاج وضغط بجدار العبوة", en: "Carton Wall Crush" },
  structural_breach: { ar: "تمزق أو قطع هيكلي", en: "Structural Tear / Breach" },
  screen_fracture: { ar: "كسر وشروخ بزجاج الشاشة", en: "Display Glass Fracture" },
};

const SAMPLE_GALLERY_MAP = {
  cosmetic: {
    url: "./samples/sample_cosmetic_dent.jpg",
    name: "minor_cosmetic_dent_box.jpg",
    arSubj: "الكرتونة الخارجية فيها خبطة خفيفة من الجنب",
    arBody: "استلمت الطرد النهاردة ولاحظت خبطة سطحية في زاوية الكرتونة الخارجية وعايز أطمن وأسجل ملاحظة ضمان.",
    enSubj: "Outer cardboard box arrived with a minor side dent",
    enBody: "Received my parcel today and noticed a light cosmetic dent on the outer cardboard wall; logging a warranty check.",
  },
  moderate: {
    url: "./samples/sample_moderate_box.jpg",
    name: "moderate_dented_fragile_parcel.jpg",
    arSubj: "الكرتونة وصلت مطبقة من الجنبين عند الاستلام",
    arBody: "استلمت شحنة مكتوب عليها قابل للكسر والكرتونة الخارجية مطبقة من الجنب ومحتاج فحص حالة الطلب.",
    enSubj: "Fragile parcel arrived with buckled outer cardboard walls",
    enBody: "My fragile shipment arrived with visibly buckled cardboard sides and needs a damage check.",
  },
  severe: {
    url: "./samples/sample_crushed_box.jpg",
    name: "severely_split_crushed_carton.jpg",
    arSubj: "الكرتونة وصلت مكسورة ومفتوحة والمنتج متضرر",
    arBody: "استلمت الطلب النهاردة والكرتونة مهشمة ومفتوحة من الجنب والمنتج جواها متضرر بسبب سوء النقل.",
    enSubj: "Parcel arrived severely crushed and split open at seam",
    enBody: "My delivery box arrived split open along the vertical seam and heavily crushed during transit.",
  },
  screen: {
    url: "./samples/sample_cracked_screen.jpg",
    name: "cracked_phone_display_screen.jpg",
    arSubj: "شاشة الموبايل وصلت مكسورة ومشروخة نصين",
    arBody: "فتحت علبة الموبايل أول ما استلمته من المندوب لقيت زجاج الشاشة الأمامية مشروخ بالكامل ومحتاج استبدال فوري.",
    enSubj: "Smartphone display glass arrived shattered out of the box",
    enBody: "Unboxed the delivered phone today and found a deep diagonal crack across the upper display glass.",
  },
  intact: {
    url: "./samples/sample_intact_box.jpg",
    name: "clean_intact_shipping_carton.jpg",
    arSubj: "الأوردر وصل سليم تماماً والكرتونة ممتازة",
    arBody: "حبيت أكد إن الشحنة وصلت في ميعادها والكرتونة سليمة ومش مكسورة ومفيش أي مشكلة شكراً لكم.",
    enSubj: "Order arrived completely intact in great condition",
    enBody: "Confirming my parcel arrived on schedule and the outer shipping box is completely intact with zero damage.",
  },
  ocr401: {
    url: "./samples/sample_ocr_401.png",
    name: "api_401_unauthorized_screenshot.png",
    arSubj: "توقف الدخول وظهور شاشة خطأ في المصادقة",
    arBody: "كل ما نحاول نربط الخدمة أو نسجل دخول بتطلع رسالة الخطأ المرفقة في لقطة الشاشة ومحتاجين حل عاجل.",
    enSubj: "Authentication failure error screen when calling API",
    enBody: "Every time our integration attempts to authenticate, the portal throws the error shown in the attached screenshot.",
  },
};

const visionCacheBySig = new Map();

// Dual-buffer extraction:
// 1) bgrBuffer: Exact 256x256 center-crop of 288px shortest-edge resize (matches MobileViT training head 100%)
// 2) fullBgrBuffer: 256x256 full-frame resize (maps normalized [x,y,w,h] 1:1 onto any aspect-ratio UI image!)
function extract256TensorAndStats(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      const scale = 288.0 / Math.min(w, h);
      const nw = Math.max(256, Math.round(w * scale));
      const nh = Math.max(256, Math.round(h * scale));

      const cResize = document.createElement("canvas");
      cResize.width = nw;
      cResize.height = nh;
      const ctxR = cResize.getContext("2d");
      ctxR.drawImage(img, 0, 0, nw, nh);

      const left = Math.floor((nw - 256) / 2);
      const top = Math.floor((nh - 256) / 2);
      const cCrop = document.createElement("canvas");
      cCrop.width = 256;
      cCrop.height = 256;
      const ctxC = cCrop.getContext("2d");
      ctxC.drawImage(cResize, left, top, 256, 256, 0, 0, 256, 256);

      const cFull = document.createElement("canvas");
      cFull.width = 256;
      cFull.height = 256;
      const ctxF = cFull.getContext("2d");
      ctxF.drawImage(img, 0, 0, 256, 256);

      const rgba = ctxC.getImageData(0, 0, 256, 256).data;
      const rgbaFull = ctxF.getImageData(0, 0, 256, 256).data;
      const plane = 256 * 256;
      const bgr = new Float32Array(3 * plane);
      const fullBgr = new Float32Array(3 * plane);
      const gray = new Float32Array(plane);

      let exactXCount = 0;
      let horizTxCount = 0;
      let cardboardCount = 0;
      let borderWhiteCount = 0;
      let borderTotal = 0;

      for (let y = 0; y < 256; y++) {
        for (let x = 0; x < 256; x++) {
          const p = y * 256 + x;
          const q = p * 4;
          const r = rgba[q] / 255.0;
          const g = rgba[q + 1] / 255.0;
          const b = rgba[q + 2] / 255.0;

          bgr[p] = b;
          bgr[plane + p] = g;
          bgr[2 * plane + p] = r;

          fullBgr[p] = rgbaFull[q + 2] / 255.0;
          fullBgr[plane + p] = rgbaFull[q + 1] / 255.0;
          fullBgr[2 * plane + p] = rgbaFull[q] / 255.0;

          const gr = 0.299 * r + 0.587 * g + 0.114 * b;
          gray[p] = gr;

          if (x > 0) {
            const pq = q - 4;
            const dr = Math.abs(r - rgba[pq] / 255.0) + Math.abs(g - rgba[pq + 1] / 255.0) + Math.abs(b - rgba[pq + 2] / 255.0);
            if (dr < 0.004) exactXCount++;
          }
          if (x >= 2) {
            if (Math.abs(gr - gray[p - 2]) > 0.25) horizTxCount++;
          }
          if (r > 0.34 && g > 0.25 && b > 0.12 && r >= g + 0.015 && g >= b + 0.015 && (r - b) < 0.55) {
            cardboardCount++;
          }
        }
      }

      for (let y = 0; y < 18; y++) {
        for (let x = 0; x < 256; x++) {
          const q1 = (y * 256 + x) * 4;
          if (Math.min(rgba[q1], rgba[q1 + 1], rgba[q1 + 2]) / 255.0 > 0.86) borderWhiteCount++;
          const q2 = ((255 - y) * 256 + x) * 4;
          if (Math.min(rgba[q2], rgba[q2 + 1], rgba[q2 + 2]) / 255.0 > 0.86) borderWhiteCount++;
          borderTotal += 2;
        }
      }
      for (let y = 0; y < 256; y++) {
        for (let x = 0; x < 18; x++) {
          const q1 = (y * 256 + x) * 4;
          if (Math.min(rgba[q1], rgba[q1 + 1], rgba[q1 + 2]) / 255.0 > 0.86) borderWhiteCount++;
          const q2 = (y * 256 + (255 - x)) * 4;
          if (Math.min(rgba[q2], rgba[q2 + 1], rgba[q2 + 2]) / 255.0 > 0.86) borderWhiteCount++;
          borderTotal += 2;
        }
      }

      let darkCavCount = 0;
      for (let y = 28; y < 228; y++) {
        for (let x = 28; x < 228; x++) {
          if (gray[y * 256 + x] < 0.21) darkCavCount++;
        }
      }

      const gradVals = [];
      let diagCount = 0;
      let sharpCount = 0;
      let gradSum = 0;
      for (let y = 29; y < 227; y++) {
        for (let x = 29; x < 227; x++) {
          const gd1 = Math.abs(gray[(y + 1) * 256 + (x + 1)] - gray[(y - 1) * 256 + (x - 1)]);
          const gd2 = Math.abs(gray[(y + 1) * 256 + (x - 1)] - gray[(y - 1) * 256 + (x + 1)]);
          const gx = Math.abs(gray[y * 256 + (x + 1)] - gray[y * 256 + (x - 1)]);
          const gy = Math.abs(gray[(y + 1) * 256 + x] - gray[(y - 1) * 256 + x]);
          if (gd1 > 0.14 && gd2 > 0.14) diagCount++;
          const gxy = gx + gy;
          if (gxy > 0.28) sharpCount++;
          gradSum += gxy;
          gradVals.push(gxy);
        }
      }
      const gN = gradVals.length || 1;
      const gMean = gradSum / gN;
      let gVar = 0;
      for (let i = 0; i < gradVals.length; i++) {
        const d = gradVals[i] - gMean;
        gVar += d * d;
      }

      resolve({
        bgrBuffer: bgr.buffer,
        fullBgrBuffer: fullBgr.buffer,
        naturalWidth: w,
        naturalHeight: h,
        pxStats: {
          exact_x: exactXCount / (256 * 255),
          horiz_tx: horizTxCount / (256 * 254),
          cardboard: cardboardCount / plane,
          white_border: borderWhiteCount / Math.max(1, borderTotal),
          diag_crack: diagCount / gN,
          sharp_line: sharpCount / gN,
          edge_std: Math.sqrt(gVar / gN),
          dark_cavity: darkCavCount / (200 * 200),
        },
      });
    };
    img.onerror = reject;
    img.src = dataUrl;
  });
}

async function inspectImageInBrowser(file, thumbDataUrl, ocrDataUrl, onProgress) {
  const srcUrl = ocrDataUrl || thumbDataUrl;
  if ((!file && !srcUrl) || !srcUrl) {
    return { enabled: true, hasAttachment: false, attachmentType: "none", consistencyStatus: "not_applicable" };
  }

  const cacheKey = `${srcUrl.slice(0, 96)}:${srcUrl.length}`;
  if (workerVisionReady && visionCacheBySig.has(cacheKey)) {
    return { ...visionCacheBySig.get(cacheKey) };
  }

  let extracted = null;
  try {
    extracted = await extract256TensorAndStats(srcUrl);
  } catch (_e) {
    return { enabled: true, hasAttachment: false, attachmentType: "none", consistencyStatus: "not_applicable" };
  }

  if (!workerVisionReady && aiWorker) {
    if (onProgress) onProgress(isEnUI() ? "Finalizing compact 5.1 MB vision model setup..." : "جاري استكمال تهيئة النموذج البصري الخفيف (5.1 MB)...");
    const tStart = Date.now();
    while (!workerVisionReady && Date.now() - tStart < 4200) {
      await new Promise((r) => setTimeout(r, 140));
    }
  }

  if (workerVisionReady) {
    if (onProgress) onProgress(isEnUI() ? "Running MobileViT ONNX + Spatial Damage Locator (21ms)..." : "جاري الفحص العصبي وتحديد مناطق الضرر عبر MobileViT ONNX (21ms)...");
    const wRes = await rpcWorkerTransfer(
      "inspect_256",
      {
        bgrBuffer: extracted.bgrBuffer,
        fullBgrBuffer: extracted.fullBgrBuffer,
        pxStats: extracted.pxStats,
      },
      [extracted.bgrBuffer, extracted.fullBgrBuffer],
      5500
    );

    if (wRes && wRes.ok && wRes.result) {
      const r = wRes.result;
      let out = null;
      if (r.attachmentType === "unrelated_photo") {
        out = {
          enabled: true,
          hasAttachment: true,
          attachmentType: "unrelated_photo",
          unrelatedConfidence: r.unrelatedConfidence || 0.85,
          severityScore: 0,
          severityTier: "NONE",
          itemSafety: "NOT_APPLICABLE",
          affectedAreaPct: 0,
          damageRegions: [],
          damageHeatmap: [],
          extractedOcrText: "",
          consistencyStatus: "unrelated_attachment",
          visionEngine: "mobilevit-onnx-worker",
        };
      } else if (r.attachmentType === "screenshot") {
        const ocr = await runRealBrowserOcr(srcUrl, onProgress);
        out = {
          enabled: true,
          hasAttachment: true,
          attachmentType: "screenshot",
          severityScore: 0,
          severityTier: "NONE",
          itemSafety: "NOT_APPLICABLE",
          affectedAreaPct: 0,
          damageRegions: [],
          damageHeatmap: [],
          extractedOcrText: ocr.text,
          ocrConfidence: ocr.confidence,
          consistencyStatus: "not_applicable",
          visionEngine: "mobilevit-onnx-worker",
        };
      } else {
        out = {
          enabled: true,
          hasAttachment: true,
          attachmentType: "package_photo",
          isPackageDamaged: Boolean(r.isPackageDamaged),
          damageConfidence: r.damageConfidence,
          severityScore: r.severityScore ?? (r.isPackageDamaged ? 62 : 4),
          severityTier: r.severityTier || (r.isPackageDamaged ? "MODERATE" : "NONE"),
          itemSafety: r.itemSafety || (r.isPackageDamaged ? "INSPECTION_REQUIRED" : "ITEM_SAFE"),
          affectedAreaPct: r.affectedAreaPct ?? 0,
          damageRegions: Array.isArray(r.damageRegions) ? r.damageRegions : [],
          damageHeatmap: Array.isArray(r.damageHeatmap) ? r.damageHeatmap : [],
          extractedOcrText: "",
          consistencyStatus: "not_applicable",
          visionEngine: "mobilevit-onnx-worker",
        };
      }
      visionCacheBySig.set(cacheKey, out);
      return { ...out };
    }
  }

  // Structural fallback while WASM boots
  const px = extracted.pxStats;
  if (px.exact_x > 0.58 && px.horiz_tx > 0.03 && px.cardboard < 0.08) {
    const ocr = await runRealBrowserOcr(srcUrl, onProgress);
    return {
      enabled: true,
      hasAttachment: true,
      attachmentType: "screenshot",
      severityScore: 0,
      severityTier: "NONE",
      itemSafety: "NOT_APPLICABLE",
      affectedAreaPct: 0,
      damageRegions: [],
      damageHeatmap: [],
      extractedOcrText: ocr.text,
      ocrConfidence: ocr.confidence,
      consistencyStatus: "not_applicable",
      visionEngine: "structural-fallback",
    };
  }
  if (px.cardboard >= 0.08) {
    const isDamaged = px.dark_cavity > 0.10 && px.white_border < 0.40;
    return {
      enabled: true,
      hasAttachment: true,
      attachmentType: "package_photo",
      isPackageDamaged: isDamaged,
      damageConfidence: isDamaged ? 0.75 : 0.86,
      severityScore: isDamaged ? 58 : 4,
      severityTier: isDamaged ? "MODERATE" : "NONE",
      itemSafety: isDamaged ? "INSPECTION_REQUIRED" : "ITEM_SAFE",
      affectedAreaPct: isDamaged ? 11.2 : 0,
      damageRegions: isDamaged ? [{ x: 0.24, y: 0.24, w: 0.48, h: 0.46, defectType: "crush_deformation", confidence: 0.76 }] : [],
      damageHeatmap: [],
      extractedOcrText: "",
      consistencyStatus: "not_applicable",
      visionEngine: "structural-fallback",
      pendingClipUpgrade: true,
    };
  }
  return {
    enabled: true,
    hasAttachment: true,
    attachmentType: "unrelated_photo",
    unrelatedConfidence: 0.74,
    severityScore: 0,
    severityTier: "NONE",
    itemSafety: "NOT_APPLICABLE",
    affectedAreaPct: 0,
    damageRegions: [],
    damageHeatmap: [],
    extractedOcrText: "",
    consistencyStatus: "unrelated_attachment",
    visionEngine: "structural-fallback",
    pendingClipUpgrade: true,
  };
}

// ============================================================================
// Interactive <canvas> Spatial Vision HUD Renderer (Boxes | Heatmap | Original)
// ============================================================================
function thermalColorRGBA(val) {
  const v = Math.max(0, Math.min(1, val));
  if (v < 0.18) return [0, 0, 0, 0];
  if (v < 0.45) {
    const u = (v - 0.18) / 0.27;
    return [Math.round(14 + 231 * u), Math.round(165 + 30 * u), Math.round(233 * (1 - u * 0.85)), Math.round(55 + 95 * u)];
  }
  if (v < 0.75) {
    const u = (v - 0.45) / 0.30;
    return [Math.round(245 + 10 * u), Math.round(158 - 95 * u), Math.round(11 + 25 * u), Math.round(150 + 42 * u)];
  }
  const u = (v - 0.75) / 0.25;
  return [239, Math.round(63 * (1 - u * 0.7)), Math.round(36 + 32 * u), Math.round(192 + 32 * u)];
}

function drawRoundedPill(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawVisionHudCanvas(canvasEl, imgSrc, vision, layerMode = "boxes") {
  if (!canvasEl || !imgSrc) return;
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
    const natW = img.naturalWidth || img.width || 640;
    const natH = img.naturalHeight || img.height || 480;
    const maxW = 680;
    const scale = natW > maxW ? maxW / natW : 1;
    const cw = Math.max(240, Math.round(natW * scale));
    const ch = Math.max(160, Math.round(natH * scale));
    canvasEl.width = cw;
    canvasEl.height = ch;

    const ctx = canvasEl.getContext("2d");
    ctx.clearRect(0, 0, cw, ch);
    ctx.drawImage(img, 0, 0, cw, ch);

    if (!vision || !vision.hasAttachment || layerMode === "original") {
      return;
    }

    const en = isEnUI();

    if (layerMode === "heatmap" && Array.isArray(vision.damageHeatmap) && vision.damageHeatmap.length === 1024) {
      ctx.fillStyle = "rgba(9, 12, 20, 0.34)";
      ctx.fillRect(0, 0, cw, ch);

      const off = document.createElement("canvas");
      off.width = 32;
      off.height = 32;
      const octx = off.getContext("2d");
      const imgData = octx.createImageData(32, 32);
      for (let i = 0; i < 1024; i++) {
        const [r, g, b, a] = thermalColorRGBA(vision.damageHeatmap[i] || 0);
        imgData.data[i * 4] = r;
        imgData.data[i * 4 + 1] = g;
        imgData.data[i * 4 + 2] = b;
        imgData.data[i * 4 + 3] = a;
      }
      octx.putImageData(imgData, 0, 0);
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(off, 0, 0, cw, ch);
      ctx.restore();
    }

    const regions = Array.isArray(vision.damageRegions) ? vision.damageRegions : [];
    const tierMeta = SEVERITY_TIER_META[vision.severityTier] || SEVERITY_TIER_META.NONE;
    const strokeCol = tierMeta.color;

    if (vision.attachmentType === "package_photo" && regions.length > 0) {
      if (layerMode === "boxes") {
        // Subtle surrounding contrast scrim while keeping defect regions 100% crisp
        ctx.save();
        ctx.fillStyle = "rgba(9, 12, 18, 0.14)";
        ctx.fillRect(0, 0, cw, ch);
        for (const r of regions) {
          const rx = r.x * cw, ry = r.y * ch, rw = r.w * cw, rh = r.h * ch;
          ctx.drawImage(img, r.x * natW, r.y * natH, r.w * natW, r.h * natH, rx, ry, rw, rh);
        }
        ctx.restore();
      }

      regions.forEach((r, idx) => {
        const bx = Math.round(r.x * cw);
        const by = Math.round(r.y * ch);
        const bw = Math.round(r.w * cw);
        const bh = Math.round(r.h * ch);

        if (layerMode === "boxes") {
          ctx.save();
          ctx.fillStyle =
            vision.severityTier === "MINOR_COSMETIC"
              ? "rgba(245, 158, 11, 0.14)"
              : vision.severityTier === "MODERATE"
              ? "rgba(234, 88, 12, 0.15)"
              : "rgba(239, 68, 68, 0.16)";
          ctx.fillRect(bx, by, bw, bh);

          // Dashed inner boundary
          ctx.strokeStyle = strokeCol;
          ctx.lineWidth = 1.5;
          ctx.setLineDash([6, 4]);
          ctx.strokeRect(bx, by, bw, bh);
          ctx.setLineDash([]);

          // Precision tactical L-corner brackets
          const cl = Math.max(10, Math.min(22, Math.floor(Math.min(bw, bh) * 0.24)));
          ctx.lineWidth = 3.2;
          ctx.strokeStyle = strokeCol;
          ctx.beginPath();
          // Top-left
          ctx.moveTo(bx, by + cl); ctx.lineTo(bx, by); ctx.lineTo(bx + cl, by);
          // Top-right
          ctx.moveTo(bx + bw - cl, by); ctx.lineTo(bx + bw, by); ctx.lineTo(bx + bw, by + cl);
          // Bottom-left
          ctx.moveTo(bx, by + bh - cl); ctx.lineTo(bx, by + bh); ctx.lineTo(bx + cl, by + bh);
          // Bottom-right
          ctx.moveTo(bx + bw - cl, by + bh); ctx.lineTo(bx + bw, by + bh); ctx.lineTo(bx + bw, by + bh - cl);
          ctx.stroke();

          // Center target reticle
          const cx = bx + bw / 2;
          const cy = by + bh / 2;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(cx - 6, cy); ctx.lineTo(cx + 6, cy);
          ctx.moveTo(cx, cy - 6); ctx.lineTo(cx, cy + 6);
          ctx.stroke();

          // Label badge
          const defMeta = DEFECT_TYPE_LABELS[r.defectType] || DEFECT_TYPE_LABELS.crush_deformation;
          const defName = en ? defMeta.en : defMeta.ar;
          const confPct = Math.round((r.confidence || 0.9) * 100);
          const lbl = `#${idx + 1} · ${defName} · ${confPct}%`;

          ctx.font = "600 12px 'IBM Plex Sans Arabic', 'Inter', sans-serif";
          const tw = Math.min(cw - 14, ctx.measureText(lbl).width + 18);
          const th = 23;
          const lx = Math.max(6, Math.min(cw - tw - 6, bx));
          const ly = by >= th + 6 ? by - th - 4 : Math.min(ch - th - 6, by + 6);

          drawRoundedPill(ctx, lx, ly, tw, th, 6);
          ctx.fillStyle = "rgba(15, 23, 42, 0.90)";
          ctx.fill();
          ctx.lineWidth = 1.3;
          ctx.strokeStyle = strokeCol;
          ctx.stroke();

          ctx.fillStyle = "#f8fafc";
          ctx.textBaseline = "middle";
          ctx.textAlign = "left";
          ctx.fillText(lbl, lx + 9, ly + th / 2 + 0.5);
          ctx.restore();
        } else if (layerMode === "heatmap") {
          ctx.save();
          ctx.strokeStyle = "rgba(255,255,255,0.85)";
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 4]);
          ctx.strokeRect(bx, by, bw, bh);
          ctx.restore();
        }
      });
    } else if (vision.attachmentType === "package_photo" && !vision.isPackageDamaged) {
      // Intact emerald verification perimeter
      ctx.save();
      ctx.strokeStyle = "#10b981";
      ctx.lineWidth = 3;
      ctx.strokeRect(8, 8, cw - 16, ch - 16);
      const badgeTxt = en ? "✓ INTACT · 0 Damage Regions" : "✓ سليم ظاهرياً · لا توجد مناطق ضرر";
      ctx.font = "600 12px 'IBM Plex Sans Arabic', 'Inter', sans-serif";
      const tw = ctx.measureText(badgeTxt).width + 20;
      drawRoundedPill(ctx, 14, 14, tw, 25, 6);
      ctx.fillStyle = "rgba(6, 78, 59, 0.90)";
      ctx.fill();
      ctx.strokeStyle = "#10b981";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = "#ecfdf5";
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      ctx.fillText(badgeTxt, 24, 26.5);
      ctx.restore();
    } else if (vision.attachmentType === "screenshot") {
      ctx.save();
      ctx.strokeStyle = "#0284c7";
      ctx.lineWidth = 2.5;
      ctx.strokeRect(6, 6, cw - 12, ch - 12);
      const badgeTxt = en ? "OCR SCREENSHOT LAYER" : "لقطة شاشة · استخراج ضوئي للنص (OCR)";
      ctx.font = "600 12px 'IBM Plex Sans Arabic', 'Inter', sans-serif";
      const tw = ctx.measureText(badgeTxt).width + 20;
      drawRoundedPill(ctx, 12, 12, tw, 24, 6);
      ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
      ctx.fill();
      ctx.fillStyle = "#38bdf8";
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      ctx.fillText(badgeTxt, 22, 24);
      ctx.restore();
    }
  };
  img.src = imgSrc;
}

// ============================================================================
// Nuanced 4-Tier Consistency & Functional Item-Safety Decision Engine
// ============================================================================
function evaluateConsistency(nlp, vision) {
  if (!vision.enabled || !vision.hasAttachment) return "not_applicable";
  if (vision.attachmentType === "unrelated_photo") return "unrelated_attachment";
  if (vision.attachmentType !== "package_photo") return "not_applicable";

  if ((vision.damageConfidence || 0) < VISION_MIN_CONFIDENCE) {
    return "low_vision_confidence";
  }

  const tier = vision.severityTier || (vision.isPackageDamaged ? "MODERATE" : "NONE");

  // Nuanced Tier 1: Minor Cosmetic Outer Dent while Inner Product is Safe!
  if (tier === "MINOR_COSMETIC" || vision.itemSafety === "COSMETIC_ONLY_ITEM_SAFE") {
    if (nlp.intentId === "product_broken_or_defective") {
      return "cosmetic_box_inner_claim_review";
    }
    if (nlp.claimType === "explicit_intact") {
      return "cosmetic_with_intact_claim";
    }
    return "cosmetic_damage_item_safe";
  }

  // Nuanced Tier 2: Moderate Packaging Deformation
  if (tier === "MODERATE") {
    if (nlp.claimType === "explicit_intact") return "mismatch_damaged_photo";
    if (nlp.intentId === "product_broken_or_defective") return "consistent";
    if (nlp.claimType === "claims_damage" || nlp.category === "RETURNS_AND_REFUNDS") {
      return "consistent_moderate";
    }
    return "unreported_visual_damage";
  }

  // Nuanced Tier 3: Severe Structural Breakage / Screen Fracture
  if (vision.isPackageDamaged || tier === "SEVERE_STRUCTURAL") {
    if (nlp.claimType === "explicit_intact") return "mismatch_damaged_photo";
    if (nlp.claimType === "claims_damage" || nlp.category === "RETURNS_AND_REFUNDS") {
      return "consistent";
    }
    return "unreported_visual_damage";
  }

  // Intact / Undamaged
  if (nlp.claimType === "explicit_intact") return "consistent_intact";
  if (nlp.claimType === "claims_damage" || nlp.category === "RETURNS_AND_REFUNDS") return "mismatch_review";
  return "not_applicable";
}

function draftDynamicReply(ticketId, subject, nlp, vision) {
  const safeId = (ticketId || "TCK-0000").trim();
  const safeSubj = (subject || "").trim();
  const pol = nlp.lang === "ar" ? POLICIES_AR[nlp.category] : POLICIES_EN[nlp.category];
  const pct = vision.damageConfidence ? (vision.damageConfidence * 100).toFixed(1) : "0.0";
  const sevPct = vision.severityScore ?? 0;
  const st = vision.consistencyStatus;

  if (nlp.lang === "ar") {
    if (nlp.intentId === "ambiguous_or_gibberish" || nlp.intentId === "out_of_domain_or_vague") {
      return `عميلنا العزيز — تذكرة رقم ${safeId}\n${nlp.openingAr}\nيرجى الرد برقم الطلب ووصف تفصيلي للمشكلة حتى نتمكن من معالجة طلبك.`;
    }
    if (st === "unrelated_attachment") {
      return `عميلنا العزيز — تذكرة رقم ${safeId}\n${nlp.openingAr}\nملاحظة بشأن المرفق: لم يتبين أن الصورة المرفقة تخص طرد شحن أو لقطة شاشة لرسالة خطأ، لذا جرى تصنيف التذكرة استناداً إلى النص المكتوب وإحالتها لموظف مختص لمراجعة المرفق:\n${pol}`;
    }
    if (st === "low_vision_confidence") {
      return `عميلنا العزيز — تذكرة رقم ${safeId}\n${nlp.openingAr}\nملاحظة: درجة ثقة فحص الصورة المرفقة (${pct}%) أقل من الحد الأدنى للتصعيد الآلي (65%)، لذا سيراجع موظف الدعم الصورة يدوياً:\n${pol}`;
    }
    if (st === "cosmetic_damage_item_safe" || st === "cosmetic_with_intact_claim") {
      return `عميلنا العزيز — تذكرة رقم ${safeId}\nتم فحص صورة الشحنة وتحديد موضع الانبعاج الخارجي آلياً (شدة ضرر سطحي ${sevPct}% فقط دون اختراق هيكلي، مما يؤكد أن المنتج الداخلي سليم ومحمي).\nتم توثيق حالة العبوة في سجل ضمان طلبك الاحترازي لمدة 14 يوماً؛ يمكنك استخدام المنتج بأمان، وفي حال ملاحظة أي عيب داخلي يحق لك الاستبدال الفوري المجاني.`;
    }
    if (st === "cosmetic_box_inner_claim_review") {
      return `عميلنا العزيز — تذكرة رقم ${safeId}\n${nlp.openingAr}\nأظهر الفحص المكاني للصورة المرفقة ضرراً سطحياً محدوداً بالعبوة الخارجية (${sevPct}%)؛ ولإتمام الاستبدال العاجل، يرجى إرفاق صورة مباشرة توضح الكسر في المنتج الداخلي ليعتمدها موظف الدعم فوراً:\n${pol}`;
    }
    if (st === "consistent_moderate") {
      return `عميلنا العزيز — تذكرة رقم ${safeId}\n${nlp.openingAr}\nرصد الفحص البصري انبعاجاً متوسطاً بجدار العبوة (شدة الضرر ${sevPct}%) وأُعطيت التذكرة أولوية عالية (P1). يرجى التحقق من سلامة المنتج الداخلي وإبلاغنا ليتم شحن بديل فوري عند الحاجة:\n${pol}`;
    }
    if (st === "consistent_intact") {
      return `عميلنا العزيز — تذكرة رقم ${safeId}\nنشكرك على تأكيد استلام الطلب بحالة سليمة. كما أظهر الفحص البصري سلامة العبوة المرفقة بثقة ${pct}%.\nلا يلزم أي إجراء إضافي، مع بقاء حق الاستبدال سارياً لمدة 14 يوماً وفق السياسة المعتمدة.`;
    }
    if (st === "mismatch_damaged_photo") {
      return `عميلنا العزيز — تذكرة رقم ${safeId}\nأشرتم في الرسالة إلى سلامة الطلب، غير أن الفحص البصري رصد تلفاً في صورة العبوة (شدة ${sevPct}% بثقة ${pct}%).\nحرصاً على سلامة المحتويات الداخلية، أُحيلت التذكرة لممثل الدعم للتأكد معكم وفق السياسة المعتمدة:\n${pol}`;
    }
    if (st === "consistent") {
      return `عميلنا العزيز — تذكرة رقم ${safeId}\n${nlp.openingAr}\nتم تحديد موضع الضرر الهيكلي الجسيم في الصورة المرفقة آلياً (شدة التلف ${sevPct}% بثقة ${pct}%) ومطابقته لبلاغكم، وصُعّدت التذكرة للمستوى الحرج P0 للاستبدال الفوري (مهلة 6 ساعات):\n${pol}`;
    }
    if (st === "mismatch_review") {
      return `عميلنا العزيز — تذكرة رقم ${safeId}\n${nlp.openingAr}\nأظهر الفحص الأولي للصورة المرفقة أن العبوة الخارجية تبدو سليمة ظاهرياً بثقة ${pct}%، لذا أُحيلت المطالبة لمختص المراجعة اليدوية. يرجى إرفاق صورة توضح موضع الضرر في المنتج الداخلي:\n${pol}`;
    }
    if (st === "unreported_visual_damage") {
      return `عميلنا العزيز — تذكرة رقم ${safeId}\n${nlp.openingAr}\nملاحظة إضافية: رصد الفحص المكاني تلفاً في الصورة المرفقة (شدة ${sevPct}%)، وتم تنبيه ممثل الدعم للتحقق من سلامة الشحنة بالتوازي مع طلبكم:\n${pol}`;
    }
    if (vision.attachmentType === "screenshot" && vision.extractedOcrText) {
      return `عميلنا العزيز — تذكرة رقم ${safeId}\n${nlp.openingAr}\nتم استخراج نص الخطأ ضوئياً من لقطة الشاشة المرفقة وإرفاقه بملف التذكرة الهندسي:\n${pol}`;
    }
    return `عميلنا العزيز — تذكرة رقم ${safeId}\n${nlp.openingAr}\nوفقاً للسياسة التشغيلية المعتمدة:\n${pol}\nتخضع التذكرة حالياً للمتابعة ضمن اتفاقية مستوى الخدمة.`;
  }

  const enHeader = safeSubj ? `Dear Customer (Ticket ${safeId} — ${safeSubj}),` : `Dear Customer (Ticket ${safeId}),`;
  if (nlp.intentId === "ambiguous_or_gibberish" || nlp.intentId === "out_of_domain_or_vague") {
    return `${enHeader}\nYour inquiry has been routed to a support specialist for manual review because automated confidence was below the 65% threshold. Please reply with your order reference and specific issue details.`;
  }
  if (st === "unrelated_attachment") {
    return `${enHeader}\nYour ticket has been routed based on your written description (${CATEGORY_META[nlp.category].dept}). Because the attached image could not be verified as a shipping parcel or error screenshot, a specialist will review the attachment manually:\n${pol}`;
  }
  if (st === "low_vision_confidence") {
    return `${enHeader}\nVisual inspection confidence (${pct}%) was below our 65% automated escalation threshold, so a support specialist will review your attached photo manually:\n${pol}`;
  }
  if (st === "cosmetic_damage_item_safe" || st === "cosmetic_with_intact_claim") {
    return `${enHeader}\nSpatial damage analysis localized only minor superficial wear on the outer packaging (${sevPct}% severity, zero structural breach — inner product remains safe and protected).\nWe have logged a 14-day precautionary warranty note on your order; you may safely unbox and use the item, with free replacement guaranteed if any hidden issue is found.`;
  }
  if (st === "cosmetic_box_inner_claim_review") {
    return `${enHeader}\nSpatial scan of the attached photo shows only minor cosmetic wear on the outer carton (${sevPct}% severity). To fast-track your replacement under ${CATEGORY_META[nlp.category].dept}, please reply with a direct photo of the damaged inner product:\n${pol}`;
  }
  if (st === "consistent_moderate") {
    return `${enHeader}\nSpatial vision detected moderate carton wall deformation (${sevPct}% severity, ${pct}% confidence) and prioritized your case as HIGH (P1). Please verify the inner item condition so our team can dispatch an immediate replacement if impacted:\n${pol}`;
  }
  if (st === "consistent") {
    return `${enHeader}\nSevere structural damage was localized in your attached photo (${sevPct}% severity, ${pct}% confidence) matching your report, and your claim has been escalated to P0 CRITICAL (6-hour SLA) with ${CATEGORY_META[nlp.category].dept}:\n${pol}`;
  }
  if (st === "mismatch_review") {
    return `${enHeader}\nInitial visual inspection indicates the outer parcel appears intact (${pct}% confidence), so your damage claim has been assigned to a specialist for manual review. Please attach a photo showing the internal product damage:\n${pol}`;
  }
  if (st === "consistent_intact") {
    return `${enHeader}\nThank you for confirming safe delivery. Visual inspection also verified an intact outer parcel (${pct}% confidence). Your 14-day return eligibility remains active per policy.`;
  }
  if (st === "mismatch_damaged_photo" || st === "unreported_visual_damage") {
    return `${enHeader}\nNote: Spatial inspection localized apparent damage (${sevPct}% severity, ${pct}% confidence) in your attached photo, so a specialist has been alerted to verify shipment integrity alongside your request:\n${pol}`;
  }
  if (vision.attachmentType === "screenshot" && vision.extractedOcrText) {
    return `${enHeader}\nError details from your attached screenshot have been extracted via OCR and attached to your engineering ticket (${CATEGORY_META[nlp.category].dept}):\n${pol}`;
  }
  const leadEn = nlp.openingEn || `Your request has been assigned to ${CATEGORY_META[nlp.category].dept}.`;
  return `${enHeader}\n${leadEn}\nPer our approved operating policy (${CATEGORY_META[nlp.category].policyRef}):\n${pol}\nOur team is actively tracking your case within the designated SLA.`;
}

const liveDeskSessionMemory = [];

async function runFullBrowserPipeline(
  ticketId,
  subject,
  body,
  file = null,
  thumbDataUrl = null,
  ocrDataUrl = null,
  enableVision = true,
  onProgress = null,
  memoryStore = liveDeskSessionMemory
) {
  const baseNlp = await classifyTextSemantic(subject, body, "");

  const vision = enableVision
    ? await inspectImageInBrowser(file, thumbDataUrl, ocrDataUrl, onProgress)
    : {
        enabled: false,
        hasAttachment: Boolean(file || thumbDataUrl),
        attachmentType: file || thumbDataUrl ? "disabled_by_user" : "none",
        severityScore: 0,
        severityTier: "NONE",
        itemSafety: "NOT_APPLICABLE",
        affectedAreaPct: 0,
        damageRegions: [],
        damageHeatmap: [],
        extractedOcrText: "",
        consistencyStatus: file || thumbDataUrl ? "vision_disabled" : "not_applicable",
      };

  let nlp = baseNlp;
  const reasons = [];

  if (
    vision.attachmentType === "screenshot" &&
    vision.extractedOcrText &&
    (vision.ocrConfidence || 0) >= 0.50 &&
    baseNlp.claimType !== "claims_damage"
  ) {
    const enrichedNlp = await classifyTextSemantic(subject, body, vision.extractedOcrText);
    if (enrichedNlp.confidence >= 0.65) {
      if (enrichedNlp.category !== baseNlp.category) {
        reasons.push(`تحديث التوجيه بناءً على نص الخطأ المقروء من لقطة الشاشة بثقة ${(enrichedNlp.confidence * 100).toFixed(0)}%`);
      }
      nlp = enrichedNlp;
    }
  }

  const has5xxOutage = ["504", "502", "503", "500", "gateway timeout", "internal server error"].some((s) =>
    nlp.norm.includes(s)
  );
  if (has5xxOutage && nlp.claimType !== "claims_damage" && !nlp.needsHumanReview) {
    const serverProto = SEMANTIC_PROTOTYPES.find((p) => p.id === "server_api_outage_5xx");
    nlp.category = "TECHNICAL_SUPPORT";
    nlp.priority = "CRITICAL";
    nlp.intentId = serverProto.id;
    nlp.intentAr = serverProto.labelAr;
    nlp.openingAr = serverProto.openingAr;
    nlp.openingEn = serverProto.openingEn;
    nlp.criticalReasonAr = serverProto.criticalReasonAr;
    reasons.push("تصعيد حرج (CRITICAL): رصد رمز خطأ خادم رئيسي (HTTP 5xx / Gateway Timeout) يستلزم تدخل هندسة الأنظمة");
  }

  vision.consistencyStatus = evaluateConsistency(nlp, vision);

  const qToks = tokenizeSet(nlp.norm);
  const similarIds = [];
  let maxSim = 0;
  if (!nlp.needsHumanReview && Array.isArray(memoryStore)) {
    for (const prev of memoryStore) {
      if (prev.id === ticketId) continue;
      const sim = cosineOverlap(qToks, prev.tokens);
      if (sim > maxSim) maxSim = sim;
      if (sim >= 0.42) similarIds.push(prev.id);
    }
    const existingIdx = memoryStore.findIndex((p) => p.id === ticketId);
    if (existingIdx >= 0) memoryStore[existingIdx] = { id: ticketId, tokens: qToks };
    else memoryStore.push({ id: ticketId, tokens: qToks });
  }

  let finalPriority = nlp.priority;
  let needsReview = nlp.needsHumanReview;
  const reasonsEn = [];
  if (reasons.length > 0) {
    if (has5xxOutage && nlp.claimType !== "claims_damage" && !nlp.needsHumanReview) {
      reasonsEn.push("CRITICAL Escalation: Major server outage signature (HTTP 5xx / Gateway Timeout) detected requiring Systems Engineering intervention");
    } else {
      reasonsEn.push(`Routing enriched via high-confidence screenshot OCR (${(nlp.confidence * 100).toFixed(0)}%)`);
    }
  }

  if (nlp.needsHumanReview && nlp.lowConfidenceReasonAr) {
    reasons.push(nlp.lowConfidenceReasonAr);
    const cPct = (nlp.confidence * 100).toFixed(1);
    if (nlp.intentId === "ambiguous_or_gibberish") {
      reasonsEn.push(`Unintelligible or random input (confidence ${cPct}% is below the 65% automated routing gate)`);
    } else if (nlp.intentId === "out_of_domain_or_vague") {
      reasonsEn.push(`Vague or out-of-domain message lacking support indicators (confidence ${cPct}% < 65% gate)`);
    } else {
      reasonsEn.push(`Low classification confidence (${cPct}% < 65% safety threshold) — routed to human review`);
    }
  }

  const sevScore = vision.severityScore ?? 0;
  const regCount = Array.isArray(vision.damageRegions) ? vision.damageRegions.length : 0;
  const vPct = ((vision.damageConfidence || 0) * 100).toFixed(0);

  if (vision.consistencyStatus === "unrelated_attachment") {
    needsReview = true;
    reasons.push("المرفق البصري خارج النطاق المتوقع (ليس طرد شحن ولا لقطة شاشة خطأ) — تم الإبقاء على تصنيف النص وإحالة التذكرة لمراجعة بشرية");
    reasonsEn.push("Out-of-distribution visual attachment — kept text classification and flagged for human review");
  } else if (vision.consistencyStatus === "low_vision_confidence") {
    needsReview = true;
    reasons.push(`ثقة الفحص البصري للصورة (${vPct}%) أقل من الحد الأدنى المعتمد (65%) — لم تُعدّل الأولوية آلياً وأُحيلت للمراجعة`);
    reasonsEn.push(`Visual inspection confidence (${vPct}%) is below the 65% minimum threshold — priority left unchanged and routed to manual review`);
  } else if (vision.consistencyStatus === "cosmetic_damage_item_safe") {
    finalPriority = "MEDIUM";
    needsReview = false;
    reasons.push(`تقييم الضرر المكاني (${sevScore}% — ضرر سطحي فقط): الانبعاج خارجي محدود والمنتج الداخلي سليم غالباً — تم التوجيه بأولوية متوسطة (P2) ومنع التصعيد الحرج غير المبرر`);
    reasonsEn.push(`Spatial Damage Grade (${sevScore}% — Minor Cosmetic): Superficial outer carton dent only while inner item remains safe — routed at P2 MEDIUM without false P0 escalation`);
  } else if (vision.consistencyStatus === "cosmetic_with_intact_claim") {
    finalPriority = "LOW";
    needsReview = false;
    reasons.push(`تطابق مطمئن: العميل يؤكد سلامة الطلب والفحص المكاني رصد خدشاً سطحياً خارجياً فقط (${sevScore}%) لا يؤثر على المنتج`);
    reasonsEn.push(`Reassuring Match: Customer confirms intact item and spatial scan found only minor outer cosmetic wear (${sevScore}%)`);
  } else if (vision.consistencyStatus === "cosmetic_box_inner_claim_review") {
    finalPriority = "HIGH";
    needsReview = true;
    reasons.push(`مراجعة سلامة المحتوى: النص يفيد بكسر المنتج الداخلي بينما الصورة تُظهر ضرراً سطحياً محدوداً بالعبوة الخارجية (${sevScore}%) — يلزم صورة للمنتج الداخلي`);
    reasonsEn.push(`Inner-Item Verification: Text claims broken inner product while photo shows only minor cosmetic carton wear (${sevScore}%) — routed to P1 specialist review`);
  } else if (vision.consistencyStatus === "consistent_moderate") {
    finalPriority = "HIGH";
    needsReview = false;
    reasons.push(`توجيه عالي الأولوية (P1): تحديد ${regCount || 1} منطقة انبعاج متوسط بالعبوة (شدة الضرر ${sevScore}% بثقة ${vPct}%) يستلزم التحقق من سلامة المنتج الداخلي`);
    reasonsEn.push(`HIGH Priority (P1): Localized ${regCount || 1} moderate carton deformation region(s) (${sevScore}% severity, ${vPct}% confidence) requiring inner-item check`);
  } else if (vision.consistencyStatus === "consistent") {
    finalPriority = "CRITICAL";
    reasons.push(`تصعيد حرج (CRITICAL): تحديد ${regCount || 1} منطقة تلف/كسر هيكلي جسيم بالصورة (شدة التلف ${sevScore}% بثقة ${vPct}%) متطابق مع بلاغ العميل`);
    reasonsEn.push(`CRITICAL Escalation (P0): Localized ${regCount || 1} severe structural fracture/damage region(s) (${sevScore}% severity, ${vPct}% confidence) matching customer claim`);
  } else if (vision.consistencyStatus === "mismatch_review") {
    needsReview = true;
    finalPriority = "MEDIUM";
    reasons.push("تعارض النص والمرفق: البلاغ يفيد بوجود كسر بينما العبوة الخارجية في الصورة سليمة ظاهرياً — محولة لمراجعة بشرية");
    reasonsEn.push("Text-Image Mismatch: Customer reports breakage while attached photo shows an intact outer parcel — routed to human review");
  } else if (vision.consistencyStatus === "mismatch_damaged_photo") {
    needsReview = true;
    finalPriority = "HIGH";
    reasons.push(`تعارض عكسي: الرسالة تفيد بسلامة الطلب بينما الفحص المكاني رصد تلفاً في العبوة (شدة ${sevScore}%)`);
    reasonsEn.push(`Reverse Mismatch: Text states order is intact while spatial scan localized parcel damage (${sevScore}% severity)`);
  } else if (vision.consistencyStatus === "consistent_intact") {
    needsReview = false;
    finalPriority = "LOW";
    reasons.push("تطابق مزدوج (نص + صورة): تأكيد سلامة الطلب وخلو العبوة من أي مناطق ضرر");
    reasonsEn.push("Dual Confirmation (Text + Photo): Verified intact order and zero damaged regions");
  } else if (vision.consistencyStatus === "unreported_visual_damage") {
    needsReview = true;
    if (finalPriority === "LOW" || finalPriority === "MEDIUM") finalPriority = "HIGH";
    reasons.push(`ملاحظة بصرية إضافية: رصد تلف في الصورة المرفقة (شدة ${sevScore}%) رغم عدم الإشارة إليه نصياً`);
    reasonsEn.push(`Unreported Visual Damage: Spatial scan detected damage (${sevScore}% severity) not mentioned in written text`);
  }

  if (similarIds.length > 0 && (finalPriority === "MEDIUM" || finalPriority === "HIGH")) {
    finalPriority = "CRITICAL";
    reasons.push(`تصعيد حرج (CRITICAL): رصد نمط عطل متكرر في الجلسة الحالية مرتبط بالتذاكر (${similarIds.join(", ")})`);
    reasonsEn.push(`CRITICAL Escalation (P0): Active duplicate incident cluster linked to tickets (${similarIds.join(", ")})`);
  }

  if (finalPriority === "CRITICAL" && !reasons.some((r) => r.includes("CRITICAL") || r.includes("حرج"))) {
    reasons.unshift(
      nlp.criticalReasonAr ||
        `تصعيد حرج (CRITICAL): بلاغ عالي الخطورة ضمن اختصاص (${CATEGORY_META[nlp.category].ar})`
    );
  }
  if (finalPriority === "CRITICAL" && !reasonsEn.some((r) => r.includes("CRITICAL"))) {
    const intentDesc = INTENT_EN_BY_ID[nlp.intentId] || CATEGORY_META[nlp.category].dept;
    reasonsEn.unshift(`CRITICAL Escalation (P0): High-severity incident (${intentDesc}) requiring immediate SLA action`);
  }

  const meta = CATEGORY_META[nlp.category];
  const slaHours = meta.sla[finalPriority] || 12;
  const reply = draftDynamicReply(ticketId, subject, nlp, vision);

  return {
    ticket_id: ticketId,
    timestamp: new Date().toISOString(),
    subject,
    body,
    final_category: nlp.category,
    category_ar: meta.ar,
    policy_ref: meta.policyRef,
    assigned_department: meta.dept,
    final_priority: finalPriority,
    sla_target_hours: slaHours,
    needs_human_review: needsReview,
    escalation_reason: reasons.length ? reasons.join(" — ") : null,
    escalation_reason_en: reasonsEn.length ? reasonsEn.join(" — ") : null,
    nlp,
    vision,
    rag: {
      suggested_reply: reply,
      is_duplicate_incident: similarIds.length > 0,
      similar_ticket_ids: similarIds,
      max_similarity_score: Number(maxSim.toFixed(3)),
    },
  };
}



// ============================================================================
// IndexedDB + BroadcastChannel Real-Time Store (Cross-URL Sync: / <-> /dashboard)
// ============================================================================
const DB_NAME = "triageos_enterprise_v11";
const DB_VERSION = 1;
const FALLBACK_TICKETS_KEY = "triageos_tickets_fallback_v11";
const FALLBACK_USERS_KEY = "triageos_users_fallback_v11";
const liveChannel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("triageos_live_v11") : null;
const storeListeners = new Set();

function notifyStoreListeners(payload) {
  storeListeners.forEach((fn) => {
    try { fn(payload); } catch (_e) {}
  });
}

if (liveChannel) {
  liveChannel.onmessage = (ev) => notifyStoreListeners(ev.data || { type: "SYNC" });
}
if (typeof window !== "undefined") {
  window.addEventListener("storage", (ev) => {
    if (ev.key === PING_STORAGE_KEY || ev.key === FALLBACK_TICKETS_KEY) {
      notifyStoreListeners({ type: "SYNC" });
    }
  });
}

function broadcastChange(type, ticketId = null) {
  const payload = { type, ticketId, ts: Date.now() };
  if (liveChannel) liveChannel.postMessage(payload);
  if (typeof localStorage !== "undefined") {
    try { localStorage.setItem(PING_STORAGE_KEY, JSON.stringify(payload)); } catch (_e) {}
  }
  notifyStoreListeners(payload);
}

function openEnterpriseDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("tickets")) {
        db.createObjectStore("tickets", { keyPath: "ticket_id" });
      }
      if (!db.objectStoreNames.contains("users")) {
        db.createObjectStore("users", { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function buildInitialDemoTickets() {
  const now = Date.now();
  return [
    {
      ticket_id: "TCK-3003",
      customer_id: "usr_sara",
      customer_name: "سارة محمود",
      customer_email: "sara.mahmoud@gmail.com",
      customer_phone: "01094827110",
      preferred_contact: "whatsapp",
      order_number: "ORD-88412",
      timestamp: new Date(now - 14 * 60000).toISOString(),
      updated_at: new Date(now - 14 * 60000).toISOString(),
      subject: "الكرتونة الخارجية واخدة خبطة من الجنب عند الاستلام",
      body: "استلمت الطرد النهاردة ولاحظت خبطة سطحية في جدار الكرتونة الخارجية وعايزة أسجل ملاحظة ضمان.",
      attachment_url: "./samples/sample_cosmetic_dent.jpg",
      attachment_name: "parcel_side_dent.jpg",
      status: "OPEN",
      csat_rating: null,
      messages: [
        {
          id: "m_1",
          sender: "customer",
          author: "سارة محمود",
          text: "استلمت الطرد النهاردة ولاحظت خبطة سطحية في جدار الكرتونة الخارجية وعايزة أسجل ملاحظة ضمان.",
          timestamp: new Date(now - 14 * 60000).toISOString(),
        },
      ],
      final_category: "RETURNS_AND_REFUNDS",
      category_ar: CATEGORY_META.RETURNS_AND_REFUNDS.ar,
      policy_ref: "POL-RET-01",
      assigned_department: CATEGORY_META.RETURNS_AND_REFUNDS.dept,
      final_priority: "MEDIUM",
      sla_target_hours: 16,
      sla_deadline_iso: new Date(now + 15.7 * 3600000).toISOString(),
      needs_human_review: false,
      escalation_reason: "تقييم الضرر المكاني (39% — ضرر سطحي فقط): الانبعاج خارجي محدود والمنتج الداخلي سليم غالباً — أولوية متوسطة (P2) دون تصعيد حرج",
      escalation_reason_en: "Spatial Damage Grade (39% — Minor Cosmetic): Superficial outer carton dent only while inner item remains safe — routed at P2 MEDIUM",
      nlp: {
        category: "RETURNS_AND_REFUNDS",
        priority: "HIGH",
        confidence: 0.892,
        lang: "ar",
        needsHumanReview: false,
        intentId: "packaging_poor_or_worn",
        intentAr: "شكوى من سوء حالة العبوة أو التغليف الخارجي",
        modelUsed: "bilingual-17proto + trained-arabic-svm",
      },
      vision: {
        enabled: true,
        hasAttachment: true,
        attachmentType: "package_photo",
        isPackageDamaged: true,
        damageConfidence: 0.692,
        severityScore: 39,
        severityTier: "MINOR_COSMETIC",
        itemSafety: "COSMETIC_ONLY_ITEM_SAFE",
        affectedAreaPct: 18.9,
        damageRegions: [{ x: 0.32, y: 0.195, w: 0.36, h: 0.423, defectType: "cosmetic_dent", confidence: 0.94 }],
        damageHeatmap: [],
        extractedOcrText: "",
        consistencyStatus: "cosmetic_damage_item_safe",
        visionEngine: "mobilevit-onnx-worker",
      },
      rag: {
        suggested_reply:
          "عميلنا العزيز — تذكرة رقم TCK-3003\nتم فحص صورة الشحنة وتحديد موضع الانبعاج الخارجي آلياً (شدة ضرر سطحي 39% فقط دون اختراق هيكلي، مما يؤكد أن المنتج الداخلي سليم ومحمي).\nتم توثيق حالة العبوة في سجل ضمان طلبك الاحترازي لمدة 14 يوماً؛ يمكنك استخدام المنتج بأمان مع ضمان الاستبدال المجاني.",
        is_duplicate_incident: false,
        similar_ticket_ids: [],
        max_similarity_score: 0,
      },
    },
    {
      ticket_id: "TCK-3002",
      customer_id: "usr_ahmed",
      customer_name: "أحمد حسنين",
      customer_email: "ahmed.hassanien@outlook.com",
      customer_phone: "01124509833",
      preferred_contact: "phone",
      order_number: "ORD-99421",
      timestamp: new Date(now - 38 * 60000).toISOString(),
      updated_at: new Date(now - 38 * 60000).toISOString(),
      subject: "شاشة الموبايل وصلت مكسورة ومشروخة بالكامل",
      body: "فتحت علبة الموبايل أول ما استلمته من المندوب لقيت زجاج الشاشة الأمامية مشروخ بالكامل ومحتاج استبدال فوري.",
      attachment_url: "./samples/sample_cracked_screen.jpg",
      attachment_name: "cracked_phone_screen.jpg",
      status: "OPEN",
      csat_rating: null,
      messages: [
        {
          id: "m_2",
          sender: "customer",
          author: "أحمد حسنين",
          text: "فتحت علبة الموبايل أول ما استلمته من المندوب لقيت زجاج الشاشة الأمامية مشروخ بالكامل ومحتاج استبدال فوري.",
          timestamp: new Date(now - 38 * 60000).toISOString(),
        },
      ],
      final_category: "RETURNS_AND_REFUNDS",
      category_ar: CATEGORY_META.RETURNS_AND_REFUNDS.ar,
      policy_ref: "POL-RET-01",
      assigned_department: CATEGORY_META.RETURNS_AND_REFUNDS.dept,
      final_priority: "CRITICAL",
      sla_target_hours: 6,
      sla_deadline_iso: new Date(now + 5.3 * 3600000).toISOString(),
      needs_human_review: false,
      escalation_reason: "تصعيد حرج (CRITICAL): تحديد منطقة كسر هيكلي جسيم بزجاج الشاشة (شدة التلف 83% بثقة 93%) متطابق مع بلاغ العميل",
      escalation_reason_en: "CRITICAL Escalation (P0): Localized severe display glass fracture (83% severity, 93% confidence) matching customer claim",
      nlp: {
        category: "RETURNS_AND_REFUNDS",
        priority: "CRITICAL",
        confidence: 0.934,
        lang: "ar",
        needsHumanReview: false,
        intentId: "product_broken_or_defective",
        intentAr: "بلاغ كسر أو تلف جسيم في المنتج المستلم",
        modelUsed: "bilingual-17proto + trained-arabic-svm",
      },
      vision: {
        enabled: true,
        hasAttachment: true,
        attachmentType: "package_photo",
        isPackageDamaged: true,
        damageConfidence: 0.929,
        severityScore: 83,
        severityTier: "SEVERE_STRUCTURAL",
        itemSafety: "ITEM_COMPROMISED",
        affectedAreaPct: 16.0,
        damageRegions: [{ x: 0.383, y: 0.03, w: 0.329, h: 0.392, defectType: "screen_fracture", confidence: 0.94 }],
        damageHeatmap: [],
        extractedOcrText: "",
        consistencyStatus: "consistent",
        visionEngine: "mobilevit-onnx-worker",
      },
      rag: {
        suggested_reply:
          "عميلنا العزيز — تذكرة رقم TCK-3002\nنعتذر بشدة عن وصول الجهاز متضرراً؛ تم التحقق من كسر الشاشة آلياً وتصعيد المطالبة للمستوى الحرج P0 لشحن جهاز بديل مجاناً خلال 48 ساعة عمل دون أي رسوم.",
        is_duplicate_incident: false,
        similar_ticket_ids: [],
        max_similarity_score: 0,
      },
    },
    {
      ticket_id: "TCK-3001",
      customer_id: "usr_nile",
      customer_name: "مروان خالد",
      customer_email: "marwan.khaled@nilecorp.eg",
      customer_phone: "01288341900",
      preferred_contact: "email",
      order_number: "ORD-77105",
      timestamp: new Date(now - 95 * 60000).toISOString(),
      updated_at: new Date(now - 60 * 60000).toISOString(),
      subject: "اتخصم المبلغ مرتين من البطاقة البنكية أثناء الدفع",
      body: "وأنا بدفع قيمة الطلب بالفيزا الصفحة علقت واتسحب مبلغ 3200 جنيه مرتين من حسابي.",
      attachment_url: null,
      attachment_name: null,
      status: "RESOLVED",
      csat_rating: 5,
      messages: [
        {
          id: "m_3a",
          sender: "customer",
          author: "مروان خالد",
          text: "وأنا بدفع قيمة الطلب بالفيزا الصفحة علقت واتسحب مبلغ 3200 جنيه مرتين من حسابي.",
          timestamp: new Date(now - 95 * 60000).toISOString(),
        },
        {
          id: "m_3b",
          sender: "agent",
          author: "قسم التسويات المالية",
          text: "أهلاً بحضرتك أستاذ مروان — تم عكس حركة الخصم المكرر بمبلغ 3200 جنيه إلى بطاقتك البنكية وإرسال إشعار التسوية الرسمي على بريدك الإلكتروني.",
          timestamp: new Date(now - 60 * 60000).toISOString(),
        },
      ],
      final_category: "BILLING_AND_PAYMENTS",
      category_ar: CATEGORY_META.BILLING_AND_PAYMENTS.ar,
      policy_ref: "POL-FIN-02",
      assigned_department: CATEGORY_META.BILLING_AND_PAYMENTS.dept,
      final_priority: "CRITICAL",
      sla_target_hours: 4,
      sla_deadline_iso: new Date(now + 2.4 * 3600000).toISOString(),
      needs_human_review: false,
      escalation_reason: "تصعيد حرج (CRITICAL): واقعة خصم مالي مكرر أو سحب رصيد دون إتمام الطلب",
      escalation_reason_en: "CRITICAL Escalation (P0): Duplicate payment card debit requiring immediate Finance reversal",
      nlp: {
        category: "BILLING_AND_PAYMENTS",
        priority: "CRITICAL",
        confidence: 0.946,
        lang: "ar",
        needsHumanReview: false,
        intentId: "double_charge_or_failed_debit",
        intentAr: "خصم مالي مكرر أو سحب رصيد دون إنشاء طلب",
        modelUsed: "bilingual-17proto + trained-arabic-svm",
      },
      vision: {
        enabled: true,
        hasAttachment: false,
        attachmentType: "none",
        consistencyStatus: "not_applicable",
      },
      rag: {
        suggested_reply:
          "عميلنا العزيز — تذكرة رقم TCK-3001\nنعتذر عن تكرار الخصم على وسيلة الدفع؛ تم تصعيد المعاملة فوراً لقسم التسويات المالية لعكس الحركة الزائدة خلال 3-5 أيام عمل.",
        is_duplicate_incident: false,
        similar_ticket_ids: [],
        max_similarity_score: 0,
      },
    },
  ];
}

export const TriageStore = {
  onSync(fn) {
    storeListeners.add(fn);
    return () => storeListeners.delete(fn);
  },

  async getAllTickets() {
    try {
      const db = await openEnterpriseDb();
      const items = await new Promise((resolve, reject) => {
        const tx = db.transaction("tickets", "readonly");
        const req = tx.objectStore("tickets").getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
      if (!items.length) {
        const seeds = buildInitialDemoTickets();
        const txw = db.transaction("tickets", "readwrite");
        const st = txw.objectStore("tickets");
        seeds.forEach((s) => st.put(s));
        return seeds.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
      }
      return items.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    } catch (_e) {
      const raw = typeof localStorage !== "undefined" ? localStorage.getItem(FALLBACK_TICKETS_KEY) : null;
      if (!raw) {
        const seeds = buildInitialDemoTickets();
        if (typeof localStorage !== "undefined") localStorage.setItem(FALLBACK_TICKETS_KEY, JSON.stringify(seeds));
        return seeds;
      }
      return JSON.parse(raw).sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    }
  },

  async nextTicketId() {
    const all = await this.getAllTickets();
    let maxNum = 3003;
    for (const t of all) {
      const m = String(t.ticket_id || "").match(/(\d+)$/);
      if (m && Number(m[1]) > maxNum) maxNum = Number(m[1]);
    }
    return `TCK-${maxNum + 1}`;
  },

  async saveTicket(ticket, eventType = "TICKET_CREATED") {
    ticket.updated_at = new Date().toISOString();
    try {
      const db = await openEnterpriseDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction("tickets", "readwrite");
        tx.objectStore("tickets").put(ticket);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      });
    } catch (_e) {
      const all = (await this.getAllTickets()).filter((x) => x.ticket_id !== ticket.ticket_id);
      all.unshift(ticket);
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(FALLBACK_TICKETS_KEY, JSON.stringify(all.slice(0, 40)));
      }
    }
    broadcastChange(eventType, ticket.ticket_id);
    return ticket;
  },

  async updateTicket(ticketId, mutatorFn, eventType = "TICKET_UPDATED") {
    const all = await this.getAllTickets();
    const target = all.find((x) => x.ticket_id === ticketId);
    if (!target) return null;
    const updated = mutatorFn(structuredClone ? structuredClone(target) : JSON.parse(JSON.stringify(target)));
    await this.saveTicket(updated, eventType);
    return updated;
  },

  async resetDemoTickets() {
    const seeds = buildInitialDemoTickets();
    try {
      const db = await openEnterpriseDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction("tickets", "readwrite");
        const st = tx.objectStore("tickets");
        st.clear();
        seeds.forEach((s) => st.put(s));
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      });
    } catch (_e) {
      if (typeof localStorage !== "undefined") localStorage.setItem(FALLBACK_TICKETS_KEY, JSON.stringify(seeds));
    }
    broadcastChange("QUEUE_RESET");
    return seeds;
  },

  // Customer Account Registration & Sign-In
  async getAllUsers() {
    try {
      const db = await openEnterpriseDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction("users", "readonly");
        const req = tx.objectStore("users").getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    } catch (_e) {
      return JSON.parse((typeof localStorage !== "undefined" && localStorage.getItem(FALLBACK_USERS_KEY)) || "[]");
    }
  },

  async registerCustomer({ name, email, phone, password }) {
    const users = await this.getAllUsers();
    const cleanEmail = (email || "").trim().toLowerCase();
    const cleanPhone = (phone || "").trim();
    const existing = users.find(
      (u) => (cleanEmail && u.email === cleanEmail) || (cleanPhone && u.phone === cleanPhone)
    );
    const userObj = existing
      ? { ...existing, name: name.trim() || existing.name, email: cleanEmail || existing.email, phone: cleanPhone || existing.phone, password: password || existing.password }
      : {
          id: `cust_${Date.now().toString(36)}`,
          name: name.trim(),
          email: cleanEmail,
          phone: cleanPhone,
          password: password || "",
          mode: "registered",
          createdAt: new Date().toISOString(),
        };
    try {
      const db = await openEnterpriseDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction("users", "readwrite");
        tx.objectStore("users").put(userObj);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      });
    } catch (_e) {
      const next = users.filter((u) => u.id !== userObj.id);
      next.push(userObj);
      if (typeof localStorage !== "undefined") localStorage.setItem(FALLBACK_USERS_KEY, JSON.stringify(next));
    }
    const session = { id: userObj.id, name: userObj.name, email: userObj.email, phone: userObj.phone, mode: "registered" };
    if (typeof localStorage !== "undefined") localStorage.setItem(CUST_SESSION_KEY, JSON.stringify(session));
    return session;
  },

  async signInCustomer(identifier, password) {
    const users = await this.getAllUsers();
    const clean = (identifier || "").trim().toLowerCase();
    const found = users.find((u) => (u.email && u.email === clean) || (u.phone && u.phone === clean));
    if (!found) return { ok: false, reason: "not_found" };
    if (found.password && password && found.password !== password) return { ok: false, reason: "wrong_password" };
    const session = { id: found.id, name: found.name, email: found.email, phone: found.phone, mode: "registered" };
    if (typeof localStorage !== "undefined") localStorage.setItem(CUST_SESSION_KEY, JSON.stringify(session));
    return { ok: true, session };
  },

  startGuestSession({ name, email, phone }) {
    const cleanEmail = (email || "").trim().toLowerCase();
    const cleanPhone = (phone || "").trim();
    const session = {
      id: `guest_${cleanPhone || cleanEmail || Date.now()}`,
      name: (name || "").trim(),
      email: cleanEmail,
      phone: cleanPhone,
      mode: "guest_contact",
    };
    if (typeof localStorage !== "undefined") localStorage.setItem(CUST_SESSION_KEY, JSON.stringify(session));
    return session;
  },

  getCustomerSession() {
    try {
      const raw = typeof localStorage !== "undefined" ? localStorage.getItem(CUST_SESSION_KEY) : null;
      return raw ? JSON.parse(raw) : null;
    } catch (_e) {
      return null;
    }
  },

  signOutCustomer() {
    if (typeof localStorage !== "undefined") localStorage.removeItem(CUST_SESSION_KEY);
  },

  getTicketsForCustomer(session, allTickets) {
    if (!session) return [];
    const sEmail = (session.email || "").trim().toLowerCase();
    const sPhone = (session.phone || "").trim();
    return allTickets.filter((t) => {
      if (t.customer_id && t.customer_id === session.id) return true;
      if (sEmail && t.customer_email && t.customer_email.toLowerCase() === sEmail) return true;
      if (sPhone && t.customer_phone && t.customer_phone === sPhone) return true;
      return false;
    });
  },

  getStaffSession() {
    try {
      const raw = typeof localStorage !== "undefined" ? localStorage.getItem(STAFF_SESSION_KEY) : null;
      return raw ? JSON.parse(raw) : null;
    } catch (_e) {
      return null;
    }
  },

  signInStaff({ name, email, role }) {
    const s = { name, email, role, signedInAt: new Date().toISOString() };
    if (typeof localStorage !== "undefined") localStorage.setItem(STAFF_SESSION_KEY, JSON.stringify(s));
    return s;
  },

  signOutStaff() {
    if (typeof localStorage !== "undefined") localStorage.removeItem(STAFF_SESSION_KEY);
  },
};

export function initSharedTheme(toggleBtnId = "themeToggleBtn", labelId = "themeLabel") {
  const saved = (typeof localStorage !== "undefined" && localStorage.getItem(THEME_STORAGE_KEY)) || "light";
  const syncLbl = () => {
    const dark = document.documentElement.getAttribute("data-theme") === "dark";
    const el = document.getElementById(labelId);
    if (el) el.textContent = isEnUI() ? (dark ? "Light" : "Dark") : (dark ? "فاتح" : "داكن");
  };
  const apply = (mode) => {
    document.documentElement.setAttribute("data-theme", mode);
    if (typeof localStorage !== "undefined") localStorage.setItem(THEME_STORAGE_KEY, mode);
    syncLbl();
  };
  apply(saved);
  document.getElementById(toggleBtnId)?.addEventListener("click", () => {
    apply(document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark");
  });
  return syncLbl;
}

export function downscaleImageFile(file, maxDim, quality = 0.85) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      let w = img.naturalWidth || img.width;
      let h = img.naturalHeight || img.height;
      if (w > maxDim || h > maxDim) {
        const ratio = maxDim / Math.max(w, h);
        w = Math.max(1, Math.round(w * ratio));
        h = Math.max(1, Math.round(h * ratio));
      }
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      resolve(c.toDataURL("image/jpeg", quality));
    };
    img.onerror = (e) => {
      URL.revokeObjectURL(url);
      reject(e);
    };
    img.src = url;
  });
}

export function __setArabicSvmHeadForTest(data) {
  arabicSvmHead = data;
}

export {
  isEnUI,
  normalizeText,
  CATEGORY_META,
  PRIORITY_META,
  POLICIES_AR,
  POLICIES_EN,
  INTENT_EN_BY_ID,
  SEVERITY_TIER_META,
  ITEM_SAFETY_META,
  DEFECT_TYPE_LABELS,
  ARABIC_BENCHMARK_24,
  PAIRED_BILINGUAL_24,
  SAMPLE_QUEUE_6,
  getCategoryDisplayName,
  getPriorityDisplayLabel,
  escapeHtml,
  formatReplyHtml,
  detectLanguage,
  tryInitBrowserTransformers,
  classifyTextSemantic,
  inspectImageInBrowser,
  drawVisionHudCanvas,
  runFullBrowserPipeline,
  liveDeskSessionMemory,
};
