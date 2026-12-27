"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { ChangePasswordForm } from "@/components/inbox/change-password-form";
import { ForwardingSettings } from "@/components/inbox/forwarding-settings";
import { SignatureTemplatePicker } from "@/components/inbox/signature-template-picker";
import type { Settings } from "@/lib/types";

type SignatureTab = "create" | "templates";
const SIGNATURE_TABS: { id: SignatureTab; label: string }[] = [
  { id: "create", label: "Create signature" },
  { id: "templates", label: "Templates" },
];

export default function SettingsPage() {
  const [settings, setSettings] = useState<Settings>({
    id: "default",
    fromName: "",
    fromEmail: "",
    signatureHtml: "",
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [signatureTab, setSignatureTab] = useState<SignatureTab>("create");

  useEffect(() => {
    async function load() {
      const response = await fetch("/api/settings");
      const data = (await response.json()) as { settings: Settings };
      setSettings(data.settings);
      setLoading(false);
    }
    void load();
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setMessage("");

    const response = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fromName: settings.fromName, signatureHtml: settings.signatureHtml }),
    });

    if (!response.ok) {
      setMessage("Failed to save settings");
      setSaving(false);
      return;
    }

    const data = (await response.json()) as { settings: Settings };
    setSettings(data.settings);
    setMessage("Settings saved");
    setSaving(false);
  }

  if (loading) {
    return <p className="p-6 text-sm text-zinc-500">Loading settings...</p>;
  }

  return (
    <main className="mx-auto h-full w-full max-w-3xl overflow-y-auto overscroll-contain p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-6">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold">Settings</h1>
          <p className="mt-1 text-sm text-zinc-500">
            Configure your display name and email signature.
          </p>
        </div>
        <Link
          href="/"
          className="motion-press inline-flex min-h-10 shrink-0 items-center self-start rounded-md px-3 py-2 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-900"
        >
          Back to inbox
        </Link>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium">From name</label>
            <input
              value={settings.fromName}
              onChange={(event) =>
                setSettings((current) => ({
                  ...current,
                  fromName: event.target.value,
                }))
              }
              placeholder="Your Name"
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm max-sm:text-base focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none dark:border-zinc-700 dark:bg-zinc-900"
            />
          </div>
          <div>
            <label htmlFor="from-email" className="mb-1 block text-sm font-medium">From email</label>
            <input
              id="from-email"
              type="email"
              value={settings.fromEmail}
              readOnly
              aria-describedby="from-email-hint"
              className="w-full cursor-not-allowed rounded-lg border border-zinc-200 bg-zinc-100 px-3 py-2 text-sm text-zinc-600 max-sm:text-base dark:border-zinc-800 dark:bg-zinc-800 dark:text-zinc-400"
            />
            <p id="from-email-hint" className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              Set by your administrator.
            </p>
          </div>
        </div>

        <section aria-label="Signature">
          <div role="tablist" aria-label="Signature" className="mb-3 flex gap-1 border-b border-zinc-200 dark:border-zinc-800">
            {SIGNATURE_TABS.map((tab) => (
              <button
                key={tab.id}
                id={`signature-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={signatureTab === tab.id}
                aria-controls={`signature-panel-${tab.id}`}
                onClick={() => setSignatureTab(tab.id)}
                className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium transition ${
                  signatureTab === tab.id
                    ? "border-blue-600 text-zinc-900 dark:text-zinc-100"
                    : "border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Both panels stay mounted (just hidden) so details typed into Templates survive tab switches. */}
          <div
            id="signature-panel-templates"
            role="tabpanel"
            aria-labelledby="signature-tab-templates"
            hidden={signatureTab !== "templates"}
          >
            <SignatureTemplatePicker
              name={settings.fromName}
              email={settings.fromEmail}
              hasSignature={Boolean(settings.signatureHtml.trim())}
              onMinimize={() => setSignatureTab("create")}
              onApply={(html) => {
                setSettings((current) => ({ ...current, signatureHtml: html }));
                // Show the result in the editor straight away.
                setSignatureTab("create");
                setMessage("Template applied. Click Save settings to keep it.");
              }}
            />
          </div>
          <div
            id="signature-panel-create"
            role="tabpanel"
            aria-labelledby="signature-tab-create"
            hidden={signatureTab !== "create"}
            className="space-y-4"
          >
            <div>
              <label htmlFor="signature-html" className="mb-1 block text-sm font-medium">Signature HTML</label>
              <textarea
                id="signature-html"
                value={settings.signatureHtml}
                onChange={(event) =>
                  setSettings((current) => ({
                    ...current,
                    signatureHtml: event.target.value,
                  }))
                }
                rows={8}
                placeholder="<p>Best regards,<br/>Your Name</p>"
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm max-sm:text-base focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none dark:border-zinc-700 dark:bg-zinc-900"
              />
              <p className="mt-1 text-xs text-zinc-500">
                Write your own, or start from a design in{" "}
                <button
                  type="button"
                  onClick={() => setSignatureTab("templates")}
                  className="font-medium text-blue-800 underline underline-offset-2 dark:text-blue-400"
                >
                  Templates
                </button>
                .
              </p>
            </div>

            {settings.signatureHtml ? (
              <div className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
                <p className="mb-3 text-sm font-medium">Signature preview</p>
                {/* White, like most recipients' inboxes; templates use dark text on purpose. */}
                <div
                  className="prose prose-sm max-w-none overflow-x-auto rounded-lg bg-white p-4 text-zinc-900"
                  dangerouslySetInnerHTML={{ __html: settings.signatureHtml }}
                />
              </div>
            ) : null}
          </div>
        </section>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={saving}
            className="motion-press inline-flex min-h-10 items-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-zinc-950 transition hover:bg-blue-700 active:scale-[0.97] disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save settings"}
          </button>
          {message ? <span className="motion-fade-in text-sm text-zinc-500">{message}</span> : null}
        </div>
      </form>

      <ForwardingSettings
        initialForwardTo={settings.forwardTo ?? null}
        initialPending={settings.forwardPending ?? null}
      />

      <ChangePasswordForm email={settings.fromEmail} />
    </main>
  );
}
