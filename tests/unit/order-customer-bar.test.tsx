/** @vitest-environment happy-dom */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OrderCustomerBar } from "@/components/app/order-customer-bar";
import { fr } from "@/i18n/fr";

vi.mock("@/app/actions/vouchers", () => ({
  attachCustomerToOrderAction: vi.fn(),
  detachCustomerFromOrderAction: vi.fn(),
}));

vi.mock("@/app/actions/customers", () => ({
  searchCustomersAction: vi.fn(async () => []),
  resolveCustomerQrAction: vi.fn(),
  createExpressCustomerAction: vi.fn(),
}));

describe("OrderCustomerBar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("ouvre l’identification client avec le scan QR", async () => {
    const user = userEvent.setup();
    render(
      <OrderCustomerBar
        orderId="order-1"
        expectedVersion={1}
        customer={null}
        onAttached={vi.fn()}
        onDetached={vi.fn()}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: fr.caisse.customerAttach }),
    );

    expect(
      screen.getByRole("heading", { name: fr.caisse.customerAttachTitle }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: fr.customers.scanQr }),
    ).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText(fr.customers.search),
    ).toBeInTheDocument();
  });

  it("affiche le client déjà associé à la commande", () => {
    render(
      <OrderCustomerBar
        orderId="order-1"
        expectedVersion={2}
        customer={{
          id: "c1",
          customerNumber: "MQ-1",
          firstName: "Ada",
          lastName: "Ngo",
        }}
        onAttached={vi.fn()}
        onDetached={vi.fn()}
      />,
    );

    expect(screen.getByText("Ada Ngo")).toBeInTheDocument();
    expect(screen.getByText("MQ-1")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: fr.caisse.customerChange }),
    ).toBeInTheDocument();
  });
});
