# People Lifecycle AI

A portfolio demo for the fictional company Northvale Works: employee and manager reviews, automated review schedules, HR dashboards and templates, coaching records, and anonymous engagement surveys.
All company and employee data is synthetic.

Demo Mode is the default. Optional Live AI uses the visitor's own API key, held only in memory, and sends scrubbed text for a single requested suggestion.

Reviews and coaching exist only in the open page's memory. Reloading the page discards drafts and the
simulated HR records inbox. The Cloudflare Worker has no storage bindings.

## How this works

People Lifecycle AI is a portfolio demo for the fictional company Northvale Works. Switch between Employee, Manager and HR to see the same employee lifecycle from each role.

- Employees and managers write quarterly, semi-annual and annual reviews and compare their answers side by side before the manager submits a review to HR.
- HR follows review schedules and completion and maintains the review and survey templates.
- Managers document compliments and coaching conversations.
- The engagement survey shows aggregated, anonymous results.

All company and employee data is synthetic. Reviews and coaching remain only in the open page's memory and disappear when the page is reloaded.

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
