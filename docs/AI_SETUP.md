# AI-assisted engineering record

## Tool and scope
ChatGPT was used interactively to generate the initial implementation, documentation, security design, test fixtures and tests, then run build/integration checks and resolve observed failures. No Claude Code or Cursor session was used; this file records the main prompts instead of pretending to contain a Claude Code configuration. The task owner should review and update this record with their own subsequent work.

## Main prompts used (summarized from the actual conversation)
1. User supplied the full Virallens brief: build a signup/upload/chat document app from scratch using Next.js, Tailwind CSS, Express and TypeScript, retrieval-augmented generation, privacy, current versions, table-heavy PDFs, malicious document contents, deletion, a repository/run instructions/README/AI setup/video.
2. User asked the assistant to build the project itself. The implementation plan was: create a runnable full-stack project, implement the RAG pipeline, security tests, Docker and documentation; keep decisions explainable and distinguish unverified behavior.
3. Implementation directions: enforce user ownership in SQL before fetching evidence; check document revision after generation; use page-aware layout-preserving PDF parsing; never persist secrets or chat history; validate cited excerpt and ID; label no-key fallback honestly; run build and tests against actual files and use genuine git commits as implementation milestones.

## Where AI was wrong and how it was caught

**Actual failure observed:** The initial AI-generated API test command used `tsx --test test/*.test.ts` (and its dev command used `tsx watch`). Executing `npm test` failed before running tests with `Error: listen EPERM: operation not permitted /tmp/tsx-1000/33.pipe` because the tsx CLI attempted to set up an IPC listener in this execution environment. The design assumption that the CLI could start here was wrong. This was caught by running the command, not by assuming generated code worked.

**Correction:** replaced CLI invocations with Node's loader entry point (`node --import tsx --test test/*.test.ts`; `node --import tsx --watch src/index.ts`). Re-ran the suite: all 12 tests passed, including the later stale-response concurrency regression.

A second real failure appeared when running the production web server: Next.js attempted to enumerate network interfaces and threw `uv_interface_addresses returned Unknown system error 1`. Specifying the bind host explicitly with `next start -H 0.0.0.0 -p 3000` resolved the local startup issue. The production proxy smoke test subsequently passed. Both corrections are visible in the commit history.

## Review checklist
- Run tests and try an unseen PDF with a table.
- Configure your own API key and re-upload after changing modes; verify real model outputs and quotes.
- Try to retrieve another user's UUID directly.
- Inspect the query/revision lifecycle and ensure you can explain why the SQL owner condition and revision check matter.
- Never include a secret, real customer data, or private account details in commits or the demo.
- Explain the use of AI transparently; the user should not claim AI work as unaided authorship.

## Gemini upgrade
The user requested Gemini generation/embeddings without an OpenAI key. ChatGPT implemented the REST adapter using Google's documented synchronous embedding and generation endpoints, added server-side env loading, blocked incompatible embedding model IDs, and wrote five additional tests using mocked Google HTTP responses. Existing UI and owner-scoped retrieval were preserved. The 17 tests and production build passed; live Google API responses and Docker execution were not tested. The user should personally verify live behavior with fictional PDFs and not claim the mocked tests represent live inference.

## Retrieval reliability upgrade
User-reported live resume testing showed failed broad summaries, framework/language confusion, and a temporary server error. AI-assisted changes included summary-specific bounded retrieval, hybrid ranking, explicit classification instructions, and bounded retry logic. The exact upstream cause was not independently established. Regression tests exercise the retrieval algorithm, mocked generation contract, and retry behavior; the candidate should repeat live tests with their own key and non-sensitive PDFs.
