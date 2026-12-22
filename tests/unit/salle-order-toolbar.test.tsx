/** @vitest-environment happy-dom */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SalleOrderToolbar } from "@/components/app/salle-order-toolbar";
import { fr } from "@/i18n/fr";

function renderToolbar(
  overrides: Partial<Parameters<typeof SalleOrderToolbar>[0]> = {},
) {
  const props = {
    tableNumber: 12,
    zoneName: "Terrasse",
    partySuffix: "",
    statusLabel: fr.salle.orderInProgress,
    search: "",
    covers: 2,
    pending: false,
    showSwitchParty: false,
    onBack: vi.fn(),
    onSearch: vi.fn(),
    onNewParty: vi.fn(),
    onSwitchParty: vi.fn(),
    onCoversChange: vi.fn(),
    ...overrides,
  };
  render(<SalleOrderToolbar {...props} />);
  return props;
}

describe("SalleOrderToolbar", () => {
  it("aligne retour, table, groupe et recherche", () => {
    renderToolbar();

    const toolbar = screen.getByRole("banner");
    expect(toolbar.className).toContain("min-[700px]:flex-nowrap");
    expect(
      screen.getByRole("button", { name: fr.common.back }),
    ).toBeInTheDocument();
    expect(screen.getByText("Table 12")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: fr.salle.newParty }),
    ).toHaveTextContent(fr.salle.partyShort);
    expect(
      screen.getByRole("textbox", { name: fr.common.search }),
    ).toBeInTheDocument();
  });

  it("filtre les articles depuis la recherche", async () => {
    const user = userEvent.setup();
    const props = renderToolbar();

    await user.type(
      screen.getByRole("textbox", { name: fr.common.search }),
      "jus",
    );

    expect(props.onSearch).toHaveBeenCalled();
  });

  it("garde le numéro de table visible avec plusieurs groupes", () => {
    renderToolbar({
      partySuffix: " · Groupe 2",
      showSwitchParty: true,
    });

    expect(screen.getByText("Table 12 · Groupe 2")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: fr.salle.switchParty }),
    ).toBeInTheDocument();
  });

  it("ouvre un nouveau groupe depuis la même ligne", async () => {
    const user = userEvent.setup();
    const props = renderToolbar();

    await user.click(screen.getByRole("button", { name: fr.salle.newParty }));

    expect(props.onNewParty).toHaveBeenCalledTimes(1);
  });
});
