import type { Metadata, Viewport } from "next";
import {
  Archivo,
  Barlow_Condensed,
  Inter,
  JetBrains_Mono,
} from "next/font/google";
import "./globals.css";

const archivo = Archivo({
  subsets: ["latin"],
  weight: ["600", "700", "800", "900"],
  variable: "--font-display",
  display: "swap",
});

const barlowCondensed = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["700", "800", "900"],
  variable: "--font-condensed",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "J-Tone | Mustang LT25 Studio",
  description:
    "J-Tone — Personal guitar studio for Fender Mustang LT25 & Squier Stratocaster: Song To Amp, Tuner, Chord Recognizer, Fretboard, and Jam & Backing.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "J-Tone",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0b0a09",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`dark ${archivo.variable} ${barlowCondensed.variable} ${inter.variable} ${jetbrainsMono.variable}`}
    >
      <body className="font-sans antialiased selection:bg-[#d92d20]/35 selection:text-[#f5f1ea]">
        {children}
      </body>
    </html>
  );
}
