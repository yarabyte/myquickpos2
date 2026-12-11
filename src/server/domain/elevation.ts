export const ELEVATION_TTL_MS = 60 * 1000;

export type ElevationClaims = {
  action: string;
  entityId: string;
  amount: number | null;
  expiresAt: Date;
  usedAt: Date | null;
};

export type ElevationExpectation = {
  action: string;
  entityId: string;
  amount?: number | null;
  now?: Date;
};

export function createElevationClaims(input: {
  action: string;
  entityId: string;
  amount?: number | null;
  now?: Date;
}): ElevationClaims {
  const now = input.now ?? new Date();
  return {
    action: input.action,
    entityId: input.entityId,
    amount: input.amount ?? null,
    expiresAt: new Date(now.getTime() + ELEVATION_TTL_MS),
    usedAt: null,
  };
}

export function assertElevationValid(
  claims: ElevationClaims,
  expected: ElevationExpectation,
): void {
  const now = expected.now ?? new Date();

  if (claims.usedAt) {
    throw new Error("Jeton d'élévation déjà utilisé");
  }
  if (claims.expiresAt.getTime() <= now.getTime()) {
    throw new Error("Jeton d'élévation expiré");
  }
  if (claims.action !== expected.action) {
    throw new Error("Jeton d'élévation : action incorrecte");
  }
  if (claims.entityId !== expected.entityId) {
    throw new Error("Jeton d'élévation : entité incorrecte");
  }

  const expectedAmount = expected.amount ?? null;
  if (claims.amount !== expectedAmount) {
    throw new Error("Jeton d'élévation : montant incorrect");
  }
}
