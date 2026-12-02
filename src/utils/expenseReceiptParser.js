/**
 * Parse OCR text extracted from a receipt.
 *
 * This parser is intentionally flexible because receipts
 * can have different layouts and labels.
 *
 * It does NOT save anything to the database.
 * It only converts raw OCR text into structured data.
 */

const cleanText = (text) => {
  if (!text) {
    return "";
  }

  return text
    .replace(/\r/g, "")
    .replace(/[\u00a0]/g, " ")
    .replace(/[\t]+/g, " ")
    .replace(/[ ]{2,}/g, " ")
    .trim();
};

const getLines = (text) => {
  return cleanText(text)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) =>
      line
        .replace(/\s*[:;]\s*/g, ": ")
        .replace(/[–—]/g, "-")
        .replace(/\s+/g, " ")
        .trim(),
    );
};

const normalizeCurrencyNumber = (value = "") => {
  if (!value) {
    return "";
  }

  return value
    .replace(/[^\d.,-]/g, "")
    .replace(/,(?=\d{3}(?:\D|$))/g, "")
    .replace(/,/g, "")
    .trim();
};

const normalizeDate = (value) => {
  if (!value) {
    return "";
  }

  let text = value.trim();
  text = text.replace(/^\s*[:#.-]+\s*/, "").trim();

  // Keep only the date part ("11/13/2026 10:42 AM" -> "11/13/2026").
  text = text.replace(/\s+\d{1,2}:\d{2}.*$/, "").trim();

  // Philippine receipts write month first: 11/13/2026, 11-13-26, 11.13.2026.
  const monthDayYear = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);

  if (monthDayYear) {
    let [, month, day, year] = monthDayYear;
    if (Number(month) > 12 && Number(day) <= 12) [month, day] = [day, month];
    if (year.length === 2) year = `20${year}`;
    if (Number(month) >= 1 && Number(month) <= 12 && Number(day) >= 1 && Number(day) <= 31) {
      return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
    }
  }

  // 13-Nov-2026 / Nov-13-2026 / 13 Nov 2026
  const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const named =
    text.match(/^(\d{1,2})[\s/.-]*([A-Za-z]{3})[A-Za-z]*[\s/.,-]*(\d{2}|\d{4})$/) ||
    text.match(/^([A-Za-z]{3})[A-Za-z]*[\s/.-]*(\d{1,2})(?:st|nd|rd|th)?[\s/.,-]*(\d{2}|\d{4})$/);
  if (named) {
    const dayFirst = /^\d/.test(named[1]);
    const monthName = (dayFirst ? named[2] : named[1]).toLowerCase();
    const day = dayFirst ? named[1] : named[2];
    let year = named[3];
    const month = MONTHS.indexOf(monthName) + 1;
    if (month > 0) {
      if (year.length === 2) year = `20${year}`;
      return `${year}-${String(month).padStart(2, "0")}-${day.padStart(2, "0")}`;
    }
  }

  const yearMonthDay = text.match(
    /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/,
  );

  if (yearMonthDay) {
    return `${yearMonthDay[1]}-${yearMonthDay[2].padStart(2, "0")}-${yearMonthDay[3].padStart(2, "0")}`;
  }

  const parsed = new Date(text);

  if (!Number.isNaN(parsed.getTime())) {
    return [
      parsed.getFullYear(),
      String(parsed.getMonth() + 1).padStart(2, "0"),
      String(parsed.getDate()).padStart(2, "0"),
    ].join("-");
  }

  return "";
};

const extractAfterLabel = (lines, patterns) => {
  for (const line of lines) {
    for (const pattern of patterns) {
      const match = line.match(pattern);

      if (match?.[1]) {
        const value = match[1].trim();

        if (/^(no|number|num)$/i.test(value)) {
          continue;
        }

        return value;
      }
    }
  }

  return "";
};

// Every distinct value the patterns find, in order (for "Possible ..."
// suggestions under each field).
const extractAllAfterLabel = (lines, patterns, limit = 3) => {
  const out = [];
  for (const line of lines) {
    for (const pattern of patterns) {
      const value = line.match(pattern)?.[1]?.trim();
      if (!value || /^(no|number|num)$/i.test(value)) continue;
      if (!out.some((v) => v.toLowerCase() === value.toLowerCase())) out.push(value);
    }
  }
  return out.slice(0, limit);
};

const INVOICE_NUMBER_PATTERNS = [
  // Whole words only ("OR" inside "STORE" isn't a receipt no.), and the
  // value must have a digit.
  /\b(?:sales\s*invoice|invoice|inv)\b\.?\s*(?:no\.?|number|num|#)?\s*[:#.-]?\s*([A-Z0-9/-]*\d[A-Z0-9/-]*)/i,
  /\b(?:official\s*receipt|o\.?r\.?|receipt|acknowledg(?:e)?ment\s*receipt|charge\s*invoice|delivery\s*receipt|d\.?r\.?)\b\.?\s*(?:no\.?|number|num|#)?\s*[:#.-]?\s*([A-Z0-9/-]*\d[A-Z0-9/-]*)/i,
  /\b(?:s\.?i\.?|ref(?:erence)?|txn|trans(?:action)?)\b\.?\s*(?:no\.?|number|num|#)?\s*[:#.-]?\s*([A-Z0-9/-]*\d[A-Z0-9/-]*)/i,
  /(?:\bno\.?|#)\s*[:.]?\s*(\d{4,10})\b/i,
];

const extractInvoiceNumberCandidates = (lines) => {
  // A PO number line also matches the generic "No." pattern -- leave it out.
  const poNumbers = new Set(extractPONumberCandidates(lines));
  const found = extractAllAfterLabel(lines.filter((l) => !/\b(p\.\s?o\.|po\b|purchase\s*order)/i.test(l)), INVOICE_NUMBER_PATTERNS, 5)
    .map((v) => v.replace(/\s+/g, " ").trim())
    // Keep values that have a digit (labels' leftovers like "OF" are noise).
    .filter((v) => /\d/.test(v) && !poNumbers.has(v));
  return [...new Set(found)].slice(0, 3);
};

const extractPONumberCandidates = (lines) =>
  extractAllAfterLabel(lines, [
    /(?:po|p\.o\.|purchase\s*order)\s*(?:no|number|num|#)?\s*[:#.-]?\s*([A-Z0-9/-]+)/i,
  ]).filter((v) => /\d/.test(v));

const extractInvoiceDateCandidates = (lines) => {
  const out = [];
  const add = (raw) => {
    const normalized = raw && normalizeDate(raw);
    if (normalized && !out.includes(normalized)) out.push(normalized);
  };
  extractAllAfterLabel(lines, [
    /(?:invoice\s*)?date\s*[:#.-]?\s*(.+)$/i,
    /(?:transaction|purchase|sales)\s*date\s*[:#.-]?\s*(.+)$/i,
  ]).forEach(add);
  for (const line of lines) {
    const match =
      line.match(/\b(\d{1,2}[/.-]\d{1,2}[/.-](?:\d{4}|\d{2})|\d{4}[-/]\d{1,2}[-/]\d{1,2})\b/) ||
      line.match(/\b(\d{1,2}[\s-](?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[\s,-]+\d{2,4})\b/i) ||
      line.match(
        /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?[,]?\s+\d{4}\b/i,
      );
    if (match) add(match[1] || match[0]);
  }
  return out.slice(0, 3);
};

const extractInvoiceNumber = (lines) => extractInvoiceNumberCandidates(lines)[0] || "";

const extractPONumber = (lines) => {
  const patterns = [
    /(?:po|p\.o\.|purchase\s*order)\s*(?:no|number|num|#)?\s*[:#.-]?\s*([A-Z0-9/-]+)/i,
    /(?:purchase\s*order)\s*(?:no|number|num|#)?\s*[:#.-]?\s*([A-Z0-9/-]+)/i,
  ];

  return extractAfterLabel(lines, patterns).trim();
};

const extractInvoiceDate = (lines) => {
  const labeledDate = extractAfterLabel(lines, [
    /(?:invoice\s*)?date\s*[:#.-]?\s*(.+)$/i,
    /(?:transaction|purchase|sales)\s*date\s*[:#.-]?\s*(.+)$/i,
    /(?:date\s*issued|date\s*paid)\s*[:#.-]?\s*(.+)$/i,
  ]);

  if (labeledDate) {
    const normalized = normalizeDate(labeledDate);
    if (normalized) return normalized;
  }

  for (const line of lines) {
    const match =
      line.match(/\b(\d{1,2}[/.-]\d{1,2}[/.-](?:\d{4}|\d{2})|\d{4}[-/]\d{1,2}[-/]\d{1,2})\b/) ||
      line.match(/\b(\d{1,2}[\s-](?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[\s,-]+\d{2,4})\b/i);

    if (match) {
      const normalized = normalizeDate(match[1]);
      if (normalized) return normalized;
    }
  }

  for (const line of lines) {
    const match = line.match(
      /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?[,]?\s+\d{4}\b/i,
    );

    if (match) {
      const normalized = normalizeDate(match[0]);
      if (normalized) return normalized;
    }
  }

  return "";
};

const extractSupplierCandidates = (lines) => {
  const explicitLabels = [
    /supplier\s*[:#.-]?\s*(.+)$/i,
    /vendor\s*[:#.-]?\s*(.+)$/i,
    /merchant\s*[:#.-]?\s*(.+)$/i,
    /from\s*[:#.-]?\s*(.+)$/i,
    /company\s*[:#.-]?\s*(.+)$/i,
  ];

  const labeledSupplier = extractAfterLabel(lines, explicitLabels);
  const candidates = [];

  if (labeledSupplier) {
    candidates.push(labeledSupplier);
  }

  const ignoredPatterns = [
    /^(receipt|invoice|official receipt|sales invoice|or|date|tin|tel|phone|mobile|address|permit|vat|pos|cashier|transaction|qty|description|unit price|amount|total|grand total)$/i,
    /^thank you$/i,
    /^customer service$/i,
  ];

  for (const line of lines.slice(0, 12)) {
    if (line.length < 3) continue;
    if (ignoredPatterns.some((pattern) => pattern.test(line))) continue;
    // Label lines ("SALES INVOICE No. 0228227", "TIN 123", "Date: ...")
    // aren't a supplier name.
    if (/\b(invoice|receipt|tin|tel|vat|date|cashier|p\.\s?o\.|po|no\.)(\b|\s|$)|#/i.test(line)) continue;
    // Item and total lines carry amounts (50.00); a name doesn't.
    if (/\d+\.\d{2}\b/.test(line) || /^\s*(sub)?total\b/i.test(line)) continue;
    // Addresses, tax / permit lines and "Prop." lines aren't the store name.
    if (
      /\b(st\.?|street|ave\.?|avenue|road|rd\.|brgy\.?|barangay|blk|lot|purok|sitio|city|cebu|mandaue|lapu|province|zip|non-?vat|vat\s*reg|prop\.?|proprietor|operated\s*by|owned\s*by|www\.|@)\b/i.test(
        line,
      ) &&
      !/\b(inc|corp|trading|enterprises?|hardware|store|mart|supply|supplies|shop|center|services?)\b/i.test(line)
    )
      continue;

    const letters = (line.match(/[A-Za-z]/g) || []).length;
    const numbers = (line.match(/[\d]/g) || []).length;

    if (letters < 3 || (numbers > 0 && letters < 5)) {
      continue;
    }

    const candidate = line.replace(/^[#:.\-\s]+|[\s]+$/g, "").trim();

    if (!candidates.some((value) => value.toLowerCase() === candidate.toLowerCase())) {
      candidates.push(candidate);
    }
  }

  return candidates.slice(0, 3);
};

const extractSupplier = (lines) => {
  return extractSupplierCandidates(lines)[0] || "";
};

// The last money amount on a line ("TOTAL AMOUNT DUE P 1,234.50" -> 1234.50).
const lastAmount = (line) => {
  const all = [...(line || "").matchAll(/(?:₱|php|p)?\s*(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+\.\d{2}|\d+)\b/gi)];
  return all.length ? normalizeCurrencyNumber(all[all.length - 1][1]) : "";
};

const extractTotal = (lines) => {
  // Most specific first. SUBTOTAL, TOTAL QTY / ITEMS and VATABLE are not
  // the amount paid.
  const ranked = [
    /\b(?:total\s*)?amount\s*(?:due|payable)\b|\btotal\s*due\b|\bnet\s*amount\b/i,
    /\bgrand\s*total\b|\bnet\s*total\b|\btotal\s*amount\b/i,
    /\btotal\s*sales\b/i,
    /\btotal\b/i,
  ];
  const skip = /\b(sub\s*-?\s*total|total\s*(?:qty|quantity|items?|no\.?\s*of)|vatable|vat\s*exempt|zero\s*rated)\b/i;
  for (const pattern of ranked) {
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (!pattern.test(line) || skip.test(line)) continue;
      const rest = line.replace(/^.*?total[^\d]*/i, "");
      const value = lastAmount(rest) || lastAmount(lines[i + 1] || "");
      if (value && Number(value) > 0) return value;
    }
  }
  return "";
};

const parseItemLine = (line) => {
  if (!line) {
    return null;
  }

  const smallText = line.trim();

  if (
    /^(total|grand total|amount due|subtotal|sub total|vat|vatable|tax|cash|change|payment|balance|tender|qty|description|unit price|amount|thank you|less|discount|sc\/pwd|card|gcash)/i.test(
      smallText,
    ) ||
    /\b(tin|invoice|receipt|date|cashier|ser\.?\s*no|min|permit|tel)\b/i.test(smallText)
  ) {
    return null;
  }

  // qty first, one amount: "2 Bolt 1/2 x 3 100.00" / "2pcs Bolt @ 50.00 100.00"
  const qtyFirst = smallText.match(
    /^(\d+(?:\.\d+)?)\s*(?:x|pcs?|pc|ea|units?)?\.?\s+(.+?)\s+(?:@\s*([\d,]+\.\d{2})\s+)?([\d,]+\.\d{2})$/i,
  );
  if (qtyFirst && Number(qtyFirst[1]) > 0 && Number(qtyFirst[1]) < 10000 && /[A-Za-z]{2}/.test(qtyFirst[2])) {
    const qty = Number(qtyFirst[1]);
    const amount = Number(normalizeCurrencyNumber(qtyFirst[4]));
    const unitPrice = qtyFirst[3] ? Number(normalizeCurrencyNumber(qtyFirst[3])) : Math.round((amount / qty) * 100) / 100;
    return { id: null, particulars: qtyFirst[2].replace(/\s*@\s*$/, "").trim(), qty, unit: "Piece", unitPrice, amount };
  }

  // name, then "2 x 50.00 100.00" / "2 @ 50.00 100.00"
  const qtyAt = smallText.match(/^(.+?)\s+(\d+(?:\.\d+)?)\s*[x@]\s*([\d,]+\.\d{2})\s+([\d,]+\.\d{2})$/i);
  if (qtyAt && /[A-Za-z]{2}/.test(qtyAt[1])) {
    return {
      id: null,
      particulars: qtyAt[1].trim(),
      qty: Number(qtyAt[2]),
      unit: "Piece",
      unitPrice: Number(normalizeCurrencyNumber(qtyAt[3])),
      amount: Number(normalizeCurrencyNumber(qtyAt[4])),
    };
  }

  const variants = [
    /^([0-9]+(?:\.\d+)?)\s+(.+?)\s+([\d,]+(?:\.\d{1,2})?)\s+([\d,]+(?:\.\d{1,2})?)$/,
    /^(.+?)\s+([0-9]+(?:\.\d+)?)\s+([\d,]+(?:\.\d{1,2})?)\s+([\d,]+(?:\.\d{1,2})?)$/,
    /^(.+?)\s+([\d,]+(?:\.\d{1,2})?)\s+([\d,]+(?:\.\d{1,2})?)$/,
  ];

  for (const pattern of variants) {
    const match = smallText.match(pattern);
    if (!match) continue;

    let qty = 1;
    let particulars = "";
    let unitPrice = "";
    let amount = "";

    if (pattern.source.startsWith("^([0-9]+")) {
      qty = Number(match[1]);
      particulars = match[2].trim();
      unitPrice = normalizeCurrencyNumber(match[3]);
      amount = normalizeCurrencyNumber(match[4]);
    } else if (pattern.source.startsWith("^(.+?)\\s+([0-9]+")) {
      particulars = match[1].trim();
      qty = Number(match[2]);
      unitPrice = normalizeCurrencyNumber(match[3]);
      amount = normalizeCurrencyNumber(match[4]);
    } else {
      particulars = match[1].trim();
      unitPrice = normalizeCurrencyNumber(match[2]);
      amount = normalizeCurrencyNumber(match[3]);
    }

    if (!particulars || !Number.isFinite(qty)) {
      continue;
    }

    if (!unitPrice && !amount) {
      continue;
    }

    return {
      id: null,
      particulars,
      qty,
      unit: "Piece",
      unitPrice: Number(unitPrice || amount || 0),
      amount: Number(amount || unitPrice || 0),
    };
  }

  return null;
};

const extractItems = (lines) => {
  const items = [];

  for (const line of lines) {
    const item = parseItemLine(line);
    if (item) {
      items.push(item);
    }
  }

  return items;
};

export const parseReceiptText = (rawText) => {
  if (!rawText) {
    return {
      supplier: "",
      invoiceDate: "",
      invoiceNumber: "",
      poNumber: "",
      total: "",
      items: [],
      supplierCandidates: [],
      candidates: { supplier: [], invoiceNumber: [], invoiceDate: [], poNumber: [] },
    };
  }

  const lines = getLines(rawText);

  return {
    supplier: extractSupplier(lines),
    supplierCandidates: extractSupplierCandidates(lines),
    invoiceDate: extractInvoiceDate(lines),
    invoiceNumber: extractInvoiceNumber(lines),
    poNumber: extractPONumber(lines),
    total: extractTotal(lines),
    items: extractItems(lines),
    // Up to 3 possible values per field, shown under each input.
    candidates: {
      supplier: extractSupplierCandidates(lines),
      invoiceNumber: extractInvoiceNumberCandidates(lines),
      invoiceDate: extractInvoiceDateCandidates(lines),
      poNumber: extractPONumberCandidates(lines),
    },
  };
};

export default parseReceiptText;
