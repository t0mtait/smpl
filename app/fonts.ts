import localFont from "next/font/local";

/**
 * Self-hosted type: no request ever leaves the server for Google Fonts.
 * Lora carries everything. Headings and UI share it, so --font-display is
 * an alias of --font-sans (see app/globals.css).
 */
export const lora = localFont({
  src: "../fonts/Lora-Variable.woff2",
  variable: "--font-sans",
  display: "swap",
  weight: "400 700",
});
