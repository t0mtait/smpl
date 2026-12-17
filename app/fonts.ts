import localFont from "next/font/local";

/**
 * Self-hosted type: no request ever leaves the server for Google Fonts.
 * Inter carries the UI; Fraunces (variable, with an optical-size axis) is the
 * display voice for headings and numerals.
 */
export const sans = localFont({
  src: "../fonts/Inter-Variable.woff2",
  variable: "--font-sans",
  display: "swap",
  weight: "100 900",
});

export const display = localFont({
  src: "../fonts/Fraunces-latin.woff2",
  variable: "--font-display",
  display: "swap",
  weight: "100 900",
});
