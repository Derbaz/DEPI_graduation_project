# TriageOS — Enterprise Bilingual Multimodal Customer Support Triage & Policy-Grounded RAG Platform

**Digital Egypt Pioneers Initiative (DEPI) · Ministry of Communications & Information Technology (MCIT) · I LEARN ACADEMY**  
**Supervised by:** Eng. Mahmoud Talaat  
**Project Team:** Abdullah Derbaz · Amir Roshdy · Mahmoud Hassanien · Asaf Adel · Abdelmonem · Fadi Hosny · Hassan Badr

### Official Graduation Deliverables
- **Live Cloud Web Platform (24/7 Arabic RTL & English LTR):** https://depi-smart-support-ai.web.app
- **Unified Deliverables & Video Demo Portal:** https://depi-smart-support-ai.web.app/submission
- **Project Documentation (Project Planning, Stakeholder Analysis, Database ERD, UI/UX):**
  - **PDF Report:** https://depi-smart-support-ai.web.app/docs/DEPI_Project_Documentation.pdf
  - **Markdown Specification:** [`docs/PROJECT_DOCUMENTATION.md`](docs/PROJECT_DOCUMENTATION.md)
- **Final 21-Slide Presentation Deck:**
  - **Direct PDF:** https://depi-smart-support-ai.web.app/docs/DEPI_Graduation_Presentation.pdf
  - **PowerPoint & Demo Assets:** [`presentation/`](presentation/)
- **Video Demonstration (1080p MP4 Walkthrough):** https://depi-smart-support-ai.web.app/docs/TriageOS_Demo_Walkthrough.mp4

---

## Overview

**TriageOS** is an end-to-end bilingual (**Arabic + English**) multimodal AI customer support intelligence platform built to automate ticket routing, priority escalation, visual attachment inspection, pixel-level error OCR, duplicate outage clustering, and policy-grounded agent reply drafting — with calibrated human-in-the-loop safety guardrails.

### Core Capabilities

1. **Supervised + Semantic Bilingual NLP Routing (`Arabic` + `English`)**
   - Unified 6-department enterprise taxonomy (`TECHNICAL_SUPPORT`, `BILLING_AND_PAYMENTS`, `ORDER_AND_SHIPPING`, `RETURNS_AND_REFUNDS`, `ACCOUNT_AND_GENERAL`, `PRODUCT_AND_SALES`) with automated `P0`–`P3` SLA assignment.
   - **Language-Routed Dual-Head Calibrated `LinearSVC` (`src/nlp_engine/bilingual_estimator.py`)** trained on **43,491 real tickets** across four public datasets (`Bitext`, `Tobi-Bueck`, `ShazaAly/suplyd-arabic-intents-dataset-v1` Egyptian Arabic E-Commerce, and `SinaLab/ArBanking77` MSA/Levant Arabic Support), paired with fine-tuned **XLM-RoBERTa (`xlm-roberta-base`)** and **`multilingual-e5-small`**.
   - **In-Browser Runtime:** Combines a disjoint-alphabet 17-prototype cross-lingual semantic engine (`100%` / `24/24` AR ↔ EN routing parity) with compact data-trained Arabic Word + Character N-gram `LinearSVC` weights (`web_public/models/arabic_svm_head.json`), negation/gratitude detection, and gibberish/vague human-review guardrails.

2. **Self-Hosted Multimodal Vision Inspection & Real Pixel OCR**
   - **Browser / Edge (`Web Worker`):** Self-hosted `5.14 MB` FP32 **Apple MobileViT-XXS ONNX** backbone + regularized visual defect head (`< 28 MB` RAM, `~18 ms` warm inference, zero external HuggingFace CDN dependency) paired with real **`Tesseract.js`** pixel OCR.
   - **Python Backend:** **CLIP ViT-B/32** (14 positive-class OOD filtering prompts) + **MobileNetV3 ONNX (`16.03 MB`)** ensemble paired with **`EasyOCR` / Windows OCR**.
   - **Safety Gate:** Enforces a strict `65%` visual confidence threshold, filters out-of-distribution uploads (cats, random photos, moiré patterns) so unrelated attachments never hijack ticket routing, and triggers `P0 CRITICAL` escalation with mandatory written rationale when visual parcel damage (`>= 65%`) contradicts or confirms customer text.

3. **Zero-Hallucination Policy-Grounded RAG & Duplicate Incident Clustering**
   - Retrieves verified clauses (`POL-TECH-04`, `POL-BIL-01`, `POL-RET-01`, etc.) from bilingual Markdown knowledge bases (`data/knowledge_base/`) via `FAISS` / L2-normalized inner-product search and drafts ready-to-send Arabic or English responses tailored to the detected sub-intent.
   - Configurable cosine similarity deduplication flags recurring mass-outage spikes across ticket streams without cross-contaminating live single-ticket sessions.

---

## Live Application Preview

| Live Triage Console (English LTR) | Live Triage Console (Arabic RTL) |
| :---: | :---: |
| ![English LTR Console](web_public/figures/06_live_triageos_en_ltr.png) | ![Arabic RTL Console](web_public/figures/05_live_triageos_ar_rtl.png) |

---

## Evaluation & Benchmarks

> **Methodological Distinction:** We strictly separate large-scale unseen external holdout evaluation (`0.00%` train-test text overlap) from internal functional diagnostic suites.

### 1. External Unseen Multilingual Holdout Benchmark (`N = 43,491` Harmonized Corpus → `6,391` Unseen Test Tickets)

- **Upstream Public Sources:** `Bitext` (`24,552` EN), `Tobi-Bueck` (`14,188` EN/DE), `ShazaAly/suplyd-arabic-intents-dataset-v1` (`3,179` Egyptian Arabic `ar-EG` E-Commerce), and `SinaLab/ArBanking77` (`1,572` Peer-Reviewed `ar-MSA` + `ar-PAL` Support).
- **Zero-Leakage Guarantee:** Preserves official author-published `test` splits for `Suplyd` and `ArBanking77` (`580` external unseen Arabic test tickets saved in [`data/eval/external_arabic_holdout_test.jsonl`](data/eval/external_arabic_holdout_test.jsonl)) and verifies **`0` overlapping normalized texts** between `train`/`val` (`37,100` rows) and `test` (`6,391` rows).

| Model / Unseen Holdout Slice | Test Samples (`N`) | Accuracy | Macro-F1 | Weighted-F1 | 95% Bootstrap CI (Macro-F1) | CPU Latency |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Language-Routed Calibrated LinearSVC — Overall** | **6,391** | **91.02%** | **0.9066** | **0.9105** | `[0.8995, 0.9137]` | `0.33 ms` |
| ↳ **English Unseen Holdout Slice (`Bitext + Tobi`)** | **4,903** | **95.53%** | **0.9451** | **0.9555** | `[0.9378, 0.9513]` | `0.31 ms` |
| ↳ **Official External Arabic Holdout (`Suplyd + ArBanking77`)** | **580** | **81.03%** | **0.7448** | **0.8019** | `[0.6961, 0.7981]` | `0.36 ms` |
| &nbsp;&nbsp;&nbsp;• `SinaLab/ArBanking77` Dialectal (`ar-PAL`) | 191 | **82.20%** | — | 0.8160 |Official Test Split | `0.35 ms` |
| &nbsp;&nbsp;&nbsp;• `SinaLab/ArBanking77` Standard (`ar-MSA`) | 179 | **81.56%** | — | 0.8032 | Official Test Split | `0.35 ms` |
| &nbsp;&nbsp;&nbsp;• `ShazaAly/Suplyd` Egyptian E-Commerce (`ar-EG`) | 210 | **79.52%** | — | 0.7841 | Official Test Split | `0.37 ms` |
| **Fine-Tuned XLM-RoBERTa Base (`notebooks/Colab_1_*.ipynb`)** | **5,811** | **90.78%** | **0.9022** | **0.9078** | `[0.8945, 0.9098]` | `34.50 ms` |
| **Class-Balanced Logistic Regression (`Word + Char TF-IDF`)** | **6,391** | **89.41%** | **0.8903** | **0.8952** | `[0.8834, 0.8973]` | `0.29 ms` |
| **Majority Class Baseline (`DummyClassifier`)** | **6,391** | **21.61%** | **0.0592** | **0.0768** | `[0.0568, 0.0615]` | `0.03 ms` |

### 2. Internal Cross-Lingual & Multimodal Functional Diagnostic Suites

| Diagnostic Suite | Scope | Score | Purpose |
| :--- | :---: | :---: | :--- |
| **Paired Cross-Lingual Parity Suite** | `24` AR ↔ EN Ticket Pairs (`48` Tickets) | **100% (`24/24`)** | Verifies identical department routing across languages (`< 0.5%` confidence delta) |
| **Arabic Negation & Edge-Case Suite** | `data/eval/arabic_holdout_benchmark.jsonl` | **100% (`24/24`)** | Functional regression test for colloquial phrasing, negation, and gratitude |
| **Multimodal Vision & OOD Stress Test** | `35` Real Photos (`13` in [`presentation/demo_test_images/`](presentation/demo_test_images/)) | **97.1% (`34/35`) / 100% (`13/13` Demo)** | Damaged cartons, intact Kraft/Noon parcels, HTTP `401`/`502`/`504` OCR screenshots, invoices, and OOD cat/zebra rejections |
| **Automated Contract & Guardrail Audit** | `tests/test_pipeline_contract.py` + `tests/run_full_audit.py` | **100% (`17/17` Checks)** | Schema validation, external Arabic holdout audit, empty/gibberish rejection, OOD neutralization, FastAPI endpoints |

| Model Comparison (95% CI) | Confusion Matrix & Calibration Curve |
| :---: | :---: |
| ![Model Comparison](reports/figures/03_model_comparison_ci.png) | ![Confusion and Calibration](reports/figures/04_confusion_and_calibration.png) |

---

## Repository Structure

```text
DEPI_graduation_project/
├── configs/
│   └── taxonomy.json                         # Unified 6-department taxonomy mapping Bitext, Tobi, Suplyd & ArBanking77
├── data/
│   ├── eval/
│   │   ├── external_arabic_holdout_test.jsonl # 580 official external unseen Arabic test tickets (Suplyd + ArBanking77)
│   │   └── arabic_holdout_benchmark.jsonl     # 24 internal functional diagnostic & negation test cases
│   ├── knowledge_base/                       # Bilingual Markdown support policies (AR & EN) for RAG
│   └── sample_tickets.jsonl                  # Sample bilingual customer support tickets
├── models/
│   ├── tfidf_baseline.joblib                 # Compressed Language-Routed Calibrated LinearSVC bundle (11.0 MB)
│   └── package_damage_onnx/                  # Trained MobileNetV3 ONNX package damage model (16.0 MB)
├── notebooks/
│   ├── Colab_1_Multilingual_XLM_RoBERTa_FineTuning.ipynb
│   ├── Colab_2_Package_Damage_Vision_Classifier.ipynb
│   ├── Local_EDA_and_Baseline_Analysis.ipynb
│   └── README.md                             # Step-by-step Colab GPU reproduction instructions
├── presentation/
│   ├── DEPI_Graduation_Presentation.pptx     # Native 16-slide English Widescreen PowerPoint
│   ├── DEPI_Graduation_Presentation.pdf      # High-resolution 16-page English PDF export
│   └── demo_test_images/                     # 13 verified compressed test images (damaged/intact boxes, OCR, OOD)
├── reports/
│   ├── eda_and_benchmark_report.json         # Full evaluation metrics, 95% CIs & per-language slice report
│   └── figures/                              # High-DPI EDA & model evaluation plots (EN + AR + DE)
├── src/
│   ├── contracts.py                          # Typed dataclasses / single source of truth schemas
│   ├── config.py                             # Environment & feature-flag configuration
│   ├── pipeline.py                           # End-to-end multimodal triage orchestrator
│   ├── data_pipeline/                        # Text normalization, zero-leakage multi-dataset builder & evaluator
│   ├── nlp_engine/                           # LanguageRoutedLinearSVC, XLM-RoBERTa, E5 encoder & classifier
│   ├── vision_triage/                        # CLIP + MobileNetV3 ONNX inspector & OCR extractor
│   └── rag_clustering/                       # Policy-grounded RAG reply drafter & outage clustering
├── api/
│   └── main.py                               # FastAPI REST endpoints (/api/v1/health, /api/v1/triage, /api/v1/nlp/analyze)
├── app/
│   └── streamlit_app.py                      # Local Python Streamlit Operations Console
├── web_public/                               # Cloud/Edge Web Application (deployed on Firebase Hosting)
│   ├── index.html                            # Enterprise Swiss-Grid bilingual console (AR RTL <-> EN LTR)
│   ├── presentation.html                     # Hosted interactive 16-slide presentation deck
│   ├── app.v9.js                             # Cross-lingual semantic + trained Arabic LinearSVC runtime & RAG UI
│   ├── worker.v9.js                          # Web Worker running ONNX Runtime Web (MobileViT-XXS)
│   ├── styles.v9.css                         # Responsive desktop & mobile stylesheet
│   └── models/                               # Self-hosted MobileViT-XXS ONNX (5.14 MB) + Arabic SVM & vision heads
├── tests/
│   ├── test_pipeline_contract.py             # Unit & contract integration tests
│   └── run_full_audit.py                     # Portable 11-point end-to-end multimodal & external Arabic audit
├── firebase.json                             # Firebase Hosting configuration & immutable model cache headers
├── requirements.txt                          # Local Python dependencies
├── requirements-colab.txt                    # Google Colab GPU fine-tuning dependencies
└── run_app.bat                               # One-click Windows launcher for local Streamlit UI
```

---

## Quickstart (Local Setup)

### 1. Run the Python Backend, Automated Tests & Streamlit UI

```powershell
# 1. Create and activate virtual environment
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt

# 2. Run unit tests & 11-point full multimodal + external Arabic holdout audit
.\.venv\Scripts\python -m unittest discover -s tests -v
.\.venv\Scripts\python tests/run_full_audit.py

# 3. Retrain & reproduce all benchmarks from Hugging Face public datasets
.\.venv\Scripts\python -m src.data_pipeline.dataset_builder

# 4. Launch FastAPI REST server (http://127.0.0.1:8000/docs)
.\.venv\Scripts\uvicorn api.main:app --reload

# 5. Launch local Streamlit Operations Console
.\.venv\Scripts\streamlit run app/streamlit_app.py
```

### 2. Run the Self-Hosted Edge Web App (`web_public/`) Locally

```powershell
python -m http.server 8080 --directory web_public
```
Then open `http://localhost:8080` (triage app) or `http://localhost:8080/presentation.html` (16-slide interactive deck).

### 3. Reproduce GPU Fine-Tuning on Google Colab

- **NLP (`xlm-roberta-base`):** Open [`notebooks/Colab_1_Multilingual_XLM_RoBERTa_FineTuning.ipynb`](notebooks/Colab_1_Multilingual_XLM_RoBERTa_FineTuning.ipynb) on a Colab T4 GPU and run all cells.
- **Vision (`MobileNetV3 Large -> ONNX`):** Open [`notebooks/Colab_2_Package_Damage_Vision_Classifier.ipynb`](notebooks/Colab_2_Package_Damage_Vision_Classifier.ipynb) and run all cells.

---

## DEPI Graduation Project Team

Repository Collaborators:
- `@Derbaz`
- `@amiryaasser`
- `@mahmoudmohamedhassanien`
- `@Asaf-Adel`
- `@abdelmonem9000`
