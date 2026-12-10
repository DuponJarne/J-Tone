"use client";

import { useEffect, useRef } from "react";
import { animate, stagger } from "animejs";

interface KineticHeadingProps {
  text: string;
  className?: string;
}

export function KineticHeading({ text, className = "" }: KineticHeadingProps) {
  const ref = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const chars = el.querySelectorAll(".jt-heading-char");
    if (!chars.length) return;

    const anim = animate(chars, {
      translateY: ["105%", "0%"],
      opacity: [0, 1],
      delay: stagger(20),
      duration: 420,
      ease: "outExpo",
    });

    return () => {
      anim.pause();
    };
  }, [text]);

  return (
    <h1
      ref={ref}
      aria-label={text}
      className={`flex flex-wrap overflow-hidden ${className}`}
    >
      {text.split("").map((char, idx) => (
        <span
          key={`${text}-${idx}`}
          aria-hidden="true"
          className="jt-heading-char inline-block will-change-transform"
        >
          {char === " " ? "\u00A0" : char}
        </span>
      ))}
    </h1>
  );
}
