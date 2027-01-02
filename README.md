# Employee Engagement

Live demo: https://people.jmottram-ai.com

An applied AI portfolio demo for the fictional company **Northvale Works**: employee and manager reviews, automated start-date review schedules, coaching records, anonymous engagement surveys, an HR dashboard with versioned templates, a Branch & Department Rollup, and Manager Action Plans.

All company, branch, department, and employee data is **100% synthetic** ($0 budget, Demo Mode by default). Built with an "80% wow, 0% secret sauce" approach — realistic operational workflows with no proprietary HR scoring, weighting, or tolerance formulas.

Reviews, coaching records, survey submissions, and action items exist only in the open page's memory. Reloading the page discards session changes. The Cloudflare Worker has no storage bindings.

## How this works

- **Reviews & Automated Schedules:** Switch between Employee, Manager, and HR views. HR enters an employee start date, and the simulated clock opens reviews on a quarterly, semi-annual, or annual cadence with 72h / 48h / 24h reminders. Employees and managers complete reviews separately and compare answers side by side.
- **Coaching Records:** Managers document compliments and coaching conversations, check wording for neutral observable language, and prepare an employee copy or simulated HR PDF record.
- **Anonymous Engagement Surveys:** Collects synthetic survey responses and shows a live participation gauge. Group breakdowns require at least 5 responses; smaller groups (and complementary groups when needed) stay hidden to protect anonymity.
- **Branch & Department Rollup:** Executive view across synthetic branches and departments showing review completion (excluding unlinked manual reviews from on-time rate), coaching cadence, and anonymous survey participation and themes, while enforcing the 5-response anonymity threshold.
- **Manager Action Plans:** Turn any survey theme or coaching trend into a tracked session action item with owner role, target date, and status (`Open`, `In Progress`, `Done`). Demo Mode provides deterministic operational suggestions; optional BYOK Live AI drafts suggestions using the visitor's own key held only in memory, with PII scrubbed before any request.
- **HR Dashboard & Templates:** HR tracks company-wide review status and edits versioned review and survey templates without altering previously opened reviews.

## Architecture

- **Frontend:** Plain HTML, CSS, and ES modules in `public/` with zero build step and zero browser storage.
- **Worker:** Cloudflare Workers + Static Assets (`src/worker.js`, `src/api.js`, `src/assist.js`) handling security headers, CSP, suite navigation, and optional stateless BYOK `/api/assist` requests with strict origin validation and PII scrubbing.
- **Tests:** Automated `node:test` unit, Worker, privacy, and headless Chromium layout/workflow tests in `tests/`.

## Development

```sh
npm ci
npm test
npm run dev
npm run deploy:preview
```

## License

MIT
