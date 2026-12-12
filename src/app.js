const path = require("path");
const crypto = require("crypto");
const express = require("express");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const { openDb } = require("./db");
const { validateInternship, validateApplication, parseListQuery } = require("./validate");

// Builds the Express app around a database handle (so tests can use an in-memory DB).
// options: generalMax, applyMax, windowMs (rate limits), adminKey (protects write routes)
function createApp(db = openDb(), options = {}) {
  const {
    windowMs = 15 * 60 * 1000,
    generalMax = 100,
    applyMax = 5,
    adminKey = process.env.ADMIN_API_KEY || "",
  } = options;

  const app = express();
  app.disable("x-powered-by");
  if (process.env.TRUST_PROXY) app.set("trust proxy", Number(process.env.TRUST_PROXY) || 1);

  // Consistent error shape: { error: { code, message, details? } }
  const fail = (res, status, code, message, details) =>
    res.status(status).json({ error: { code, message, ...(details ? { details } : {}) } });

  // ---- Secure headers (CSP, nosniff, frame protection, referrer policy, ...) ----
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'"],
          imgSrc: ["'self'", "data:"],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
      crossOriginResourcePolicy: { policy: "same-origin" },
    })
  );

  // ---- Rate limits (per IP) ----
  const limitHandler = (req, res) =>
    fail(res, 429, "RATE_LIMITED", "Too many requests. Please wait a few minutes and try again.");
  const base = { windowMs, standardHeaders: "draft-7", legacyHeaders: false, handler: limitHandler };
  const generalLimiter = rateLimit({ ...base, limit: generalMax });
  const applyLimiter = rateLimit({ ...base, limit: applyMax });

  app.use(express.json({ limit: "100kb" }));

  const toApi = (row) => ({ ...row, skills: JSON.parse(row.skills) });

  function parseId(req, res) {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
      fail(res, 400, "INVALID_ID", "id must be a positive whole number");
      return null;
    }
    return id;
  }

  // Write routes for internship records need the admin key when one is configured.
  function requireAdmin(req, res, next) {
    if (!adminKey) return next();
    const given = Buffer.from(String(req.get("authorization") || "").replace(/^Bearer\s+/i, ""));
    const wanted = Buffer.from(adminKey);
    if (given.length === wanted.length && crypto.timingSafeEqual(given, wanted)) return next();
    return fail(res, 401, "UNAUTHORIZED", "A valid admin key is required for this action");
  }

  app.get("/health", (req, res) => res.json({ status: "ok" }));

  // Frontend (same origin as the API, so no CORS is needed)
  app.use(express.static(path.join(__dirname, "..", "public")));

  app.use("/api", generalLimiter);

  app.get("/api/domains", (req, res) => {
    const rows = db.prepare("SELECT DISTINCT domain FROM internships ORDER BY domain").all();
    res.json({ data: rows.map((r) => r.domain) });
  });

  // LIST: GET /api/internships?page=1&limit=10&q=react&domain=Web%20Development&mode=Remote
  app.get("/api/internships", (req, res) => {
    const { page, limit, q, domain, mode, errors } = parseListQuery(req.query);
    if (errors.length) return fail(res, 400, "INVALID_QUERY", "Invalid query parameters", errors);

    const where = [];
    const params = {};
    if (q) {
      where.push("(title LIKE @q ESCAPE '\\' OR company LIKE @q ESCAPE '\\' OR skills LIKE @q ESCAPE '\\')");
      params.q = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
    }
    if (domain) { where.push("domain = @domain"); params.domain = domain; }
    if (mode) { where.push("mode = @mode"); params.mode = mode; }
    const clause = where.length ? "WHERE " + where.join(" AND ") : "";

    // All values go through bound parameters (never string-concatenated into SQL).
    const total = db.prepare(`SELECT COUNT(*) AS n FROM internships ${clause}`).get(params).n;
    const rows = db
      .prepare(`SELECT * FROM internships ${clause} ORDER BY id LIMIT @limit OFFSET @offset`)
      .all({ ...params, limit, offset: (page - 1) * limit });

    res.json({
      data: rows.map(toApi),
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  });

  app.get("/api/internships/:id", (req, res) => {
    const id = parseId(req, res);
    if (id === null) return;
    const row = db.prepare("SELECT * FROM internships WHERE id = ?").get(id);
    if (!row) return fail(res, 404, "NOT_FOUND", `Internship ${id} not found`);
    res.json({ data: toApi(row) });
  });

  app.post("/api/internships", requireAdmin, (req, res) => {
    const { value, errors } = validateInternship(req.body);
    if (errors.length) return fail(res, 400, "VALIDATION_ERROR", "Invalid internship data", errors);
    const info = db
      .prepare(
        `INSERT INTO internships (title, company, domain, mode, location, stipend, duration_months, skills, description)
         VALUES (@title, @company, @domain, @mode, @location, @stipend, @duration_months, @skills, @description)`
      )
      .run({ ...value, skills: JSON.stringify(value.skills) });
    const row = db.prepare("SELECT * FROM internships WHERE id = ?").get(info.lastInsertRowid);
    res.status(201).location(`/api/internships/${row.id}`).json({ data: toApi(row) });
  });

  function update(partial) {
    return (req, res) => {
      const id = parseId(req, res);
      if (id === null) return;
      const existing = db.prepare("SELECT * FROM internships WHERE id = ?").get(id);
      if (!existing) return fail(res, 404, "NOT_FOUND", `Internship ${id} not found`);

      const { value, errors } = validateInternship(req.body, { partial });
      if (errors.length) return fail(res, 400, "VALIDATION_ERROR", "Invalid internship data", errors);
      if (partial && Object.keys(value).length === 0)
        return fail(res, 400, "VALIDATION_ERROR", "Provide at least one field to update");

      const merged = { ...toApi(existing), ...value };
      db.prepare(
        `UPDATE internships SET title=@title, company=@company, domain=@domain, mode=@mode, location=@location,
           stipend=@stipend, duration_months=@duration_months, skills=@skills, description=@description,
           updated_at=datetime('now') WHERE id=@id`
      ).run({ ...merged, skills: JSON.stringify(merged.skills), id });
      res.json({ data: toApi(db.prepare("SELECT * FROM internships WHERE id = ?").get(id)) });
    };
  }
  app.put("/api/internships/:id", requireAdmin, update(false));
  app.patch("/api/internships/:id", requireAdmin, update(true));

  app.delete("/api/internships/:id", requireAdmin, (req, res) => {
    const id = parseId(req, res);
    if (id === null) return;
    const info = db.prepare("DELETE FROM internships WHERE id = ?").run(id);
    if (info.changes === 0) return fail(res, 404, "NOT_FOUND", `Internship ${id} not found`);
    res.status(204).end();
  });

  // APPLY: server-side validated, stricter rate limit. Applications are never returned by the API
  // (they contain personal data), so there is no GET route for them.
  app.post("/api/applications", applyLimiter, (req, res) => {
    const { value, errors } = validateApplication(req.body);
    if (errors.length) return fail(res, 400, "VALIDATION_ERROR", "Please fix the highlighted fields", errors);

    const exists = db.prepare("SELECT id FROM internships WHERE id = ?").get(value.internship_id);
    if (!exists) return fail(res, 404, "NOT_FOUND", `Internship ${value.internship_id} not found`);

    try {
      const info = db
        .prepare(
          `INSERT INTO applications (internship_id, full_name, email, phone, cover_note)
           VALUES (@internship_id, @full_name, @email, @phone, @cover_note)`
        )
        .run(value);
      res.status(201).json({ data: { id: Number(info.lastInsertRowid), message: "Application received" } });
    } catch (err) {
      if (String(err.code).startsWith("SQLITE_CONSTRAINT"))
        return fail(res, 409, "DUPLICATE_APPLICATION", "You have already applied to this internship with this email");
      throw err;
    }
  });

  // Unknown API route -> JSON 404
  app.use("/api", (req, res) => fail(res, 404, "ROUTE_NOT_FOUND", `${req.method} ${req.originalUrl.split("?")[0]} does not exist`));
  app.use((req, res) => fail(res, 404, "ROUTE_NOT_FOUND", `${req.method} ${req.path} does not exist`));

  // Bad JSON and unexpected errors (internal details are never sent to the client)
  app.use((err, req, res, next) => {
    if (err.type === "entity.parse.failed") return fail(res, 400, "INVALID_JSON", "Request body is not valid JSON");
    if (err.type === "entity.too.large") return fail(res, 413, "PAYLOAD_TOO_LARGE", "Request body too large");
    console.error(err);
    fail(res, 500, "INTERNAL_ERROR", "Something went wrong on the server");
  });

  return app;
}

module.exports = { createApp };
