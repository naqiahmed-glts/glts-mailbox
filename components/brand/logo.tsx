import Image from "next/image";

// Envelope mark (matches the browser-tab icon) plus wordmark. Pass a height
// (sizes the mark) and a text size (sizes the wordmark) through className.
export function Logo({ className, priority }: { className?: string; priority?: boolean }) {
  return (
    <span className={`flex items-center gap-2 ${className ?? ""}`}>
      <Image
        src="/brand/mail-icon.svg"
        alt=""
        width={64}
        height={64}
        priority={priority}
        unoptimized
        className="h-full w-auto"
      />
      <span className="whitespace-nowrap font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
        GeekBridge <span className="text-blue-800 dark:text-blue-400">Mail</span>
      </span>
    </span>
  );
}
