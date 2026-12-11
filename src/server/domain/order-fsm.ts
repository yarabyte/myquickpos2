export const ORDER_STATUS = {
  OPEN: "OPEN",
  SENT: "SENT",
  PAID: "PAID",
  VOID: "VOID",
} as const;

export type OrderStatus = (typeof ORDER_STATUS)[keyof typeof ORDER_STATUS];

export const ORDER_ACTIONS = {
  addLine: "addLine",
  send: "send",
  pay: "pay",
  void: "void",
  requestBill: "requestBill",
  transfer: "transfer",
  merge: "merge",
} as const;

export type OrderAction = (typeof ORDER_ACTIONS)[keyof typeof ORDER_ACTIONS];

const TRANSITIONS: Record<OrderStatus, ReadonlySet<OrderAction>> = {
  OPEN: new Set([
    "addLine",
    "send",
    "void",
    "requestBill",
    "transfer",
    "merge",
  ]),
  SENT: new Set([
    "addLine",
    "send",
    "pay",
    "void",
    "requestBill",
    "transfer",
    "merge",
  ]),
  PAID: new Set(),
  VOID: new Set(),
};

export function canTransition(
  status: OrderStatus,
  action: OrderAction,
): boolean {
  return TRANSITIONS[status].has(action);
}
