# Before submitting

1. Extract the repository ZIP including its hidden .git directory. Run git log --oneline to inspect real commits; create a private repository in your own GitHub account and push this existing history.
2. Run the app locally (Docker Compose or Node + Poppler) and configure your own OpenAI key. Verify unseen documents and the live generative mode.
3. Review README, AI setup and tests. Understand the architecture and edit the repository if you have improvements. Do not submit credentials or your test database.
4. Record your own narration explaining the most important design decision using the demo script. The reviewer asks for a demo video, not merely a description.
5. Give the recruiter a private repo link with reviewer access and one-command startup instructions. Attach or link the demo video. Do not send anything until you have checked it.

Suggested email (draft only):

Hi Annu,

Thank you for the opportunity. Please find my DocuMind AI take-home submission below.

Repository: [your GitHub repository link]
Demo video: [your video link]
Run instructions: docker compose up --build (see README for AI configuration and no-key local mode).

The application supports account-isolated PDF retrieval with source citations, atomic document replacement and deletion, and automated security and RAG tests. The README documents the design decisions, AI assistance, limitations and trade-offs.

Best regards,
Mohammed Riyaz
