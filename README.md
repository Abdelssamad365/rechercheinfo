# ReutersIR Studio — Intelligent Search Engine (Phase 1 & Phase 2)

An end-to-end Information Retrieval (IR) indexing, search, user-profiling, and model-evaluation studio built **100% from scratch** for the **Reuters-21578** collection.  
Engineered with a decoupled architecture: a **FastAPI** backend with transparent pure-Python IR/NLP/evaluation algorithms and a **React 19 + Vite 8 + Tailwind CSS v4** interactive studio & search portal.

> **Authors:** Mehdi BENZINEB & Abdelssamad Malek CHELIH — Information Retrieval (Semester 9, 2026–2027)

---

## Key Features

### Phase 1 — Administrator Indexing Workbench
- **100% From-Scratch NLP Engine**: Zero external NLP, XML/HTML parsing, or regex libraries (`no NLTK`, `no spaCy`, `no BeautifulSoup`, `no scikit-learn`, `no re`).
- **Dynamic & Reorderable NLP Pipeline**: Enable, disable, and reorder any of the 5 preprocessing stages (`tag_cleaning`, `normalisation`, `stopwords_removal`, `stemming`, `lemmatization`) with live step-by-step intermediate token tracing.
- **Multi-Model Vectorizer (4 Weighting Models)**:
  1. **BoW (Binary)**: $w(t, d) \in \{0, 1\}$
  2. **F (Raw Frequency)**: $w(t, d) = f(t, d)$
  3. **TF (Normalized Term Frequency)**: $w(t, d) = \frac{f(t, d)}{\max_{t' \in d} f(t', d)}$
  4. **TF-IDF**: $w(t, d) = \text{TF}(t, d) \times \text{IDF}(t)$ (supports both `log2(N / df(t))` for Phase 2 validation/evaluation and smoothed `log10(1 + N / df(t))`)
- **3 Physical Index Representations per Model**: Document-Term Matrix ($D \times V$), Term-Document Matrix ($V \times D$), and sparse Inverted Posting Lists ($t \mapsto [(doc\_id, weight), \dots]$) with precomputed squared L2 norms `doc_norms_sq`.
- **Deep Recursive RAM Profiler**: Traverses nested Python structures via `sys.getsizeof` with object-ID deduplication to measure exact memory savings of sparse inverted lists over dense matrices.
- **Checkpoint Serialization & Registry**: Exports, imports, downloads, and restores indexes on disk in portable `.json` and fast binary `.pkl` formats, plus `classes.json` (`{NEWID: [topics]}`).

### Phase 2 — Search Module, User Profiles & Model Evaluation
- **1,050-Document Balanced Working Corpus**: Extracted from Reuters-21578 across 10 topic classes (`earn`, `acq`, `money-fx`, `grain`, `crude`, `trade`, `interest`, `ship`, `wheat`, `corn`), with `classes.json`, TREC `qrels.txt` (1,388 relevance judgments), and frozen `Q-nom` / `Q-desc` queries in `queries.json`.
- **Admin Search Parameters (Stage 06)**: Persisted in `backend/data/search_config.json` to configure working saved index, weighting model, matching function, `max_query_terms` (`truncate` or `reject`), and `top_k`.
- **Inverted-List-Only Search & 7 Matching Functions**:
  - **Boolean AND / Boolean OR** (on BoW, sorted by ascending `NEWID`)
  - **Dot Product** ($\sum w_{id} w_{iq}$)
  - **Cosine Similarity** ($\frac{\sum w_{id} w_{iq}}{\|d\|_2 \|q\|_2}$)
  - **Dice Coefficient** ($\frac{2 \sum w_{id} w_{iq}}{\|d\|_2^2 + \|q\|_2^2}$)
  - **Jaccard Coefficient** ($\frac{\sum w_{id} w_{iq}}{\|d\|_2^2 + \|q\|_2^2 - \sum w_{id} w_{iq}}$)
  - **Euclidean Distance** ($\sqrt{\|d\|_2^2 + \|q\|_2^2 - 2(d \cdot q)}$, sorted ascending)
  - Reuses the exact frozen NLP pipeline of the loaded index, reports OOV terms, breaks ties by ascending `NEWID`, and omits zero-score matches.
- **Guest & Authenticated Search Portal**:
  - **Guest Mode**: Free-text and test-query search (`Q-desc` / `Q-nom`), highlighted snippets, `P@K` readout, and `#D4EDDA` light-green relevance highlighting.
  - **Authenticated Mode**: Salted `PBKDF2-HMAC-SHA256` authentication, interactive relevance checkboxes, **Mes recherches** (save, reopen without recomputing, delete), CSV/JSON downloads, and **Mon profil** (`term_weights`, `relevant_docs`, `class_interest`, full history) ready for Phase 3 personalization.
- **Interactive Evaluation Dashboard (Stage 07)**:
  - Runs 40 ranked configurations (4 models $\times$ 5 matchings $\times$ `Q-nom`/`Q-desc`) + 4 Boolean configurations, exporting TREC `.trec` runs and `eval_summary.json`.
  - Computes `P@k` ($k=1 \dots 50$), `Recall@K`, `F1@K`, 11-point interpolated P–R, `AP`/`MAP`, `R-Precision`, `MRR`, and `nDCG@10` from scratch—verified identical (`0.0000` diff) to `pytrec_eval` (`MAP = 0.7506`, `P@10 = 0.9700` on `TF-IDF + Cosine` `Q-desc`).
  - Interactive SVG plots with hover crosshairs, floating tooltips, clickable legend toggles, `P@k` cutoff slider, sortable/filterable summary table, and per-query drill-down.

---

## Repository Structure

```text
ri part1/
├── backend/                             # Python 3.10+ / FastAPI Backend
│   ├── core/                            # From-Scratch IR, NLP, Search & Eval Engine
│   │   ├── parser.py                    # Reuters-21578 SGML & plain-text parser
│   │   ├── nlp_steps.py                 # Tag cleaning, normalisation, stopwords, stemmer, lemmatizer
│   │   ├── pipeline.py                  # Dynamic reorderable pipeline & step-by-step tracer
│   │   ├── indexer.py                   # Multi-model indexer (4 models x 3 structures + norms)
│   │   ├── memory_monitor.py            # Recursive RAM profiler (deep sys.getsizeof)
│   │   ├── storage.py                   # Disk serialization (.json, .pkl, classes.json)
│   │   ├── search_engine.py             # Inverted-list matching & query preprocessing
│   │   ├── users.py                     # Salted PBKDF2 auth, saved searches, history & profile
│   │   └── evaluator.py                 # From-scratch IR metrics & TREC run evaluator
│   │
│   ├── api/                             # Modular FastAPI Routers
│   │   ├── routes_dataset.py            # /api/dataset  (sample, part2, upload, doc viewer)
│   │   ├── routes_pipeline.py           # /api/pipeline (available steps, live trace preview)
│   │   ├── routes_index.py              # /api/index    (build, RAM metrics, matrices, postings)
│   │   ├── routes_export.py             # /api/export   (save, restore, download, upload, classes.json)
│   │   ├── routes_search.py             # /api/search   (config, test-queries, inverted-list query)
│   │   ├── routes_users.py              # /api/users    (auth, relevance, save, CSV/JSON export, profile)
│   │   └── routes_eval.py               # /api/eval     (summary, run benchmark, CSV/JSON export)
│   │
│   ├── scripts/
│   │   ├── build_part2_corpus.py        # Builds 1,050-doc SGML corpus, classes.json, qrels.txt, queries.json
│   │   └── run_part2_eval.py            # Builds reuters_part2_index & cross-verifies with pytrec_eval
│   │
│   ├── data/
│   │   ├── samples/
│   │   │   ├── reuters_sample.sgm       # Built-in 20-document Reuters-21578 quick sample
│   │   │   └── reuters_part2_1000.sgm   # Balanced 1,050-document 10-class working corpus
│   │   ├── saved_indexes/               # Persisted checkpoints (.json/.pkl) + classes.json
│   │   ├── eval/                        # qrels.txt, queries.json, eval_summary.json & runs/*.trec
│   │   └── search_config.json           # Active Admin search settings
│   │
│   ├── tests/
│   │   ├── test_engine.py               # Phase 1 unit & API tests
│   │   └── test_part2_validation.py     # Phase 2 §2.4.f 4-decimal validation + API tests
│   ├── state.py                         # Centralized in-memory Admin & Search state
│   ├── main.py                          # FastAPI entrypoint & startup lifespan hook
│   └── requirements.txt                 # Minimal Python dependencies
│
├── frontend/                            # React 19 + Vite 8 + Tailwind CSS v4 Studio
│   ├── src/
│   │   ├── components/
│   │   │   ├── Navbar.jsx               # Admin Studio / Search Portal switcher & 7-stage rail
│   │   │   ├── DatasetSection.jsx       # Drag-and-drop uploader & split-pane corpus viewer
│   │   │   ├── PipelineSection.jsx      # Reorderable NLP stages & live dry-run playground
│   │   │   ├── MetricsSection.jsx       # KPI cards & dense-vs-sparse RAM comparison charts
│   │   │   ├── IndexExplorer.jsx        # Weighting model tabs, heatmaps & posting lists
│   │   │   ├── ExportSection.jsx        # Checkpoint save, restore, upload & download registry
│   │   │   ├── AdminSearchConfigSection.jsx  # Stage 06: Admin search params & classes.json export
│   │   │   ├── EvaluationDashboardSection.jsx # Stage 07: Interactive SVG plots, tables & drill-down
│   │   │   ├── SearchPortal.jsx         # Guest/Auth search, #D4EDDA highlights, Mes recherches & Profil
│   │   │   ├── DocumentQuickPeek.jsx    # Slide-over document reader with term highlighting
│   │   │   └── ToastContainer.jsx       # Floating status notifications
│   │   ├── services/api.js              # Fetch client for Phase 1 & Phase 2 REST endpoints
│   │   ├── App.jsx                      # Main studio & portal orchestrator
│   │   └── index.css                    # Editorial light theme & utility styles
│   ├── package.json
│   └── vite.config.js
│
├── scripts/
│   ├── run_backend.bat                  # Standalone backend launcher (port 8000)
│   └── run_frontend.bat                 # Standalone frontend launcher (port 5173)
├── run_all.bat                          # 1-Click Full-Stack launcher (Windows)
└── README.md
```

---

## Quickstart

### Prerequisites
- **Python** 3.10+
- **Node.js** 18+ and `npm`

### 1. Install Dependencies

```bash
# Backend dependencies
cd backend
pip install -r requirements.txt
# Optional for running API tests & TREC cross-verification:
# pip install httpx pytrec_eval numpy

# Frontend dependencies
cd ../frontend
npm install
```

### 2. Run the Application

**Option A — One-Click Windows Launcher:**  
Double-click `run_all.bat` at the repository root to start both servers automatically.

**Option B — Manual Terminal Commands:**

```bash
# Terminal 1: FastAPI Backend (http://127.0.0.1:8000 | Swagger Docs: /docs)
cd backend
python -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload

# Terminal 2: React Frontend (http://localhost:5173)
cd frontend
npm run dev
```

### 3. Run Automated Tests, Validation & Linter

```bash
# All Phase 1 + Phase 2 unit, §2.4.f validation & REST API tests (from repo root)
python -m unittest discover -s backend/tests -v

# Rebuild Part 2 index & run full 44-config evaluation + pytrec_eval check
python backend/scripts/run_part2_eval.py

# Frontend static analysis & production build
cd frontend && npm run lint && npm run build
```

---

## Evaluation Highlights (1,050 Docs, 10 Classes)

| Model | Matching | `Q-nom` MAP | `Q-nom` P@10 | `Q-desc` MAP | `Q-desc` P@10 | `Q-desc` MRR | `Q-desc` nDCG@10 |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| BoW | Cosine | 0.4289 | 0.7700 | 0.7285 | 0.9600 | 1.0000 | 0.9722 |
| F | Cosine | 0.4725 | 0.8200 | 0.7360 | 0.9700 | 1.0000 | 0.9785 |
| TF | Cosine | 0.4725 | 0.8200 | 0.7360 | 0.9700 | 1.0000 | 0.9785 |
| **TF-IDF** | **Cosine** | **0.4776** | 0.8400 | **0.7506** | **0.9700** | **1.0000** | 0.9766 |
| TF-IDF | Dice / Jaccard | 0.4770 | **0.8600** | 0.7489 | 0.9600 | 1.0000 | 0.9643 |
| TF-IDF | Dot Product | 0.4688 | 0.8000 | 0.7366 | 0.9300 | 1.0000 | 0.9423 |
| TF-IDF | Euclidean | 0.4168 | 0.7000 | 0.5005 | 0.6300 | 0.7944 | 0.6447 |

---

## REST API Overview

| Group | Endpoint | Description |
| :--- | :--- | :--- |
| Health | `GET /api/health` | Readiness check, active corpus name, and index status |
| Dataset | `GET /api/dataset/sample`, `GET /api/dataset/part2`, `POST /api/dataset/upload` | Load 20-doc sample, 1,050-doc Part 2 corpus, or upload file |
| Dataset | `GET /api/dataset/documents`, `GET /api/dataset/documents/{doc_id}` | Paginated document list and full article detail |
| Pipeline | `GET /api/pipeline/steps`, `POST /api/pipeline/preview` | List NLP stages and trace live transformations |
| Index | `POST /api/index/generate`, `GET /api/index/metrics`, `/matrix`, `/postings` | Build 4 models, inspect RAM breakdown, matrices, and postings |
| Export | `POST /api/export/save`, `/load`, `/upload`, `/classes`, `GET /saved-list`, `/download/{f}`, `/classes`, `DELETE /saved/{f}` | Manage `.json`/`.pkl` index checkpoints and `classes.json` |
| Search | `GET/POST /api/search/config`, `GET /api/search/test-queries`, `POST /api/search/query` | Configure matching params and execute inverted-list queries |
| Users | `POST /api/users/register`, `/login`, `/logout`, `GET /me`, `POST /history/{id}/relevance`, `/save`, `DELETE /saved/{id}`, `GET /history/{id}/download` | Salted auth, relevance feedback, saved searches, exports, and profile |
| Eval | `GET /api/eval/summary`, `POST /api/eval/run`, `GET /api/eval/export/csv`, `/json` | Retrieve, run, and export full model evaluation benchmarks |
