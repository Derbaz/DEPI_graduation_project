import {
  CATEGORY_META,
  SEVERITY_TIER_META,
  ITEM_SAFETY_META,
  DEFECT_TYPE_LABELS,
  INTENT_EN_BY_ID,
  TriageStore,
  isEnUI,
  getUiLang,
  setUiLangState,
  initSharedTheme,
  getCategoryDisplayName,
  getPriorityDisplayLabel,
  normalizeText,
  escapeHtml,
  formatReplyHtml,
  detectLanguage,
  tryInitBrowserTransformers,
  inspectImageInBrowser,
  drawVisionHudCanvas,
} from "./core.v11.js";

const OPS_I18N = {
  ar: {
    page_title: "داشبورد عمليات الموظفين والفرز الذكي — TriageOS Staff",
    ops_brand: "لوحة عمليات الموظفين",
    ops_sub: "إدارة التذاكر · الفحص المكاني للأضرار · التواصل مع العملاء",
    link_benchmarks: "مختبر النماذج والسياسات ↗",
    btn_logout: "خروج",
    staff_login_title: "دخول موظفي الدعم والعمليات",
    staff_login_desc: "سجّل الدخول للوصول إلى صندوق شكاوى العملاء، بيانات التواصل، وأدوات الفحص البصري الذكي",
    lbl_staff_name: "اسم الموظف",
    lbl_staff_email: "البريد المؤسسي",
    lbl_staff_pass: "رمز الدخول",
    btn_staff_enter: "دخول لوحة العمليات",
    tab_inbox: "صندوق التذاكر الواردة",
    tab_analytics: "تحليلات الأقسام ومستوى الخدمة (SLA)",
    btn_export: "تصدير التقارير (JSON)",
    btn_reset_demo: "إعادة ضبط بيانات العرض",
    kpi_all: "إجمالي التذاكر",
    kpi_pending: "بانتظار رد الموظف",
    kpi_crit: "أولوية حرجة (P0)",
    kpi_resolved: "تم الرد / الحل",
    ph_search_queue: "بحث بالاسم، الموبايل، الإيميل، رقم التذكرة...",
    flt_all: "الكل",
    flt_pending: "قيد الانتظار",
    flt_crit: "حرجة P0",
    flt_resolved: "تم الرد",
  },
  en: {
    page_title: "Employee Operations & Smart Triage Dashboard — TriageOS",
    ops_brand: "Staff Operations Console",
    ops_sub: "Ticket Queue · Spatial Damage Inspection · Customer Outreach",
    link_benchmarks: "AI Models & Policy Lab ↗",
    btn_logout: "Sign Out",
    staff_login_title: "Support Staff Sign In",
    staff_login_desc: "Sign in to manage customer tickets, view contact details, and inspect visual damage",
    lbl_staff_name: "Staff Name",
    lbl_staff_email: "Work Email",
    lbl_staff_pass: "Access Passcode",
    btn_staff_enter: "Enter Operations Dashboard",
    tab_inbox: "Incoming Tickets Inbox",
    tab_analytics: "Department & SLA Analytics",
    btn_export: "Export Reports (JSON)",
    btn_reset_demo: "Reset Sample Queue",
    kpi_all: "Total Tickets",
    kpi_pending: "Awaiting Reply",
    kpi_crit: "Critical Priority (P0)",
    kpi_resolved: "Replied / Resolved",
    ph_search_queue: "Search name, phone, email, ticket ID...",
    flt_all: "All",
    flt_pending: "Pending",
    flt_crit: "Critical P0",
    flt_resolved: "Replied",
  },
};

function tr(key) {
  const lang = getUiLang();
  return (OPS_I18N[lang] && OPS_I18N[lang][key]) || OPS_I18N.ar[key] || key;
}

let activeOpsView = "inbox";
let activeFilter = "all";
let searchQuery = "";
let selectedTicketId = null;
let visionLayer = "boxes";
let replyComposerMode = "public"; // "public" | "note"
let syncThemeBtnLabel = null;

function pushToast(text) {
  const host = document.getElementById("toastStack");
  if (!host) return;
  const el = document.createElement("div");
  el.className = "toast-msg";
  el.textContent = text;
  host.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transition = "opacity 0.25s";
    setTimeout(() => el.remove(), 260);
  }, 4000);
}

function applyStaffLanguage(lang) {
  setUiLangState(lang);
  document.title = tr("page_title");
  const langLbl = document.getElementById("langLabel");
  if (langLbl) langLbl.textContent = isEnUI() ? "العربية" : "English";

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = tr(el.getAttribute("data-i18n"));
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    el.setAttribute("placeholder", tr(el.getAttribute("data-i18n-placeholder")));
  });
  if (syncThemeBtnLabel) syncThemeBtnLabel();
  syncStaffSessionUI();
}

function syncStaffSessionUI() {
  const staff = TriageStore.getStaffSession();
  const authEl = document.getElementById("staffAuthView");
  const appEl = document.getElementById("staffAppView");
  const chip = document.getElementById("staffUserChip");
  const outBtn = document.getElementById("staffLogoutBtn");

  if (!staff) {
    authEl.hidden = false;
    appEl.hidden = true;
    chip.hidden = true;
    outBtn.hidden = true;
    return;
  }

  authEl.hidden = true;
  appEl.hidden = false;
  chip.hidden = false;
  outBtn.hidden = false;

  document.getElementById("staffAvatar").textContent = (staff.name || "S").trim().charAt(0).toUpperCase();
  document.getElementById("staffDisplayName").textContent = staff.name;
  renderDashboard();
}

function isPendingTicket(t) {
  return t.status === "OPEN" || t.status === "IN_PROGRESS";
}

function matchesFilter(t, flt, qNorm) {
  if (flt === "pending" && !isPendingTicket(t)) return false;
  if (flt === "critical" && t.final_priority !== "CRITICAL") return false;
  if (flt === "resolved" && isPendingTicket(t)) return false;

  if (qNorm) {
    const hay = normalizeText(
      `${t.ticket_id} ${t.customer_name || ""} ${t.customer_phone || ""} ${t.customer_email || ""} ${t.order_number || ""} ${t.subject || ""} ${t.body || ""}`
    );
    if (!hay.includes(qNorm)) return false;
  }
  return true;
}

function formatSlaRemaining(t) {
  const en = isEnUI();
  if (t.status === "RESOLVED") return en ? "Completed ✓" : "مكتملة ✓";
  const deadline = t.sla_deadline_iso ? new Date(t.sla_deadline_iso).getTime() : Date.now() + (t.sla_target_hours || 12) * 3600000;
  const diffMs = deadline - Date.now();
  if (diffMs <= 0) return en ? "SLA Overdue!" : "متجاوز المهلة!";
  const hrs = Math.floor(diffMs / 3600000);
  const mins = Math.floor((diffMs % 3600000) / 60000);
  return en ? `${hrs}h ${mins}m left` : `متبقي ${hrs} س ${mins} د`;
}

async function renderDashboard() {
  if (!TriageStore.getStaffSession()) return;
  const all = await TriageStore.getAllTickets();

  // KPIs
  const pendingCount = all.filter(isPendingTicket).length;
  const critCount = all.filter((t) => t.final_priority === "CRITICAL").length;
  const resCount = all.length - pendingCount;

  document.getElementById("kpiAllNum").textContent = String(all.length);
  document.getElementById("kpiPendingNum").textContent = String(pendingCount);
  document.getElementById("kpiCritNum").textContent = String(critCount);
  document.getElementById("kpiResolvedNum").textContent = String(resCount);

  document.querySelectorAll(".kpi-box").forEach((b) => b.classList.toggle("active", b.dataset.kfilter === activeFilter));
  document.querySelectorAll("#queueFilterBar .flt-btn").forEach((b) => b.classList.toggle("active", b.dataset.qflt === activeFilter));

  if (activeOpsView === "analytics") {
    renderAnalyticsView(all);
    return;
  }

  const qNorm = normalizeText(searchQuery);
  const filtered = all.filter((t) => matchesFilter(t, activeFilter, qNorm));
  if (!selectedTicketId || !all.some((t) => t.ticket_id === selectedTicketId)) {
    selectedTicketId = (filtered[0] || all[0])?.ticket_id || null;
  }

  renderQueueList(filtered);
  const chosen = all.find((t) => t.ticket_id === selectedTicketId) || filtered[0] || null;
  renderTicketWorkspace(chosen);
}

function renderQueueList(list) {
  const box = document.getElementById("queueListContainer");
  if (!box) return;
  const en = isEnUI();
  const locale = en ? "en-US" : "ar-EG";

  if (!list.length) {
    box.innerHTML = `<div style="padding:36px 14px;text-align:center;color:var(--text-soft);font-size:0.84rem;">${
      en ? "No tickets match this filter." : "لا توجد تذاكر مطابقة لهذا الفلتر."
    }</div>`;
    return;
  }

  box.innerHTML = list
    .map((t) => {
      const sel = t.ticket_id === selectedTicketId;
      const timeStr = t.timestamp ? new Date(t.timestamp).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }) : "";
      const contactPreview = t.customer_phone || t.customer_email || "";
      const statusDot =
        t.status === "RESOLVED"
          ? `<span class="badge badge-OK">✓ ${en ? "Resolved" : "محلولة"}</span>`
          : t.status === "REPLIED"
          ? `<span class="badge badge-OK">${en ? "Replied" : "تم الرد"}</span>`
          : `<span class="badge badge-MEDIUM">${en ? "Awaiting" : "بانتظار الرد"}</span>`;

      return `
        <div class="q-item ${sel ? "selected" : ""}" data-tid="${escapeHtml(t.ticket_id)}">
          <div class="q-item-top">
            <span class="mono" style="font-size:0.76rem;font-weight:700;color:var(--primary);"><bdi dir="ltr">${escapeHtml(t.ticket_id)}</bdi></span>
            <span class="badge badge-${t.final_priority}"><span class="b-dot"></span>${escapeHtml(getPriorityDisplayLabel(t.final_priority))}</span>
          </div>
          <div class="q-item-subj" dir="auto">${escapeHtml(t.subject)}</div>
          <div class="q-item-meta">
            <span>${escapeHtml(t.customer_name || (en ? "Customer" : "عميل"))} ${contactPreview ? `· <bdi dir="ltr" class="mono">${escapeHtml(contactPreview.slice(0, 16))}</bdi>` : ""}</span>
            <span class="mono"><bdi dir="ltr">${escapeHtml(timeStr)}</bdi></span>
          </div>
          <div style="margin-top:7px;display:flex;gap:6px;flex-wrap:wrap;">
            ${statusDot}
            ${t.attachment_url ? `<span class="badge" style="background:var(--bg-muted);">${en ? "📷 Photo" : "📷 مرفق صورة"}</span>` : ""}
          </div>
        </div>
      `;
    })
    .join("");

  box.querySelectorAll(".q-item").forEach((el) => {
    el.addEventListener("click", () => {
      selectedTicketId = el.dataset.tid;
      renderDashboard();
    });
  });
}

function renderVisionCard(t) {
  const v = t.vision;
  if (!t.attachment_url && (!v || !v.hasAttachment)) return "";
  const en = isEnUI();

  const tierKey = v?.severityTier || "NONE";
  const tierMeta = SEVERITY_TIER_META[tierKey] || SEVERITY_TIER_META.NONE;
  const safetyKey = v?.itemSafety && ITEM_SAFETY_META[v.itemSafety] ? v.itemSafety : "ITEM_SAFE";
  const safetyMeta = ITEM_SAFETY_META[safetyKey];
  const sevScore = v?.severityScore ?? 0;
  const regions = Array.isArray(v?.damageRegions) ? v.damageRegions : [];
  const hasHeatmap = Array.isArray(v?.damageHeatmap) && v.damageHeatmap.length === 1024;

  let rightBody = "";
  if (v?.attachmentType === "package_photo") {
    const regHtml = regions.length
      ? regions
          .map((r, i) => {
            const dm = DEFECT_TYPE_LABELS[r.defectType] || DEFECT_TYPE_LABELS.crush_deformation;
            return `<div style="display:flex;justify-content:space-between;padding:6px 10px;border-radius:7px;background:var(--bg-subtle);border:1px solid var(--border-light);font-size:0.78rem;margin-top:6px;">
              <span><b>#${i + 1}</b> · ${escapeHtml(en ? dm.en : dm.ar)}</span>
              <span class="mono" style="color:var(--text-soft);"><bdi dir="ltr">${Math.round((r.confidence || 0.9) * 100)}%</bdi></span>
            </div>`;
          })
          .join("")
      : `<div style="font-size:0.80rem;color:var(--text-soft);margin-top:6px;">${en ? "Zero damaged zones detected." : "لا توجد مناطق تلف مرصودة."}</div>`;

    rightBody = `
      <div>
        <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-radius:10px;background:var(--bg-subtle);border:1px solid var(--border-light);">
          <div>
            <div style="font-size:0.74rem;font-weight:700;color:var(--text-soft);">${en ? "DAMAGE SEVERITY GRADE" : "درجة وتصنيف الضرر البصري"}</div>
            <div style="font-size:0.92rem;font-weight:700;color:${tierMeta.color};">${escapeHtml(en ? tierMeta.en : tierMeta.ar)}</div>
          </div>
          <div class="mono" style="font-size:1.65rem;font-weight:700;color:${tierMeta.color};"><bdi dir="ltr">${sevScore}%</bdi></div>
        </div>

        <div class="tier-4-bar">
          <div class="t4-item ${tierKey === "NONE" ? "active" : ""}"><div>${en ? "Intact" : "سليم"}</div><bdi dir="ltr" class="mono">0–14%</bdi></div>
          <div class="t4-item ${tierKey === "MINOR_COSMETIC" ? "active" : ""}"><div>${en ? "Cosmetic" : "سطحي"}</div><bdi dir="ltr" class="mono">15–40%</bdi></div>
          <div class="t4-item ${tierKey === "MODERATE" ? "active" : ""}"><div>${en ? "Moderate" : "متوسط"}</div><bdi dir="ltr" class="mono">41–69%</bdi></div>
          <div class="t4-item ${tierKey === "SEVERE_STRUCTURAL" ? "active" : ""}"><div>${en ? "Severe" : "كسر جسيم"}</div><bdi dir="ltr" class="mono">70–100%</bdi></div>
        </div>

        <div class="safety-verdict-box ${safetyMeta.cls}">
          <div style="font-weight:700;margin-bottom:3px;">${escapeHtml(en ? safetyMeta.titleEn : safetyMeta.titleAr)}</div>
          <div style="font-size:0.79rem;opacity:0.92;">${escapeHtml(en ? safetyMeta.descEn : safetyMeta.descAr)}</div>
        </div>

        <div style="margin-top:10px;">
          <div style="font-size:0.74rem;font-weight:700;color:var(--text-soft);">${en ? "HIGHLIGHTED DAMAGE REGIONS" : "المناطق المحددة على الصورة"}</div>
          ${regHtml}
        </div>
      </div>
    `;
  } else if (v?.attachmentType === "screenshot") {
    rightBody = `
      <div>
        <div class="safety-verdict-box safe">
          <div style="font-weight:700;margin-bottom:4px;">${en ? "Extracted Screenshot Text (OCR)" : "النص المستخرج ضوئياً من لقطة الشاشة (OCR)"}</div>
          <pre class="mono" style="margin:6px 0 0;white-space:pre-wrap;font-size:0.79rem;" dir="auto">${escapeHtml(v.extractedOcrText || (en ? "No legible text" : "لا يوجد نص مقروء"))}</pre>
        </div>
      </div>
    `;
  } else {
    rightBody = `
      <div class="safety-verdict-box cosmetic-safe">
        <b>${en ? "Unrelated Attachment Isolated" : "مرفق خارج نطاق الطرود"}</b>
        <div style="font-size:0.79rem;margin-top:4px;">${en ? "Image excluded from modifying ticket priority." : "تم عزل الصورة عن تغيير الأولوية وإحالتها للمراجعة."}</div>
      </div>
    `;
  }

  return `
    <div class="detail-card">
      <div class="detail-card-head">
        <span>${en ? "Attached Photo Inspection & Spatial Damage Localization" : "فحص الصورة المرفقة وتحديد موضع الضرر وسلامة المنتج"}</span>
        ${
          v?.attachmentType === "package_photo" && t.attachment_url
            ? `<div style="display:flex;gap:5px;" id="visionLayerBtns">
                 <button type="button" class="flt-btn ${visionLayer === "boxes" ? "active" : ""}" data-vl="boxes">${en ? "Damage Boxes" : "تحديد الضرر"}</button>
                 ${hasHeatmap ? `<button type="button" class="flt-btn ${visionLayer === "heatmap" ? "active" : ""}" data-vl="heatmap">${en ? "Heatmap" : "خريطة الحرارة"}</button>` : ""}
                 <button type="button" class="flt-btn ${visionLayer === "original" ? "active" : ""}" data-vl="original">${en ? "Original" : "الأصلية"}</button>
               </div>`
            : ""
        }
      </div>
      <div class="detail-card-body">
        <div class="vision-split">
          <div class="vision-stage">
            <canvas id="opsVisionCanvas"></canvas>
          </div>
          ${rightBody}
        </div>
      </div>
    </div>
  `;
}

function renderTicketWorkspace(t) {
  const host = document.getElementById("ticketWorkspaceContainer");
  if (!host) return;
  const en = isEnUI();

  if (!t) {
    host.innerHTML = `<div class="detail-card detail-card-body" style="text-align:center;padding:56px 20px;color:var(--text-soft);">${
      en ? "Select a ticket from the queue on the left." : "اختر تذكرة من القائمة الجانبية لعرض تفاصيل العميل والرد عليه."
    }</div>`;
    return;
  }

  const custName = t.customer_name || (en ? "Customer" : "عميل");
  const initial = custName.trim().charAt(0).toUpperCase();
  const phone = (t.customer_phone || "").trim();
  const email = (t.customer_email || "").trim();
  const cleanDigits = phone.replace(/\D/g, "");
  const waNumber = cleanDigits.startsWith("01") ? `2${cleanDigits}` : cleanDigits;
  const prefMapAr = { phone: "اتصال هاتفي", whatsapp: "واتساب", email: "بريد إلكتروني" };
  const prefMapEn = { phone: "Phone Call", whatsapp: "WhatsApp", email: "Email" };
  const prefLbl = en ? (prefMapEn[t.preferred_contact] || "Direct") : (prefMapAr[t.preferred_contact] || "مباشر");

  const deptName = en ? t.assigned_department : t.category_ar;
  const confPct = ((t.nlp?.confidence || 0) * 100).toFixed(1);
  const rationale = en
    ? (t.escalation_reason_en || "Automated semantic routing above 65% confidence gate.")
    : (t.escalation_reason || "تم التصنيف والتوجيه الآلي المباشر لتجاوز عتبة الثقة (65%).");
  const ratClass = t.final_priority === "CRITICAL" ? "crit" : (t.needs_human_review || t.vision?.itemSafety === "COSMETIC_ONLY_ITEM_SAFE" ? "warn" : "");

  const locale = en ? "en-US" : "ar-EG";
  const threadHtml = (t.messages || [])
    .map((m) => {
      const mTime = m.timestamp ? new Date(m.timestamp).toLocaleString(locale, { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "short" }) : "";
      const mLang = detectLanguage(m.text || "");
      const cls = m.sender === "agent" ? "from-agent" : m.sender === "note" ? "from-note" : "";
      const tag =
        m.sender === "agent"
          ? `✓ ${escapeHtml(m.author || (en ? "Support Agent" : "موظف الدعم"))}`
          : m.sender === "note"
          ? `🔒 ${en ? "Internal Staff Note" : "ملاحظة داخلية للموظفين"} (${escapeHtml(m.author || "")})`
          : `👤 ${escapeHtml(m.author || custName)}`;
      return `
        <div class="msg-bubble ${cls}">
          <div class="msg-head">
            <span>${tag}</span>
            <span class="mono"><bdi dir="ltr">${escapeHtml(mTime)}</bdi></span>
          </div>
          <div dir="${mLang === "en" ? "ltr" : "rtl"}">${formatReplyHtml(m.text || "", mLang)}</div>
        </div>
      `;
    })
    .join("");

  const deptOpts = Object.keys(CATEGORY_META)
    .map((k) => `<option value="${k}" ${k === t.final_category ? "selected" : ""}>${escapeHtml(getCategoryDisplayName(k))}</option>`)
    .join("");
  const priOpts = ["CRITICAL", "HIGH", "MEDIUM", "LOW"]
    .map((p) => `<option value="${p}" ${p === t.final_priority ? "selected" : ""}>${escapeHtml(getPriorityDisplayLabel(p))}</option>`)
    .join("");
  const statusOpts = [
    ["OPEN", en ? "Open / Awaiting Reply" : "جديدة / بانتظار الرد"],
    ["IN_PROGRESS", en ? "In Progress" : "قيد المعالجة"],
    ["REPLIED", en ? "Replied to Customer" : "تم الرد على العميل"],
    ["RESOLVED", en ? "Resolved & Closed" : "تم الحل والإغلاق"],
  ]
    .map(([val, lbl]) => `<option value="${val}" ${val === t.status ? "selected" : ""}>${lbl}</option>`)
    .join("");

  const hasSentReply = (t.messages || []).some((m) => m.sender === "agent");
  const defaultDraft = !hasSentReply && replyComposerMode === "public" ? (t.rag?.suggested_reply || "") : "";
  const isReplyEn = (t.nlp?.lang || "ar") === "en";

  host.innerHTML = `
    <!-- CARD 1: CUSTOMER CONTACT PROFILE & AI ROUTING SUMMARY -->
    <div class="detail-card">
      <div class="detail-card-head">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
          <span class="mono" style="color:var(--primary);font-size:0.92rem;"><bdi dir="ltr">${escapeHtml(t.ticket_id)}</bdi></span>
          ${t.order_number ? `<span class="badge mono" style="background:var(--bg-muted);"><bdi dir="ltr">${escapeHtml(t.order_number)}</bdi></span>` : ""}
          ${t.csat_rating ? `<span class="badge badge-OK">${"★".repeat(t.csat_rating)}</span>` : ""}
        </div>
        <button type="button" id="printTicketBtn" class="btn btn-sm">${en ? "Print Ticket" : "طباعة التذكرة"}</button>
      </div>

      <div class="detail-card-body">
        <h2 style="margin:0 0 14px;font-size:1.14rem;" dir="auto">${escapeHtml(t.subject)}</h2>

        <!-- CUSTOMER CONTACT BAR -->
        <div class="customer-contact-strip">
          <div class="cust-profile-main">
            <div class="cust-avatar-lg">${escapeHtml(initial)}</div>
            <div>
              <div style="font-weight:700;font-size:0.95rem;">${escapeHtml(custName)}</div>
              <div style="font-size:0.77rem;color:var(--text-soft);">
                ${en ? `Preferred Contact: ${prefLbl}` : `وسيلة التواصل المفضلة: ${prefLbl}`}
              </div>
            </div>
          </div>

          <div class="contact-pills-wrap">
            ${
              phone
                ? `<button type="button" class="contact-action-pill copy-contact-btn" data-copy="${escapeHtml(phone)}" title="${en ? "Click to copy phone" : "اضغط لنسخ الرقم"}">
                     <span>📞</span><span class="mono"><bdi dir="ltr">${escapeHtml(phone)}</bdi></span>
                   </button>
                   <a class="contact-action-pill" href="https://wa.me/${escapeHtml(waNumber)}" target="_blank" rel="noopener">
                     <span>💬</span><span>${en ? "WhatsApp ↗" : "واتساب ↗"}</span>
                   </a>`
                : ""
            }
            ${
              email
                ? `<button type="button" class="contact-action-pill copy-contact-btn" data-copy="${escapeHtml(email)}" title="${en ? "Click to copy email" : "اضغط لنسخ الإيميل"}">
                     <span>✉️</span><span class="mono"><bdi dir="ltr">${escapeHtml(email)}</bdi></span>
                   </button>
                   <a class="contact-action-pill" href="mailto:${escapeHtml(email)}?subject=${encodeURIComponent(t.ticket_id + " - " + t.subject)}">
                     <span>${en ? "Email ↗" : "إيميل ↗"}</span>
                   </a>`
                : ""
            }
            ${!phone && !email ? `<span style="font-size:0.8rem;color:var(--text-soft);">${en ? "No direct phone/email attached" : "لم يُرفق رقم أو بريد"}</span>` : ""}
          </div>
        </div>

        <!-- 4-COLUMN TRIAGE SUMMARY -->
        <div class="triage-metrics-4">
          <div class="tm-cell">
            <div class="tm-lbl">${en ? "Assigned Department" : "القسم المختص"}</div>
            <div class="tm-val">${escapeHtml(deptName)}</div>
          </div>
          <div class="tm-cell">
            <div class="tm-lbl">${en ? "Priority Level" : "مستوى الأولوية"}</div>
            <div class="tm-val"><span class="badge badge-${t.final_priority}"><span class="b-dot"></span>${escapeHtml(getPriorityDisplayLabel(t.final_priority))}</span></div>
          </div>
          <div class="tm-cell">
            <div class="tm-lbl">${en ? "SLA Countdown" : "مهلة الاستجابة (SLA)"}</div>
            <div class="tm-val mono">${escapeHtml(formatSlaRemaining(t))}</div>
          </div>
          <div class="tm-cell">
            <div class="tm-lbl">${en ? "AI Confidence" : "ثقة التصنيف الذكي"}</div>
            <div class="tm-val mono"><bdi dir="ltr">${confPct}% · ${(t.nlp?.lang || "ar").toUpperCase()}</bdi></div>
          </div>
        </div>

        <div class="rationale-banner ${ratClass}">
          <b>${en ? "AI Triage Rationale:" : "سبب التوجيه الذكي:"}</b> ${escapeHtml(rationale)}
        </div>
      </div>
    </div>

    <!-- CARD 2: SPATIAL DAMAGE VISION HUD (IF PHOTO ATTACHED) -->
    ${renderVisionCard(t)}

    <!-- CARD 3: CONVERSATION THREAD, OVERRIDES & OFFICIAL REPLY -->
    <div class="detail-card">
      <div class="detail-card-head">
        <span>${en ? "Customer Conversation & Action Studio" : "محادثة العميل وإرسال الرد الرسمي"}</span>
        <button type="button" id="fillAiDraftBtn" class="btn btn-sm">${en ? "Insert AI Policy Draft" : "إدراج مسودة الرد الذكية"}</button>
      </div>

      <div class="detail-card-body">
        <div class="thread-list">${threadHtml}</div>

        <div class="form-row-3" style="margin-top:18px;padding-top:16px;border-top:1px solid var(--border-light);">
          <div>
            <label class="form-label" for="opsDeptSelect">${en ? "Department" : "القسم المختص"}</label>
            <select id="opsDeptSelect" class="input">${deptOpts}</select>
          </div>
          <div>
            <label class="form-label" for="opsPriSelect">${en ? "Priority" : "الأولوية"}</label>
            <select id="opsPriSelect" class="input">${priOpts}</select>
          </div>
          <div>
            <label class="form-label" for="opsStatusSelect">${en ? "Ticket Status" : "حالة التذكرة"}</label>
            <select id="opsStatusSelect" class="input">${statusOpts}</select>
          </div>
        </div>

        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;gap:8px;flex-wrap:wrap;">
          <div style="display:inline-flex;gap:5px;">
            <button type="button" class="flt-btn ${replyComposerMode === "public" ? "active" : ""}" id="modePublicBtn">${en ? "Official Reply to Customer" : "رد رسمي يظهر للعميل"}</button>
            <button type="button" class="flt-btn ${replyComposerMode === "note" ? "active" : ""}" id="modeNoteBtn">${en ? "Internal Team Note" : "ملاحظة داخلية للفريق"}</button>
          </div>
        </div>

        <textarea id="opsReplyBox" class="input" rows="4" dir="${isReplyEn ? "ltr" : "rtl"}" placeholder="${
          replyComposerMode === "note"
            ? (en ? "Write a private internal note visible only to staff..." : "اكتب ملاحظة داخلية للموظفين فقط (لا تظهر للعميل)...")
            : (en ? "Write official reply to send to the customer..." : "اكتب الرد الرسمي لإرساله مباشرة إلى حساب العميل...")
        }">${escapeHtml(defaultDraft)}</textarea>

        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;gap:10px;flex-wrap:wrap;">
          <button type="button" id="savePropsOnlyBtn" class="btn btn-sm">${en ? "Save Routing Changes Only" : "حفظ تعديل القسم/الحالة فقط"}</button>
          <button type="button" id="sendAgentMsgBtn" class="btn ${replyComposerMode === "note" ? "btn-primary" : "btn-emerald"}">
            ${replyComposerMode === "note" ? (en ? "Save Internal Note" : "حفظ الملاحظة الداخلية") : (en ? "Send Official Reply to Customer" : "إرسال الرد الرسمي للعميل")}
          </button>
        </div>
      </div>
    </div>
  `;

  // Draw Vision HUD Canvas
  const cv = document.getElementById("opsVisionCanvas");
  if (cv && t.attachment_url) {
    if (
      t.vision?.attachmentType === "package_photo" &&
      (!Array.isArray(t.vision.damageHeatmap) || t.vision.damageHeatmap.length !== 1024)
    ) {
      inspectImageInBrowser(null, t.attachment_url, t.attachment_url, null).then((fresh) => {
        if (fresh?.damageHeatmap?.length === 1024) {
          TriageStore.updateTicket(t.ticket_id, (rec) => {
            rec.vision = { ...rec.vision, damageHeatmap: fresh.damageHeatmap, damageRegions: fresh.damageRegions };
            return rec;
          }, "VISION_ENRICHED");
        }
      });
    }
    drawVisionHudCanvas(cv, t.attachment_url, t.vision, visionLayer);
  }

  document.querySelectorAll("#visionLayerBtns button").forEach((b) => {
    b.addEventListener("click", () => {
      visionLayer = b.dataset.vl;
      renderTicketWorkspace(t);
    });
  });

  // Copy Phone / Email buttons
  host.querySelectorAll(".copy-contact-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const val = btn.dataset.copy;
      try { await navigator.clipboard.writeText(val); } catch (_e) {}
      pushToast(en ? `Copied: ${val}` : `تم نسخ: ${val}`);
    });
  });

  document.getElementById("printTicketBtn")?.addEventListener("click", () => window.print());

  document.getElementById("fillAiDraftBtn")?.addEventListener("click", () => {
    const box = document.getElementById("opsReplyBox");
    if (box) box.value = t.rag?.suggested_reply || "";
  });

  document.getElementById("modePublicBtn")?.addEventListener("click", () => {
    replyComposerMode = "public";
    renderTicketWorkspace(t);
  });
  document.getElementById("modeNoteBtn")?.addEventListener("click", () => {
    replyComposerMode = "note";
    renderTicketWorkspace(t);
  });

  // Save Routing / Status Override only
  document.getElementById("savePropsOnlyBtn")?.addEventListener("click", async () => {
    const newCat = document.getElementById("opsDeptSelect").value;
    const newPri = document.getElementById("opsPriSelect").value;
    const newSt = document.getElementById("opsStatusSelect").value;
    const cm = CATEGORY_META[newCat];
    await TriageStore.updateTicket(t.ticket_id, (rec) => {
      rec.final_category = newCat;
      rec.category_ar = cm.ar;
      rec.assigned_department = cm.dept;
      rec.policy_ref = cm.policyRef;
      rec.final_priority = newPri;
      rec.status = newSt;
      return rec;
    });
    pushToast(en ? "Ticket routing updated." : "تم تحديث توجيه وحالة التذكرة.");
  });

  // Send Official Reply or Internal Note
  document.getElementById("sendAgentMsgBtn")?.addEventListener("click", async () => {
    const text = (document.getElementById("opsReplyBox")?.value || "").trim();
    if (!text) return;
    const staff = TriageStore.getStaffSession();
    const newCat = document.getElementById("opsDeptSelect").value;
    const newPri = document.getElementById("opsPriSelect").value;
    const chosenStatus = document.getElementById("opsStatusSelect").value;
    const cm = CATEGORY_META[newCat];
    const isNote = replyComposerMode === "note";

    await TriageStore.updateTicket(
      t.ticket_id,
      (rec) => {
        rec.final_category = newCat;
        rec.category_ar = cm.ar;
        rec.assigned_department = cm.dept;
        rec.policy_ref = cm.policyRef;
        rec.final_priority = newPri;
        rec.needs_human_review = false;
        rec.messages = rec.messages || [];
        rec.messages.push({
          id: `m_${Date.now()}`,
          sender: isNote ? "note" : "agent",
          author: staff?.name || (en ? "Support Specialist" : "أخصائي الدعم"),
          text,
          timestamp: new Date().toISOString(),
        });
        if (!isNote) {
          rec.official_reply = text;
          rec.status = chosenStatus === "RESOLVED" ? "RESOLVED" : "REPLIED";
        }
        return rec;
      },
      isNote ? "INTERNAL_NOTE_ADDED" : "AGENT_REPLIED"
    );

    pushToast(
      isNote
        ? (en ? "Internal note saved." : "تم حفظ الملاحظة الداخلية.")
        : (en ? `Official reply delivered to ${custName}'s account!` : `تم إرسال الرد الرسمي إلى حساب العميل (${custName}) مباشرة!`)
    );
  });
}

function renderAnalyticsView(all) {
  const host = document.getElementById("analyticsContainer");
  if (!host) return;
  const en = isEnUI();

  const rated = all.filter((t) => typeof t.csat_rating === "number" && t.csat_rating > 0);
  const avgCsat = rated.length ? (rated.reduce((s, x) => s + x.csat_rating, 0) / rated.length).toFixed(1) : "5.0";
  const visualTickets = all.filter((t) => t.vision?.hasAttachment);
  const cosmeticSafe = visualTickets.filter((t) => t.vision?.itemSafety === "COSMETIC_ONLY_ITEM_SAFE").length;

  const deptRows = Object.keys(CATEGORY_META)
    .map((cat) => {
      const count = all.filter((t) => t.final_category === cat).length;
      const pct = all.length ? Math.round((count / all.length) * 100) : 0;
      return `
        <tr>
          <td><b>${escapeHtml(getCategoryDisplayName(cat))}</b></td>
          <td class="mono"><bdi dir="ltr">${CATEGORY_META[cat].policyRef}</bdi></td>
          <td class="mono">${count}</td>
          <td style="width:42%;">
            <div style="height:8px;background:var(--bg-muted);border-radius:99px;overflow:hidden;">
              <div style="height:100%;width:${pct}%;background:var(--primary);"></div>
            </div>
          </td>
        </tr>
      `;
    })
    .join("");

  host.innerHTML = `
    <div class="detail-card">
      <div class="detail-card-head">
        <span>${en ? "Live Service Quality & Department Workload Distribution" : "مؤشرات جودة الخدمة وتوزيع ضغط التذاكر على الأقسام"}</span>
      </div>
      <div class="detail-card-body">
        <div class="triage-metrics-4" style="margin-bottom:20px;">
          <div class="tm-cell">
            <div class="tm-lbl">${en ? "Customer Satisfaction (CSAT)" : "متوسط رضا العملاء (CSAT)"}</div>
            <div class="tm-val mono">★ ${avgCsat} / 5.0</div>
          </div>
          <div class="tm-cell">
            <div class="tm-lbl">${en ? "Visual Damage Attachments" : "تذاكر بفحص بصري للصور"}</div>
            <div class="tm-val mono">${visualTickets.length}</div>
          </div>
          <div class="tm-cell">
            <div class="tm-lbl">${en ? "False P0 Prevented (Cosmetic Safe)" : "ضرر سطحي آمن (منع تصعيد كاذب)"}</div>
            <div class="tm-val mono">${cosmeticSafe}</div>
          </div>
          <div class="tm-cell">
            <div class="tm-lbl">${en ? "Resolution Rate" : "معدل الاستجابة والحل"}</div>
            <div class="tm-val mono">${all.length ? Math.round(((all.length - all.filter(isPendingTicket).length) / all.length) * 100) : 100}%</div>
          </div>
        </div>

        <div class="table-box">
          <table>
            <thead>
              <tr>
                <th>${en ? "Department" : "القسم المختص"}</th>
                <th>${en ? "Policy Code" : "كود السياسة"}</th>
                <th>${en ? "Tickets" : "عدد التذاكر"}</th>
                <th>${en ? "Share" : "نسبة التوزيع"}</th>
              </tr>
            </thead>
            <tbody>${deptRows}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

function initStaffDashboard() {
  syncThemeBtnLabel = initSharedTheme("themeToggleBtn", "themeLabel");

  document.getElementById("langToggleBtn")?.addEventListener("click", () => {
    applyStaffLanguage(isEnUI() ? "ar" : "en");
  });

  document.getElementById("staffLoginForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = document.getElementById("staffNameInput").value.trim() || "Support Specialist";
    const email = document.getElementById("staffEmailInput").value.trim() || "agent@triageos.io";
    TriageStore.signInStaff({ name, email, role: "specialist" });
    syncStaffSessionUI();
  });

  document.getElementById("staffLogoutBtn")?.addEventListener("click", () => {
    TriageStore.signOutStaff();
    syncStaffSessionUI();
  });

  document.querySelectorAll(".ops-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      activeOpsView = tab.dataset.oview;
      document.querySelectorAll(".ops-tab").forEach((t) => t.classList.toggle("active", t.dataset.oview === activeOpsView));
      document.getElementById("oviewInbox").hidden = activeOpsView !== "inbox";
      document.getElementById("oviewAnalytics").hidden = activeOpsView !== "analytics";
      renderDashboard();
    });
  });

  document.querySelectorAll(".kpi-box").forEach((box) => {
    box.addEventListener("click", () => {
      activeFilter = box.dataset.kfilter;
      if (activeOpsView !== "inbox") {
        activeOpsView = "inbox";
        document.getElementById("oviewInbox").hidden = false;
        document.getElementById("oviewAnalytics").hidden = true;
      }
      renderDashboard();
    });
  });

  document.querySelectorAll("#queueFilterBar .flt-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeFilter = btn.dataset.qflt;
      renderDashboard();
    });
  });

  document.getElementById("queueSearchInput")?.addEventListener("input", (e) => {
    searchQuery = e.target.value || "";
    renderDashboard();
  });

  document.getElementById("exportTicketsJsonBtn")?.addEventListener("click", async () => {
    const all = await TriageStore.getAllTickets();
    const blob = new Blob([JSON.stringify(all, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "triageos_operations_report.json";
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById("resetDemoDataBtn")?.addEventListener("click", async () => {
    await TriageStore.resetDemoTickets();
    selectedTicketId = null;
    renderDashboard();
    pushToast(isEnUI() ? "Sample queue reset." : "تمت إعادة ضبط بيانات العرض.");
  });

  // Live incoming sync when Customer submits or replies on /!
  TriageStore.onSync((ev) => {
    if (ev?.type === "TICKET_CREATED" && ev.ticketId) {
      selectedTicketId = ev.ticketId;
      pushToast(isEnUI() ? `New incoming customer ticket (${ev.ticketId})!` : `وصلت شكوى جديدة من عميل الآن (${ev.ticketId})!`);
    } else if (ev?.type === "CUSTOMER_FOLLOWUP") {
      pushToast(isEnUI() ? `Customer sent a follow-up on ${ev.ticketId}` : `أرسل العميل رداً إضافياً على ${ev.ticketId}`);
    }
    renderDashboard();
  });

  applyStaffLanguage(getUiLang());
  tryInitBrowserTransformers();
}

initStaffDashboard();
