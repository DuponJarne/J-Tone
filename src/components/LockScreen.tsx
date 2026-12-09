"use client";

import { FormEvent, useState } from "react";
import { Loader2, Lock } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";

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
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-2xl border border-slate-800 bg-[#12161e] p-6 shadow-2xl">
        <div className="flex flex-col items-center text-center">
          <BrandLogo className="h-16 w-16" />
          <h1 className="mt-4 text-xl font-extrabold tracking-wide text-white uppercase">
            J-Tone
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Enter your personal access code
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="relative">
            <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="password"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Access code or PIN..."
              autoFocus
              className="w-full rounded-xl border border-slate-700 bg-[#0b0e14] py-3 pr-4 pl-10 text-sm text-white placeholder-slate-500 focus:border-red-500 focus:outline-none"
            />
          </div>

          {error && (
            <p className="text-center text-xs font-medium text-rose-400">{error}</p>
          )}

          <button
            type="submit"
            disabled={isChecking}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-red-800 px-5 py-3 text-sm font-extrabold tracking-wide text-white uppercase transition hover:bg-red-700 disabled:opacity-60"
          >
            {isChecking ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Checking...
              </>
            ) : (
              "Unlock"
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
