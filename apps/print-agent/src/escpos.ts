/** ESC/POS renderer for 80mm thermal printers. */

const ESC = 0x1b;
const GS = 0x1d;
const WIDTH = 42;

export type LogoRaster = {
  width: number;
  height: number;
  dataBase64: string;
};

export type TicketPayload = {
  restaurantName: string;
  legalName?: string;
  niu?: string;
  address?: string;
  fiscalNumber?: number;
  lines: Array<{ qty: number; name: string; unitPrice: number; total: number }>;
  totalHt: number;
  totalVat: number;
  totalTtc: number;
  payments: Array<{ method: string; amount: number; reference?: string }>;
  customerNumber?: string;
  customerName?: string;
  loyaltyPoints?: number;
  waiterFirstName?: string;
  cashierLastName?: string;
  loyaltyHint?: string;
  qrUrl?: string;
  duplicate?: boolean;
  addition?: boolean;
  tableLabel?: string;
  footer?: string;
  logoRaster?: LogoRaster;
};

export type ReportZPayload = {
  restaurantName: string;
  legalName?: string;
  niu?: string;
  address?: string;
  sessionId: string;
  openedAt: string;
  closedAt?: string;
  openedByName?: string;
  closedByName?: string;
  openingFloat: number;
  ticketCount: number;
  totalHt?: number;
  totalVat?: number;
  totalTtc: number;
  discountTotal: number;
  voidLineCount: number;
  byMethod: Record<string, number>;
  expectedCash: number;
  countedCash?: number | null;
  variance?: number | null;
  footer?: string;
};

const REPORT_Z_METHODS = [
  "CASH",
  "CARD",
  "ORANGE_MONEY",
  "MTN_MOMO",
  "VOUCHER",
  "LOYALTY",
  "COMPANY_ACCOUNT",
] as const;

const REPORT_Z_METHOD_LABELS: Record<
  (typeof REPORT_Z_METHODS)[number],
  string
> = {
  CASH: "Especes",
  CARD: "Carte",
  ORANGE_MONEY: "Orange Money",
  MTN_MOMO: "MTN MoMo",
  VOUCHER: "Bon prepaye",
  LOYALTY: "Fidelite",
  COMPANY_ACCOUNT: "Compte entreprise",
};

function formatDoualaDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Africa/Douala",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function sessionRef(sessionId: string): string {
  return sessionId.length <= 8 ? sessionId : sessionId.slice(-6);
}

function reportZMethodLabel(method: string): string {
  return method in REPORT_Z_METHOD_LABELS
    ? REPORT_Z_METHOD_LABELS[method as (typeof REPORT_Z_METHODS)[number]]
    : method;
}

function orderedReportZMethods(
  byMethod: Record<string, number>,
): Array<{ method: string; amount: number }> {
  const seen = new Set<string>();
  const rows: Array<{ method: string; amount: number }> = [];
  for (const method of REPORT_Z_METHODS) {
    seen.add(method);
    rows.push({ method, amount: byMethod[method] ?? 0 });
  }
  for (const [method, amount] of Object.entries(byMethod)) {
    if (seen.has(method)) continue;
    rows.push({ method, amount });
  }
  return rows;
}

function encode(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function padLine(left: string, right: string, width = WIDTH): string {
  const gap = Math.max(1, width - left.length - right.length);
  return `${left}${" ".repeat(gap)}${right}`.slice(0, width);
}

function money(n: number): string {
  return `${n} XAF`;
}

type ChunkSink = {
  push: (...bytes: number[]) => void;
  pushText: (t: string) => void;
  chunks: Uint8Array[];
};

function createSink(): ChunkSink {
  const chunks: Uint8Array[] = [];
  return {
    chunks,
    push: (...bytes: number[]) => {
      chunks.push(Uint8Array.from(bytes));
    },
    pushText: (t: string) => {
      chunks.push(encode(t));
    },
  };
}

function flush(sink: ChunkSink): Buffer {
  return Buffer.concat(sink.chunks.map((c) => Buffer.from(c)));
}

/** GS v 0 — raster bit image */
export function appendLogoRaster(sink: ChunkSink, raster: LogoRaster): void {
  const data = Buffer.from(raster.dataBase64, "base64");
  const widthBytes = Math.ceil(raster.width / 8);
  const expected = widthBytes * raster.height;
  if (data.length < expected) return;
  sink.push(GS, 0x76, 0x30, 0x00);
  sink.push(widthBytes & 0xff, (widthBytes >> 8) & 0xff);
  sink.push(raster.height & 0xff, (raster.height >> 8) & 0xff);
  sink.chunks.push(data.subarray(0, expected));
}

/**
 * QR Code: GS ( k — model 2.
 * Stores data then prints.
 */
export function appendQr(sink: ChunkSink, url: string, moduleSize = 4): void {
  const data = encode(url);
  const storeLen = data.length + 3;
  const pL = storeLen & 0xff;
  const pH = (storeLen >> 8) & 0xff;

  // Select model 2
  sink.push(GS, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00);
  // Module size
  sink.push(GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, moduleSize);
  // Error correction M
  sink.push(GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31);
  // Store data
  sink.push(GS, 0x28, 0x6b, pL, pH, 0x31, 0x50, 0x30);
  sink.chunks.push(data);
  // Print
  sink.push(GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30);
}

export function renderTicket(payload: TicketPayload): Buffer {
  const sink = createSink();
  sink.push(ESC, 0x40); // init
  sink.push(ESC, 0x61, 1); // center

  if (payload.logoRaster) {
    appendLogoRaster(sink, payload.logoRaster);
    sink.pushText("\n");
  }

  if (payload.addition) {
    sink.pushText("*** ADDITION ***\n");
  } else if (payload.duplicate) {
    sink.pushText("*** DUPLICATA ***\n");
  }
  sink.pushText(`${payload.restaurantName}\n`);
  sink.push(ESC, 0x61, 0); // left
  if (payload.legalName) sink.pushText(`${payload.legalName}\n`);
  if (payload.niu) sink.pushText(`NIU: ${payload.niu}\n`);
  if (payload.address) sink.pushText(`${payload.address}\n`);
  if (!payload.addition && payload.fiscalNumber !== undefined) {
    sink.pushText(`Ticket #${payload.fiscalNumber}\n`);
  }
  if (payload.tableLabel) sink.pushText(`${payload.tableLabel}\n`);
  if (payload.waiterFirstName) {
    sink.pushText(`Serveuse ${payload.waiterFirstName}\n`);
  }
  if (!payload.addition && payload.cashierLastName) {
    sink.pushText(`Caisse ${payload.cashierLastName}\n`);
  }
  sink.pushText("-".repeat(WIDTH) + "\n");

  for (const l of payload.lines) {
    const left = `${l.qty}x ${l.name}`.slice(0, 28);
    sink.pushText(`${padLine(left, String(l.total))}\n`);
  }
  sink.pushText("-".repeat(WIDTH) + "\n");
  sink.pushText(`${padLine("HT", money(payload.totalHt))}\n`);
  sink.pushText(`${padLine("TVA", money(payload.totalVat))}\n`);
  sink.push(ESC, 0x45, 1); // bold
  sink.pushText(`${padLine("TTC", money(payload.totalTtc))}\n`);
  sink.push(ESC, 0x45, 0);

  if (payload.addition) {
    sink.pushText(`${padLine("A regler", money(payload.totalTtc))}\n`);
  } else {
    for (const p of payload.payments) {
      const label = p.reference ? `${p.method} (${p.reference})` : p.method;
      sink.pushText(`${padLine(label.slice(0, 28), money(p.amount))}\n`);
    }
  }

  const customerBits = [payload.customerNumber, payload.customerName].filter(
    (part): part is string => Boolean(part),
  );
  if (customerBits.length > 0) {
    sink.pushText(`Client ${customerBits.join(" — ")}\n`);
  }
  if (!payload.addition && payload.loyaltyPoints !== undefined) {
    sink.pushText(`Points ${payload.loyaltyPoints}\n`);
  }
  if (!payload.addition && payload.loyaltyHint) {
    sink.pushText(`${payload.loyaltyHint}\n`);
  }

  if (!payload.addition && payload.qrUrl) {
    sink.push(ESC, 0x61, 1);
    sink.pushText("\n");
    appendQr(sink, payload.qrUrl);
    sink.pushText("\n");
    sink.push(ESC, 0x61, 0);
  }

  if (payload.footer) sink.pushText(`${payload.footer}\n`);

  sink.pushText("\n\n");
  sink.push(GS, 0x56, 0); // partial cut
  return flush(sink);
}

export function renderReportZ(payload: ReportZPayload): Buffer {
  const sink = createSink();
  sink.push(ESC, 0x40);
  sink.push(ESC, 0x61, 1);
  sink.pushText("*** RAPPORT Z ***\n");
  sink.pushText(`${payload.restaurantName}\n`);
  if (payload.legalName) sink.pushText(`${payload.legalName}\n`);
  if (payload.address) sink.pushText(`${payload.address}\n`);
  if (payload.niu) sink.pushText(`NIU: ${payload.niu}\n`);
  sink.push(ESC, 0x61, 0);
  sink.pushText(
    `${padLine("Ouverture", formatDoualaDateTime(payload.openedAt))}\n`,
  );
  if (payload.closedAt) {
    sink.pushText(
      `${padLine("Cloture", formatDoualaDateTime(payload.closedAt))}\n`,
    );
  }
  sink.pushText(`${padLine("Ref.", sessionRef(payload.sessionId))}\n`);
  if (payload.openedByName) {
    sink.pushText(`${padLine("Ouverte par", payload.openedByName)}\n`);
  }
  if (payload.closedByName) {
    sink.pushText(`${padLine("Cloturee par", payload.closedByName)}\n`);
  }
  sink.pushText("-".repeat(WIDTH) + "\n");
  sink.pushText("VENTES\n");
  sink.pushText(`${padLine("Tickets", String(payload.ticketCount))}\n`);
  if (payload.totalHt != null) {
    sink.pushText(`${padLine("Total HT", money(payload.totalHt))}\n`);
  }
  if (payload.totalVat != null) {
    sink.pushText(`${padLine("TVA", money(payload.totalVat))}\n`);
  }
  sink.pushText(`${padLine("Total TTC", money(payload.totalTtc))}\n`);
  sink.pushText(`${padLine("Remises", money(payload.discountTotal))}\n`);
  sink.pushText(`${padLine("Annulations", String(payload.voidLineCount))}\n`);
  sink.pushText("-".repeat(WIDTH) + "\n");
  sink.pushText("ENCAISSEMENTS\n");
  for (const entry of orderedReportZMethods(payload.byMethod)) {
    sink.pushText(
      `${padLine(reportZMethodLabel(entry.method), money(entry.amount))}\n`,
    );
  }
  sink.pushText("-".repeat(WIDTH) + "\n");
  sink.pushText("CONTROLE ESPECES\n");
  sink.pushText(`${padLine("Fond", money(payload.openingFloat))}\n`);
  sink.pushText(
    `${padLine("Especes encaissees", money(payload.byMethod.CASH ?? 0))}\n`,
  );
  sink.pushText(
    `${padLine("Especes attendues", money(payload.expectedCash))}\n`,
  );
  if (payload.countedCash != null) {
    sink.pushText(
      `${padLine("Especes comptees", money(payload.countedCash))}\n`,
    );
  }
  if (payload.variance != null) {
    sink.push(ESC, 0x45, 1);
    sink.pushText(`${padLine("Ecart", money(payload.variance))}\n`);
    sink.push(ESC, 0x45, 0);
  }
  sink.push(ESC, 0x61, 1);
  sink.pushText("\nDocument interne - cloture de caisse\n");
  sink.pushText("\n\n");
  sink.push(GS, 0x56, 0);
  return flush(sink);
}

export function openCashDrawer(): Buffer {
  // ESC p m t1 t2 — pulse pin 2
  return Buffer.from([ESC, 0x70, 0x00, 0x19, 0xfa]);
}
