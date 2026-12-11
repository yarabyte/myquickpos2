import "@testing-library/jest-dom/vitest";
import { validEnvFixture } from "../helpers/env";

for (const [key, value] of Object.entries(validEnvFixture())) {
  if (!process.env[key]) {
    process.env[key] = value;
  }
}
