import { formatMoney } from "@/lib/money";
import { fr } from "@/i18n/fr";
import type {
  PrintInstruction,
  ReportZPayload,
  TicketPayload,
} from "@/server/domain/print-payload";
import {
  cashCollectedFromReport,
  formatDoualaDateTime,
  orderedReportZMethods,
  paymentMethodLabel,
  sessionRef,
} from "@/server/domain/report-z";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatXaf(amount: number): string {
  if (!Number.isInteger(amount)) {
    throw new Error("INVALID_MONEY");
  }
  if (amount < 0) {
    return `-${formatMoney(-amount)}`;
  }
  return formatMoney(amount);
}

function isReportZ(
  payload: TicketPayload | ReportZPayload,
): payload is ReportZPayload {
  return "ticketCount" in payload && "sessionId" in payload;
}

function row(label: string, value: string): string {
  return `<div class="row"><span>${escapeHtml(label)}</span><span>${escapeHtml(value)}</span></div>`;
}

const SAFE_LOGO_DATA_URL =
  /^data:image\/(?:webp|png|svg\+xml);base64,[A-Za-z0-9+/]+=*$/;

function logoImg(payload: TicketPayload): string {
  const src = payload.logoDataUrl;
  if (!src || src.length > 180_000 || !SAFE_LOGO_DATA_URL.test(src)) {
    return "";
  }
  return `<img class="logo" src="${src}" alt="${escapeHtml(payload.restaurantName)}" />`;
}

function ticketHtml(payload: TicketPayload, duplicate: boolean): string {
  const addition = payload.addition === true;
  const lines = payload.lines
    .map(
      (line) =>
        `<div class="line"><span>${line.qty} × ${escapeHtml(line.name)}</span><span>${escapeHtml(formatXaf(line.total))}</span></div>`,
    )
    .join("");
  const payments = addition
    ? ""
    : payload.payments.map((p) => row(p.method, formatXaf(p.amount))).join("");
  const customerLine = [payload.customerNumber, payload.customerName]
    .filter((part): part is string => Boolean(part))
    .join(" — ");

  return `
    ${logoImg(payload)}
    <h1>${escapeHtml(payload.restaurantName)}</h1>
    ${payload.legalName ? `<p>${escapeHtml(payload.legalName)}</p>` : ""}
    ${payload.address ? `<p>${escapeHtml(payload.address)}</p>` : ""}
    ${payload.niu ? `<p>NIU ${escapeHtml(payload.niu)}</p>` : ""}
    ${addition ? `<p class="dup">${escapeHtml(fr.receipt.addition)}</p>` : ""}
    ${!addition && (duplicate || payload.duplicate) ? `<p class="dup">${escapeHtml(fr.receipt.duplicate)}</p>` : ""}
    ${
      addition
        ? ""
        : `<p>${escapeHtml(fr.receipt.ticket.replace("{n}", String(payload.fiscalNumber)))}</p>`
    }
    ${payload.tableLabel ? `<p>${escapeHtml(payload.tableLabel)}</p>` : ""}
    ${payload.waiterFirstName ? `<p>${escapeHtml(fr.receipt.waiter)} ${escapeHtml(payload.waiterFirstName)}</p>` : ""}
    ${!addition && payload.cashierLastName ? `<p>${escapeHtml(fr.receipt.cashier)} ${escapeHtml(payload.cashierLastName)}</p>` : ""}
    <hr />
    ${lines}
    <hr />
    ${row("HT", formatXaf(payload.totalHt))}
    ${row("TVA", formatXaf(payload.totalVat))}
    ${row("TTC", formatXaf(payload.totalTtc))}
    ${addition ? `<hr />${row(fr.receipt.amountDue, formatXaf(payload.totalTtc))}` : `<hr />${payments}`}
    ${customerLine ? `<p>${escapeHtml(fr.receipt.customer)} ${escapeHtml(customerLine)}</p>` : ""}
    ${
      !addition && payload.loyaltyPoints !== undefined
        ? `<p>${escapeHtml(fr.receipt.points)} ${payload.loyaltyPoints}</p>`
        : ""
    }
    ${!addition && payload.loyaltyHint ? `<p>${escapeHtml(payload.loyaltyHint)}</p>` : ""}
    ${payload.footer ? `<p class="footer">${escapeHtml(payload.footer)}</p>` : ""}
  `;
}

function reportZHtml(payload: ReportZPayload): string {
  const methods = orderedReportZMethods(payload.byMethod)
    .map((entry) =>
      row(paymentMethodLabel(entry.method), formatXaf(entry.amount)),
    )
    .join("");
  return `
    <h1>${escapeHtml(payload.restaurantName)}</h1>
    ${payload.legalName ? `<p>${escapeHtml(payload.legalName)}</p>` : ""}
    ${payload.address ? `<p>${escapeHtml(payload.address)}</p>` : ""}
    ${payload.niu ? `<p>NIU ${escapeHtml(payload.niu)}</p>` : ""}
    <p class="dup">${escapeHtml(fr.receipt.reportZ)}</p>
    ${row(fr.receipt.openedAt, formatDoualaDateTime(payload.openedAt))}
    ${
      payload.closedAt
        ? row(fr.receipt.closedAt, formatDoualaDateTime(payload.closedAt))
        : ""
    }
    ${row(fr.receipt.sessionRef, sessionRef(payload.sessionId))}
    ${
      payload.openedByName ? row(fr.receipt.openedBy, payload.openedByName) : ""
    }
    ${
      payload.closedByName ? row(fr.receipt.closedBy, payload.closedByName) : ""
    }
    <p class="section">${escapeHtml(fr.receipt.sales)}</p>
    ${row(fr.receipt.tickets, String(payload.ticketCount))}
    ${
      payload.totalHt !== undefined
        ? row(fr.receipt.totalHt, formatXaf(payload.totalHt))
        : ""
    }
    ${
      payload.totalVat !== undefined
        ? row(fr.receipt.totalVat, formatXaf(payload.totalVat))
        : ""
    }
    ${row(fr.receipt.totalTtc, formatXaf(payload.totalTtc))}
    ${row(fr.receipt.discounts, formatXaf(payload.discountTotal))}
    ${row(fr.receipt.voids, String(payload.voidLineCount))}
    <p class="section">${escapeHtml(fr.receipt.payments)}</p>
    ${methods}
    <p class="section">${escapeHtml(fr.receipt.cashControl)}</p>
    ${row(fr.receipt.openingFloat, formatXaf(payload.openingFloat))}
    ${row(fr.receipt.cashCollected, formatXaf(cashCollectedFromReport(payload.byMethod)))}
    ${row(fr.receipt.expectedCash, formatXaf(payload.expectedCash))}
    ${
      payload.countedCash !== undefined && payload.countedCash !== null
        ? row(fr.receipt.countedCash, formatXaf(payload.countedCash))
        : ""
    }
    ${
      payload.variance !== undefined && payload.variance !== null
        ? row(fr.receipt.variance, formatXaf(payload.variance))
        : ""
    }
    <p class="footer">${escapeHtml(fr.receipt.internalDoc)}</p>
  `;
}

export function buildPrintHtml(instruction: PrintInstruction): string {
  const body = isReportZ(instruction.payload)
    ? reportZHtml(instruction.payload)
    : ticketHtml(instruction.payload, instruction.kind === "DUPLICATE");

  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <title>${
    !isReportZ(instruction.payload) && instruction.payload.addition
      ? "Addition"
      : "Ticket"
  }</title>
  <style>
    @page { size: 80mm auto; margin: 4mm; }
    body { font-family: ui-monospace, monospace; font-size: 12px; width: 72mm; margin: 0 auto; color: #000; }
    .logo { display: block; max-width: 48mm; max-height: 22mm; margin: 0 auto 6px; object-fit: contain; }
    h1 { font-size: 16px; text-align: center; margin: 0 0 6px; }
    p { margin: 2px 0; text-align: center; }
    .dup { font-weight: 700; letter-spacing: 0.08em; }
    .section { font-weight: 700; text-align: left; margin: 8px 0 2px; }
    .line, .row { display: flex; justify-content: space-between; gap: 8px; margin: 2px 0; }
    hr { border: 0; border-top: 1px dashed #000; }
    .footer { margin-top: 8px; }
  </style>
</head>
<body>${body}</body>
</html>`;
}
