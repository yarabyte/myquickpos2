/**
 * k6 smoke — 3 postes, ~30 commandes/min cible.
 * Run: k6 run -e BASE_URL=https://preprod.example load/k6-smoke.js
 *
 * Stub CI-friendly : seuils p95 < 300 ms sur /api/health.
 */
import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  vus: 3,
  duration: "1m",
  thresholds: {
    http_req_duration: ["p(95)<300"],
    http_req_failed: ["rate<0.01"],
  },
};

const BASE = __ENV.BASE_URL || "http://127.0.0.1:3000";

export default function () {
  const res = http.get(`${BASE}/api/health`);
  check(res, {
    "health 200": (r) => r.status === 200,
  });
  sleep(2);
}
