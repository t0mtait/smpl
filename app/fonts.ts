import localFont from "next/font/local";

/**
 * Self-hosted type: no request ever leaves the server for Google Fonts.
 * Lora carries everything on larger screens. Headings and UI share it, so
 * --font-display is an alias of --font-sans (see app/globals.css).
 */
export const lora = localFont({
  src: "../fonts/Lora-Variable.woff2",
  variable: "--font-sans",
  display: "swap",
  weight: "400 700",
});

/**
 * The iPhone app's fonts, used on phones only (see the end of app/globals.css).
 * Not preloaded, so a larger screen never downloads them.
 */
export const inter = localFont({
  src: "../fonts/Inter-Variable.woff2",
  variable: "--font-inter",
  display: "swap",
  weight: "100 900",
  preload: false,
});

export const fraunces = localFont({
  src: "../fonts/Fraunces-Variable.woff2",
  variable: "--font-fraunces",
  display: "swap",
  weight: "100 900",
  preload: false,
});
