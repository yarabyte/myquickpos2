export function buildContentSecurityPolicy(
  nonce: string,
  options?: { isDev?: boolean },
): string {
  // React / Turbopack need eval() in development for stack reconstruction.
  // Never allow unsafe-eval in production.
  const isDev = options?.isDev ?? process.env.NODE_ENV === "development";
  const scriptSrc = [
    "'self'",
    `'nonce-${nonce}'`,
    "'strict-dynamic'",
    ...(isDev ? ["'unsafe-eval'"] : []),
  ].join(" ");

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    // blob: for in-app PDF preview (devis / facture) in an iframe.
    "frame-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];

  // upgrade-insecure-requests breaks local HTTP (ERR_SSL_PROTOCOL_ERROR).
  if (!isDev) {
    directives.push("upgrade-insecure-requests");
  }

  return directives.join("; ");
}

export function getStaticSecurityHeaders(options?: {
  isDev?: boolean;
}): Array<{ key: string; value: string }> {
  const isDev = options?.isDev ?? process.env.NODE_ENV === "development";

  const headers: Array<{ key: string; value: string }> = [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(self), microphone=(), geolocation=()",
    },
    { key: "X-Frame-Options", value: "DENY" },
  ];

  // HSTS only in production — otherwise browsers force HTTPS on localhost.
  if (!isDev) {
    headers.unshift({
      key: "Strict-Transport-Security",
      value: "max-age=63072000; includeSubDomains; preload",
    });
  }

  return headers;
}

/** @deprecated Prefer getStaticSecurityHeaders() — kept for next.config import. */
export const staticSecurityHeaders = getStaticSecurityHeaders({
  isDev: process.env.NODE_ENV === "development",
});
