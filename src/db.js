const fs = require("fs");
const path = require("path");
const Database = require("better-sqlite3");

// DB_FILE=":memory:" is used by the tests.
function openDb(file = process.env.DB_FILE || path.join(__dirname, "..", "data", "internships.db")) {
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(fs.readFileSync(path.join(__dirname, "..", "schema.sql"), "utf8"));
  return db;
}

module.exports = { openDb };
