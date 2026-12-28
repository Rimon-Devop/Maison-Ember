import localFont from "next/font/local";

export const display = localFont({
  src: "../assets/fonts/cormorant-garamond-latin.woff2",
  weight: "300 700",
  variable: "--font-cormorant",
  display: "swap",
  adjustFontFallback: "Times New Roman",
});

/** For everything that is read. Its figures are all equally wide, so columns of prices line up. */
export const sans = localFont({
  src: "../assets/fonts/hanken-grotesk-latin.woff2",
  weight: "400 700",
  variable: "--font-hanken",
  display: "swap",
  adjustFontFallback: "Arial",
});
