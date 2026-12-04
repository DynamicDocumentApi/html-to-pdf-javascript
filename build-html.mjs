// Fills invoice.html with the data from invoice.json. Every library gets this finished HTML.
import { readFileSync } from "node:fs";

const usd = (cents) =>
  "$" + (cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2 });
const toCents = (amount) => Math.round(Number(amount) * 100);
const longDate = (iso) =>
  new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" });
const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const lines = (list) => list.map((line) => escape(line) + "<br>").join("");

/** `size`: number of line items. More than the invoice has repeats them. */
export function buildInvoice(size) {
  const read = (name) => readFileSync(new URL(name, import.meta.url), "utf8");
  const invoice = JSON.parse(read("invoice.json"));
  const { seller, customer } = invoice;

  const items = Array.from({ length: size ?? invoice.items.length }, (_, i) => invoice.items[i % invoice.items.length]);
  const rows = items.map((item, index) => {
    const unit = toCents(item.unit_price);
    return { ...item, n: index + 1, cents: unit * item.qty, unit: usd(unit), amount: usd(unit * item.qty) };
  });
  const subtotal = rows.reduce((sum, row) => sum + row.cents, 0);
  const tax = Math.round(subtotal * Number(invoice.tax_rate));
  const shipping = toCents(invoice.shipping);

  const values = {
    number: invoice.number,
    sellerName: escape(seller.name),
    sellerLine: escape(seller.address.join(", ")),
    issued: longDate(invoice.issued),
    due: longDate(invoice.due),
    po: invoice.po_number,
    customer: `<b>${escape(customer.name)}</b><br>Attn: ${escape(customer.contact)}<br>${lines(customer.address)}`,
    seller: `<b>${escape(seller.name)}</b><br>${lines(seller.address)}${seller.email}`,
    rows: rows
      .map(
        (row) => `<tr>
        <td class="muted">${row.n}</td>
        <td class="sku">${row.sku}</td>
        <td>${escape(row.description)}${row.backorder ? '<span class="badge">Backorder</span>' : ""}</td>
        <td class="num">${row.qty}</td>
        <td class="num">${row.unit}</td>
        <td class="num">${row.amount}</td>
      </tr>`,
      )
      .join("\n      "),
    notes: escape(invoice.notes),
    subtotal: usd(subtotal),
    taxPercent: Number(invoice.tax_rate) * 100,
    tax: usd(tax),
    shipping: usd(shipping),
    total: usd(subtotal + tax + shipping),
  };

  return {
    html: read("invoice.html").replace(/\{\{ (\w+) \}\}/g, (_, key) => values[key]),
    // What the text check looks for in each PDF.
    rows,
    totals: {
      Subtotal: values.subtotal,
      "Sales tax": values.tax,
      Shipping: values.shipping,
      "Amount due": values.total,
    },
  };
}
