import { APP_NAME, HOME_SCREEN_NAME, CANONICAL_ORIGIN, REPO_URL } from "../public/brand.js";
// Suite bar and ?from= handoff banner, filled in by the Worker so the page never shifts.
export const SUITE_APPS = [
  { id: "field-sales", label: "Field Sales", url: "https://map.jmottram-ai.com/" },
  { id: "triage", label: "Service Coordinator", url: "https://triage.jmottram-ai.com/" },
  { id: "inventory", label: "Inventory", url: "https://inventory.jmottram-ai.com/" },
  { id: "people", label: "Engagement", url: "https://people.jmottram-ai.com/" },
  { id: "marketing", label: "Marketing", url: "https://marketing.jmottram-ai.com/" },
];
const CURRENT = "people";
const START = '<div class="suite-top" id="suiteTop"';
const END = '</ul></nav></div>';

/** Only exact ids of another demo are accepted. "map" is an older name for Field Sales. */
export function parseFrom(raw) {
  const id = raw === "map" ? "field-sales" : raw;
  return SUITE_APPS.find((a) => a.id === id && a.id !== CURRENT) || null;
}

export function suiteTopHtml(from = null) {
  const items = SUITE_APPS.map((a) => a.id === CURRENT
    ? '<li><span class="suite-item suite-current" data-app="' + a.id + '" aria-current="page">' + a.label + '</span></li>'
    : '<li><a class="suite-item" data-app="' + a.id + '" href="' + a.url + '?from=' + CURRENT + '">' + a.label + '</a></li>').join("");
  const banner = from
    ? '<div class="suite-handoff" id="suiteHandoff" role="region" aria-label="Handoff" data-from="' + from.id + '">' +
      '<span class="suite-handoff-text">You came here from <strong>' + from.label + '</strong></span>' +
      '<a class="suite-back" href="' + from.url + '">← Back to ' + from.label + '</a>' +
      '<button type="button" class="suite-dismiss" id="suiteDismiss" aria-label="Dismiss this message">×</button></div>'
    : "";
  return START + ' data-current="' + CURRENT + '"><nav class="suite-bar" aria-label="Demo suite"><span class="suite-name">Demo suite</span><ul>' + items + '</ul></nav>' + banner + '</div>';
}

/** Fills in the product name and the suite bar from one source each. */

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const DESCRIPTION = "Employee reviews, coaching and engagement surveys with 100% synthetic data.";

export function renderHome(html, url) {
  const ld = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: APP_NAME,
    url: CANONICAL_ORIGIN + "/",
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    description: DESCRIPTION,
    author: { "@type": "Person", "@id": "https://jmottram-ai.com/#jason", name: "Jason Mottram", url: "https://jmottram-ai.com/" },
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  }).replace(/</g, String.fromCharCode(92) + "u003c");
  const values = {
    APP_NAME: esc(APP_NAME),
    HOME_SCREEN_NAME: esc(HOME_SCREEN_NAME),
    ORIGIN: CANONICAL_ORIGIN,
    REPO_URL: REPO_URL,
    DESCRIPTION: esc(DESCRIPTION),
    LD: ld,
    SUITE: suiteTopHtml(parseFrom(url.searchParams.get("from"))),
  };
  return html.replace(/@@([A-Z_]+)@@/g, (match, key) => Object.prototype.hasOwnProperty.call(values, key) ? values[key] : match);
}
