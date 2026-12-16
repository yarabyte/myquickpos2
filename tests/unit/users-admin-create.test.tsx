/** @vitest-environment happy-dom */
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UsersAdmin } from "@/app/(admin)/admin/users/users-admin";
import { fr } from "@/i18n/fr";
import { Role } from "@/lib/rbac";

const listUsersAction = vi.fn();
const createUserAction = vi.fn();

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock("@/components/app/confirm-dialog", () => ({
  useConfirm: () => vi.fn(),
}));

vi.mock("@/app/actions/users", () => ({
  listUsersAction: (...args: unknown[]) => listUsersAction(...args),
  createUserAction: (...args: unknown[]) => createUserAction(...args),
  deleteUserAction: vi.fn(),
  updateUserAction: vi.fn(),
  setUserPinAction: vi.fn(),
  unlockUserAction: vi.fn(),
}));

async function openCreateForm() {
  const user = userEvent.setup();
  render(<UsersAdmin actorId="admin-1" actorRole={Role.ADMIN} />);
  await user.click(
    await screen.findByRole("button", { name: fr.users.create }),
  );
  return user;
}

async function fillIdentity(
  user: ReturnType<typeof userEvent.setup>,
  phone: string,
) {
  await user.type(screen.getByLabelText(fr.users.firstName), "Awa");
  await user.type(screen.getByLabelText(fr.users.lastName), "Ngo");
  await user.type(screen.getByLabelText(fr.users.phone), phone);
}

function submitCreate(user: ReturnType<typeof userEvent.setup>) {
  const submit = document.querySelector("form button[type='submit']");
  if (!(submit instanceof HTMLButtonElement)) {
    throw new Error("submit missing");
  }
  return user.click(submit);
}

describe("création d’utilisateur", () => {
  beforeEach(() => {
    listUsersAction.mockReset();
    listUsersAction.mockResolvedValue([]);
    createUserAction.mockReset();
    vi.mocked(toast.error).mockClear();
    vi.mocked(toast.success).mockClear();
  });

  it("refuse un numéro invalide avant l’appel serveur", async () => {
    const user = await openCreateForm();
    await fillIdentity(user, "12345");
    await submitCreate(user);

    expect(toast.error).toHaveBeenCalledWith(fr.users.errorPhoneInvalid);
    expect(createUserAction).not.toHaveBeenCalled();
  });

  it("affiche que le numéro est déjà utilisé", async () => {
    createUserAction.mockResolvedValue({
      ok: false,
      reason: "PHONE_TAKEN",
    });
    const user = await openCreateForm();
    await fillIdentity(user, "695606061");
    await submitCreate(user);

    await waitFor(() => {
      expect(createUserAction).toHaveBeenCalled();
    });
    expect(createUserAction).toHaveBeenCalledWith({
      firstName: "Awa",
      lastName: "Ngo",
      phone: "+237695606061",
      role: Role.WAITER,
    });
    expect(toast.error).toHaveBeenCalledWith(fr.users.errorPhoneTaken);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("confirme la création quand le serveur accepte", async () => {
    createUserAction.mockResolvedValue({ ok: true });
    const user = await openCreateForm();
    await fillIdentity(user, "695606062");
    await user.type(screen.getByLabelText(fr.users.pinOptional), "12");
    await submitCreate(user);

    expect(toast.error).toHaveBeenCalledWith(fr.users.errorPin);
    expect(createUserAction).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(fr.users.pinOptional), "34");
    await submitCreate(user);

    await waitFor(() => {
      expect(createUserAction).toHaveBeenCalled();
    });
    expect(createUserAction).toHaveBeenCalledWith({
      firstName: "Awa",
      lastName: "Ngo",
      phone: "+237695606062",
      role: Role.WAITER,
      pin: "1234",
    });
    expect(toast.success).toHaveBeenCalledWith(fr.users.created);
  });
});
