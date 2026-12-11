import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

const server = setupServer(
  http.get("https://wasender.example/v1/status", () =>
    HttpResponse.json({ ok: true }),
  ),
);

describe("exemple MSW", () => {
  beforeAll(() => {
    server.listen();
  });
  afterEach(() => {
    server.resetHandlers();
  });
  afterAll(() => {
    server.close();
  });

  it("mocke WasenderAPI", async () => {
    const response = await fetch("https://wasender.example/v1/status");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true });
  });
});
