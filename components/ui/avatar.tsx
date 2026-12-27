import { parseSender, senderLabel } from "@/lib/utils";

// Mid-tone colours that keep white initials readable in light and dark mode.
const AVATAR_COLORS = ["#008f73", "#2f6fde", "#7c5cd6", "#b5651d", "#c43d62", "#0b7fa3", "#3d8b46", "#4a5768"];

function initials(label: string) {
  const words = label.replace(/[^\p{L}\p{N}\s]/gu, " ").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const letters = words.length === 1 ? words[0].slice(0, 1) : words[0][0] + words[words.length - 1][0];
  return letters.toUpperCase();
}

/** Initials in a colour picked from the address, so each person keeps the same colour. */
export function Avatar({ from, size }: { from: string; size: "sm" | "md" }) {
  const { address } = parseSender(from);
  let hash = 0;
  for (const char of address.toLowerCase()) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  const color = AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];

  return (
    <span
      aria-hidden="true"
      style={{ backgroundColor: color }}
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold text-white ${
        size === "md" ? "h-10 w-10 text-sm" : "h-8 w-8 text-xs"
      }`}
    >
      {initials(senderLabel(from))}
    </span>
  );
}
