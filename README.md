# HTML to PDF in JavaScript: one invoice, five libraries

The same two-page invoice through Puppeteer, Playwright, jsPDF, html2pdf.js and pdfmake: Flexbox header with an SVG
logo, a CSS grid, a web font, 36 line items that run onto page 2, and "Page 1 of 2" in the footer. Each library is set
up the way its documentation describes, and every PDF is checked for readable text.

The article with all findings: **[Same invoice, five JavaScript HTML to PDF libraries](https://dynamicdocumentapi.com/blog/javascript-html-to-pdf-libraries)**.

| Page 1 | |
|---|---|
| ![Puppeteer](results/puppeteer-page-1.webp) Puppeteer 26.0.0: as designed. Playwright 1.65.2 looks the same | ![jsPDF](results/jspdf-page-1.webp) jsPDF 4.2.1: [blank pages](results/jspdf-unchanged.pdf) with the SVG logo; this is with a PNG logo and TrueType fonts |
| ![html2pdf.js](results/html2pdf.js-page-1.webp) html2pdf.js 0.14.0: looks right, but every page is a picture without text | ![pdfmake](results/pdfmake-page-1.webp) pdfmake 0.3.15 with html-to-pdfmake 2.6.0: stylesheet ignored |

The PDFs, page images and numbers are in [`results`](results), written by
[GitHub Actions](.github/workflows/compare.yml) on Ubuntu 24.04 with Node.js 24.

## Run it

You need Node.js 22 or newer. No API key needed.

```bash
npm ci
npx puppeteer browsers install chrome
npx playwright install chromium
npm run compare
```

To use a Chrome you already have, set `CHROME_PATH` and skip the two install commands. On Ubuntu 23.10 and later,
Chrome's sandbox needs the setting from the [workflow](.github/workflows/compare.yml).

`node long-table.mjs html2pdf.js 1000 1500` renders the invoice with more line items to find out how long a document
can get.

## Files

| File | What it is |
|---|---|
| `renderers.mjs` | One function per library |
| `run-all.mjs` | Renders with every library and checks pages, text and JavaScript |
| `long-table.mjs` | The same invoice with hundreds of line items |
| `invoice.html`, `invoice.json`, `build-html.mjs` | The invoice: template, invented data, and the code that fills it in |

## The same test in other languages

- [Python](https://github.com/DynamicDocumentApi/html-to-pdf-python#library-comparison): xhtml2pdf, WeasyPrint, pdfkit and Playwright
- [.NET](https://github.com/DynamicDocumentApi/html-to-pdf-csharp): PuppeteerSharp, iText pdfHTML, HtmlRenderer.PdfSharp and DinkToPdf

Made by [Dynamic Document API](https://dynamicdocumentapi.com/), a hosted
[HTML to PDF API](https://dynamicdocumentapi.com/html-to-pdf-api/). For a Node.js report rendered through it, see
[html-to-pdf-nodejs](https://github.com/DynamicDocumentApi/html-to-pdf-nodejs).

## License

MIT. The invoice data is invented.
