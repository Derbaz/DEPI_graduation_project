# TriageOS — Official Project Documentation
**Enterprise Bilingual Multimodal Customer Support Triage, Vision Inspection, Real Pixel OCR & Policy-Grounded RAG Platform**

- **Program:** Digital Egypt Pioneers Initiative (**DEPI**) — Ministry of Communications & Information Technology (**MCIT**)
- **Training Partner:** **I LEARN ACADEMY** (`AI & Data Science Track`)
- **Supervisor:** **Eng. Mahmoud Talaat**
- **Project Team (7 Members):** Abdullah Derbaz · Amir Roshdy · Mahmoud Hassanien · Asaf Adel · Abdelmonem · Fadi Hosny · Hassan Badr
- **Live Cloud Application (24/7):** https://depi-smart-support-ai.web.app
- **Source Code Repository:** https://github.com/Derbaz/DEPI_graduation_project
- **Presentation Deck (PDF):** https://depi-smart-support-ai.web.app/docs/DEPI_Graduation_Presentation.pdf
- **Video Demonstration (MP4):** https://depi-smart-support-ai.web.app/docs/TriageOS_Demo_Walkthrough.mp4

---

## Table of Contents
1. [Project Planning](#1-project-planning)
2. [Stakeholder Analysis](#2-stakeholder-analysis)
3. [Database & Data Architecture Design](#3-database--data-architecture-design)
4. [UI/UX Design](#4-uiux-design)

---

## 1. Project Planning

### 1.1 Executive Vision & Scope
Modern e-commerce, fintech, and logistics support centers in MENA face four operational bottlenecks:
1. **Multilingual & Dialectal Noise:** Customers mix Egyptian Arabic (`ar-EG`), Modern Standard Arabic (`ar-MSA`), and English technical terms (`HTTP 504`, `charged twice`), while compound negations (*"Parcel arrived intact and not broken"*) break legacy keyword rules.
2. **Uninspected Image Attachments:** Crushed shipment photos stall in standard queues, whereas intact boxes or unrelated photos (cats, cars) can trigger false high-priority escalations if unchecked.
3. **LLM Hallucination Risk:** Open-ended generative chatbots invent unauthorized refund promises or SLA commitments.
4. **Silent Outage Spikes:** Concurrent technical failures (`HTTP 504`) are processed one-by-one rather than clustered into an early `P0` incident alert.

**TriageOS** delivers a unified **Dual-Runtime Multimodal AI Platform** (Python FastAPI Enterprise Backend + Serverless WebAssembly Cloud Edge) trained and evaluated on **43,491 real support tickets** (`0%` train-test overlap), achieving **91.02% overall text accuracy** (**95.53% English**, **81.03% unseen external Arabic**), **97.1% real-world vision accuracy**, and **18 ms in-browser vision inference**.

### 1.2 Agile 6-Phase Sprint Roadmap & Milestones

```mermaid
flowchart LR
    S1["Sprint 1 (Wk 1-2)\nProblem Discovery &\n43.5K Data Pipeline"] --> S2["Sprint 2 (Wk 3)\nBilingual NLP &\nXLM-R Fine-Tuning"]
    S2 --> S3["Sprint 3 (Wk 4)\nMobileViT / CLIP Vision\n& Real Pixel OCR"]
    S3 --> S4["Sprint 4 (Wk 5)\nFAISS Policy RAG &\nOutage Clustering"]
    S4 --> S5["Sprint 5 (Wk 6)\nDual-Runtime UI/UX\n& 5.14MB Web Worker"]
    S5 --> S6["Sprint 6 (Wk 7)\n11-Point QA Audit &\nCloud Deployment"]
```

| Sprint / Phase | Timeline | Key Engineering Deliverables | Verification Milestone |
| :--- | :--- | :--- | :--- |
| **Phase 1: Planning & Data Engineering** | Oct 20 – Nov 02 | Harmonize 4 public corpora (`Bitext`, `Tobi-Bueck`, `Suplyd AR-EG`, `ArBanking77`); deduplicate & enforce zero leakage (`N = 43,491`). | `0` overlapping normalized texts across `37,100` Train/Val & `6,391` Holdout Test. |
| **Phase 2: Bilingual NLP & Calibration** | Nov 03 – Nov 14 | Train `LanguageRoutedLinearSVC` (`Word+Char TF-IDF`), fine-tune `xlm-roberta-base` (`INT8 ONNX`), apply Platt & Temperature Scaling. | `91.02%` overall (`95.53%` EN · `81.03%` External AR) & `24/24` EN/AR parity. |
| **Phase 3: Computer Vision & Pixel OCR** | Nov 15 – Nov 25 | Build `Apple MobileViT-XXS ONNX` (`5.14 MB`) + `CLIP ViT-B/32` (14 positive prompts), OOD filter, and `Tesseract.js v5` / `EasyOCR`. | `97.1%` (`34/35`) real-world photo accuracy & `13/13` (`100%`) demo suite pass. |
| **Phase 4: Policy RAG & Clustering** | Nov 26 – Dec 03 | Index official EN/AR SLA clauses in `FAISS IndexFlatIP`; implement Cosine outage clustering (`>= 0.45`) & `2x2` Text×Image matrix. | `0%` policy hallucination + strict Live vs. Batch memory isolation. |
| **Phase 5: Bilingual SaaS UI/UX** | Dec 04 – Dec 10 | Engineer enterprise LTR/RTL workspace, `0ms` language & theme switch, non-blocking `Web Worker` (`< 28 MB` RAM, `18 ms`). | Mobile & desktop responsive UI with `<90px` compact mobile header. |
| **Phase 6: QA Hardening & Release** | Dec 11 – Dec 15 | Execute 11-point production QA audit, `17/17` automated unit/contract tests, Firebase Hosting CDN deploy & final documentation. | Live 24/7 cloud endpoint verified (`HTTP 200 OK`). |

### 1.3 Team Structure & Work Breakdown (7 Members)

| Team Member | Role & Module Ownership | Key Codebase Artifacts |
| :--- | :--- | :--- |
| **Abdullah Derbaz** | System Architecture, Cloud Edge Integration & End-to-End QA Lead | `src/pipeline.py`, `web_public/app.v9.js`, `web_public/worker.v9.js`, `firebase.json` |
| **Amir Roshdy** | Multi-Source Data Engineering & Zero-Leakage Corpus Pipeline | `src/data_pipeline/dataset_builder.py`, `configs/taxonomy.json`, `data/eval/` |
| **Mahmoud Hassanien** | Bilingual NLP Modeling (`LanguageRoutedLinearSVC` & Arabic Morphology) | `src/nlp_engine/bilingual_estimator.py`, `src/data_pipeline/arabic_normalizer.py` |
| **Asaf Adel** | Pre-Trained Transformer Fine-Tuning (`XLM-RoBERTa` & `Multilingual-E5`) | `src/nlp_engine/colab_finetune_xlmr.py`, `src/nlp_engine/classifier.py`, `notebooks/` |
| **Abdelmonem** | Computer Vision Parcel Inspection (`MobileViT-XXS` & `CLIP` OOD Gate) | `src/vision_triage/inspector.py`, `web_public/models/mobilevit.onnx` |
| **Fadi Hosny** | Real Pixel OCR Integration & `2x2` Multimodal Consistency Matrix | `src/vision_triage/win_ocr.ps1`, `Tesseract.js v5` / `EasyOCR` pipeline, `src/contracts.py` |
| **Hassan Badr** | Extractive Policy RAG (`FAISS`), Outage Clustering & API/UI Testing | `src/rag_clustering/rag_assistant.py`, `api/main.py`, `tests/run_full_audit.py` |

### 1.4 Risk Management Register

| Identified Technical Risk | Impact | Implemented Engineering Mitigation |
| :--- | :--- | :--- |
| **External Model-Hub Download Stalls (`270 MB`)** | High | Self-hosted `5.14 MB` FP32 `MobileViT-XXS ONNX` directly on Firebase Edge CDN (`-98%` download size, `18 ms` inference). |
| **INT8 Quantization Collapse on MobileViT** | High | Benchmarked dynamic INT8 (`1.8 MB`, collapsed on Swish activations) vs. FP32 (`5.14 MB`, `100%` demo accuracy); selected FP32. |
| **False Damage Alerts on Kraft Twine / Logos** | High | Fused 1000-class MobileViT logits with 8 fracture/border cues + `>= 65%` confidence gate (`0` false positives on intact boxes). |
| **Cross-Lingual Routing Drift (EN vs. AR)** | Medium | Trained `LanguageRoutedLinearSVC` with disjoint alphabet TF-IDF + light stemming -> `24/24` (`100%`) EN/AR parity. |
| **Generative Refund Hallucinations** | Critical | Replaced free-form LLM generation with deterministic Extractive Policy RAG bound to `POL-RET-01 .. POL-ACC-06`. |

---

## 2. Stakeholder Analysis

### 2.1 Stakeholder Matrix & Operational Value

| Stakeholder Group | Role / Relationship | Core Pain Points Today | How TriageOS Solves Their Needs | Interest / Influence |
| :--- | :--- | :--- | :--- | :--- |
| **1. End Customers (AR & EN)** | Primary External Users submitting complaints & photos | Slow response on damaged deliveries; repetitive follow-ups on double charges. | Instant routing to the right SLA queue (`P0: 2–6h`) in Egyptian Arabic, MSA, or English. | **High Interest / Medium Influence** |
| **2. L1 / L2 Support Agents** | Primary Internal Daily Operators of TriageOS | Manually reading thousands of tickets, opening attachments, and searching PDF policy manuals. | Receives pre-classified department, priority badge, OCR text, and 1-click Copy Policy RAG draft. | **High Interest / High Influence** |
| **3. Engineering & SRE Teams** | Technical Escalation Owners (`TECHNICAL_SUPPORT`) | Flooded with non-technical tickets or late to detect payment gateway `HTTP 504` outages. |Gibberish/OOD filtering blocks noise; Cosine clustering (`>= 0.45`) raises early `P0` outage alerts. | **High Interest / High Influence** |
| **4. Logistics & Claims Team** | Reverse-Logistics Owners (`RETURNS_AND_REFUNDS`) | Fraudulent or mistaken damage claims from intact parcels or unrelated images. | `2x2` Text×Image consistency matrix verifies physical damage (`>= 65%`) and blocks false `P0` alerts. | **High Interest / Medium Influence** |
| **5. Legal, QA & Compliance** | Governance & SLA Auditors | Liability from AI chatbots inventing unauthorized refund rules; unlogged automated decisions. | Extractive Policy RAG (`0%` hallucination) + mandatory `<65%` human-review gate + JSON audit trail. | **Medium Interest / High Influence** |
| **6. Support VP / Operations Execs** | Business Sponsors & Budget Owners | High Mean-Time-To-Resolution (MTTR), GPU cloud costs, and SLA breach penalties. | Zero-GPU CPU/Edge runtime (`0.33 ms` text, `18 ms` browser vision) reducing triage latency by `>95%`. | **Medium Interest / High Influence** |

---

## 3. Database & Data Architecture Design

### 3.1 Dual-Runtime Storage & Persistence Architecture
TriageOS enforces strict typed schemas (`src/contracts.py`) across **four storage layers**:
1. **Relational Operational Store (`PostgreSQL / SQLite Schema` — FastAPI Enterprise Backend):** Stores `customers`, `support_tickets`, `ticket_attachments`, `triage_decisions`, and `outage_clusters`.
2. **Vector Knowledge Store (`FAISS IndexFlatIP`):** Stores L2-normalized dense embeddings of bilingual approved company policies (`data/knowledge_base/company_policies_ar.md` & `company_policies_en.md`) and active session ticket embeddings for real-time Cosine outage clustering.
3. **Client-Side Edge Store (`Browser LocalStorage` + `CacheStorage`):** Persists live operator triage history (`triageos_saved_tickets_v9`, isolated from Tab 2 batch simulation) with 1-click JSON export, plus immutable caching of `mobilevit.onnx` (`5.14 MB`) and `arabic_svm_head.json` (`506 KB`).
4. **Curated Training & Holdout Benchmark Store (`Parquet / JSONL`):** `43,491` deduplicated tickets with immutable author-defined external Arabic holdout (`data/eval/external_arabic_holdout_test.jsonl`, `N = 580`).

### 3.2 Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
    CUSTOMERS ||--o{ SUPPORT_TICKETS : submits
    SUPPORT_TICKETS ||--o| TICKET_ATTACHMENTS : includes
    SUPPORT_TICKETS ||--|| TRIAGE_DECISIONS : produces
    POLICY_CLAUSES ||--o{ TRIAGE_DECISIONS : grounds_rag_reply
    OUTAGE_CLUSTERS ||--o{ TRIAGE_DECISIONS : groups_incident

    CUSTOMERS {
        string customer_id PK
        string preferred_lang "ar | en"
        string account_tier "standard | enterprise"
        datetime created_at
    }

    SUPPORT_TICKETS {
        string ticket_id PK "e.g. TCK-2050"
        string customer_id FK
        string subject "min 4 chars"
        text body "min 15 chars"
        string detected_language "ar-EG | ar-MSA | en"
        string normalized_hash "SHA256 dedup key"
        string session_scope "LIVE | BATCH_SANDBOX"
        datetime submitted_at
    }

    TICKET_ATTACHMENTS {
        string attachment_id PK
        string ticket_id FK
        string mime_type "image/jpeg | image/png | image/webp"
        string predicted_class "damaged_parcel | intact_parcel | screenshot | ood"
        float vision_confidence "0.00 - 1.00 (65% gate)"
        text extracted_ocr_text "Tesseract.js / EasyOCR"
        float ocr_confidence "0.00 - 1.00"
    }

    TRIAGE_DECISIONS {
        string decision_id PK
        string ticket_id FK
        string policy_id FK "POL-RET-01 .. POL-ACC-06"
        string cluster_id FK "nullable"
        string assigned_category "6 SLA departments"
        string priority_tier "P0_CRITICAL | P1_HIGH | P2_MEDIUM | P3_LOW"
        int target_sla_hours "2 | 4 | 6 | 8 | 12 | 24"
        float text_confidence "calibrated [0.09 - 0.95]"
        string multimodal_verdict "CONFIRMED | MISMATCH | VERIFIED_INTACT | INCONCLUSIVE"
        boolean needs_human_review "true if conf < 0.65 or mismatch"
        text decision_rationale "mandatory on P0 & human review"
        text grounded_reply_draft "BiDi-isolated EN or AR reply"
        float latency_ms
    }

    POLICY_CLAUSES {
        string policy_id PK "e.g. POL-RET-01"
        string department_code "6 unified categories"
        text clause_title_en
        text clause_title_ar
        text approved_bullets_en
        text approved_bullets_ar
        blob faiss_embedding_vec "384-d L2-normalized float32"
    }

    OUTAGE_CLUSTERS {
        string cluster_id PK
        string department_code
        int member_ticket_count "triggers P0 when >= 2"
        float max_cosine_similarity "threshold >= 0.45"
        boolean is_mass_outage
        datetime first_seen_at
    }
```

### 3.3 Unified API Data Contract (`POST /api/v1/triage` — `src/contracts.py`)
Every decision across both the Python FastAPI server and the Cloud Edge WebAssembly runtime conforms to the same deterministic JSON schema:
- **Inputs:** `ticket_id`, `subject`, `body`, optional `image_bytes` (`PNG/JPG/WEBP`), `enable_vision_ocr` (`bool`).
- **Invariants Enforced:**
  - `priority == "CRITICAL"` **always** includes a non-empty human-readable `decision_rationale`.
  - `text_confidence < 0.65` or `multimodal_verdict == "MISMATCH"` **always** forces `needs_human_review = true`.
  - `vision_confidence < 0.65` or `predicted_class == "ood"` **never** alters ticket department or priority.

---

## 4. UI/UX Design

### 4.1 Design Philosophy & Enterprise Design System
TriageOS was engineered as a **high-density, zero-clutter Enterprise Operations Console** (inspired by Linear, Stripe, and Vercel dashboards) avoiding decorative AI clichés:
- **Color System:**
  - *Light Mode:* Crisp `#F8FAFC` canvas, `#FFFFFF` elevated cards, `#E2E8F0` hairlines, `#0F172A` primary ink, semantic SLA badges (`P0` Crimson `#DC2626`, `P1` Amber `#D97706`, `P2` Blue `#2563EB`, `P3` Emerald `#059669`).
  - *Dark Mode:* `#09090B` obsidian zinc surface with `#18181B` cards and WCAG AA high-contrast text.
- **Typography:**
  - *English LTR:* `Inter` (`400/500/600/700`) for UI labels and policy prose.
  - *Arabic RTL:* `IBM Plex Sans Arabic` for crystal-clear Arabic legibility.
  - *Telemetry & IDs:* `JetBrains Mono` for ticket IDs (`TCK-2050`), SLA timers, confidence meters, and HTTP codes.

### 4.2 End-to-End 4-Step User Action Flow
![4-Step User Action Flow](../web_public/figures/08_user_journey_flow.png)

1. **Step 1 — Enter Complaint (`Incoming Ticket Composer`):** Operator selects one of 12 quick test scenarios or types a custom English/Arabic complaint. Live character counters keep the submit button locked until `Subject >= 4 chars` and `Body >= 15 chars` (preventing empty-form submissions).
2. **Step 2 — Attach Visual Evidence (`Parcel / Screenshot Dropzone`):** Optional drag-and-drop upload for parcel photos, cracked screens, error screenshots, or invoices. Client-side canvas automatically downscales `5+ MB` camera photos to `384px` (MobileViT Worker) and `1024px` (Tesseract OCR) so the main UI thread never freezes.
3. **Step 3 — Real-Time AI Triage Verdict:** Displays Assigned Department, Priority Badge (`P0–P3`), Target SLA Window (`2h–24h`), Calibrated Confidence Bar, `2x2` Multimodal Consistency Card, and explicit Written Decision Rationale.
4. **Step 4 — Policy-Grounded Reply & Audit Log:** Auto-expanding reply box (never clips bottom lines) with **1-Click Copy Draft**, expandable raw `JSON API Payload` inspector, and persistent `Saved Ticket Log` (`LocalStorage` + `Export JSON`).

### 4.3 Bidirectional `English LTR <-> Arabic RTL` Architecture & Live Screens

| English LTR Live Workspace | Arabic RTL Live Workspace (`0ms` Stateful Toggle) |
| :---: | :---: |
| ![English LTR Workspace](../web_public/figures/06_live_triageos_en_ltr.png) | ![Arabic RTL Workspace](../web_public/figures/05_live_triageos_ar_rtl.png) |

- **Zero-Reload Stateful Localization (`0ms`):** Clicking `العربية / English` in the top bar flips `document.documentElement.dir` (`ltr <-> rtl`), re-renders all 4 workspace tabs, AND re-localizes the currently active triage report and saved ticket table without losing state.
- **BiDi Token Isolation (`<bdi dir="ltr">`):** Technical tokens such as `TCK-AR-102`, `HTTP 401`, and `POL-RET-01` are wrapped in `<bdi dir="ltr">` containers while the reply card aligns dynamically to the detected ticket language — preventing broken parentheses or flipped periods.
- **Mobile-First Ergonomics:** Compact `<90px` header and horizontal pill tabs ensure the ticket composer appears immediately above the fold on `375px` mobile screens.
- **4-Tab Information Architecture:**
  1. `Ticket Triage Desk` (Live single-ticket multimodal triage & persistent log)
  2. `Batch Eval & Outage Detection` (Sandbox-isolated batch runner, mass-outage clustering & 24-pair EN/AR parity suite)
  3. `Benchmarks & Models` (Transparent comparison between Active Browser Engine and Offline Python `6,391`-ticket Holdout)
  4. `Approved Policy Base` (Side-by-side bilingual SLA clauses `POL-RET-01 .. POL-ACC-06`)
