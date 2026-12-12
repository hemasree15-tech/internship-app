const fs = require("fs");
const path = require("path");
const { openDb } = require("./db");

// Loads data/seed.json into the database. Run: npm run seed (add --reset to wipe first)
const db = openDb();
const records = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "seed.json"), "utf8"));

if (process.argv.includes("--reset")) db.exec("DELETE FROM internships; DELETE FROM sqlite_sequence WHERE name='internships';");

const count = db.prepare("SELECT COUNT(*) AS n FROM internships").get().n;
if (count > 0 && !process.argv.includes("--reset")) {
  console.log(`Table already has ${count} rows. Use "npm run seed -- --reset" to replace them.`);
  process.exit(0);
}

const insert = db.prepare(
  `INSERT INTO internships (title, company, domain, mode, location, stipend, duration_months, skills, description)
   VALUES (@title, @company, @domain, @mode, @location, @stipend, @duration_months, @skills, @description)`
);
db.transaction((rows) => {
  for (const r of rows) insert.run({ ...r, skills: JSON.stringify(r.skills || []), description: r.description || "" });
})(records);

console.log(`Seeded ${records.length} internships.`);
