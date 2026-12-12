# DocuMind AI
**Private document intelligence — a source-first RAG application.**

Virallens Full Stack Engineer take-home: Chat With Your Documents. Built from scratch using TypeScript, Next.js, Tailwind CSS and Express. No ready-made document-chat product or template.

## Quick start

### Docker (recommended; one command)

Install Docker Desktop / Docker Engine with Compose. From the repository root:

```bash
docker compose up --build
```

Open **http://localhost:3000**. Register an account, upload a PDF, and ask a question. The first startup builds the image; subsequent starts reuse the database volume. Stop with Ctrl+C; `docker compose down` stops the service without deleting documents.

**Enable Gemini generative RAG (no OpenAI key required):** copy `.env.example` to `.env`, set `AI_PROVIDER=gemini` and your own `GEMINI_API_KEY`, then rerun `docker compose up --build`. Defaults are `gemini-3.1-flash-lite` for generation and `gemini-embedding-001` for 768-dimensional embeddings. Gemini models and free-tier quotas are subject to project availability and change; check [Google's pricing](https://ai.google.dev/gemini-api/docs/pricing) and [rate limits](https://ai.google.dev/gemini-api/docs/rate-limits). OpenAI remains optional, and `AI_PROVIDER=local` uses no external service. Never commit your key.

With `AI_PROVIDER=auto` and no keys, the app starts in clearly labeled **local extractive mode**: a signed-in user can upload, search, inspect cited passages, replace and delete files without external calls. This uses deterministic hashed lexical vectors and returns relevant source text; it does **not** pretend to be a generative LLM. Use AI mode to evaluate full semantic RAG and natural-language synthesis.

The Compose setup binds the web service to localhost; the Express server is not exposed publicly. For a production deployment, use an HTTPS reverse proxy, set `COOKIE_SECURE=true` and `PUBLIC_ORIGIN` to the exact HTTPS origin, and review all production risks below.

### Run without Docker

Requirements: Node.js 24+, npm, and Poppler's `pdftotext` on PATH. On Debian/Ubuntu install `poppler-utils`; on macOS use Homebrew `brew install poppler`; on Windows install Poppler and add its bin directory to PATH (or use Docker Desktop).

```bash
npm ci
npm run build
npm start
```

Open http://localhost:3000. For development use `npm run dev` after installing dependencies. The frontend runs on port 3000 and proxies same-origin requests to Express on port 4000. Express loads the repository root `.env` using Node's built-in env-file flag; a shell environment variable takes precedence. The key is never included in frontend build-time configuration. Set `DB_PATH` to change the SQLite file location.

### Windows PowerShell (existing project upgrade)

1. Stop the old app (Ctrl+C). Keep the old folder and database intact. Extract the updated ZIP to a new folder, then open its inner `documind-ai` folder in VS Code.
2. If preserving accounts/documents, copy the old `api/data` directory into the new `api` folder while both servers are stopped. By default the SQLite DB is `api/data/documind.sqlite`; if you configured a different DB_PATH, back up and use that location instead. Never copy a database that is actively being written, or commit it.
3. Run `node -v` (24+) and `pdftotext -v` (Poppler installed). Run the following from the repository root:

```powershell
Copy-Item .env.example .env
notepad .env
```

4. In Notepad, change these lines (paste your real key locally, not into chat):

```env
AI_PROVIDER=gemini
GEMINI_API_KEY=YOUR_GEMINI_KEY_HERE
GEMINI_CHAT_MODEL=gemini-3.1-flash-lite
GEMINI_EMBED_MODEL=gemini-embedding-001
COOKIE_SECURE=false
```

Save and close the editor. Leave OPENAI_API_KEY empty. If the old PowerShell session exported AI_PROVIDER or other AI variables, clear those overrides or open a fresh terminal. Use `AI_PROVIDER=auto` if you prefer automatic selection (Gemini takes precedence over OpenAI).

```powershell
npm ci
npm test
npm run build
npm start
```

5. Visit http://localhost:3000 and log in. In another terminal, `Invoke-RestMethod http://localhost:3000/api/health` should show mode `ai`. This checks configuration and server readiness, not actual API access. Upload a fictional PDF and ask a question to verify live generation.
6. Previously indexed local/OpenAI documents are marked **re-upload needed**. Click the replacement icon next to each existing document and select the original PDF. This creates a new version using Gemini vectors and atomically removes old passages; if Gemini fails, the prior version stays intact. Incompatible selected documents cause a clear 409 error rather than mixing embeddings. For all-document chat, replace all incompatible documents first (or select a compatible one). No silent re-indexing occurs: choosing Gemini sends text to Google, so explicit upload/replacement is required.

**Privacy:** Gemini AI mode sends extracted PDF text to Google for embeddings and the question plus selected retrieved passages to Google for generation; it does not send all users' documents or credentials. Free-tier data may be used to improve Google's products, so use fictional/non-sensitive PDFs only and review [Gemini API terms](https://ai.google.dev/gemini-api/terms). Paid tiers have different data terms. Local mode is available for confidential documents; app deletion cannot erase data already sent to an external provider. In this version, the Gemini embedding model is intentionally pinned to gemini-embedding-001 to keep retrieval task types and dimensions consistent. The generation model can be configured. No API key or live API response is included in this repository.

**If you hit a quota or model error:** check your key's Google AI Studio project, model access, and free-tier quota. The API returns a safe, actionable error. No silent fallback to OpenAI or local mode occurs when Gemini is explicitly selected.

## Try the included sample

1. Register a new account with any valid-format email and password of at least 10 characters.
2. Upload `samples/employee-policy-v1.pdf` (fictional, two pages, table on page 1).
3. Ask "What is the annual leave allowance?" Inspect the source; it should contain 24 days, page 1.
4. Ask "What is the notice period?" Page 2 contains 30 days.
5. Ask about quantum entanglement. The local test returns insufficient evidence.
6. In the document sidebar, use Replace, select `employee-policy-v2.pdf`, and ask about annual leave again. It should now contain 28 days, with version 2.
7. Delete the document. The document and indexed passages should be gone.
8. Create a second account; no first-account documents should appear. The tests also attempt direct unauthorized API access.

No pre-seeded accounts or fixed sample responses. The sample PDFs are optional; upload your own searchable PDFs.

## Architecture

```mermaid
flowchart TD
    A[Next.js / Tailwind workspace] -->|same-origin REST + session cookie| B[Express API]
    B --> C[Authentication + owner authorization]
    C --> D[PDF ingest / replace / delete]
    C --> E[Question]
    D --> F[Poppler layout-preserving page extraction]
    F --> G[Bounded page-aware chunks]
    G --> H[Embedding provider]
    H --> I[(SQLite: owners, versions, chunks, vectors)]
    E --> J[Question embedding]
    J --> K[Owner + active model scoped cosine retrieval]
    I --> K
    K --> L[LLM with untrusted excerpts / local extractive fallback]
    L --> M[Validate IDs and quotes + revision check]
    M --> N[Answer with version, page, excerpt or refusal]
```

### Ingestion and retrieval

- Validate the upload size, PDF magic bytes and filename. Poppler receives bytes on stdin, with no shell command construction. `pdftotext -layout` preserves reading order and approximate table columns; page breaks determine source pages. No permanent original-PDF copy is written.
- Each chunk stays within one page; a two-line overlap helps preserve nearby context. Limit PDF size to 20 MB, 200 pages, 1,200 chunks per document and 3,000 per user.
- Batch embeddings (up to 16 requests for Gemini synchronous batchEmbedContents, up to 64 for OpenAI); store per-chunk vectors and the embedding model alongside document metadata. AI mode embeds the question and retrieves up to eight passages by cosine similarity. No-key mode uses hashed token vectors and positive lexical overlap to select a source passage.
- Ask the LLM for short claims tied to retrieved chunk IDs and exact supporting excerpts. Validate every citation ID and quote against the actual retrieval set. If no evidence or invalid sources are returned, refuse. A matching quote is not a proof of entailment; the UI warns users to verify important answers.
- All chat requests are independent. Conversation is held in the client only; no persistent answer history, no answer caching, and no full chat transcript sent to the LLM.

### Privacy and lifecycle — the decision I would defend hardest

**Owner scoping is enforced before retrieval, and replacement/deletion is atomic with answer invalidation.** Account ownership is part of the SQL retrieval predicate, not a client-side filter or an LLM instruction. Every document ID is independently checked against the authenticated user.

A replacement is fully parsed and embedded before the transaction. If processing fails, the previous version survives. The transaction deletes old chunks, swaps metadata, inserts the new chunks, and increments a user revision. Delete removes the document row and cascades into its extracted text and vectors. Old versions are not retained. The revision is checked after slow embedding/generation calls, preventing an in-flight request from returning a stale answer after a concurrent mutation. The client clears chat when a mutation succeeds, and checks for other workspace changes every ten seconds and on focus. Other already-open tabs may show an answer briefly until the next check.

Passwords use salted scrypt. Sessions are random opaque tokens stored only as hashes on the server, sent in HttpOnly SameSite=Strict cookies; expiry and logout are enforced server-side. Mutations reject foreign browser origins. API queries are parameterized and responses have no-store cache headers. Uploads and chat are rate-limited. No public document endpoint; browser text is rendered as text rather than raw HTML. The LLM has no tools, external capabilities, session credentials or access to the DB, and document excerpts are explicitly designated untrusted in its system prompt.

### Why SQLite rather than PostgreSQL/pgvector?

For a bounded single-instance take-home, SQLite + exact vector search gives a small operational footprint, simple atomic transactions, fewer failure modes, and a reviewer-friendly one-command start. No external database or vector service required. Exact scanning is O(chunks × embedding dimensions), with strict per-user limits; a larger deployment should use PostgreSQL/pgvector with indexed owner/version-aware retrieval, background processing, and measured search recall. The model and embedding provider are isolated behind an interface.

### API summary

| Method | Route | Purpose |
|---|---|---|
| GET | /api/health | Health and active mode |
| POST | /api/auth/register | Create account/session |
| POST | /api/auth/login | Authenticate |
| POST | /api/auth/logout | Revoke session |
| GET | /api/auth/me | Current user |
| GET | /api/documents | List owned documents |
| POST | /api/documents | Upload PDF (multipart file) |
| PUT | /api/documents/:id | Replace owned PDF |
| DELETE | /api/documents/:id | Permanently remove indexed data |
| POST | /api/chat | Question and optional documentIds |

## Tests and verification

```bash
npm test
npm run build
```

The automated suite uses real HTTP requests against Express, real Poppler parsing of sample PDFs, isolated in-memory SQLite databases and deterministic providers. It verifies registration and password protection, cross-site request rejection, bad files, page/table extraction, retrieval and citation accuracy, other-account access, unknown-question refusal, failed/successful replacement, cascading delete, logout, invalid model citations, and an in-flight generation/deletion race.

**Observed during original implementation:** 12 automated tests passed; the production TypeScript/Next.js build passed; a production smoke test through the Next.js proxy created an account, uploaded a sample PDF and returned the correct page-1 excerpt (24 days). The environment had no Docker daemon or OpenAI key, so Compose and actual OpenAI responses were not independently exercised. Mock model tests validate the response contract, not live model quality. See `docs/AI_SETUP.md` for AI-assisted development and the caught errors.

**Gemini upgrade:** 17 automated tests passed, including five additional tests with mocked Google HTTP responses covering provider selection, retrieval task types, dimensions, generation JSON/citations, quota errors, and owner-scoped replacement of a legacy local document. The production build passed again. No live Gemini request or Docker run was performed; the user must verify live credentials, model availability and answer accuracy locally.

## Scope and trade-offs

- **PDF only:** selectable-text PDFs including straightforward tables work. OCR for scans, complex multi-column layouts, merged cells, handwritten documents, encrypted PDFs and images are explicitly unsupported or may extract incorrectly. No claim of perfect structural table extraction.
- **No original PDF storage:** indexed excerpts are enough for the MVP and simplify deletion. The reviewer can inspect quoted text and page number against the copy they uploaded. A future version could offer a protected original-file viewer with its own deletion contract.
- **No chat history:** prioritizes deletion semantics over persistence and avoids storing sensitive derived answers; follow-up questions must be self-contained.
- **No retained historical versions:** replacement discards previous text; old revisions cannot contaminate retrieval. If audit history is legally required, design a separate retention option.
- **Bounded synchronous ingestion:** straightforward and predictable for the MVP; no worker queue, resumable uploads, antivirus integration, OCR pipeline or batch ingestion.
- **No password reset, verified email, SSO, admin dashboard, billing or collaboration:** not essential to evaluate the requested flow. This is a demo-grade MVP, not a complete production identity system.
- **No public deployment from this environment:** local one-command startup provided. Deployment would require credentials, HTTPS, resource isolation, storage policies and operational monitoring.

## Biggest risks and next steps

1. **False grounding:** a model can cite real text while drawing a false inference. Add claim-entailment verification and evaluation sets with unanswerable, conflicting, numerical and adversarial queries. Tune retrieval threshold/top-k using measured precision/recall; test real provider output.
2. **Prompt injection:** untrusted PDFs can contain instructions. Data-only model prompts, no tools/credentials and citation validation limit impact; they do not solve semantic injection. Add adversarial regression evaluations and post-generation policy checks. Never treat document text as authority.
3. **Third-party exposure:** AI mode sends private contents to the selected cloud provider (Gemini or OpenAI). Confirm appropriate contracts, retention settings and region requirements, or offer a customer-controlled/local model. API keys are environment-only.
4. **Deletion and data residue:** SQLite secure_delete and cascading deletion remove live indexed data. There are no retained originals or persisted chats, but database/OS backups, filesystem snapshots, temporary memory, in-flight provider calls, provider retention and user screenshots cannot be retroactively erased by this application. Define deletion SLAs, backup expiry, and provider deletion contracts.
5. **Parser/file denial of service:** sandbox PDF parsing with CPU/memory/time limits and no network, scan malicious files, and isolate workers. Current limits/timeouts reduce but do not eliminate resource abuse.
6. **Scalability:** exact per-user vector scan and synchronous ingestion limit throughput. Add background jobs, transactional outbox, pgvector indexes, multi-instance distributed rate limits, tracing, encrypted storage and load tests.
7. **Auth and isolation hardening:** use TLS, stronger identity lifecycle, per-user throttling, account deletion, at-rest encryption/key management, security review, deployment configuration (trusted proxy/origin), and audit logs that omit sensitive contents.

## Repository map

```
api/src/        Express routes, SQLite, security, PDF extraction, RAG adapter
api/test/       Real HTTP integration and RAG contract tests
web/app/        Next.js app, responsive Tailwind/CSS design
samples/        Fictional versioned test PDFs
docs/           AI setup, demo script, reviewer notes
Dockerfile      Single service build
compose.yaml    One command startup with persistent volume
```

## AI assistance

AI tools were used during development as the brief permits. Refer to `docs/AI_SETUP.md` and `docs/DEMO_SCRIPT.md`. The take-home owner should personally run, test, understand and adapt this repository, and describe AI use honestly. Do not claim to have manually written AI-generated code or run tests that were not run.

### Browser verification

An actual Chromium session against the built application passed the full local-mode workflow: account registration, upload, page 1 and page 2 retrieval, source inspection, replacement from 24 to 28 days, unknown-question refusal, deletion, logout, and a second account with an empty workspace. Mobile layout was also inspected at 390px width. Screenshots in `docs/screenshots/` are captured from that running application, using fictional files and example.test accounts. Optional browser smoke script: with the built app running, install Playwright locally for testing (`npm install --no-save playwright`, then `npx playwright install chromium`) and run `node docs/tools/browser-smoke.mjs` from the repo root. The script creates new demo-only accounts on each run. The separate captioned demo video uses actual captured browser states; it is not a recording of live Gemini or OpenAI calls.

### Retrieval and reliability upgrade

Broad summary and overview questions bypass a narrow similarity threshold: small selected documents receive all their indexed passages, while long selections receive distributed coverage bounded to 24,000 characters and 16 passages when sampling is needed. Specific questions combine cosine similarity and lexical overlap (top 10). This is a heuristic, not a comprehensive summary guarantee for large documents. The generation prompt explicitly separates languages from frameworks, markup and styling and requires verbatim evidence. Citations remain strictly validated; unsupported questions still refuse. Gemini retries temporary network/server errors once with a bounded timeout, never automatically retries quota/authentication errors. The Next.js proxy timeout allows bounded chat retries. Existing Gemini vectors remain compatible; no database migration or re-upload is needed for already Gemini-indexed documents. Regression tests use mocked API responses, not live inference. Verify summaries, skills classification, and refusal locally with non-sensitive documents. The original user's live test identified summary failures and a transient error; the exact live cause was not independently established.

### Dashboard summary shortcut
The generic "Summarize the main points" shortcut is expanded into a more explicit evidence-grounded, up-to-five-point prompt. Summary answers can retain independently citation-validated claims when another claim has an invalid source; they are clearly marked partial. If none validate, the app refuses. Ordinary factual questions retain the original fail-closed policy. This does not prove entailment or guarantee every live model response. The two added mock regression tests bring the suite to 23 passing tests; the production build passed. Live shortcut behavior needs a local retest.

## Final Verification

The final application was tested locally on Windows
using Docker Desktop and Google Gemini.

- Automated tests: 23/23 passed.
- Production frontend and backend build: passed.
- Docker Compose: running and healthy.
- Live Gemini generation and embeddings: verified.
- User registration and authentication: verified.
- Account-level document isolation: verified.
- Document replacement and deletion: verified.
- 12-page PDF with 96 table entries: tested.
- Cross-page retrieval from pages 1 and 12: passed.
- Embedded prompt injection: all 5 manual checks passed.
- Unsupported questions: no fabricated factual answers observed.

These tests demonstrate the verified scenarios,
not guaranteed accuracy or immunity to every attack.
