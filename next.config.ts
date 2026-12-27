import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async rewrites() {
    return [
      { source: "/tone-match", destination: "/" },
      { source: "/song-to-amp", destination: "/" },
      { source: "/tuner", destination: "/" },
      { source: "/chords", destination: "/" },
      { source: "/fretboard", destination: "/" },
      { source: "/backing", destination: "/" },
      { source: "/jam", destination: "/" },
      { source: "/looper", destination: "/" },
      { source: "/circle-of-fifths", destination: "/" },
      { source: "/ear-training", destination: "/" },
    ];
  },
};

export default nextConfig;
