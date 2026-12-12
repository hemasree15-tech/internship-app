# Security Checklist

Status key: ✅ done and tested · ⚠️ needs action when deploying

## Input and data
- ✅ **Server-side validation** for every write: types, lengths, allowed values, email and phone format (`src/validate.js`). Client-side checks are only for convenience.
- ✅ **Parameterized queries only.** All SQL uses bound parameters (`@name` / `?`). No user input is joined into SQL text. Search `%` and `_` are escaped. (Tests 20-22.)
- ✅ **No mass assignment.** Only known fields are read from request bodies. (Test 18.)
- ✅ **Duplicate protection.** `UNIQUE (internship_id, email)` in the database, returned as 409. (Test 16.)
- ✅ **Database constraints** back up validation (CHECK rules, foreign keys with cascade).
- ✅ **Body size limit** of 100 KB; oversize returns 413.

## Output and browser
- ✅ **XSS prevention.** API data is HTML-escaped before rendering; filter options are built with `textContent`.
- ✅ **Content Security Policy** (via Helmet): scripts and styles only from the same origin, no inline scripts, no framing, no plugins. The frontend uses no inline JS or CSS.
- ✅ **Other secure headers:** `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Cross-Origin-Resource-Policy`, and `X-Powered-By` removed. (Test 11.)
- ✅ **No CORS.** The frontend is served by the same server, so other websites cannot call the API from a browser.

## Abuse protection
- ✅ **Rate limits per IP:** 100 requests per 15 min on the API, and 5 per 15 min on the application form. Returns 429 with a JSON error and `RateLimit` headers. (Tests 23-24.)
- ✅ **Write routes protected.** Create, update and delete of internships need `Authorization: Bearer <ADMIN_API_KEY>` when the key is set; compared in constant time. (Test 25.)
- ✅ **Personal data kept private.** Applications have no GET route, so names, emails and phones cannot be read through the API. (Test 19.)

## Errors and logging
- ✅ **Consistent JSON errors** that never include stack traces, SQL or file paths; details are logged on the server only. (Test 26.)

## Before going live
- ⚠️ Set `ADMIN_API_KEY` to a long random value. Without it the write routes are open.
- ⚠️ Serve over **HTTPS** (a host or reverse proxy such as Nginx, Render or Railway handles this) and add `Strict-Transport-Security`.
- ⚠️ Behind a proxy, set `TRUST_PROXY=1` so rate limits use the real client IP, not the proxy's.
- ⚠️ Add a way for admins to view applications (with login) and a data-retention rule, since applications hold personal data.
- ⚠️ Consider CAPTCHA or email verification if the form gets spam; run `npm audit` regularly.
