import express, {
  type Request,
  type Response,
  type NextFunction,
} from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import multer from "multer";
import { randomUUID } from "node:crypto";
import { openDb, transaction, type DB } from "./db.js";
import {
  digest,
  getToken,
  hashPassword,
  newToken,
  verifyPassword,
} from "./security.js";
import { chunkPages, extractPdf, type Page } from "./pdf.js";
import {
  answerQuestion,
  isSummary,
  selectEvidence,
  createProvider,
  ProviderError,
  type Evidence,
  type Provider,
} from "./rag.js";

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
type User = { id: string; email: string; revision: number };
type Doc = {
  id: string;
  name: string;
  version: number;
  pages: number;
  model: string;
  updated_at: string;
};
const sessionAge = 7 * 24 * 3600 * 1000;
export function makeApp({
  db = openDb(),
  provider = createProvider(),
  extract = extractPdf,
}: {
  db?: DB;
  provider?: Provider;
  extract?: (b: Buffer) => Promise<Page[]>;
} = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(express.json({ limit: "32kb" }));
  app.use("/api", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.use("/api", (req, res, next) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      const origin = req.get("origin");
      if (req.get("sec-fetch-site") === "cross-site")
        return res.status(403).json({ error: "Cross-site request blocked." });
      if (origin) {
        try {
          const host = new URL(origin).host;
          const expected = process.env.PUBLIC_ORIGIN
            ? new URL(process.env.PUBLIC_ORIGIN).host
            : req.get("x-forwarded-host") || req.get("host");
          if (host !== expected)
            return res.status(403).json({ error: "Origin not allowed." });
        } catch {
          return res.status(403).json({ error: "Origin not allowed." });
        }
      }
    }
    next();
  });
  const limiter = (limit: number, windowMs: number) =>
    rateLimit({
      limit,
      windowMs,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      message: { error: "Too many requests. Please retry later." },
    });
  const authLimit = limiter(25, 15 * 60 * 1000);
  const chatLimit = limiter(40, 60 * 1000);
  const uploadLimit = limiter(15, 60 * 1000);
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 20 * 1024 * 1024, files: 1, fields: 0, parts: 2 },
  });
  const cookieOptions = {
    httpOnly: true,
    sameSite: "strict" as const,
    secure: process.env.COOKIE_SECURE === "true",
    path: "/",
  };
  function sessionUser(req: Request): User | undefined {
    return db
      .prepare(
        "SELECT u.id,u.email,u.revision FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?",
      )
      .get(digest(getToken(req.get("cookie"))), Date.now()) as User | undefined;
  }
  function auth(req: Request, res: Response, next: NextFunction) {
    const u = sessionUser(req);
    if (!u) return res.status(401).json({ error: "Please sign in." });
    res.locals.user = u;
    next();
  }
  function own(id: string, userId: string) {
    const d = db
      .prepare(
        "SELECT id,name,version,pages,model,updated_at FROM documents WHERE id=? AND user_id=?",
      )
      .get(id, userId) as Doc | undefined;
    if (!d) throw new HttpError(404, "Document not found.");
    return d;
  }
  function revision(userId: string) {
    return (
      db.prepare("SELECT revision FROM users WHERE id=?").get(userId) as {
        revision: number;
      }
    ).revision;
  }
  function bump(userId: string) {
    db.prepare("UPDATE users SET revision=revision+1 WHERE id=?").run(userId);
  }
  function login(res: Response, user: Pick<User, "id" | "email">) {
    const token = newToken();
    db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now());
    db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
      digest(token),
      user.id,
      Date.now() + sessionAge,
    );
    res.cookie("dm_session", token, { ...cookieOptions, maxAge: sessionAge });
    res.json({ user: { id: user.id, email: user.email }, mode: provider.mode });
  }
  function credentials(req: Request) {
    const email =
      typeof req.body?.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";
    const password =
      typeof req.body?.password === "string" ? req.body.password : "";
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 254 ||
      password.length < 10 ||
      password.length > 128
    )
      throw new HttpError(
        400,
        "Enter a valid email and a password of 10–128 characters.",
      );
    return { email, password };
  }
  app.get("/api/health", (_req, res) =>
    res.json({ ok: true, mode: provider.mode }),
  );
  app.post("/api/auth/register", authLimit, async (req, res) => {
    const { email, password } = credentials(req);
    const user = { id: randomUUID(), email };
    const hashed = await hashPassword(password);
    try {
      db.prepare("INSERT INTO users(id,email,password) VALUES(?,?,?)").run(
        user.id,
        email,
        hashed,
      );
    } catch (e) {
      if (String(e).includes("UNIQUE"))
        throw new HttpError(409, "An account with this email already exists.");
      throw e;
    }
    login(res, user);
  });
  app.post("/api/auth/login", authLimit, async (req, res) => {
    const { email, password } = credentials(req);
    const user = db
      .prepare("SELECT id,email,password FROM users WHERE email=?")
      .get(email) as
      | { id: string; email: string; password: string }
      | undefined;
    const valid = await verifyPassword(
      password,
      user?.password || "00000000000000000000000000000000:" + "0".repeat(128),
    );
    if (!user || !valid) throw new HttpError(401, "Invalid email or password.");
    login(res, user);
  });
  app.post("/api/auth/logout", (req, res) => {
    db.prepare("DELETE FROM sessions WHERE token_hash=?").run(
      digest(getToken(req.get("cookie"))),
    );
    res.clearCookie("dm_session", cookieOptions).json({ ok: true });
  });
  app.get("/api/auth/me", auth, (_req, res) =>
    res.json({
      user: { id: res.locals.user.id, email: res.locals.user.email },
      mode: provider.mode,
    }),
  );
  app.get("/api/documents", auth, (_req, res) => {
    const docs = db
      .prepare(
        "SELECT id,name,version,pages,updated_at,model FROM documents WHERE user_id=? ORDER BY updated_at DESC",
      )
      .all(res.locals.user.id);
    res.json({ documents: docs, mode: provider.mode, model: provider.model });
  });
  async function ingest(req: Request, res: Response, replaceId?: string) {
    const user = res.locals.user as User;
    const old = replaceId ? own(replaceId, user.id) : undefined;
    if (!req.file) throw new HttpError(400, "Select a PDF file.");
    if (
      !old &&
      (
        db
          .prepare("SELECT count(*) AS n FROM documents WHERE user_id=?")
          .get(user.id) as { n: number }
      ).n >= 30
    )
      throw new HttpError(400, "Document limit reached (30).");
    const startRevision = revision(user.id);
    const name =
      req.file.originalname
        .replace(/[\x00-\x1f\x7f]/g, "")
        .split(/[\\/]/)
        .pop()
        ?.slice(0, 180) || "document.pdf";
    if (!name.toLowerCase().endsWith(".pdf"))
      throw new HttpError(400, "Only PDF files are accepted.");
    let pages: Page[];
    try {
      pages = await extract(req.file.buffer);
    } catch (e) {
      throw new HttpError(
        422,
        e instanceof Error ? e.message : "PDF extraction failed.",
      );
    }
    const passages = chunkPages(pages);
    if (!passages.length || passages.length > 1200)
      throw new HttpError(422, "PDF exceeds the 1,200 passage limit.");
    const embeddings = await provider.embed(
      passages.map((p) => p.text),
      "document",
    );
    if (
      embeddings.length !== passages.length ||
      embeddings.some(
        (v) =>
          !Array.isArray(v) || !v.length || v.some((n) => !Number.isFinite(n)),
      )
    )
      throw new Error("Embedding response invalid.");
    const id = old?.id || randomUUID();
    transaction(db, () => {
      if (!sessionUser(req)) throw new HttpError(401, "Session expired.");
      if (revision(user.id) !== startRevision)
        throw new HttpError(
          409,
          "Your documents changed during processing. Please retry.",
        );
      const count = (
        db
          .prepare(
            "SELECT count(*) AS n FROM chunks c JOIN documents d ON d.id=c.document_id WHERE d.user_id=? AND d.id<>?",
          )
          .get(user.id, id) as { n: number }
      ).n;
      if (count + passages.length > 3000)
        throw new HttpError(400, "Workspace passage limit reached.");
      const now = new Date().toISOString();
      if (old) {
        db.prepare("DELETE FROM chunks WHERE document_id=?").run(id);
        db.prepare(
          "UPDATE documents SET name=?,version=version+1,pages=?,model=?,updated_at=? WHERE id=? AND user_id=?",
        ).run(name, pages.length, provider.model, now, id, user.id);
      } else {
        db.prepare("INSERT INTO documents VALUES(?,?,?,1,?,?,?)").run(
          id,
          user.id,
          name,
          pages.length,
          provider.model,
          now,
        );
      }
      const insert = db.prepare("INSERT INTO chunks VALUES(?,?,?,?,?)");
      passages.forEach((p, i) =>
        insert.run(
          randomUUID(),
          id,
          p.page,
          p.text,
          JSON.stringify(embeddings[i]),
        ),
      );
      bump(user.id);
    });
    res.status(old ? 200 : 201).json({ document: own(id, user.id) });
  }
  app.post(
    "/api/documents",
    auth,
    uploadLimit,
    upload.single("file"),
    async (req, res) => ingest(req, res),
  );
  app.put(
    "/api/documents/:id",
    auth,
    uploadLimit,
    upload.single("file"),
    async (req, res) => ingest(req, res, String(req.params.id)),
  );
  app.delete("/api/documents/:id", auth, (req, res) => {
    const user = res.locals.user as User;
    transaction(db, () => {
      own(String(req.params.id), user.id);
      db.prepare("DELETE FROM documents WHERE id=? AND user_id=?").run(
        String(req.params.id),
        user.id,
      );
      bump(user.id);
    });
    res.json({ ok: true });
  });
  app.post("/api/chat", auth, chatLimit, async (req, res) => {
    const user = res.locals.user as User;
    const question =
      typeof req.body?.question === "string" ? req.body.question.trim() : "";
    const ids = req.body?.documentIds;
    if (!question || question.length > 1500)
      throw new HttpError(400, "Enter a question of 1–1,500 characters.");
    if (
      ids !== undefined &&
      (!Array.isArray(ids) ||
        !ids.length ||
        ids.length > 30 ||
        ids.some((x) => typeof x !== "string"))
    )
      throw new HttpError(400, "Select at least one valid document.");
    if (ids) for (const id of ids) own(id, user.id);
    if (
      /^(hi|hello|hey|good morning|good afternoon|good evening)[.!?\s]*$/i.test(
        question,
      )
    ) {
      return res.json({
        answer:
          "Hello! Ask me a question about your uploaded documents, or request a summary.",
        citations: [],
        mode: provider.mode,
        grounded: false,
      });
    }
    const startRevision = revision(user.id);
    const scope = ids
      ? " AND d.id IN (" + ids.map(() => "?").join(",") + ")"
      : "";
    const selectedDocs = db
      .prepare("SELECT d.model FROM documents d WHERE d.user_id=?" + scope)
      .all(user.id, ...(ids || [])) as { model: string }[];
    if (selectedDocs.some((d) => d.model !== provider.model))
      throw new HttpError(
        409,
        "Selected documents use a different embedding model. Replace them with the original PDFs to re-index, or select only compatible documents.",
      );
    let query: number[] | undefined;
    if (
      selectedDocs.length &&
      !(provider.mode === "ai" && isSummary(question))
    ) {
      [query] = await provider.embed([question], "query");
      if (
        !Array.isArray(query) ||
        !query.length ||
        query.some((n) => !Number.isFinite(n))
      )
        throw new ProviderError(503, "Query embedding response invalid.");
    }
    if (!sessionUser(req)) throw new HttpError(401, "Session expired.");
    if (revision(user.id) !== startRevision)
      throw new HttpError(
        409,
        "Documents changed during the answer. Please ask again.",
      );
    const rows = db
      .prepare(
        "SELECT c.id,c.document_id AS documentId,d.name,d.version,c.page,c.text,c.vector FROM chunks c JOIN documents d ON d.id=c.document_id WHERE d.user_id=? AND d.model=?" +
          scope +
          " ORDER BY d.id,c.page,c.rowid",
      )
      .all(user.id, provider.model, ...(ids || [])) as (Omit<
      Evidence,
      "score"
    > & { vector: string })[];
    const evidence = selectEvidence(rows, question, query, provider.mode);
    const answer = await answerQuestion(provider, question, evidence);
    if (!sessionUser(req)) throw new HttpError(401, "Session expired.");
    if (revision(user.id) !== startRevision)
      throw new HttpError(
        409,
        "Documents changed during the answer. Please ask again.",
      );
    res.json(answer);
  });
  app.use((_req, res) => res.status(404).json({ error: "Route not found." }));
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ProviderError)
      return res.status(err.status).json({ error: err.message });
    if (err instanceof HttpError)
      return res.status(err.status).json({ error: err.message });
    if (err instanceof multer.MulterError)
      return res.status(400).json({
        error:
          err.code === "LIMIT_FILE_SIZE"
            ? "PDF exceeds 20 MB."
            : "Invalid upload.",
      });
    if (err instanceof SyntaxError)
      return res.status(400).json({ error: "Invalid request body." });
    console.error(
      "Request failed:",
      err instanceof Error ? err.name : "unknown",
    );
    res
      .status(503)
      .json({ error: "Request could not be completed. Please retry." });
  });
  return app;
}
