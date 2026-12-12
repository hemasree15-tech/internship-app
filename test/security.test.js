const test = require("node:test");
const assert = require("node:assert");
const { createApp } = require("../src/app");
const { openDb } = require("../src/db");

function startApp(options = {}) {
  const db = openDb(":memory:");
  db.prepare("INSERT INTO internships (title, company, domain, mode, location, duration_months, skills) VALUES (?,?,?,?,?,?,?)")
    .run("Frontend Intern", "Acme", "Web Development", "Remote", "India", 3, '["HTML"]');
  return new Promise((resolve) => {
    const server = createApp(db, { generalMax: 10000, applyMax: 10000, ...options }).listen(0, () =>
      resolve({ server, db, base: `http://localhost:${server.address().port}` })
    );
  });
}
const json = (base, path, method, body, headers = {}) =>
  fetch(base + path, { method, headers: { "Content-Type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
const goodApp = { internship_id: 1, full_name: "Hema Sree", email: "hema@example.com", phone: "+91 98765 43210", cover_note: "I love building accessible web apps." };

// ---------- Secure headers ----------
test("secure headers are set and x-powered-by is removed", async () => {
  const { server, base } = await startApp();
  const r = await fetch(base + "/");
  const csp = r.headers.get("content-security-policy");
  assert.ok(csp.includes("default-src 'self'") && csp.includes("script-src 'self'") && csp.includes("frame-ancestors 'none'"));
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.ok(r.headers.get("referrer-policy"));
  assert.equal(r.headers.get("x-powered-by"), null);
  const api = await fetch(base + "/api/internships");
  assert.equal(api.headers.get("x-content-type-options"), "nosniff");
  server.close();
});

test("frontend page is served", async () => {
  const { server, base } = await startApp();
  const r = await fetch(base + "/");
  assert.equal(r.status, 200);
  assert.ok((r.headers.get("content-type") || "").includes("text/html"));
  server.close();
});

// ---------- Application form: server-side validation ----------
test("valid application returns 201 and is stored", async () => {
  const { server, db, base } = await startApp();
  const r = await json(base, "/api/applications", "POST", goodApp);
  assert.equal(r.status, 201);
  const row = db.prepare("SELECT * FROM applications").get();
  assert.equal(row.email, "hema@example.com");
  assert.equal(row.phone, "+919876543210");
  server.close();
});

test("invalid application returns 400 with field errors", async () => {
  const { server, base } = await startApp();
  const r = await json(base, "/api/applications", "POST", { internship_id: 1, full_name: "A", email: "nope", phone: "12", cover_note: "short" });
  const j = await r.json();
  assert.equal(r.status, 400);
  assert.equal(j.error.code, "VALIDATION_ERROR");
  assert.deepEqual(j.error.details.map((d) => d.field).sort(), ["cover_note", "email", "full_name", "phone"]);
  server.close();
});

test("wrong types and non-object bodies are rejected", async () => {
  const { server, base } = await startApp();
  assert.equal((await json(base, "/api/applications", "POST", { ...goodApp, full_name: { $ne: 1 }, email: ["a@b.co"] })).status, 400);
  assert.equal((await json(base, "/api/applications", "POST", [1, 2])).status, 400);
  const bad = await fetch(base + "/api/applications", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{oops" });
  assert.equal(bad.status, 400);
  server.close();
});

test("duplicate application returns 409", async () => {
  const { server, base } = await startApp();
  assert.equal((await json(base, "/api/applications", "POST", goodApp)).status, 201);
  const dup = await json(base, "/api/applications", "POST", { ...goodApp, email: "HEMA@example.com" });
  assert.equal(dup.status, 409);
  assert.equal((await dup.json()).error.code, "DUPLICATE_APPLICATION");
  server.close();
});

test("application for unknown internship returns 404", async () => {
  const { server, base } = await startApp();
  assert.equal((await json(base, "/api/applications", "POST", { ...goodApp, internship_id: 999 })).status, 404);
  server.close();
});

test("extra fields in the body are ignored (no mass assignment)", async () => {
  const { server, db, base } = await startApp();
  await json(base, "/api/applications", "POST", { ...goodApp, id: 500, created_at: "1999-01-01", role: "admin" });
  const row = db.prepare("SELECT * FROM applications").get();
  assert.notEqual(row.id, 500);
  assert.notEqual(row.created_at, "1999-01-01");
  server.close();
});

test("applications are never exposed by the API", async () => {
  const { server, base } = await startApp();
  await json(base, "/api/applications", "POST", goodApp);
  assert.equal((await fetch(base + "/api/applications")).status, 404);
  server.close();
});

// ---------- Parameterized queries / injection ----------
test("SQL injection in search and filters is treated as plain text", async () => {
  const { server, db, base } = await startApp();
  for (const evil of ["' OR '1'='1", "'; DROP TABLE internships; --", "%", "_"]) {
    const r = await fetch(`${base}/api/internships?q=${encodeURIComponent(evil)}&domain=${encodeURIComponent(evil)}`);
    assert.equal(r.status, 200);
    assert.equal((await r.json()).data.length, 0);
  }
  const wild = await (await fetch(`${base}/api/internships?q=${encodeURIComponent("%")}`)).json();
  assert.equal(wild.data.length, 0); // "%" is escaped, not a wildcard
  assert.equal(db.prepare("SELECT COUNT(*) n FROM internships").get().n, 1);
  server.close();
});

test("SQL injection in application fields is stored as plain text and the table survives", async () => {
  const { server, db, base } = await startApp();
  const r = await json(base, "/api/applications", "POST", { ...goodApp, cover_note: "x'); DROP TABLE applications; --" });
  assert.equal(r.status, 201);
  assert.match(db.prepare("SELECT cover_note FROM applications").get().cover_note, /DROP TABLE/);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM applications").get().n, 1);
  server.close();
});

test("injection in the id path is rejected", async () => {
  const { server, base } = await startApp();
  assert.equal((await fetch(base + "/api/internships/1%20OR%201=1")).status, 400);
  server.close();
});

// ---------- Rate limiting ----------
test("application endpoint is rate limited (429 + JSON error)", async () => {
  const { server, base } = await startApp({ applyMax: 3 });
  const codes = [];
  for (let i = 0; i < 5; i++) codes.push((await json(base, "/api/applications", "POST", { ...goodApp, email: `u${i}@example.com` })).status);
  assert.deepEqual(codes, [201, 201, 201, 429, 429]);
  const r = await json(base, "/api/applications", "POST", goodApp);
  assert.equal(r.status, 429);
  assert.equal((await r.json()).error.code, "RATE_LIMITED");
  assert.ok(r.headers.get("ratelimit") || r.headers.get("ratelimit-policy"));
  server.close();
});

test("general API is rate limited", async () => {
  const { server, base } = await startApp({ generalMax: 4 });
  const codes = [];
  for (let i = 0; i < 6; i++) codes.push((await fetch(base + "/api/internships")).status);
  assert.deepEqual(codes, [200, 200, 200, 200, 429, 429]);
  server.close();
});

// ---------- Admin protection on write routes ----------
test("write routes require the admin key when configured", async () => {
  const { server, base } = await startApp({ adminKey: "secret-key-123" });
  const rec = { title: "QA Intern", company: "TestCo", domain: "Testing", mode: "Remote", location: "India", duration_months: 2 };
  assert.equal((await json(base, "/api/internships", "POST", rec)).status, 401);
  assert.equal((await json(base, "/api/internships/1", "DELETE", undefined, { Authorization: "Bearer wrong" })).status, 401);
  assert.equal((await json(base, "/api/internships", "POST", rec, { Authorization: "Bearer secret-key-123" })).status, 201);
  assert.equal((await fetch(base + "/api/internships")).status, 200); // reads stay public
  server.close();
});

test("errors never leak internals", async () => {
  const { server, base } = await startApp();
  const r = await fetch(base + "/api/nope");
  const text = await r.text();
  assert.equal(r.status, 404);
  assert.ok(!/stack|node_modules|\.js:/i.test(text));
  server.close();
});
