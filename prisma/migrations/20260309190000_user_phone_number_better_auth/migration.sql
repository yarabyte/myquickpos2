-- Better Auth phone-number plugin columns (kept in sync with User.phone).
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "phoneNumber" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "phoneNumberVerified" BOOLEAN NOT NULL DEFAULT false;

UPDATE "User"
SET
  "phoneNumber" = "phone",
  "phoneNumberVerified" = true
WHERE "phoneNumber" IS NULL AND "phone" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "User_phoneNumber_key" ON "User"("phoneNumber");
