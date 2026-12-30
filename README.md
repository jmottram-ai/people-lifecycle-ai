# People Lifecycle AI

A portfolio demo for the fictional company Northvale Works: employee and manager reviews, automated review schedules, HR dashboards and templates, coaching records, and anonymous engagement surveys.
All company and employee data is synthetic.

Demo Mode is the default. Optional Live AI uses the visitor's own API key, held only in memory, and sends scrubbed text for a single requested suggestion.

Reviews and coaching exist only in the open page's memory. Reloading the page discards drafts and the
simulated HR records inbox. The Cloudflare Worker has no storage bindings.

## How this works

- Switch between Employee, Manager and HR to try each role. HR enters a start date, and the simulated clock opens reviews on the selected quarterly, semi-annual or annual cadence.
- Employees and managers complete their reviews separately and compare the answers side by side. Submitting sends a simulated record to HR while the page remains open.
- HR maintains versioned review and survey templates. A review keeps the template version that was active when it opened.
- Managers document compliments and coaching, check their wording, and prepare an employee copy.
- The engagement survey reports results only for groups large enough to protect anonymity. HR can see participation and preview simulated reminders.

## Development

```sh
npm ci
npm test
npm run dev
npm run deploy:preview
```

The UI is plain HTML, CSS and ES modules in `public/`, served by the Worker in `src/`. There is no build step.

## License

MIT
