const test = require("node:test");
const assert = require("node:assert");
const { createApp } = require("../src/app");
const { openDb } = require("../src/db");

let server, base;
const valid = { title: "QA Intern", company: "TestCo", domain: "Testing", mode: "Remote", location: "India", stipend: 1000, duration_months: 2, skills: ["Jest"], description: "Write tests." };
const call = (path, opts = {}) =>
  fetch(base + path, { headers: { "Content-Type": "application/json" }, ...opts, body: opts.body === undefined ? undefined : typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body) });

test.before(async () => {
  const db = openDb(":memory:");
  for (let i = 1; i <= 25; i++)
    db.prepare("INSERT INTO internships (title, company, domain, mode, location, duration_months, skills) VALUES (?,?,?,?,?,?,?)")
      .run(`Intern ${i}`, "Acme", i % 2 ? "Web Development" : "Design", i % 3 ? "Remote" : "Hybrid", "India", 3, '["JS"]');
  await new Promise((r) => (server = createApp(db, { generalMax: 10000, applyMax: 10000 }).listen(0, r)));
  base = `http://localhost:${server.address().port}`;
});
test.after(() => server.close());

test("list is paginated with meta", async () => {
  const r = await call("/api/internships?page=2&limit=10");
  const j = await r.json();
  assert.equal(r.status, 200);
  assert.equal(j.data.length, 10);
  assert.deepEqual(j.meta, { page: 2, limit: 10, total: 25, totalPages: 3 });
});
test("list filters by domain and mode", async () => {
  const j = await (await call("/api/internships?domain=Design&mode=Remote&limit=50")).json();
  assert.ok(j.data.length > 0 && j.data.every((x) => x.domain === "Design" && x.mode === "Remote"));
});
test("bad pagination returns 400", async () => {
  const r = await call("/api/internships?page=0&limit=500");
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error.code, "INVALID_QUERY");
});
test("create returns 201 + Location", async () => {
  const r = await call("/api/internships", { method: "POST", body: valid });
  const j = await r.json();
  assert.equal(r.status, 201);
  assert.ok(r.headers.get("location").endsWith(`/${j.data.id}`));
  assert.deepEqual(j.data.skills, ["Jest"]);
});
test("create validates input", async () => {
  const r = await call("/api/internships", { method: "POST", body: { title: "x", mode: "Mars", duration_months: 99 } });
  const j = await r.json();
  assert.equal(r.status, 400);
  assert.equal(j.error.code, "VALIDATION_ERROR");
  assert.ok(j.error.details.length >= 4);
});
test("invalid JSON returns 400", async () => {
  const r = await call("/api/internships", { method: "POST", body: "{bad json" });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error.code, "INVALID_JSON");
});
test("detail 200, missing 404, bad id 400", async () => {
  assert.equal((await call("/api/internships/1")).status, 200);
  assert.equal((await call("/api/internships/99999")).status, 404);
  assert.equal((await call("/api/internships/abc")).status, 400);
});
test("PUT replaces, PATCH updates partially", async () => {
  const put = await call("/api/internships/1", { method: "PUT", body: valid });
  assert.equal(put.status, 200);
  assert.equal((await put.json()).data.title, "QA Intern");
  const patch = await call("/api/internships/1", { method: "PATCH", body: { stipend: 2500 } });
  const j = await patch.json();
  assert.equal(j.data.stipend, 2500);
  assert.equal(j.data.title, "QA Intern");
  assert.equal((await call("/api/internships/1", { method: "PUT", body: { title: "only title" } })).status, 400);
});
test("delete returns 204 then 404", async () => {
  assert.equal((await call("/api/internships/2", { method: "DELETE" })).status, 204);
  assert.equal((await call("/api/internships/2", { method: "DELETE" })).status, 404);
});
test("unknown route returns JSON 404", async () => {
  const r = await call("/nope");
  assert.equal(r.status, 404);
  assert.equal((await r.json()).error.code, "ROUTE_NOT_FOUND");
});
