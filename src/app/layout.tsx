import type { Metadata, Viewport } from "next";
import "./globals.css";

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
  themeColor: "#0b0d10",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased selection:bg-red-500/30 selection:text-red-200">
        {children}
      </body>
    </html>
  );
}
