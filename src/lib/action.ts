import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { audit } from "@/lib/audit";
import type { AuthUser, Permission } from "@/lib/rbac";
import { requirePermission } from "@/lib/rbac";

export type ActionContext = {
  user: AuthUser;
  ip: string | null;
  deviceId: string | null;
};

export type ActionMeta = {
  permission: Permission;
  auditAction?: string;
  registered: true;
};

export type RegisteredAction = {
  meta: ActionMeta;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  handler: (...args: any[]) => Promise<unknown>;
};

/** Registry of all server actions — used by deny-by-default test. */
export const actionRegistry: RegisteredAction[] = [];

type ActionOptions<TSchema extends z.ZodType, TResult> = {
  name: string;
  schema: TSchema;
  permission: Permission;
  auditAction?: string;
  handler: (input: z.infer<TSchema>, ctx: ActionContext) => Promise<TResult>;
  getContext: () => Promise<ActionContext | null>;
  /**
   * Production flight responses omit Error.message. Return a value here
   * so the client can show a stable reason instead of a generic failure.
   * Undefined rethrows. Audit runs only after a successful handler.
   */
  recover?: (error: unknown) => TResult | undefined;
};

export function createAction<TSchema extends z.ZodType, TResult>(
  options: ActionOptions<TSchema, TResult>,
): ((raw: unknown) => Promise<TResult>) & { meta: ActionMeta } {
  const meta: ActionMeta = {
    permission: options.permission,
    registered: true,
    ...(options.auditAction ? { auditAction: options.auditAction } : {}),
  };

  async function action(raw: unknown): Promise<TResult> {
    try {
      const parsed = options.schema.safeParse(raw);
      if (!parsed.success) {
        throw new Error("BAD_REQUEST");
      }

      const ctx = await options.getContext();
      if (!ctx) {
        throw new Error("UNAUTHORIZED");
      }

      requirePermission(ctx.user, options.permission);

      const result = await options.handler(parsed.data, ctx);

      if (options.auditAction) {
        await audit({
          actorId: ctx.user.id,
          deviceId: ctx.deviceId,
          ip: ctx.ip,
          action: options.auditAction,
        });
      }

      return result;
    } catch (err) {
      unstable_rethrow(err);
      const recovered = options.recover?.(err);
      if (recovered !== undefined) {
        return recovered;
      }
      throw err;
    }
  }

  actionRegistry.push({ meta, handler: action });
  return Object.assign(action, { meta });
}
