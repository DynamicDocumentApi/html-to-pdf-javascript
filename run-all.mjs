// Renders the invoice with every library and checks the result: pages, size, and whether the text can be
// read out of the PDF again. A second, tiny page checks whether the library runs JavaScript.
// Writes one PDF per library, an image of every page and results.json to results/.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createCanvas } from "@napi-rs/canvas";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { buildInvoice } from "./build-html.mjs";
import { renderers } from "./renderers.mjs";

// The script turns the gray block red. The check looks at the pixels, so it also works for PDFs that are pictures.
const JS_TEST = `<!DOCTYPE html><html><body>
<table id="box" style="width: 100%; background-color: #cccccc"><tr><td style="background-color: #cccccc">&nbsp;<br>&nbsp;<br>&nbsp;</td></tr></table>
<script>for (const el of document.querySelectorAll("#box, #box td")) el.style.backgroundColor = "#ff0000";</script>
</body></html>`;

const PACKAGES = {
  puppeteer: ["puppeteer"],
  playwright: ["playwright"],
  "jspdf-unchanged": ["jspdf", "html2canvas"],
  jspdf: ["jspdf", "html2canvas"],
  "html2pdf.js": ["html2pdf.js"],
  pdfmake: ["pdfmake", "html-to-pdfmake"],
};
const version = (name) =>
  JSON.parse(readFileSync(new URL(`node_modules/${name}/package.json`, import.meta.url), "utf8")).version;

const open = (bytes) =>
  pdfjs.getDocument({
    data: new Uint8Array(bytes),
    standardFontDataUrl: new URL("node_modules/pdfjs-dist/standard_fonts/", import.meta.url).pathname,
    verbosity: 0,
  }).promise;

async function pageTexts(pdf) {
  const texts = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const content = await (await pdf.getPage(n)).getTextContent();
    texts.push(content.items.map((item) => item.str + (item.hasEOL ? "\n" : "")).join(""));
  }
  return texts;
}

async function draw(pdf, n, scale) {
  const page = await pdf.getPage(n);
  const viewport = page.getViewport({ scale });
  const canvas = createCanvas(Math.round(viewport.width), Math.round(viewport.height));
  await page.render({ canvas, canvasContext: canvas.getContext("2d"), viewport, background: "#fff" }).promise;
  return canvas;
}

/** Counts the pixels of a page that `matches(red, green, blue)`. */
function countPixels(canvas, matches) {
  const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
  let count = 0;
  for (let i = 0; i < data.length; i += 4) if (matches(data[i], data[i + 1], data[i + 2])) count++;
  return count;
}

const squeeze = (text) => text.replace(/\s+/g, "");

/** How many line items come out as complete rows, in order, and whether every total is there. */
function checkText(texts, { rows, totals }) {
  const text = squeeze(texts.join(""));
  const row = (r) => [
    squeeze(`${r.n}${r.sku}${r.description}${r.qty}${r.unit}${r.amount}`),
    squeeze(`${r.n}${r.sku}${r.description}Backorder${r.qty}${r.unit}${r.amount}`),
  ];
  return {
    charactersPerPage: texts.map((t) => t.length),
    completeRows: rows.filter((r) => row(r).some((expected) => text.includes(expected))).length,
    totals: Object.entries(totals).every(([label, amount]) => text.includes(squeeze(label)) && text.includes(amount)),
  };
}

mkdirSync("results", { recursive: true });
const invoice = buildInvoice();
writeFileSync("results/invoice.html", invoice.html);
const results = { node: process.version, platform: `${process.platform} ${process.arch}`, libraries: {} };

for (const [name, render] of Object.entries(renderers)) {
  const entry = { versions: Object.fromEntries(PACKAGES[name].map((p) => [p, version(p)])) };
  try {
    const started = performance.now();
    const bytes = await render(invoice.html);
    entry.seconds = Number(((performance.now() - started) / 1000).toFixed(2));
    entry.kilobytes = Math.round(bytes.length / 1000);
    writeFileSync(`results/${name}.pdf`, bytes);

    const pdf = await open(bytes);
    entry.pages = pdf.numPages;
    Object.assign(entry, checkText(await pageTexts(pdf), invoice));
    entry.blankPages = 0;
    for (let n = 1; n <= pdf.numPages; n++) {
      const canvas = await draw(pdf, n, 1.5);
      writeFileSync(`results/${name}-page-${n}.webp`, await canvas.encode("webp", 82));
      // The footer is always drawn, so a page with almost no ink counts as blank.
      if (countPixels(canvas, (r, g, b) => r + g + b < 600) < 2000) entry.blankPages++;
    }

    const test = await draw(await open(await render(JS_TEST)), 1, 1);
    entry.javascript = countPixels(test, (r, g, b) => r > 220 && g < 40 && b < 40) > 1000;
  } catch (error) {
    entry.error = String(error.stack ?? error);
  }
  results.libraries[name] = entry;
  console.log(name, entry);
}
writeFileSync("results/results.json", JSON.stringify(results, null, 2) + "\n");
