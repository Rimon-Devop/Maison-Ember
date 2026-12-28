import localFont from "next/font/local";

/** One family for the whole site. Its figures are all equally wide, so columns of prices line up. */
export const sans = localFont({
  src: "../assets/fonts/hanken-grotesk-latin.woff2",
  weight: "400 700",
  variable: "--font-hanken",
  display: "swap",
  adjustFontFallback: "Arial",
});
