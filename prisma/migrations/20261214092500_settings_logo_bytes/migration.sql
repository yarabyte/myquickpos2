-- Conserve le logo restaurant après un redéploiement (disque éphémère).
ALTER TABLE "Settings" ADD COLUMN "logoBytes" BYTEA;
ALTER TABLE "Settings" ADD COLUMN "logoMonoBytes" BYTEA;
