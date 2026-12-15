import React from "react";
import {
  Document,
  Page,
  StyleSheet,
  Text,
  View,
  renderToBuffer,
} from "@react-pdf/renderer";
import type { PrismaClient } from "@prisma/client";
import { formatMoney } from "@/lib/money";
import {
  invoiceAmountInWordsSentence,
  quoteAmountInWordsSentence,
} from "@/server/domain/amount-words-fr";

function sanitizeText(value: string): string {
  return value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F<>]/g, "");
}

function formatDateDouala(date: Date): string {
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Africa/Douala",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

const styles = StyleSheet.create({
  page: {
    paddingTop: 28,
    paddingBottom: 40,
    paddingHorizontal: 36,
    fontSize: 10,
    fontFamily: "Helvetica",
    color: "#18181b",
  },
  letterhead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 12,
  },
  brandName: { fontSize: 18, fontFamily: "Helvetica-Bold", marginBottom: 4 },
  brandLine: { color: "#52525b", marginBottom: 2, fontSize: 9 },
  accentBar: {
    height: 4,
    backgroundColor: "#2563eb",
    marginBottom: 16,
  },
  docTitle: {
    fontSize: 22,
    fontFamily: "Helvetica-Bold",
    textAlign: "right",
    marginBottom: 2,
    letterSpacing: 0.8,
  },
  docRef: {
    fontSize: 11,
    fontFamily: "Helvetica-Bold",
    textAlign: "right",
    marginBottom: 6,
  },
  docMeta: {
    color: "#52525b",
    textAlign: "right",
    fontSize: 9,
    marginBottom: 2,
  },
  parties: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 16,
    marginBottom: 18,
  },
  partyBox: {
    width: "48%",
    borderWidth: 1,
    borderColor: "#e4e4e7",
    borderRadius: 4,
    padding: 10,
  },
  partyLabel: {
    fontSize: 8,
    color: "#71717a",
    textTransform: "uppercase",
    marginBottom: 6,
    fontFamily: "Helvetica-Bold",
  },
  partyName: { fontSize: 11, fontFamily: "Helvetica-Bold", marginBottom: 3 },
  partyLine: { color: "#3f3f46", marginBottom: 2, fontSize: 9 },
  table: {
    borderWidth: 1,
    borderColor: "#d4d4d8",
  },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: "#f4f4f5",
    borderBottomWidth: 1,
    borderBottomColor: "#d4d4d8",
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#d4d4d8",
  },
  tableRowLast: {
    flexDirection: "row",
  },
  colLabel: {
    width: "46%",
    borderRightWidth: 1,
    borderRightColor: "#d4d4d8",
    paddingVertical: 6,
    paddingHorizontal: 6,
  },
  colQty: {
    width: "12%",
    textAlign: "right",
    borderRightWidth: 1,
    borderRightColor: "#d4d4d8",
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  colUnit: {
    width: "21%",
    textAlign: "right",
    borderRightWidth: 1,
    borderRightColor: "#d4d4d8",
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  colTotal: {
    width: "21%",
    textAlign: "right",
    paddingVertical: 6,
    paddingHorizontal: 6,
  },
  headerCell: { fontFamily: "Helvetica-Bold", fontSize: 9 },
  totals: { marginTop: 12, alignItems: "flex-end" },
  totalRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    width: 220,
    marginBottom: 3,
  },
  totalLabel: { width: 100, textAlign: "right", color: "#52525b" },
  totalValue: { width: 110, textAlign: "right" },
  totalStrong: { fontFamily: "Helvetica-Bold", fontSize: 11 },
  notes: { marginTop: 16, color: "#52525b", fontSize: 9 },
  amountInWords: {
    marginTop: 18,
    fontSize: 10,
    fontFamily: "Helvetica-Bold",
    lineHeight: 1.4,
  },
  signatureBlock: {
    marginTop: 40,
    alignItems: "flex-end",
  },
  signatureLabel: {
    fontSize: 11,
    fontFamily: "Helvetica-Bold",
    textAlign: "center",
    textDecoration: "underline",
    width: 160,
    marginBottom: 48,
  },
  signatureLine: {
    width: 160,
    borderBottomWidth: 1,
    borderBottomColor: "#18181b",
  },
  footer: {
    position: "absolute",
    bottom: 24,
    left: 36,
    right: 36,
    borderTopWidth: 1,
    borderTopColor: "#e4e4e7",
    paddingTop: 8,
    fontSize: 8,
    color: "#71717a",
    textAlign: "center",
  },
});

type Branding = {
  name: string;
  legalName: string | null;
  niu: string | null;
  rccm: string | null;
  address: string | null;
  phone: string | null;
  receiptFooter: string | null;
  accent: string;
};

type ClientInfo = {
  legalName: string;
  niu: string | null;
  address: string | null;
  contactName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
};

type PdfLine = {
  id: string;
  label: string;
  qty: number;
  unitPrice: number;
};

async function loadBranding(db: PrismaClient): Promise<Branding> {
  const s = await db.settings.findUniqueOrThrow({ where: { id: "default" } });
  return {
    name: s.name,
    legalName: s.legalName,
    niu: s.niu,
    rccm: s.rccm,
    address: s.address,
    phone: s.phone,
    receiptFooter: s.receiptFooter,
    accent: s.accent || "#2563eb",
  };
}

function mapClient(company: {
  legalName: string;
  niu: string | null;
  address: string | null;
  contacts: {
    name: string;
    phone: string;
    email: string | null;
    isPrimary: boolean;
  }[];
}): ClientInfo {
  const primary =
    company.contacts.find((c) => c.isPrimary) ?? company.contacts[0] ?? null;
  return {
    legalName: company.legalName,
    niu: company.niu,
    address: company.address,
    contactName: primary?.name ?? null,
    contactPhone: primary?.phone ?? null,
    contactEmail: primary?.email ?? null,
  };
}

function Letterhead({
  branding,
  docKind,
  docRef,
  metaLines,
}: {
  branding: Branding;
  /** Extra-bold document kind, e.g. DEVIS / FACTURE */
  docKind: string;
  docRef: string;
  metaLines: string[];
}) {
  return React.createElement(
    View,
    null,
    React.createElement(
      View,
      { style: styles.letterhead },
      React.createElement(
        View,
        { style: { width: "58%" } },
        React.createElement(
          Text,
          { style: styles.brandName },
          sanitizeText(branding.name),
        ),
        branding.legalName
          ? React.createElement(
              Text,
              { style: styles.brandLine },
              sanitizeText(branding.legalName),
            )
          : null,
        branding.niu
          ? React.createElement(
              Text,
              { style: styles.brandLine },
              `NIU : ${sanitizeText(branding.niu)}`,
            )
          : null,
        branding.rccm
          ? React.createElement(
              Text,
              { style: styles.brandLine },
              `RCCM : ${sanitizeText(branding.rccm)}`,
            )
          : null,
        branding.address
          ? React.createElement(
              Text,
              { style: styles.brandLine },
              sanitizeText(branding.address),
            )
          : null,
        branding.phone
          ? React.createElement(
              Text,
              { style: styles.brandLine },
              `Tél. : ${sanitizeText(branding.phone)}`,
            )
          : null,
      ),
      React.createElement(
        View,
        { style: { width: "40%" } },
        React.createElement(
          Text,
          { style: styles.docTitle },
          sanitizeText(docKind),
        ),
        React.createElement(
          Text,
          { style: styles.docRef },
          sanitizeText(docRef),
        ),
        ...metaLines.map((line, i) =>
          React.createElement(
            Text,
            { key: `meta-${i}`, style: styles.docMeta },
            sanitizeText(line),
          ),
        ),
      ),
    ),
    React.createElement(View, {
      style: [styles.accentBar, { backgroundColor: branding.accent }],
    }),
  );
}

function ClientBlock({ label, client }: { label: string; client: ClientInfo }) {
  return React.createElement(
    View,
    { style: styles.partyBox },
    React.createElement(Text, { style: styles.partyLabel }, label),
    React.createElement(
      Text,
      { style: styles.partyName },
      sanitizeText(client.legalName),
    ),
    client.niu
      ? React.createElement(
          Text,
          { style: styles.partyLine },
          `NIU : ${sanitizeText(client.niu)}`,
        )
      : null,
    client.address
      ? React.createElement(
          Text,
          { style: styles.partyLine },
          sanitizeText(client.address),
        )
      : null,
    client.contactName
      ? React.createElement(
          Text,
          { style: styles.partyLine },
          `Contact : ${sanitizeText(client.contactName)}`,
        )
      : null,
    client.contactPhone
      ? React.createElement(
          Text,
          { style: styles.partyLine },
          `Tél. : ${sanitizeText(client.contactPhone)}`,
        )
      : null,
    client.contactEmail
      ? React.createElement(
          Text,
          { style: styles.partyLine },
          sanitizeText(client.contactEmail),
        )
      : null,
  );
}

function LinesTable({ lines }: { lines: PdfLine[] }) {
  const lastIndex = lines.length - 1;
  return React.createElement(
    View,
    { style: styles.table },
    React.createElement(
      View,
      { style: styles.tableHeader },
      React.createElement(
        Text,
        { style: [styles.colLabel, styles.headerCell] },
        "Désignation",
      ),
      React.createElement(
        Text,
        { style: [styles.colQty, styles.headerCell] },
        "Qté",
      ),
      React.createElement(
        Text,
        { style: [styles.colUnit, styles.headerCell] },
        "P.U. TTC",
      ),
      React.createElement(
        Text,
        { style: [styles.colTotal, styles.headerCell] },
        "Total TTC",
      ),
    ),
    ...lines.map((line, index) =>
      React.createElement(
        View,
        {
          key: line.id,
          style: index === lastIndex ? styles.tableRowLast : styles.tableRow,
        },
        React.createElement(
          Text,
          { style: styles.colLabel },
          sanitizeText(line.label),
        ),
        React.createElement(Text, { style: styles.colQty }, String(line.qty)),
        React.createElement(
          Text,
          { style: styles.colUnit },
          formatMoney(line.unitPrice),
        ),
        React.createElement(
          Text,
          { style: styles.colTotal },
          formatMoney(line.qty * line.unitPrice),
        ),
      ),
    ),
  );
}

function TotalsBlock({
  totalHt,
  totalVat,
  totalTtc,
}: {
  totalHt: number;
  totalVat: number;
  totalTtc: number;
}) {
  return React.createElement(
    View,
    { style: styles.totals },
    React.createElement(
      View,
      { style: styles.totalRow },
      React.createElement(Text, { style: styles.totalLabel }, "Total HT"),
      React.createElement(
        Text,
        { style: styles.totalValue },
        formatMoney(totalHt),
      ),
    ),
    React.createElement(
      View,
      { style: styles.totalRow },
      React.createElement(Text, { style: styles.totalLabel }, "TVA"),
      React.createElement(
        Text,
        { style: styles.totalValue },
        formatMoney(totalVat),
      ),
    ),
    React.createElement(
      View,
      { style: styles.totalRow },
      React.createElement(
        Text,
        { style: [styles.totalLabel, styles.totalStrong] },
        "Total TTC",
      ),
      React.createElement(
        Text,
        { style: [styles.totalValue, styles.totalStrong] },
        formatMoney(totalTtc),
      ),
    ),
  );
}

function SignatureBlock() {
  return React.createElement(
    View,
    { style: styles.signatureBlock },
    React.createElement(Text, { style: styles.signatureLabel }, "La Direction"),
    React.createElement(View, { style: styles.signatureLine }),
  );
}

function Footer({ branding }: { branding: Branding }) {
  const parts = [
    branding.legalName,
    branding.niu ? `NIU ${branding.niu}` : null,
    branding.rccm ? `RCCM ${branding.rccm}` : null,
    branding.receiptFooter,
  ].filter(Boolean) as string[];
  if (parts.length === 0) return null;
  return React.createElement(
    Text,
    { style: styles.footer, fixed: true },
    sanitizeText(parts.join(" · ")),
  );
}

const companyInclude = {
  legalName: true,
  niu: true,
  address: true,
  contacts: {
    orderBy: { isPrimary: "desc" as const },
    take: 3,
    select: {
      name: true,
      phone: true,
      email: true,
      isPrimary: true,
    },
  },
} as const;

export async function buildInvoicePdfBuffer(
  db: PrismaClient,
  invoiceId: string,
): Promise<{ buffer: Buffer; filename: string }> {
  const invoice = await db.invoice.findUnique({
    where: { id: invoiceId },
    include: {
      lines: { orderBy: { sortOrder: "asc" } },
      company: { select: companyInclude },
    },
  });
  if (!invoice) {
    throw new Error("NOT_FOUND");
  }
  const branding = await loadBranding(db);
  const client = mapClient(invoice.company);

  const doc = React.createElement(
    Document,
    null,
    React.createElement(
      Page,
      { size: "A4", style: styles.page },
      React.createElement(Letterhead, {
        branding,
        docKind: "FACTURE",
        docRef: sanitizeText(invoice.number),
        metaLines: [
          `Émise le ${formatDateDouala(invoice.issueDate)}`,
          `Échéance ${formatDateDouala(invoice.dueDate)}`,
          `Type : ${invoice.type}`,
        ],
      }),
      React.createElement(
        View,
        { style: styles.parties },
        React.createElement(
          View,
          { style: styles.partyBox },
          React.createElement(Text, { style: styles.partyLabel }, "Émetteur"),
          React.createElement(
            Text,
            { style: styles.partyName },
            sanitizeText(branding.legalName || branding.name),
          ),
          branding.address
            ? React.createElement(
                Text,
                { style: styles.partyLine },
                sanitizeText(branding.address),
              )
            : null,
          branding.phone
            ? React.createElement(
                Text,
                { style: styles.partyLine },
                `Tél. : ${sanitizeText(branding.phone)}`,
              )
            : null,
        ),
        React.createElement(ClientBlock, {
          label: "Facturé à",
          client,
        }),
      ),
      React.createElement(LinesTable, {
        lines: invoice.lines.map((l) => ({
          id: l.id,
          label: l.label,
          qty: l.qty,
          unitPrice: l.unitPrice,
        })),
      }),
      React.createElement(TotalsBlock, {
        totalHt: invoice.totalHt,
        totalVat: invoice.totalVat,
        totalTtc: invoice.totalTtc,
      }),
      React.createElement(
        Text,
        { style: styles.amountInWords },
        invoiceAmountInWordsSentence(invoice.totalTtc),
      ),
      invoice.notes
        ? React.createElement(
            Text,
            { style: styles.notes },
            `Notes : ${sanitizeText(invoice.notes)}`,
          )
        : null,
      React.createElement(SignatureBlock),
      React.createElement(Footer, { branding }),
    ),
  );

  const buf = await renderToBuffer(doc);
  return {
    buffer: Buffer.from(buf),
    filename: `facture-${sanitizeText(invoice.number)}.pdf`,
  };
}

export async function buildQuotePdfBuffer(
  db: PrismaClient,
  quoteId: string,
): Promise<{ buffer: Buffer; filename: string }> {
  const quote = await db.quote.findUnique({
    where: { id: quoteId },
    include: {
      lines: { orderBy: { sortOrder: "asc" } },
      company: { select: companyInclude },
    },
  });
  if (!quote) {
    throw new Error("NOT_FOUND");
  }
  const branding = await loadBranding(db);
  const client = mapClient(quote.company);
  const quoteRef = `DEV-${quote.createdAt.getFullYear()}-${quote.id.slice(-6).toUpperCase()}`;

  const doc = React.createElement(
    Document,
    null,
    React.createElement(
      Page,
      { size: "A4", style: styles.page },
      React.createElement(Letterhead, {
        branding,
        docKind: "DEVIS",
        docRef: quoteRef,
        metaLines: [
          `Émis le ${formatDateDouala(quote.createdAt)}`,
          `Valable jusqu'au ${formatDateDouala(quote.validUntil)}`,
          `Statut : ${quote.status}`,
        ],
      }),
      React.createElement(
        View,
        { style: styles.parties },
        React.createElement(
          View,
          { style: styles.partyBox },
          React.createElement(Text, { style: styles.partyLabel }, "Émetteur"),
          React.createElement(
            Text,
            { style: styles.partyName },
            sanitizeText(branding.legalName || branding.name),
          ),
          branding.address
            ? React.createElement(
                Text,
                { style: styles.partyLine },
                sanitizeText(branding.address),
              )
            : null,
          branding.phone
            ? React.createElement(
                Text,
                { style: styles.partyLine },
                `Tél. : ${sanitizeText(branding.phone)}`,
              )
            : null,
        ),
        React.createElement(ClientBlock, {
          label: "Client",
          client,
        }),
      ),
      React.createElement(LinesTable, {
        lines: quote.lines.map((l) => ({
          id: l.id,
          label: l.label,
          qty: l.qty,
          unitPrice: l.unitPrice,
        })),
      }),
      React.createElement(TotalsBlock, {
        totalHt: quote.totalHt,
        totalVat: quote.totalVat,
        totalTtc: quote.totalTtc,
      }),
      React.createElement(
        Text,
        { style: styles.amountInWords },
        quoteAmountInWordsSentence(quote.totalTtc),
      ),
      quote.notes
        ? React.createElement(
            Text,
            { style: styles.notes },
            `Notes : ${sanitizeText(quote.notes)}`,
          )
        : null,
      React.createElement(SignatureBlock),
      React.createElement(Footer, { branding }),
    ),
  );

  const buf = await renderToBuffer(doc);
  return {
    buffer: Buffer.from(buf),
    filename: `devis-${quoteRef}.pdf`,
  };
}

/** HTML fallback for previews without PDF binary. */
export function buildInvoiceHtmlPreview(input: {
  number: string;
  companyName: string;
  totalTtc: number;
  lines: { label: string; qty: number; unitPrice: number }[];
}): string {
  const lines = input.lines
    .map(
      (l) =>
        `<tr><td>${sanitizeText(l.label)}</td><td>${l.qty}</td><td>${l.qty * l.unitPrice} XAF</td></tr>`,
    )
    .join("");
  return `<!DOCTYPE html><html><body><h1>${sanitizeText(input.number)}</h1><p>${sanitizeText(input.companyName)}</p><table>${lines}</table><p>Total : ${input.totalTtc} XAF</p></body></html>`;
}
