"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";
import type { ComponentProps } from "react";

type Props = ComponentProps<typeof NextThemesProvider>;

/**
 * next-themes 0.4.6 injects an inline <script> for FOUC prevention.
 * React 19 warns when that script is created during a client render
 * (it never executes). Keep a real script on SSR; on the client, mark
 * it as a data block so React stays quiet without losing pre-paint theme
 * from the server HTML.
 * @see https://github.com/pacocoursey/next-themes/issues/385
 */
export function ThemeProvider({ children, scriptProps, ...props }: Props) {
  return (
    <NextThemesProvider
      {...props}
      {...(typeof window === "undefined"
        ? scriptProps
          ? { scriptProps }
          : {}
        : {
            scriptProps: {
              ...scriptProps,
              type: "application/json",
            },
          })}
    >
      {children}
    </NextThemesProvider>
  );
}
