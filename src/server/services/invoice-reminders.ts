import type { PrismaClient } from "@prisma/client";
import { getEnv } from "@/lib/env";
import { invoiceBalance } from "@/server/domain/invoice";
import { renderTemplate } from "@/server/domain/template-render";
import { WhatsAppPriority } from "@/server/domain/whatsapp-priority";
import { cancelReminders } from "@/server/services/invoices";
import { QueuedWhatsAppSender } from "@/server/services/whatsapp";

async function primaryContactPhone(
  db: PrismaClient,
  companyId: string,
): Promise<string | null> {
  const contact = await db.companyContact.findFirst({
    where: { companyId },
    orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
  });
  return contact?.phone ?? null;
}

export async function processDueReminders(db: PrismaClient): Promise<number> {
  const now = new Date();
  const due = await db.reminder.findMany({
    where: {
      status: "SCHEDULED",
      scheduledFor: { lte: now },
    },
    include: {
      invoice: {
        include: {
          payments: true,
          creditNotes: { select: { totalTtc: true } },
          company: { select: { legalName: true } },
        },
      },
    },
    take: 50,
    orderBy: { scheduledFor: "asc" },
  });

  const sender = new QueuedWhatsAppSender(db);
  const tmpl = await db.messageTemplate.findUnique({
    where: { key: "invoice.reminder" },
  });
  const env = getEnv();
  let processed = 0;

  for (const reminder of due) {
    const invoice = reminder.invoice;
    if (invoice.status === "PAID" || invoice.status === "CANCELLED") {
      await db.reminder.update({
        where: { id: reminder.id },
        data: { status: "CANCELLED" },
      });
      continue;
    }

    const balance = invoiceBalance(
      invoice,
      invoice.payments,
      invoice.creditNotes,
    );
    if (balance === 0) {
      await cancelReminders(db, invoice.id);
      continue;
    }

    const phone = await primaryContactPhone(db, invoice.companyId);
    if (!phone) {
      await db.reminder.update({
        where: { id: reminder.id },
        data: { status: "FAILED", error: "NO_CONTACT_PHONE" },
      });
      continue;
    }

    const link = `${env.APP_URL}/admin/invoices/${invoice.id}`;
    const body = tmpl
      ? renderTemplate(tmpl.body, {
          company: invoice.company.legalName,
          number: invoice.number,
          balance: String(balance),
          due: invoice.dueDate.toISOString().slice(0, 10),
          link,
        })
      : `Rappel facture ${invoice.number} : solde ${balance} XAF (échéance ${invoice.dueDate.toISOString().slice(0, 10)}).`;

    await sender.enqueue({
      phone,
      body,
      priority: WhatsAppPriority.TRANSACTIONAL,
      templateKey: "invoice.reminder",
      variables: {
        number: invoice.number,
        balance: String(balance),
      },
    });

    await db.reminder.update({
      where: { id: reminder.id },
      data: { status: "SENT", sentAt: now },
    });
    processed += 1;
  }

  return processed;
}

export async function sendManualReminder(
  db: PrismaClient,
  invoiceId: string,
): Promise<void> {
  const invoice = await db.invoice.findUnique({
    where: { id: invoiceId },
    include: {
      payments: true,
      creditNotes: { select: { totalTtc: true } },
      company: { select: { legalName: true } },
    },
  });
  if (!invoice || invoice.type === "CREDIT_NOTE") {
    throw new Error("NOT_FOUND");
  }
  if (invoice.status === "PAID" || invoice.status === "CANCELLED") {
    throw new Error("INVOICE_CLOSED");
  }

  const balance = invoiceBalance(
    invoice,
    invoice.payments,
    invoice.creditNotes,
  );
  if (balance === 0) {
    throw new Error("INVOICE_CLOSED");
  }

  const phone = await primaryContactPhone(db, invoice.companyId);
  if (!phone) {
    throw new Error("NO_CONTACT_PHONE");
  }

  const sender = new QueuedWhatsAppSender(db);
  const tmpl = await db.messageTemplate.findUnique({
    where: { key: "invoice.reminder" },
  });
  const env = getEnv();
  const link = `${env.APP_URL}/admin/invoices/${invoice.id}`;
  const body = tmpl
    ? renderTemplate(tmpl.body, {
        company: invoice.company.legalName,
        number: invoice.number,
        balance: String(balance),
        due: invoice.dueDate.toISOString().slice(0, 10),
        link,
      })
    : `Rappel facture ${invoice.number} : solde ${balance} XAF.`;

  await sender.enqueue({
    phone,
    body,
    priority: WhatsAppPriority.TRANSACTIONAL,
    templateKey: "invoice.reminder",
    variables: { number: invoice.number, balance: String(balance) },
  });

  await db.reminder.create({
    data: {
      invoiceId,
      channel: "WHATSAPP",
      scheduledFor: new Date(),
      sentAt: new Date(),
      status: "SENT",
    },
  });
}
