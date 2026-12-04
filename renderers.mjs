// One function per library. Each gets the same finished HTML and returns the PDF's bytes. Page size,
// margins and page numbers are added the way the library's documentation describes.
import { createRequire } from "node:module";
import playwright from "playwright";
import puppeteer from "puppeteer";

const require = createRequire(import.meta.url);
const FOOTER = "Northwind Outdoor Supply · Invoice INV-2026-0418";
const executablePath = process.env.CHROME_PATH; // optional: use an installed Chrome

/** Opens the HTML in Chrome, hands the page to `use` and closes Chrome again. */
async function withPage(html, use) {
  const browser = await puppeteer.launch({ executablePath });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "networkidle0" });
    return await use(page);
  } finally {
    await browser.close();
  }
}

// Chrome's print settings. Puppeteer and Playwright take the same ones.
const print = {
  format: "letter",
  margin: { top: "16mm", right: "16mm", bottom: "20mm", left: "16mm" },
  printBackground: true,
  displayHeaderFooter: true,
  headerTemplate: "<span></span>",
  footerTemplate: `<div style="font-size: 7pt; width: 100%; margin: 0 16mm; display: flex; justify-content: space-between">
    <span>${FOOTER}</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
};

/** Chrome prints the page. */
function renderPuppeteer(html) {
  return withPage(html, (page) => page.pdf(print));
}

/** Chrome prints the page, driven by Playwright. */
async function renderPlaywright(html) {
  const browser = await playwright.chromium.launch({ executablePath });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "networkidle" });
    return await page.pdf(print);
  } finally {
    await browser.close();
  }
}

/**
 * Meant for the visitor's browser: html2canvas reads the page, jsPDF draws it as text and shapes.
 * With `prepare`, the SVG logo becomes a PNG first and jsPDF gets the web font as TrueType files.
 */
async function renderJsPdf(html, { prepare }) {
  const fontFaces = prepare ? await interFontFaces() : undefined;
  return withPage(html, async (page) => {
    await page.addScriptTag({ path: require.resolve("html2canvas/dist/html2canvas.min.js") });
    await page.addScriptTag({ path: require.resolve("jspdf/dist/jspdf.umd.min.js") });
    if (prepare) await page.evaluate(svgToPng);
    const base64 = await page.evaluate(
      async (footer, fontFaces) => {
        const doc = new window.jspdf.jsPDF({ unit: "mm", format: "letter" });
        await doc.html(document.body, {
          margin: [16, 16, 20, 16],
          autoPaging: "text",
          width: 183.9, // Letter minus the margins, in mm
          windowWidth: 695, // the same width in CSS pixels
          fontFaces,
        });
        const pages = doc.getNumberOfPages();
        doc.setFont("helvetica", "normal").setFontSize(7).setTextColor("#000");
        for (let n = 1; n <= pages; n++) {
          doc.setPage(n);
          doc.text(footer, 16, 269);
          doc.text(`Page ${n} of ${pages}`, 199.9, 269, { align: "right" });
        }
        return doc.output("datauristring").split(",")[1];
      },
      FOOTER,
      fontFaces,
    );
    return Buffer.from(base64, "base64");
  });
}

/** Runs in the browser: replaces every inline SVG with a PNG of the same size. */
async function svgToPng() {
  for (const svg of document.querySelectorAll("svg")) {
    const { width, height } = svg.getBoundingClientRect();
    const scale = 4; // sharp enough for print
    const copy = svg.cloneNode(true);
    copy.setAttribute("width", width * scale);
    copy.setAttribute("height", height * scale);
    const picture = new Image();
    picture.src = "data:image/svg+xml," + encodeURIComponent(new XMLSerializer().serializeToString(copy));
    await picture.decode();
    const canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    canvas.getContext("2d").drawImage(picture, 0, 0);
    const png = new Image(width, height);
    png.src = canvas.toDataURL("image/png");
    await png.decode();
    svg.replaceWith(png);
  }
}

/** jsPDF reads TrueType, not WOFF2. Google Fonts sends TrueType to clients that aren't browsers. */
async function interFontFaces() {
  const url = "https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700";
  const css = await (await fetch(url, { headers: { "User-Agent": "node" } })).text();
  return [...css.matchAll(/font-weight: (\d+);[^}]*?url\(([^)]+)\)/g)].map(([, weight, src]) => ({
    family: "Inter",
    weight: Number(weight),
    src: [{ url: src, format: "truetype" }],
  }));
}

/** Meant for the visitor's browser: html2canvas takes a picture of the page, jsPDF puts it on the pages. */
function renderHtml2Pdf(html) {
  return withPage(html, async (page) => {
    await page.addScriptTag({ path: require.resolve("html2pdf.js/dist/html2pdf.bundle.min.js") });
    const base64 = await page.evaluate(async (footer) => {
      const uri = await window
        .html2pdf()
        .set({
          margin: [16, 16, 20, 16],
          image: { type: "jpeg", quality: 0.98 },
          html2canvas: { scale: 2 },
          jsPDF: { unit: "mm", format: "letter" },
        })
        .from(document.body)
        .toPdf()
        .get("pdf")
        .then((pdf) => {
          const pages = pdf.internal.getNumberOfPages();
          pdf.setFontSize(7);
          for (let n = 1; n <= pages; n++) {
            pdf.setPage(n);
            pdf.text(footer, 16, 269);
            pdf.text(`Page ${n} of ${pages}`, 199.9, 269, { align: "right" });
          }
        })
        .outputPdf("datauristring");
      return uri.split(",")[1];
    }, FOOTER);
    return Buffer.from(base64, "base64");
  });
}

/** No browser: html-to-pdfmake turns the HTML into a pdfmake document. */
async function renderPdfMake(html) {
  const pdfmake = require("pdfmake");
  const htmlToPdfmake = require("html-to-pdfmake");
  const { JSDOM } = require("jsdom");
  pdfmake.addFonts(require("pdfmake/fonts/Roboto"));

  const { window } = new JSDOM("");
  const point = 72 / 25.4;
  // Repeat the header row on every page.
  html = html.replace("<table>", `<table data-pdfmake='{"headerRows":1}'>`);
  return pdfmake
    .createPdf({
      pageSize: "LETTER",
      pageMargins: [16 * point, 16 * point, 16 * point, 20 * point],
      content: htmlToPdfmake(html, { window, tableAutoSize: true }),
      defaultStyle: { fontSize: 9.5 },
      footer: (current, count) => ({
        columns: [FOOTER, { text: `Page ${current} of ${count}`, alignment: "right" }],
        margin: [16 * point, 8 * point],
        fontSize: 7,
      }),
    })
    .getBuffer();
}

export const renderers = {
  puppeteer: renderPuppeteer,
  playwright: renderPlaywright,
  "jspdf-unchanged": (html) => renderJsPdf(html, { prepare: false }),
  jspdf: (html) => renderJsPdf(html, { prepare: true }),
  "html2pdf.js": renderHtml2Pdf,
  pdfmake: renderPdfMake,
};
