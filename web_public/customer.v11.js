import {
  MIN_SUBJECT_CHARS,
  MIN_BODY_CHARS,
  TriageStore,
  isEnUI,
  getUiLang,
  setUiLangState,
  initSharedTheme,
  downscaleImageFile,
  escapeHtml,
  formatReplyHtml,
  detectLanguage,
  tryInitBrowserTransformers,
  runFullBrowserPipeline,
  liveDeskSessionMemory,
} from "./core.v11.js";

const CUST_I18N = {
  ar: {
    page_title: "مركز خدمة ومساعدة العملاء — TriageOS Support",
    brand_title: "مركز مساعدة العملاء",
    brand_sub: "تقديم الشكاوى ومتابعة الطلبات",
    btn_logout: "تسجيل خروج",
    auth_welcome: "أهلاً بك في خدمة العملاء",
    auth_subtitle: "سجّل دخولك أو أدخل بيانات التواصل الخاصة بك لتقديم شكوتك ومتابعة الرد عليها",
    tab_register: "حساب جديد",
    tab_login: "تسجيل الدخول",
    tab_quick: "تواصل سريع",
    lbl_name: "الاسم الكامل",
    ph_name: "مثال: عبدالله محمد",
    lbl_phone: "رقم الموبايل / واتساب للتواصل",
    lbl_email: "البريد الإلكتروني",
    lbl_password: "كلمة المرور",
    btn_register_go: "إنشاء الحساب والمتابعة",
    lbl_login_id: "البريد الإلكتروني أو رقم الموبايل",
    btn_login_go: "تسجيل الدخول",
    lbl_phone_opt: "رقم الموبايل للتواصل",
    lbl_email_opt: "أو البريد الإلكتروني للتواصل",
    btn_quick_go: "متابعة لتقديم الشكوى",
    portal_tagline: "يمكنك إرسال شكوى جديدة أو متابعة حالة طلباتك السابقة والرد عليها",
    nav_new_ticket: "تقديم شكوى جديدة",
    nav_my_tickets: "شكاواي والردود",
    sec_contact_info: "بيانات التواصل معك بشأن هذه الشكوى",
    lbl_phone_short: "رقم الهاتف / واتساب",
    lbl_email_short: "البريد الإلكتروني",
    lbl_pref_contact: "وسيلة التواصل المفضلة",
    opt_phone: "اتصال هاتفي",
    opt_whatsapp: "رسالة واتساب",
    opt_email: "البريد الإلكتروني",
    lbl_complaint_subj: "عنوان الشكوى",
    ph_complaint_subj: "مثال: الشحنة وصلت متضررة / خصم مبلغ مرتين",
    lbl_order_no: "رقم الطلب أو الفاتورة (اختياري)",
    lbl_complaint_body: "تفاصيل المشكلة",
    ph_complaint_body: "اشرح المشكلة بوضوح حتى يتمكن الفريق المختص من مساعدتك بأسرع وقت...",
    lbl_photo_opt: "إرفاق صورة للمنتج أو الكرتونة أو المشكلة (اختياري)",
    upload_click_txt: "اضغط لاختيار صورة أو اسحبها هنا",
    upload_sub_txt: "صورة للمنتج، عبوة الشحن، أو لقطة شاشة (JPG, PNG, WEBP)",
    btn_remove: "إزالة",
    btn_submit_complaint: "إرسال الشكوى",
    btn_track_now: "متابعة حالة الشكوى",
    btn_new_another: "تقديم شكوى أخرى",
  },
  en: {
    page_title: "Customer Help & Support Center — TriageOS",
    brand_title: "Customer Help Center",
    brand_sub: "Submit & Track Your Support Requests",
    btn_logout: "Sign Out",
    auth_welcome: "Welcome to Customer Support",
    auth_subtitle: "Sign in or enter your contact details so our team can reach you and resolve your request",
    tab_register: "Create Account",
    tab_login: "Sign In",
    tab_quick: "Quick Contact",
    lbl_name: "Full Name",
    ph_name: "e.g. Abdullah Mohamed",
    lbl_phone: "Mobile / WhatsApp Number",
    lbl_email: "Email Address",
    lbl_password: "Password",
    btn_register_go: "Create Account & Continue",
    lbl_login_id: "Email Address or Phone Number",
    btn_login_go: "Sign In",
    lbl_phone_opt: "Phone Number for Contact",
    lbl_email_opt: "Or Email Address for Contact",
    btn_quick_go: "Continue to Submit Request",
    portal_tagline: "Submit a new support request or follow up on your existing tickets",
    nav_new_ticket: "New Complaint",
    nav_my_tickets: "My Complaints",
    sec_contact_info: "Your Contact Details for This Ticket",
    lbl_phone_short: "Phone / WhatsApp",
    lbl_email_short: "Email Address",
    lbl_pref_contact: "Preferred Contact Method",
    opt_phone: "Phone Call",
    opt_whatsapp: "WhatsApp Message",
    opt_email: "Email",
    lbl_complaint_subj: "Subject",
    ph_complaint_subj: "e.g. Order arrived damaged / Charged twice on card",
    lbl_order_no: "Order or Invoice # (Optional)",
    lbl_complaint_body: "Issue Description",
    ph_complaint_body: "Describe what happened clearly so the right team can assist you promptly...",
    lbl_photo_opt: "Attach Product, Box, or Issue Photo (Optional)",
    upload_click_txt: "Click to choose a photo or drag & drop here",
    upload_sub_txt: "Product photo, shipping box, or error screenshot (JPG, PNG, WEBP)",
    btn_remove: "Remove",
    btn_submit_complaint: "Submit Complaint",
    btn_track_now: "Track My Complaint",
    btn_new_another: "Submit Another Complaint",
  },
};

function tr(key) {
  const lang = getUiLang();
  return (CUST_I18N[lang] && CUST_I18N[lang][key]) || CUST_I18N.ar[key] || key;
}

let activeSubView = "new";
let selectedFile = null;
let selectedThumbUrl = null;
let selectedHiResUrl = null;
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

function applyCustomerLanguage(lang) {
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
  syncSessionUI();
}

function setCustomerSubView(view) {
  activeSubView = view === "mine" ? "mine" : "new";
  document.querySelectorAll(".cnav-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.cview === activeSubView);
  });
  document.getElementById("cviewNewTicket").hidden = activeSubView !== "new";
  document.getElementById("cviewMyTickets").hidden = activeSubView !== "mine";
  if (activeSubView === "mine") {
    renderMyTickets();
  }
}

async function syncSessionUI() {
  const session = TriageStore.getCustomerSession();
  const authView = document.getElementById("customerAuthView");
  const appView = document.getElementById("customerAppView");
  const userBadge = document.getElementById("custUserBadge");
  const logoutBtn = document.getElementById("custLogoutBtn");

  if (!session) {
    authView.hidden = false;
    appView.hidden = true;
    userBadge.hidden = true;
    logoutBtn.hidden = true;
    return;
  }

  authView.hidden = true;
  appView.hidden = false;
  userBadge.hidden = false;
  logoutBtn.hidden = false;

  const firstChar = (session.name || "U").trim().charAt(0).toUpperCase();
  document.getElementById("custAvatarInitial").textContent = firstChar;
  document.getElementById("custUserDisplayName").textContent = session.name;
  document.getElementById("welcomeHeading").textContent = isEnUI()
    ? `Hello, ${session.name}`
    : `أهلاً بك، ${session.name}`;

  const phEl = document.getElementById("formPhone");
  const emEl = document.getElementById("formEmail");
  if (phEl && !phEl.value) phEl.value = session.phone || "";
  if (emEl && !emEl.value) emEl.value = session.email || "";

  await renderMyTickets();
}

async function renderMyTickets() {
  const session = TriageStore.getCustomerSession();
  if (!session) return;
  const all = await TriageStore.getAllTickets();
  const mine = TriageStore.getTicketsForCustomer(session, all);
  const countEl = document.getElementById("myTicketsCount");
  if (countEl) countEl.textContent = String(mine.length);

  const box = document.getElementById("myTicketsContainer");
  if (!box) return;
  const en = isEnUI();

  if (!mine.length) {
    box.innerHTML = `
      <div class="card card-pad" style="text-align:center;padding:48px 20px;">
        <h3 style="margin:0 0 8px;">${en ? "You have no submitted complaints yet" : "لا توجد شكاوى مسجلة بحسابك حتى الآن"}</h3>
        <p style="margin:0 auto 18px;color:var(--text-soft);max-width:400px;">${
          en
            ? "Once you submit a support request, you can track its progress and read official replies here."
            : "بمجرد إرسال شكوى جديدة ستظهر هنا لمتابعة حالتها واستلام رد فريق الدعم مباشرة."
        }</p>
        <button type="button" class="btn btn-primary" id="emptyStartNewBtn">${en ? "Submit a Complaint" : "تقديم شكوى جديدة"}</button>
      </div>
    `;
    document.getElementById("emptyStartNewBtn")?.addEventListener("click", () => setCustomerSubView("new"));
    return;
  }

  const locale = en ? "en-US" : "ar-EG";
  box.innerHTML = mine
    .map((t) => {
      const hasAgentReply = (t.messages || []).some((m) => m.sender === "agent") || Boolean(t.official_reply);
      const isResolved = t.status === "RESOLVED";
      const dept = en ? t.assigned_department : t.category_ar;
      const dateStr = t.timestamp
        ? new Date(t.timestamp).toLocaleString(locale, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })
        : "";

      let statusBadge = `<span class="badge badge-MEDIUM"><span class="b-dot"></span>${en ? "Under Review" : "قيد المراجعة"}</span>`;
      if (isResolved) {
        statusBadge = `<span class="badge badge-OK"><span class="b-dot"></span>${en ? "Resolved ✓" : "تم الحل ✓"}</span>`;
      } else if (hasAgentReply || t.status === "REPLIED") {
        statusBadge = `<span class="badge badge-OK"><span class="b-dot"></span>${en ? "Reply Received" : "تم الرد من الدعم"}</span>`;
      }

      const publicMessages = (t.messages || []).filter((m) => m.sender !== "note");
      const threadHtml = publicMessages
        .map((m) => {
          const isAgent = m.sender === "agent";
          const mTime = m.timestamp
            ? new Date(m.timestamp).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })
            : "";
          const mLang = detectLanguage(m.text || "");
          return `
            <div class="msg-bubble ${isAgent ? "from-agent" : ""}">
              <div class="msg-head">
                <span>${isAgent ? `✓ ${escapeHtml(m.author || (en ? "Customer Support" : "موظف خدمة العملاء"))}` : escapeHtml(m.author || session.name)}</span>
                <span class="mono"><bdi dir="ltr">${escapeHtml(mTime)}</bdi></span>
              </div>
              <div dir="${mLang === "en" ? "ltr" : "rtl"}">${formatReplyHtml(m.text || "", mLang)}</div>
            </div>
          `;
        })
        .join("");

      const attachmentThumb = t.attachment_url
        ? `<div style="margin-top:8px;display:flex;align-items:center;gap:10px;">
             <img src="${t.attachment_url}" class="upload-thumb" alt="Attachment" />
             <span style="font-size:0.78rem;color:var(--text-soft);">${en ? "Attached photo included with ticket" : "تم إرفاق صورة مع الشكوى"}</span>
           </div>`
        : "";

      const csatSection =
        hasAgentReply && !isResolved
          ? `<div class="csat-bar">
               <span style="font-size:0.82rem;font-weight:600;">${en ? "Was your issue resolved? Rate our support:" : "هل تم حل مشكلتك؟ قيّم الخدمة لإغلاق التذكرة:"}</span>
               <div style="display:flex;gap:6px;flex-wrap:wrap;">
                 ${[5, 4, 3, 2, 1]
                   .map(
                     (stars) =>
                       `<button type="button" class="star-btn rate-ticket-btn" data-tid="${escapeHtml(t.ticket_id)}" data-stars="${stars}">${"★".repeat(stars)}</button>`
                   )
                   .join("")}
               </div>
             </div>`
          : isResolved && t.csat_rating
          ? `<div class="csat-bar" style="color:var(--emerald-fg);font-size:0.82rem;font-weight:600;">
               <span>✓ ${en ? "You marked this request as resolved" : "تم تأكيد حل المشكلة وتقييم الخدمة"}</span>
               <span>${"★".repeat(t.csat_rating)}</span>
             </div>`
          : "";

      return `
        <article class="my-ticket-card">
          <div class="my-ticket-top">
            <div style="display:flex;align-items:center;gap:9px;flex-wrap:wrap;">
              <span class="mono" style="font-weight:700;color:var(--primary);"><bdi dir="ltr">${escapeHtml(t.ticket_id)}</bdi></span>
              ${t.order_number ? `<span class="badge mono" style="background:var(--bg-muted);"><bdi dir="ltr">${escapeHtml(t.order_number)}</bdi></span>` : ""}
              ${statusBadge}
            </div>
            <span class="mono" style="font-size:0.76rem;color:var(--text-soft);"><bdi dir="ltr">${escapeHtml(dateStr)}</bdi></span>
          </div>

          <h3 style="margin:0 0 4px;font-size:1.03rem;" dir="auto">${escapeHtml(t.subject)}</h3>
          <div style="font-size:0.80rem;color:var(--text-soft);">
            ${en ? `Assigned Department: ${dept} · Expected response within ${t.sla_target_hours}h` : `القسم المختص: ${dept} · مهلة الرد المتوقعة خلال ${t.sla_target_hours} ساعات`}
          </div>

          <div class="progress-steps-3">
            <div class="pstep done">
              <div class="pstep-line"></div>
              <span class="pstep-txt">${en ? "1. Request Received" : "1. تم استلام الشكوى"}</span>
            </div>
            <div class="pstep ${hasAgentReply || isResolved ? "done" : "active"}">
              <div class="pstep-line"></div>
              <span class="pstep-txt">${en ? "2. With Specialist Team" : "2. قيد المراجعة بالقسم المختص"}</span>
            </div>
            <div class="pstep ${isResolved ? "done" : hasAgentReply ? "active" : ""}">
              <div class="pstep-line"></div>
              <span class="pstep-txt">${en ? "3. Official Reply & Resolution" : "3. الرد وحل المشكلة"}</span>
            </div>
          </div>

          ${attachmentThumb}
          <div class="thread-list">${threadHtml}</div>

          ${
            !isResolved
              ? `<div style="display:flex;gap:8px;margin-top:12px;">
                   <input type="text" class="input followup-input" data-tid="${escapeHtml(t.ticket_id)}" dir="auto" placeholder="${
                     en ? "Write a follow-up message..." : "اكتب رداً أو توضيحاً إضافياً لموظف الدعم..."
                   }" />
                   <button type="button" class="btn followup-send-btn" data-tid="${escapeHtml(t.ticket_id)}">${en ? "Send" : "إرسال"}</button>
                 </div>`
              : ""
          }
          ${csatSection}
        </article>
      `;
    })
    .join("");

  // Follow-up message handler
  box.querySelectorAll(".followup-send-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const tid = btn.dataset.tid;
      const inp = box.querySelector(`.followup-input[data-tid="${tid}"]`);
      const text = (inp?.value || "").trim();
      if (!text) return;
      await TriageStore.updateTicket(
        tid,
        (rec) => {
          rec.messages = rec.messages || [];
          rec.messages.push({
            id: `m_${Date.now()}`,
            sender: "customer",
            author: session.name,
            text,
            timestamp: new Date().toISOString(),
          });
          if (rec.status === "REPLIED") rec.status = "IN_PROGRESS";
          return rec;
        },
        "CUSTOMER_FOLLOWUP"
      );
      renderMyTickets();
      pushToast(en ? "Your reply was sent to support." : "تم إرسال رسالتك لموظف الدعم.");
    });
  });

  // CSAT rating & mark resolved handler
  box.querySelectorAll(".rate-ticket-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const tid = btn.dataset.tid;
      const stars = Number(btn.dataset.stars) || 5;
      await TriageStore.updateTicket(
        tid,
        (rec) => {
          rec.status = "RESOLVED";
          rec.csat_rating = stars;
          return rec;
        },
        "TICKET_RESOLVED"
      );
      renderMyTickets();
      pushToast(en ? "Thank you for rating our support!" : "شكراً لتقييمك! تم إغلاق الشكوى بنجاح.");
    });
  });
}

function clearPhotoSelection() {
  selectedFile = null;
  selectedThumbUrl = null;
  selectedHiResUrl = null;
  const inp = document.getElementById("formPhotoInput");
  if (inp) inp.value = "";
  document.getElementById("uploadPreviewRow").hidden = true;
  document.getElementById("uploadDropArea").hidden = false;
}

function handleCustomerPhoto(file) {
  if (!file || !file.type.startsWith("image/")) return;
  selectedFile = file;
  Promise.all([downscaleImageFile(file, 480, 0.85), downscaleImageFile(file, 960, 0.89)])
    .then(([thumb, hires]) => {
      selectedThumbUrl = thumb;
      selectedHiResUrl = hires;
      document.getElementById("uploadThumbImg").src = thumb;
      document.getElementById("uploadFileName").textContent = file.name;
      const kb = (file.size / 1024).toFixed(1);
      document.getElementById("uploadFileSize").textContent = `${kb} KB`;
      document.getElementById("uploadDropArea").hidden = true;
      document.getElementById("uploadPreviewRow").hidden = false;
    })
    .catch(() => {});
}

function initCustomerPortal() {
  syncThemeBtnLabel = initSharedTheme("themeToggleBtn", "themeLabel");

  document.getElementById("langToggleBtn")?.addEventListener("click", () => {
    applyCustomerLanguage(isEnUI() ? "ar" : "en");
  });

  // Auth mode switcher
  document.querySelectorAll("#authModeTabs .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#authModeTabs .seg-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const mode = btn.dataset.authMode;
      document.getElementById("registerForm").hidden = mode !== "register";
      document.getElementById("loginForm").hidden = mode !== "login";
      document.getElementById("quickContactForm").hidden = mode !== "quick";
    });
  });

  // Mode A: Register
  document.getElementById("registerForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("regError");
    const name = document.getElementById("regName").value.trim();
    const phone = document.getElementById("regPhone").value.trim();
    const email = document.getElementById("regEmail").value.trim();
    const password = document.getElementById("regPassword").value;

    if (name.length < 2 || (!phone && !email)) {
      errEl.textContent = isEnUI() ? "Please enter your name, phone number, and email." : "يرجى إدخال الاسم ورقم الموبايل والبريد الإلكتروني.";
      errEl.hidden = false;
      return;
    }
    errEl.hidden = true;
    await TriageStore.registerCustomer({ name, email, phone, password });
    syncSessionUI();
  });

  // Mode B: Sign In
  document.getElementById("loginForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("loginError");
    const idVal = document.getElementById("loginIdentifier").value.trim();
    const pwVal = document.getElementById("loginPassword").value;
    const res = await TriageStore.signInCustomer(idVal, pwVal);
    if (!res.ok) {
      errEl.textContent =
        res.reason === "wrong_password"
          ? (isEnUI() ? "Incorrect password." : "كلمة المرور غير صحيحة.")
          : (isEnUI() ? "No account found with this email/phone. Please create an account first." : "لا يوجد حساب مسجل بهذا الرقم أو البريد؛ يمكنك إنشاء حساب جديد في ثوانٍ.");
      errEl.hidden = false;
      return;
    }
    errEl.hidden = true;
    syncSessionUI();
  });

  // Mode C: Quick Contact without account
  document.getElementById("quickContactForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const errEl = document.getElementById("quickError");
    const name = document.getElementById("quickName").value.trim();
    const phone = document.getElementById("quickPhone").value.trim();
    const email = document.getElementById("quickEmail").value.trim();
    if (name.length < 2 || (!phone && !email)) {
      errEl.textContent = isEnUI()
        ? "Please enter your name and at least a phone number or email so we can contact you."
        : "يرجى كتابة الاسم مع رقم الموبايل أو البريد الإلكتروني للتواصل معك.";
      errEl.hidden = false;
      return;
    }
    errEl.hidden = true;
    TriageStore.startGuestSession({ name, email, phone });
    syncSessionUI();
  });

  // Logout
  document.getElementById("custLogoutBtn")?.addEventListener("click", () => {
    TriageStore.signOutCustomer();
    document.getElementById("formPhone").value = "";
    document.getElementById("formEmail").value = "";
    syncSessionUI();
  });

  // Customer Sub-navigation (New Ticket | My Tickets)
  document.querySelectorAll(".cnav-btn").forEach((btn) => {
    btn.addEventListener("click", () => setCustomerSubView(btn.dataset.cview));
  });

  // Upload Photo handlers
  const dropArea = document.getElementById("uploadDropArea");
  const photoInput = document.getElementById("formPhotoInput");
  dropArea?.addEventListener("click", () => photoInput?.click());
  photoInput?.addEventListener("change", (e) => handleCustomerPhoto(e.target.files[0]));
  document.getElementById("removePhotoBtn")?.addEventListener("click", clearPhotoSelection);

  dropArea?.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropArea.classList.add("dragover");
  });
  dropArea?.addEventListener("dragleave", () => dropArea.classList.remove("dragover"));
  dropArea?.addEventListener("drop", (e) => {
    e.preventDefault();
    dropArea.classList.remove("dragover");
    if (e.dataTransfer?.files?.length) handleCustomerPhoto(e.dataTransfer.files[0]);
  });

  // Submit New Complaint
  document.getElementById("submitComplaintForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const session = TriageStore.getCustomerSession();
    if (!session) return;
    const en = isEnUI();
    const errBox = document.getElementById("complaintFormError");

    const phone = document.getElementById("formPhone").value.trim();
    const email = document.getElementById("formEmail").value.trim();
    const pref = document.getElementById("formPrefContact").value;
    const subj = document.getElementById("formSubject").value.trim();
    const orderNo = document.getElementById("formOrderNo").value.trim();
    const body = document.getElementById("formBody").value.trim();

    if (!phone && !email) {
      errBox.textContent = en
        ? "Please provide a phone number or email address so our support specialist can reach you."
        : "يرجى إدخال رقم هاتف أو بريد إلكتروني للتواصل معك بشأن الشكوى.";
      errBox.hidden = false;
      return;
    }
    if (subj.length < MIN_SUBJECT_CHARS) {
      errBox.textContent = en
        ? `Please enter a brief subject (at least ${MIN_SUBJECT_CHARS} characters).`
        : `يرجى كتابة عنوان واضح للشكوى (${MIN_SUBJECT_CHARS} أحرف على الأقل).`;
      errBox.hidden = false;
      return;
    }
    if (body.length < MIN_BODY_CHARS) {
      errBox.textContent = en
        ? `Please describe your issue in more detail (at least ${MIN_BODY_CHARS} characters).`
        : `يرجى كتابة تفاصيل المشكلة بوضوح (${MIN_BODY_CHARS} حرفاً على الأقل).`;
      errBox.hidden = false;
      return;
    }
    errBox.hidden = true;

    const btn = document.getElementById("submitComplaintBtn");
    btn.disabled = true;
    btn.textContent = en ? "Submitting your request..." : "جاري تسجيل وإرسال شكواك...";

    const tId = await TriageStore.nextTicketId();
    const decision = await runFullBrowserPipeline(
      tId,
      subj,
      body,
      selectedFile,
      selectedThumbUrl,
      selectedHiResUrl,
      true,
      null,
      liveDeskSessionMemory
    );

    const nowIso = new Date().toISOString();
    decision.customer_id = session.id;
    decision.customer_name = session.name;
    decision.customer_phone = phone;
    decision.customer_email = email;
    decision.preferred_contact = pref;
    decision.order_number = orderNo;
    decision.attachment_url = selectedHiResUrl || selectedThumbUrl || null;
    decision.attachment_name = selectedFile ? selectedFile.name : null;
    decision.status = "OPEN";
    decision.csat_rating = null;
    decision.sla_deadline_iso = new Date(Date.now() + (decision.sla_target_hours || 12) * 3600000).toISOString();
    decision.messages = [
      {
        id: `m_${Date.now()}`,
        sender: "customer",
        author: session.name,
        text: body,
        timestamp: nowIso,
      },
    ];

    await TriageStore.saveTicket(decision, "TICKET_CREATED");

    // Reset form & show clean confirmation receipt
    document.getElementById("formSubject").value = "";
    document.getElementById("formOrderNo").value = "";
    document.getElementById("formBody").value = "";
    clearPhotoSelection();
    btn.disabled = false;
    btn.textContent = tr("btn_submit_complaint");

    document.getElementById("submitComplaintForm").hidden = true;
    document.getElementById("submissionSuccessBox").hidden = false;
    const deptName = en ? decision.assigned_department : decision.category_ar;
    document.getElementById("successTitle").textContent = en
      ? `Complaint Registered (${decision.ticket_id})`
      : `تم استلام شكواك بنجاح (${decision.ticket_id})`;
    document.getElementById("successSub").textContent = en
      ? `Your request has been routed directly to ${deptName}. Our team will reply here and reach out via your contact details within ${decision.sla_target_hours} hours.`
      : `تم توجيه شكواك مباشرة إلى قسم (${deptName})، وسيتم الرد عليك هنا والتواصل معك خلال ${decision.sla_target_hours} ساعات كحد أقصى.`;

    renderMyTickets();
  });

  document.getElementById("goToMyTicketsBtn")?.addEventListener("click", () => {
    document.getElementById("submissionSuccessBox").hidden = true;
    document.getElementById("submitComplaintForm").hidden = false;
    setCustomerSubView("mine");
  });

  document.getElementById("sendAnotherBtn")?.addEventListener("click", () => {
    document.getElementById("submissionSuccessBox").hidden = true;
    document.getElementById("submitComplaintForm").hidden = false;
  });

  // Real-time sync when employee replies from /dashboard!
  TriageStore.onSync((ev) => {
    renderMyTickets();
    if (ev?.type === "AGENT_REPLIED") {
      pushToast(isEnUI() ? "A support specialist just replied to your complaint!" : "وصل رد جديد من خدمة العملاء على شكواك!");
    }
  });

  applyCustomerLanguage(getUiLang());
  tryInitBrowserTransformers();
}

initCustomerPortal();
