export const Role = {
  WAITER: "WAITER",
  CASHIER: "CASHIER",
  MANAGER: "MANAGER",
  ADMIN: "ADMIN",
  CUSTOMER: "CUSTOMER",
} as const;

export type Role = (typeof Role)[keyof typeof Role];

export const Permission = {
  ORDER_CREATE: "order.create",
  ORDER_SEND: "order.send",
  ORDER_TRANSFER: "order.transfer",
  ORDER_VOID_LINE: "order.voidLine",
  DISCOUNT_APPLY: "discount.apply",
  DISCOUNT_APPROVE: "discount.approve",
  PAYMENT_COLLECT: "payment.collect",
  PAYMENT_REFUND: "payment.refund",
  TICKET_REPRINT: "ticket.reprint",
  CASH_OPEN: "cash.open",
  CASH_CLOSE: "cash.close",
  CATALOG_MANAGE: "catalog.manage",
  TABLE_MANAGE: "table.manage",
  REPORT_X: "report.x",
  REPORT_Z: "report.z",
  COMPANY_MANAGE: "company.manage",
  INVOICE_ISSUE: "invoice.issue",
  INVOICE_COLLECT: "invoice.collect",
  RESERVATION_MANAGE: "reservation.manage",
  SETTINGS_MANAGE: "settings.manage",
  USER_MANAGE: "user.manage",
  DEVICE_MANAGE: "device.manage",
  CAMPAIGN_SEND: "campaign.send",
  CUSTOMER_READ: "customer.read",
  CUSTOMER_MANAGE: "customer.manage",
  CUSTOMER_EXPORT: "customer.export",
  WHATSAPP_MANAGE: "whatsapp.manage",
  LOYALTY_MANAGE: "loyalty.manage",
  LOYALTY_ADJUST: "loyalty.adjust",
  VOUCHER_SELL: "voucher.sell",
  VOUCHER_REDEEM: "voucher.redeem",
  VOUCHER_EXTEND: "voucher.extend",
  STATS_VIEW: "stats.view",
  AUDIT_VIEW: "audit.view",
  SETUP_RUN: "setup.run",
} as const;

export type Permission = (typeof Permission)[keyof typeof Permission];

export type AuthUser = {
  id: string;
  role: Role;
  isActive: boolean;
};

const ALL_STAFF: Permission[] = [
  Permission.ORDER_CREATE,
  Permission.ORDER_SEND,
  Permission.ORDER_TRANSFER,
  Permission.ORDER_VOID_LINE,
  Permission.DISCOUNT_APPLY,
  Permission.PAYMENT_COLLECT,
  Permission.CASH_OPEN,
  Permission.REPORT_X,
];

export const ROLE_PERMISSIONS: Record<Role, ReadonlySet<Permission>> = {
  [Role.WAITER]: new Set([
    Permission.ORDER_CREATE,
    Permission.ORDER_SEND,
    Permission.ORDER_TRANSFER,
    Permission.ORDER_VOID_LINE,
    Permission.DISCOUNT_APPLY,
    Permission.CUSTOMER_READ,
    Permission.CUSTOMER_MANAGE,
    Permission.VOUCHER_REDEEM,
  ]),
  [Role.CASHIER]: new Set([
    ...ALL_STAFF,
    Permission.PAYMENT_REFUND,
    Permission.TICKET_REPRINT,
    Permission.CASH_CLOSE,
    Permission.REPORT_Z,
    Permission.CUSTOMER_READ,
    Permission.CUSTOMER_MANAGE,
    Permission.VOUCHER_SELL,
    Permission.VOUCHER_REDEEM,
  ]),
  [Role.MANAGER]: new Set([
    ...ALL_STAFF,
    Permission.STATS_VIEW,
    Permission.DISCOUNT_APPROVE,
    Permission.PAYMENT_REFUND,
    Permission.TICKET_REPRINT,
    Permission.CASH_CLOSE,
    Permission.CATALOG_MANAGE,
    Permission.TABLE_MANAGE,
    Permission.REPORT_Z,
    Permission.COMPANY_MANAGE,
    Permission.INVOICE_ISSUE,
    Permission.INVOICE_COLLECT,
    Permission.RESERVATION_MANAGE,
    Permission.AUDIT_VIEW,
    Permission.USER_MANAGE,
    Permission.DEVICE_MANAGE,
    Permission.CUSTOMER_READ,
    Permission.CUSTOMER_MANAGE,
    Permission.WHATSAPP_MANAGE,
    Permission.LOYALTY_ADJUST,
    Permission.VOUCHER_SELL,
    Permission.VOUCHER_REDEEM,
    Permission.VOUCHER_EXTEND,
  ]),
  [Role.ADMIN]: new Set([
    ...ALL_STAFF,
    Permission.STATS_VIEW,
    Permission.DISCOUNT_APPROVE,
    Permission.PAYMENT_REFUND,
    Permission.TICKET_REPRINT,
    Permission.CASH_CLOSE,
    Permission.CATALOG_MANAGE,
    Permission.TABLE_MANAGE,
    Permission.REPORT_Z,
    Permission.COMPANY_MANAGE,
    Permission.INVOICE_ISSUE,
    Permission.INVOICE_COLLECT,
    Permission.RESERVATION_MANAGE,
    Permission.SETTINGS_MANAGE,
    Permission.USER_MANAGE,
    Permission.DEVICE_MANAGE,
    Permission.CAMPAIGN_SEND,
    Permission.CUSTOMER_READ,
    Permission.CUSTOMER_MANAGE,
    Permission.CUSTOMER_EXPORT,
    Permission.WHATSAPP_MANAGE,
    Permission.LOYALTY_MANAGE,
    Permission.LOYALTY_ADJUST,
    Permission.VOUCHER_SELL,
    Permission.VOUCHER_REDEEM,
    Permission.VOUCHER_EXTEND,
    Permission.AUDIT_VIEW,
    Permission.SETUP_RUN,
  ]),
  [Role.CUSTOMER]: new Set([]),
};

export function can(
  user: AuthUser | null | undefined,
  permission: Permission,
): boolean {
  if (!user?.isActive) {
    return false;
  }
  return ROLE_PERMISSIONS[user.role].has(permission);
}

export function requirePermission(
  user: AuthUser | null | undefined,
  permission: Permission,
): asserts user is AuthUser {
  if (!can(user, permission)) {
    throw new Error("FORBIDDEN");
  }
}
