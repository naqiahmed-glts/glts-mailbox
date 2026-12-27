"use client";

import { useState } from "react";
import { iconButtonClass, Tooltip } from "@/components/ui/tooltip";
import { SIGNATURE_TEMPLATES } from "@/lib/signature-templates";

const inputClass =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm max-sm:text-base focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none dark:border-zinc-700 dark:bg-zinc-900";

/**
 * Gallery of ready-made signatures with live previews. Name and email come from
 * the account; title, phone and website are optional extras for the template.
 */
export function SignatureTemplatePicker({
  name,
  email,
  hasSignature,
  onApply,
  onMinimize,
}: {
  name: string;
  email: string;
  hasSignature: boolean;
  onApply: (html: string) => void;
  /** Collapse the gallery (back to the Create signature tab). */
  onMinimize: () => void;
}) {
  const [title, setTitle] = useState("");
  const [phone, setPhone] = useState("");
  const [website, setWebsite] = useState("geekbridge.co");

  // Hosted on this site so email clients can load it (they block embedded images).
  const iconUrl = typeof window === "undefined" ? "" : `${window.location.origin}/brand/geekbridge-icon.png`;
  const fields = { name, title, email, phone, website, iconUrl };

  function apply(html: string) {
    if (hasSignature && !window.confirm("Replace your current signature with this template?")) return;
    onApply(html);
  }

  return (
    <div className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">Signature templates</p>
        <Tooltip label="Minimize" align="end">
          <button type="button" onClick={onMinimize} aria-label="Minimize templates" className={iconButtonClass}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="h-[18px] w-[18px]" aria-hidden="true">
              <path d="M5 12h14" />
            </svg>
          </button>
        </Tooltip>
      </div>
      <p className="mt-1 text-xs text-zinc-500">
        Pick a design to use as your signature; you can still edit it under Create signature. Your name and email are
        added automatically; the extra details are optional.
      </p>

      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor="sig-title" className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
            Job title
          </label>
          <input id="sig-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Project Manager" className={inputClass} />
        </div>
        <div>
          <label htmlFor="sig-phone" className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
            Phone
          </label>
          <input id="sig-phone" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="Optional" className={inputClass} />
        </div>
        <div>
          <label htmlFor="sig-website" className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
            Website
          </label>
          <input id="sig-website" value={website} onChange={(event) => setWebsite(event.target.value)} placeholder="Optional" className={inputClass} />
        </div>
      </div>

      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {SIGNATURE_TEMPLATES.map((template) => {
          const html = template.render(fields);
          return (
            <li key={template.id} className="flex flex-col overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800">
              {/* Always white: that's how most recipients will see it. Content is escaped by the template. */}
              <div className="min-h-28 flex-1 overflow-x-auto bg-white p-4" dangerouslySetInnerHTML={{ __html: html }} />
              <div className="flex items-center justify-between gap-2 border-t border-zinc-200 px-3 py-2 dark:border-zinc-800">
                <span className="text-sm font-medium">{template.name}</span>
                <button
                  type="button"
                  onClick={() => apply(html)}
                  aria-label={`Use the ${template.name} template`}
                  className="motion-press inline-flex min-h-9 items-center rounded-md bg-blue-600 px-3 text-sm font-medium text-zinc-950 transition hover:bg-blue-700"
                >
                  Use this
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
