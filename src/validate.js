const MODES = ["Remote", "Hybrid", "On-site"];

// Validates a request body. Returns { value, errors }.
// partial=true (PATCH) only checks the fields that are present.
function validateInternship(body, { partial = false } = {}) {
  const errors = [];
  const value = {};

  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return { value, errors: [{ field: "body", message: "Request body must be a JSON object" }] };
  }

  const has = (k) => body[k] !== undefined;
  const need = (k) => !partial || has(k);

  function text(field, min, max, required = true) {
    if (!has(field)) {
      if (required && need(field)) errors.push({ field, message: `${field} is required` });
      return;
    }
    if (typeof body[field] !== "string") return errors.push({ field, message: `${field} must be a string` });
    const v = body[field].trim();
    if (v.length < min || v.length > max)
      return errors.push({ field, message: `${field} must be ${min}-${max} characters` });
    value[field] = v;
  }

  function int(field, min, max, required = true, fallback) {
    if (!has(field)) {
      if (required && need(field)) errors.push({ field, message: `${field} is required` });
      else if (fallback !== undefined && !partial) value[field] = fallback;
      return;
    }
    const v = body[field];
    if (!Number.isInteger(v) || v < min || v > max)
      return errors.push({ field, message: `${field} must be a whole number between ${min} and ${max}` });
    value[field] = v;
  }

  text("title", 3, 100);
  text("company", 2, 100);
  text("domain", 2, 50);
  text("location", 2, 100);
  text("description", 0, 1000, false);

  if (!has("mode")) {
    if (need("mode")) errors.push({ field: "mode", message: "mode is required" });
  } else if (!MODES.includes(body.mode)) {
    errors.push({ field: "mode", message: `mode must be one of: ${MODES.join(", ")}` });
  } else value.mode = body.mode;

  int("stipend", 0, 1000000, false, 0);
  int("duration_months", 1, 12);

  if (has("skills")) {
    const s = body.skills;
    if (!Array.isArray(s) || s.length > 15 || s.some((x) => typeof x !== "string" || !x.trim() || x.length > 40))
      errors.push({ field: "skills", message: "skills must be an array of up to 15 non-empty strings (max 40 chars each)" });
    else value.skills = s.map((x) => x.trim());
  } else if (!partial) value.skills = [];

  if (!partial && value.description === undefined) value.description = "";

  return { value, errors };
}

// Parses pagination/filter query parameters.
function parseListQuery(query) {
  const errors = [];
  let page = 1, limit = 10;

  if (query.page !== undefined) {
    page = Number(query.page);
    if (!Number.isInteger(page) || page < 1) errors.push({ field: "page", message: "page must be a whole number >= 1" });
  }
  if (query.limit !== undefined) {
    limit = Number(query.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) errors.push({ field: "limit", message: "limit must be a whole number between 1 and 50" });
  }
  if (query.mode !== undefined && !MODES.includes(query.mode))
    errors.push({ field: "mode", message: `mode must be one of: ${MODES.join(", ")}` });

  const str = (v) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
  return { page, limit, q: str(query.q), domain: str(query.domain), mode: str(query.mode), errors };
}

// Validates an application form submission. Only known fields are read (extra fields are ignored).
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const NAME_RE = /^[\p{L}\p{M}'. -]+$/u;

function validateApplication(body) {
  const errors = [];
  const value = {};
  if (body === null || typeof body !== "object" || Array.isArray(body))
    return { value, errors: [{ field: "body", message: "Request body must be a JSON object" }] };

  if (!Number.isInteger(body.internship_id) || body.internship_id < 1)
    errors.push({ field: "internship_id", message: "internship_id must be a positive whole number" });
  else value.internship_id = body.internship_id;

  const name = typeof body.full_name === "string" ? body.full_name.trim().replace(/\s+/g, " ") : "";
  if (name.length < 2 || name.length > 80) errors.push({ field: "full_name", message: "Full name must be 2-80 characters" });
  else if (!NAME_RE.test(name)) errors.push({ field: "full_name", message: "Full name can only contain letters, spaces, apostrophes, dots and hyphens" });
  else value.full_name = name;

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email) errors.push({ field: "email", message: "Email is required" });
  else if (email.length > 254 || !EMAIL_RE.test(email)) errors.push({ field: "email", message: "Enter a valid email address" });
  else value.email = email;

  if (body.phone === undefined || body.phone === null || body.phone === "") value.phone = null;
  else {
    const phone = typeof body.phone === "string" ? body.phone.replace(/[\s-]/g, "") : "";
    if (!/^\+?\d{10,15}$/.test(phone)) errors.push({ field: "phone", message: "Phone must be 10-15 digits (optional + prefix)" });
    else value.phone = phone;
  }

  const note = typeof body.cover_note === "string" ? body.cover_note.trim() : "";
  if (note.length < 10 || note.length > 1000) errors.push({ field: "cover_note", message: "Cover note must be 10-1000 characters" });
  else value.cover_note = note;

  return { value, errors };
}

module.exports = { validateInternship, validateApplication, parseListQuery, MODES };
