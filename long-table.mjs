// The same invoice with many more line items: how long can the document get?
// Usage: node long-table.mjs [library] [number of line items] ...
import { createCanvas } from "@napi-rs/canvas";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { buildInvoice } from "./build-html.mjs";
import { renderers } from "./renderers.mjs";

const [library = "html2pdf.js", ...sizes] = process.argv.slice(2);

/** How many pages show something besides the footer. */
async function filledPages(pdf) {
  let filled = 0;
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const viewport = page.getViewport({ scale: 0.5 });
    const canvas = createCanvas(Math.round(viewport.width), Math.round(viewport.height));
    await page.render({ canvas, canvasContext: canvas.getContext("2d"), viewport, background: "#fff" }).promise;
    const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, Math.round(canvas.height * 0.9));
    if (data.some((value) => value < 200)) filled++;
  }
  return filled;
}

for (const size of sizes.length ? sizes.map(Number) : [36, 500, 1000, 1500]) {
  const started = performance.now();
  const bytes = await renderers[library](buildInvoice(size).html);
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  const pdf = await pdfjs.getDocument({
    data: new Uint8Array(bytes),
    standardFontDataUrl: new URL("node_modules/pdfjs-dist/standard_fonts/", import.meta.url).pathname,
    verbosity: 0,
  }).promise;
  console.log(
    `${library}, ${size} line items: ${pdf.numPages} pages, ${await filledPages(pdf)} with content, ` +
      `${(bytes.length / 1e6).toFixed(1)} MB, ${seconds} s`,
  );
}
