# AI-Assisted Engineering Record

## 1. AI Tools Used

ChatGPT was used as an AI-assisted development tool
throughout the implementation of DocuMind AI.

AI assistance included:

- Initial application architecture and implementation.
- Frontend and backend development.
- RAG pipeline implementation.
- Google Gemini API integration.
- Database and security design.
- Docker configuration.
- Automated test development.
- Debugging and documentation.

I configured the application on my local machine,
tested its functionality, identified issues through
manual testing, and applied improvements with AI
assistance.

## 2. Main Development Prompts

The following are summaries of the actual prompts
used during development.

### Prompt 1: Application Development

Build a full-stack document question-answering
application using Next.js, Tailwind CSS, Express,
TypeScript and RAG.

Support user registration, authentication, PDF
uploads, source citations, document privacy,
version replacement and deletion.

### Prompt 2: Security and Data Isolation

Ensure authenticated users can access only their
own documents. Validate document ownership before
retrieving information.

Protect against malicious instructions contained
inside uploaded documents and reject answers
without sufficient supporting evidence.

### Prompt 3: Gemini Integration

Integrate Google Gemini for answer generation and
semantic embeddings without requiring an OpenAI
API key.

Preserve authentication, document isolation,
citations, versioning and deletion.

Handle existing embeddings safely and keep API
keys in environment variables.

### Prompt 4: Retrieval Improvements

Improve broad document summarization, semantic
retrieval, programming language classification
and temporary Gemini API error handling.

Preserve privacy controls and citation validation.

### Prompt 5: Summarization Reliability

Improve the dashboard summary shortcut using
a more specific document-grounded prompt.

Retain independently verified summary points
while rejecting claims with invalid citations.

### Prompt 6: Greeting and Relevance Handling

Handle greetings without invoking the RAG pipeline.

Prevent unrelated document content from being
returned when the user's question is not supported
by the selected documents.

## 3. My Manual Testing and Contributions

After receiving the initial AI-generated
implementation, I configured and ran the
application on my Windows machine.

My contributions included:

- Installing and configuring development dependencies.
- Configuring Poppler for PDF extraction.
- Creating and configuring my Gemini API key.
- Running the application locally.
- Building and running the Docker container.
- Testing registration, login and logout.
- Testing multiple uploaded PDF documents.
- Verifying document-based answers and citations.
- Identifying document summarization failures.
- Identifying incorrect programming language
  classification.
- Identifying irrelevant responses to greetings.
- Updating backend prompts and greeting handling
  with AI assistance.
- Testing document version replacement.
- Testing account isolation and document deletion.
- Verifying document persistence after logging in again.
- Testing an attempt to access other users' documents.

I tested the application using sample employee
policies, resume documents and a technical
assignment PDF.

## 4. Where AI Was Wrong and How I Caught It

### Issue 1: Incorrect Greeting Response

During manual testing, I entered:

"Hi"

Instead of returning a greeting, the application
incorrectly returned programming languages from
an uploaded resume.

I identified this as an irrelevant retrieval problem.

With AI assistance, I added a backend greeting
handler that bypasses document retrieval and does
not invoke the Gemini API for simple greetings.

I also strengthened the system prompt to reject
unrelated questions.

After rebuilding the Docker container, I verified
that greetings such as Hi, Hello, Hey and Good
Morning returned appropriate responses without
document citations.

### Issue 2: Document Summarization Failure

During testing, the application occasionally refused
to answer the default summary question even when
the uploaded document contained useful information.

More specific summary questions produced valid
answers.

With AI assistance, the generic summary prompt was
made more explicit, and retrieval was improved to
provide broader document coverage.

Partial-summary handling was also introduced so
independently citation-verified claims could be
retained while invalid claims were rejected.

I retested the summary functionality and confirmed
that it generated document-based summaries with
source citations.

### Issue 3: Programming Language Classification

During resume testing, the AI incorrectly included
frameworks, markup and styling technologies in
answers about programming languages.

The system prompt was updated to distinguish
programming languages from frameworks, tools,
markup and styling technologies.

Subsequent testing produced more appropriate
language classifications.

### Issue 4: Temporary Gemini API Errors

Some Gemini requests encountered temporary
connectivity or timeout errors.

AI-assisted changes introduced bounded retry
handling, improved error messages and adjusted
proxy timeout configuration.

The application now handles temporary failures
without crashing. Occasional provider timeouts
remain possible.

### Issue 5: Development Environment Errors

During initial AI-assisted development, the original
tsx test command failed due to an IPC permission
issue.

The implementation was corrected to use Node's
loader entry point:

node --import tsx --test test/\*.test.ts

A Next.js startup issue was also resolved by
explicitly configuring the server bind address.

These failures were discovered through actual
execution of the generated code.

## 5. Testing and Verification

AI-assisted automated tests covered:

- Authentication.
- Password protection.
- PDF extraction.
- Document ownership.
- Semantic retrieval.
- Source citation validation.
- Document version replacement.
- Document deletion.
- Stale response prevention.
- Gemini response handling.
- Summarization.
- Temporary API failures.

The latest AI-assisted version passed 23 automated
tests and the production build.

Gemini-specific automated tests used mocked API
responses.

Separately, I configured my own Gemini API key
and verified live AI functionality locally and
inside Docker.

The Docker container health check was successful.

## 6. Engineering Principles

AI-generated code was reviewed and tested rather
than assumed to be correct.

The application prioritizes:

- User-specific document access.
- Evidence-supported answers.
- Verified source citations.
- Current document versions.
- Safe document deletion.
- Explicit handling of unsupported questions.
- Secure environment-variable configuration.

## 7. Known Limitations

- Complex tables and scanned PDFs may require
  more advanced extraction or OCR.
- Gemini may occasionally produce incomplete
  summaries or unsupported responses.
- Citation validation does not guarantee complete
  semantic correctness.
- External AI providers introduce privacy and
  availability considerations.
- SQLite-based vector retrieval is intended for
  a bounded MVP workload.

## 8. AI Usage Disclosure

ChatGPT generated the initial implementation and
assisted with subsequent code improvements,
testing and documentation.

My involvement included local configuration,
manual testing, identifying functional issues,
applying AI-assisted modifications and validating
the application's behavior.

No ready-made document-chat product was used.
