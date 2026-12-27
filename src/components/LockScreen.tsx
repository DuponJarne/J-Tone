"use client";

import { FormEvent, useState } from "react";
import { Loader2, Lock } from "lucide-react";
import { BrandLogo, DiscO } from "@/components/BrandLogo";

interface LockScreenProps {
  onUnlocked: () => void;
}

export function LockScreen({ onUnlocked }: LockScreenProps) {
  const [code, setCode] = useState("");
  const [isChecking, setIsChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!code.trim()) {
      setError("Please enter your access code.");
      return;
    }

    setIsChecking(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.trim() }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Incorrect code.");
      }

      onUnlocked();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not unlock.");
    } finally {
      setIsChecking(false);
    }
  }

  return (
    <div className="jt-studio-chassis flex min-h-screen items-center justify-center px-4">
      <div className="jt-panel w-full max-w-sm rounded-2xl p-7">
        <div className="flex flex-col items-center text-center">
          <div className="jt-well flex h-16 w-16 items-center justify-center rounded-xl p-2">
            <BrandLogo className="h-12 w-12" frameless />
          </div>
          <h1 aria-label="J-Tone" className="font-display mt-5 text-2xl font-bold text-ink">
            J<span className="text-accent">-</span>T<DiscO />
            ne
          </h1>
          <p className="mt-1.5 text-xs text-ink-muted">
            Enter your studio access code to unlock
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="relative">
            <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-dim" />
            <input
              type="password"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Access code or PIN..."
              autoFocus
              className="jt-input w-full rounded-lg py-3 pr-4 pl-10 text-sm"
            />
          </div>

          {error && (
            <p className="text-center text-xs font-medium text-[#f87171]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={isChecking}
            className="jt-btn-primary jt-btn-press inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg px-5 py-3 text-sm font-semibold tracking-wide disabled:opacity-60"
          >
            {isChecking ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Checking...</span>
              </>
            ) : (
              "Unlock Studio"
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
