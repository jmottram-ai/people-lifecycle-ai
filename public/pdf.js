// Hand-written PDF 1.4 writer. Uses standard PDF fonts; no library or network request.
import { COMPANY } from "./data.js";

const W = 612;
const H = 792;
const M = 40;
const CW = W - M * 2;

const regular = "278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015".split(",").map(Number);
const upper = [667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611];
const lower = [556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,556,500];
const boldUpper = [722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611];
const boldLower = [556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500];

function normalize(value) {
  return String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, "    ")
    .replace(/[–—]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, "...")
    .replace(/•/g, "·")
    .split("")
    .map((ch) => {
      const c = ch.charCodeAt(0);
      if (ch === "\n" || (c >= 32 && c <= 126) || (c >= 160 && c <= 255)) return ch;
      const base = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      if (base && /^[\x20-\x7e]+$/.test(base)) return base;
      if (/[\uD800-\uDBFF]/.test(ch)) return "?";
      if (/[\uDC00-\uDFFF]/.test(ch)) return "";
      return "?";
    }).join("");
}

function widthOf(text, size, bold = false) {
  let total = 0;
  for (const ch of text) {
    const base = ch.normalize("NFD")[0];
    const c = base.charCodeAt(0);
    if (c >= 32 && c <= 64) total += regular[c - 32] * (bold && ch !== " " ? 1.08 : 1);
    else if (c >= 65 && c <= 90) total += (bold ? boldUpper : upper)[c - 65];
    else if (c >= 97 && c <= 122) total += (bold ? boldLower : lower)[c - 97];
    else total += 600;
  }
  return total * size / 1000;
}

function wrap(value, width, size, bold = false) {
  const out = [];
  for (const paragraph of normalize(value).split("\n")) {
    if (!paragraph) { out.push(""); continue; }
    let line = "";
    for (const word of paragraph.split(/ +/)) {
      const candidate = line ? line + " " + word : word;
      if (widthOf(candidate, size, bold) <= width) { line = candidate; continue; }
      if (line) { out.push(line); line = ""; }
      for (const ch of word) {
        if (line && widthOf(line + ch, size, bold) > width) {
          out.push(line);
          line = "";
        }
        line += ch;
      }
    }
    out.push(line);
  }
  return out;
}

function escape(text) {
  return text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function text(value, x, y, size = 10, bold = false, color = "0.08 0.12 0.20") {
  return "BT /" + (bold ? "F2" : "F1") + " " + size + " Tf " + color + " rg " +
    x.toFixed(2) + " " + y.toFixed(2) + " Td (" + escape(normalize(value)) + ") Tj ET\n";
}

function rect(x, y, w, h, color) {
  return color + " rg " + [x, y, w, h].map((n) => n.toFixed(2)).join(" ") + " re f\n";
}

export function formatTimestamp(iso) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit", timeZoneName: "short",
  }).format(new Date(iso));
}

export function buildPdf(entry) {
  const doc = entry.content.document;
  if (!doc) throw new Error("The document content is missing.");
  const pages = [];
  let page;
  let y;
  const bottom = 62;

  function addPage() {
    page = [];
    pages.push(page);
    const c = 0.8480, s = 0.5299;
    page.push("q\n" + c + " " + s + " " + -s + " " + c + " 110 235 cm\n" +
      text("SYNTHETIC DEMO", 0, 0, 46, true, "0.91 0.91 0.91") + "Q\n");
    page.push(rect(0, H - 76, W, 76, "0.07 0.12 0.22"));
    page.push(text(doc.title, M, H - 36, 18, true, "1 1 1"));
    page.push(text("Synthetic demo record  |  " + entry.delivery, M, H - 57, 10, false, "0.80 0.87 0.95"));
    y = H - 100;
  }
  addPage();

  function ensure(height) {
    if (y - height < bottom) {
      addPage();
      return true;
    }
    return false;
  }

  for (const block of doc.blocks) {
    if (block.type === "heading") {
      ensure(54);
      y -= 8;
      page.push(text(block.text, M, y - 12, 13, true, "0.05 0.32 0.48"));
      y -= 21;
      page.push(rect(M, y, CW, 0.6, "0.78 0.82 0.87"));
      y -= 10;
    } else if (block.type === "text") {
      const size = block.size || 10;
      const content = [];
      if (block.label) {
        for (const line of wrap(block.label, CW, size, true)) content.push({ line, bold: true });
      }
      const value = block.text || "Not provided";
      for (const line of wrap(value, CW, size, false)) content.push({ line, bold: false });
      for (const item of content) {
        ensure(size + 4);
        page.push(text(item.line, M, y - size, size, item.bold, item.bold ? "0.08 0.12 0.20" : "0.16 0.20 0.28"));
        y -= size + 4;
      }
      y -= 7;
    } else if (block.type === "table") {
      const cols = block.columns;
      const total = cols.reduce((n, c) => n + c.weight, 0);
      const widths = cols.map((c) => CW * c.weight / total);
      const size = 9;
      const leading = 12;
      const pad = 6;

      function header() {
        page.push(rect(M, y - 23, CW, 23, "0.12 0.20 0.34"));
        let x = M;
        cols.forEach((col, i) => {
          page.push(text(col.label, x + pad, y - 15, size, true, "1 1 1"));
          x += widths[i];
        });
        y -= 23;
      }
      ensure(23 + 40);
      header();
      for (const row of block.rows) {
        const cells = row.cells.map((cell, i) => {
          const lines = [];
          const parts = Array.isArray(cell) ? cell : [{ text: cell }];
          for (const part of parts) {
            for (const line of wrap(part.text, widths[i] - pad * 2, size, Boolean(part.bold))) {
              lines.push({ line, bold: Boolean(part.bold), color: part.color });
            }
          }
          return lines;
        });
        const count = Math.max(1, ...cells.map((c) => c.length));
        let offset = 0;
        // Keep ordinary rows together; split only rows that cannot fit.
        if (count * leading + pad * 2 > y - bottom && count * leading + pad * 2 < 560) {
          addPage();
          header();
        }
        while (offset < count) {
          if (y - bottom < leading + pad * 2) {
            addPage();
            header();
          }
          const available = Math.floor((y - bottom - pad * 2) / leading);
          const take = Math.min(count - offset, Math.max(1, available));
          const height = take * leading + pad * 2;
          if (row.highlight) page.push(rect(M, y - height, CW, height, "1 0.95 0.83"));
          let x = M;
          cells.forEach((cell, i) => {
            cell.slice(offset, offset + take).forEach((item, j) => {
              page.push(text(item.line, x + pad, y - pad - size - j * leading, size, item.bold,
                item.color || (item.bold ? "0.08 0.12 0.20" : "0.18 0.22 0.30")));
            });
            x += widths[i];
          });
          y -= height;
          page.push(rect(M, y, CW, 0.5, "0.82 0.85 0.89"));
          offset += take;
        }
      }
      y -= 8;
    }
  }

  pages.forEach((p, i) => {
    p.push(rect(M, 49, CW, 0.6, "0.75 0.79 0.84"));
    p.push(text(entry.receipt + "  |  " + formatTimestamp(entry.timestamp) + "  |  Stand-in HR record · synthetic demo", M, 34, 8, false, "0.30 0.34 0.40"));
    p.push(text("Page " + (i + 1) + " of " + pages.length, M, 21, 8, false, "0.30 0.34 0.40"));
    p.push(text("SYNTHETIC DEMO", W - M - 78, 21, 8, true, "0.30 0.34 0.40"));
  });

  const objects = [];
  const add = (body) => { objects.push(body); return objects.length; };
  const catalog = add("");
  const tree = add("");
  const f1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const f2 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const ids = [];
  for (const p of pages) {
    const stream = p.join("");
    const content = add("<< /Length " + stream.length + " >>\nstream\n" + stream + "endstream");
    ids.push(add("<< /Type /Page /Parent " + tree + " 0 R /MediaBox [0 0 " + W + " " + H + "] /Resources << /Font << /F1 " +
      f1 + " 0 R /F2 " + f2 + " 0 R >> >> /Contents " + content + " 0 R >>"));
  }
  objects[catalog - 1] = "<< /Type /Catalog /Pages " + tree + " 0 R >>";
  objects[tree - 1] = "<< /Type /Pages /Kids [" + ids.map((id) => id + " 0 R").join(" ") + "] /Count " + ids.length + " >>";
  const info = add("<< /Title (" + escape(normalize(COMPANY + " - " + entry.receipt)) + ") /Creator (" + escape(normalize(COMPANY)) + ") >>");

  let out = "%PDF-1.4\n";
  const offsets = [];
  objects.forEach((obj, i) => {
    offsets.push(out.length);
    out += (i + 1) + " 0 obj\n" + obj + "\nendobj\n";
  });
  const xref = out.length;
  out += "xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n";
  for (const offset of offsets) out += String(offset).padStart(10, "0") + " 00000 n \n";
  out += "trailer\n<< /Size " + (objects.length + 1) + " /Root " + catalog + " 0 R /Info " + info + " 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
  return Uint8Array.from(out, (ch) => ch.charCodeAt(0) & 255);
}
