# People Lifecycle AI

Coming soon: an employee lifecycle portfolio demo covering reviews, coaching and engagement surveys.
All company and employee data will be synthetic.

Reviews and coaching exist only in the open page's memory. Reloading the page discards drafts and the
simulated HR records inbox. The Cloudflare Worker has no storage bindings.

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
