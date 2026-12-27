import type { Metadata, Viewport } from "next";
import { Archivo, Caveat_Brush, Inter } from "next/font/google";
import "./globals.css";

const archivo = Archivo({
  subsets: ["latin"],
  weight: ["600", "700", "800", "900"],
  variable: "--font-display",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-sans",
  display: "swap",
});

/** De stift: krabbels op de home, titels en kopjes op de toolpagina's. */
const caveatBrush = Caveat_Brush({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-hand",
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
  themeColor: "#000000",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`dark ${archivo.variable} ${inter.variable} ${caveatBrush.variable}`}
    >
      <body className="font-sans antialiased">
        {children}
      </body>
    </html>
  );
}
