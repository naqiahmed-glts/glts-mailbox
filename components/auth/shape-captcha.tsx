"use client";

import { useCallback, useEffect, useState } from "react";
import { icons } from "@/components/ui/icons";

export type CaptchaAnswer = { token: string; choice: number };

type Challenge = { token: string; target: string; options: string[] };

// Puzzles expire after 2 minutes on the server; fetch a fresh one a little before.
const REFRESH_AFTER_MS = 110_000;

/**
 * Compact "tap the matching shape" check. The answer is only known to the
 * server; this just reports which tile was tapped. Shapes are server-rendered
 * SVG built from numbers only, so rendering them as HTML is safe.
 */
export function ShapeCaptcha({
  purpose,
  refreshKey,
  disabled,
  onSelect,
}: {
  purpose: "admin" | "staff";
  /** Change to force a new puzzle (each one works only once). */
  refreshKey: number;
  disabled?: boolean;
  onSelect: (answer: CaptchaAnswer) => void;
}) {
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);

  const load = useCallback(async () => {
    setFailed(false);
    setSelected(null);
    setChallenge(null);
    try {
      const response = await fetch(`/api/captcha?for=${purpose}`, { cache: "no-store" });
      if (!response.ok) throw new Error();
      setChallenge((await response.json()) as Challenge);
    } catch {
      setFailed(true);
    }
  }, [purpose]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch a puzzle on open and when asked to refresh
    void load();
    const timer = setTimeout(() => setReloadCount((count) => count + 1), REFRESH_AFTER_MS);
    return () => clearTimeout(timer);
  }, [load, refreshKey, reloadCount]);

  if (failed) {
    return (
      <p className="py-4 text-center text-sm text-red-600">
        Couldn&apos;t load the check.{" "}
        <button type="button" onClick={() => void load()} className="font-medium underline underline-offset-2">
          Try again
        </button>
      </p>
    );
  }

  return (
    <div className="flex items-center gap-3">
      <div className="flex shrink-0 flex-col items-center gap-1">
        <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-white p-1.5 shadow-[0_0_0_2px_rgba(0,209,163,0.6),0_6px_18px_-6px_rgba(0,209,163,0.7)]">
          {challenge ? (
            <span className="motion-fade-in block h-full w-full" dangerouslySetInnerHTML={{ __html: challenge.target }} />
          ) : (
            <span className="h-7 w-7 animate-pulse rounded-full bg-zinc-200" />
          )}
        </div>
        <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">Match</span>
      </div>

      <div role="radiogroup" aria-label="Shapes" className="grid flex-1 grid-cols-3 gap-1.5">
        {(challenge?.options ?? Array.from({ length: 6 }, () => "")).map((svg, index) => {
          const isSelected = selected === index;
          return (
            <button
              key={`${challenge?.token ?? "loading"}-${index}`}
              type="button"
              role="radio"
              aria-checked={isSelected}
              aria-label={`Shape ${index + 1} of 6`}
              disabled={!challenge || disabled}
              onClick={() => {
                if (!challenge) return;
                setSelected(index);
                onSelect({ token: challenge.token, choice: index });
              }}
              className={`motion-press flex h-11 items-center justify-center rounded-lg bg-white p-1 transition duration-150 hover:-translate-y-0.5 hover:shadow-md disabled:pointer-events-none ${
                isSelected
                  ? "ring-2 ring-blue-500 ring-offset-1 ring-offset-white dark:ring-offset-zinc-900"
                  : "ring-1 ring-zinc-200 dark:ring-zinc-700"
              } ${disabled && !isSelected ? "opacity-50" : ""}`}
            >
              {svg ? (
                <span className="motion-chip-in block h-8 w-8" dangerouslySetInnerHTML={{ __html: svg }} />
              ) : (
                <span className="h-5 w-5 animate-pulse rounded-full bg-zinc-200" />
              )}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => setReloadCount((count) => count + 1)}
        disabled={disabled}
        aria-label="Show a different puzzle"
        title="Different puzzle"
        className="motion-press inline-flex h-8 w-8 shrink-0 items-center justify-center self-start rounded-full text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-800 disabled:opacity-40 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
      >
        {icons.refresh}
      </button>
    </div>
  );
}
