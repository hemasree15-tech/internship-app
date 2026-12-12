# Test Report

**Project:** Internship Board (frontend + REST API + secure application form)
**Date:** 2026-12-12 · **Node.js:** v22 · **Command:** `npm test`

## Result: 26 of 26 automated tests passed (0 failed, about 0.5 s)

Tests use Node's built-in test runner against a real Express server with an in-memory SQLite database. No external services are needed.

### API (`test/api.test.js`): 10 tests

| # | Test | Result |
|---|---|---|
| 1 | List is paginated and returns `meta` (page, limit, total, totalPages) | Pass |
| 2 | List filters by domain and mode | Pass |
| 3 | Bad pagination values return 400 `INVALID_QUERY` | Pass |
| 4 | Create returns 201 and a `Location` header | Pass |
| 5 | Create validates input (400 with field errors) | Pass |
| 6 | Invalid JSON returns 400 `INVALID_JSON` | Pass |
| 7 | Detail returns 200, missing id 404, bad id 400 | Pass |
| 8 | PUT replaces, PATCH updates partially, incomplete PUT is 400 | Pass |
| 9 | Delete returns 204, then 404 | Pass |
| 10 | Unknown route returns JSON 404 | Pass |

### Security and application form (`test/security.test.js`): 16 tests

| # | Test | Result |
|---|---|---|
| 11 | Secure headers set (CSP, nosniff, referrer policy); `X-Powered-By` removed | Pass |
| 12 | Frontend page is served as HTML | Pass |
| 13 | Valid application returns 201 and is stored (email lower-cased, phone normalised) | Pass |
| 14 | Invalid application returns 400 with errors for every bad field | Pass |
| 15 | Wrong types (objects/arrays) and non-object bodies are rejected | Pass |
| 16 | Duplicate application (same email, any letter case) returns 409 | Pass |
| 17 | Application for an unknown internship returns 404 | Pass |
| 18 | Extra fields such as `id` or `role` are ignored (no mass assignment) | Pass |
| 19 | Applications are never exposed by a GET route | Pass |
| 20 | SQL injection strings in search/filter are plain text; `%` is not a wildcard | Pass |
| 21 | SQL injection text in form fields is stored as plain text; tables survive | Pass |
| 22 | Injection in the id path (`/1 OR 1=1`) is rejected with 400 | Pass |
| 23 | Application endpoint rate limit: 3 allowed, then 429 `RATE_LIMITED` | Pass |
| 24 | General API rate limit: 4 allowed, then 429 | Pass |
| 25 | Write routes need the admin key when configured; reads stay public | Pass |
| 26 | Error responses never leak stack traces or file paths | Pass |

## Browser checks (real Chrome, scripted)

The app was run with seeded data and driven in a real browser. The Content Security Policy was active the whole time.

| Check | Result |
|---|---|
| Loading skeleton cards appear while the API call is in flight | Pass |
| 9 cards render from the API; count text and pagination show correctly | Pass |
| Domain filter narrows to 1 card; search "zzz" shows the empty state; "Clear filters" restores 9 | Pass |
| Submitting the empty form shows 3 field errors, focus moves to the first bad field | Pass |
| Valid application shows the success message; the card button becomes "Applied ✓" | Pass |
| Applying again with the same email shows the 409 message from the server | Pass |
| Posting invalid data directly to the API (bypassing the client) returns 400 | Pass |
| API returns 500: error message plus "Try again" button; retry loads the data | Pass |
| Network failure: friendly "can't reach the server" message | Pass |
| Mobile width (390 px): form dialog fits the screen | Pass |
| No CSP violations or console errors during the run | Pass |

## Not covered
- The frontend has no unit tests; it was checked through the browser run above.
- No load testing; rate limits are verified with small request counts only.
- Rate limiting is per IP and stored in memory (resets on restart; use a shared store if running several servers).
