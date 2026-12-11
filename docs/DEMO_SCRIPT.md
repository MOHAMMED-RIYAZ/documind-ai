# Short demo and engineering decision (about 90–120 seconds)

The candidate should record their own short narration of the working app and be able to explain the implementation. If using the supplied captured walkthrough, describe it truthfully as AI-assisted testing. Configure an API key and use AI mode for the submission demo if possible; do not present local extractive mode as a generative model.

**0:00–0:15** — Show registration and the private workspace. “DocuMind lets users ask questions about their own PDFs. Here I will use a fictional employee policy.”

**0:15–0:40** — Upload samples/employee-policy-v1.pdf. Ask “What is the annual leave allowance?” Open the citation, point to 24 days and page 1. Ask about notice period and inspect page 2. Explain that the page is metadata from extraction, not invented by the LLM.

**0:40–0:55** — Replace the file using samples/employee-policy-v2.pdf. Ask the same question: 28 days, version 2. Ask an unsupported question; explain refusal.

**0:55–1:10** — Sign into another account or use a separate browser. Show the empty private workspace. Return to first account and delete the document. Show empty library.

**1:10–1:30** — The one decision to defend: owner's identity is applied in SQL *before* retrieval. Replacement is an atomic delete+insert transaction; the user revision increments. Chat verifies its revision after generation and discards stale results. There is no persistent derived chat history.

**1:30–1:45** — Acknowledge limitations: exact scanning is bounded for this MVP, OCR and complex tables are not guaranteed, real-provider output must be evaluated, and privacy requires knowing provider retention. The first thing to improve is claim verification and adversarial tests.
