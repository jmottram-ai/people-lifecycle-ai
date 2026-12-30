// Small DOM helpers. All content is inserted as text, never as HTML.
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith("on") && typeof value === "function") el.addEventListener(key.slice(2), value);
    else if (key === "class") el.className = value;
    else if (key === "value") el.value = value;
    else if (["checked", "disabled", "hidden", "readOnly", "selected"].includes(key)) el[key] = Boolean(value);
    else el.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children.flat(Infinity)) {
    if (child === undefined || child === null || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

export function segmented(label, options, current, onChange, extra = {}) {
  return h("div", { class: "seg", role: "group", "aria-label": label, ...extra },
    options.map(([value, text]) => h("button", {
      type: "button",
      class: value === current ? "active" : "",
      "aria-pressed": String(value === current),
      "data-value": value,
      onclick: () => onChange(value),
    }, text)));
}

export function field(label, control, hint) {
  return h("label", { class: "field" }, h("span", { class: "field-label" }, label),
    hint ? h("span", { class: "field-hint" }, hint) : null, control);
}

export function area(id, value, onInput, attrs = {}) {
  return h("textarea", {
    id, autocomplete: "off", rows: 3, ...attrs,
    oninput: (e) => onInput(e.target.value),
  }, value || "");
}
