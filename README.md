# Internship Board: Secure Application Integration

A full-stack internship board. The frontend loads data from a REST API (Node.js, Express, SQLite) and has a secure application form validated on both client and server.

- **Test report:** [TEST-REPORT.md](TEST-REPORT.md) (26 of 26 tests pass)
- **Security checklist:** [SECURITY-CHECKLIST.md](SECURITY-CHECKLIST.md)

## Features
- Internship list loaded from the API with **loading skeletons, error state with retry, and empty state**
- Search, domain and mode filters (debounced, stale requests cancelled), pagination
- **Application form** (dialog): labelled fields, inline errors, validated in the browser **and** again on the server; handles 400, 409 duplicate, 429 rate limit and network errors
- **Protection:** rate limits, secure headers (CSP and more), parameterized queries, input validation, admin key for write routes
- Accessible: skip link, keyboard support, focus management, `aria-live` status, visible focus rings

## Setup

Requires Node.js 18 or newer.

```bash
npm install
npm run seed      # creates data/internships.db from data/seed.json
npm start         # open http://localhost:3000
npm test          # 26 automated tests
```

The frontend is served by the same server, so one command runs everything.

Optional environment variables:

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | 3000 | Server port |
| `DB_FILE` | `data/internships.db` | Database file |
| `ADMIN_API_KEY` | none | If set, create/update/delete of internships needs `Authorization: Bearer <key>` |
| `TRUST_PROXY` | none | Set to `1` behind a proxy so rate limits use the real client IP |

## API

| Method | Path | Success | Notes |
|---|---|---|---|
| GET | `/api/internships` | 200 | `page`, `limit` (1-50), `q`, `domain`, `mode` |
| GET | `/api/internships/:id` | 200 | |
| GET | `/api/domains` | 200 | Distinct domains for the filter |
| POST | `/api/internships` | 201 | Admin key if configured |
| PUT / PATCH | `/api/internships/:id` | 200 | Admin key if configured |
| DELETE | `/api/internships/:id` | 204 | Admin key if configured |
| POST | `/api/applications` | 201 | Application form; 5 per 15 min per IP |

Every error uses `{ "error": { "code", "message", "details?" } }`. Statuses: 400 validation, 401 unauthorized, 404 not found, 409 duplicate application, 413 too large, 429 rate limited, 500 server error.

Apply example:
```bash
curl -X POST http://localhost:3000/api/applications \
  -H "Content-Type: application/json" \
  -d '{"internship_id":1,"full_name":"Hema Sree","email":"hema@example.com","phone":"+91 98765 43210","cover_note":"I love building accessible web apps."}'
# 201 {"data":{"id":1,"message":"Application received"}}
```

Application rules: full name 2-80 letters; valid email; optional phone of 10-15 digits; cover note 10-1000 characters; one application per email per internship.

## Screenshots
| Loading | List | Empty |
|---|---|---|
| ![loading](screenshots/1-loading.png) | ![list](screenshots/2-list.png) | ![empty](screenshots/3-empty.png) |

| Form errors | Success | API error |
|---|---|---|
| ![errors](screenshots/4-form-errors.png) | ![success](screenshots/5-success.png) | ![error](screenshots/6-api-error.png) |

| Mobile form |
|---|
| ![mobile](screenshots/7-mobile-form.png) |

## Structure
```
public/            frontend (index.html, style.css, app.js)
src/app.js         routes, rate limits, secure headers, error handling
src/validate.js    server-side validation
src/db.js          SQLite connection
src/seed.js        seed script
schema.sql         tables: internships, applications
data/seed.json     seed records
test/              automated tests
```
