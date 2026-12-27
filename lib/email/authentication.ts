import { getHeader } from "@/lib/utils";

const DEFAULT_PROTECTED_DOMAINS = ["glts.com.pk"];

type InboundAuthenticationInput = {
  from: string;
  headers: Record<string, string> | null | undefined;
  protectedDomains?: readonly string[];
};

type DmarcResult =
  | "pass"
  | "fail"
  | "none"
  | "neutral"
  | "policy"
  | "temperror"
  | "permerror"
  | "missing"
  | "misaligned"
  | "unknown";

export type InboundAuthenticationVerdict =
  | { filter: false }
  | {
      filter: true;
      domain: string;
      dmarc: Exclude<DmarcResult, "pass">;
    };

function normalizeDomain(value: string): string {
  return value.trim().toLowerCase().replace(/\.$/, "");
}

function getSenderDomain(from: string): string | null {
  const match = from.match(/@([^@<>\s]+)>?\s*$/);
  return match ? normalizeDomain(match[1]) : null;
}

/** Servers that receive our mail for Resend; each opens the header it adds with its own name. */
const RECEIVING_SERVER = /^\s*(?:receive(?:-[a-z0-9]+)?\.forge\.rmta\.net|amazonses\.com)\s*;/i;

/**
 * The receiving server adds its result above everything the sender wrote, so only
 * the first header counts; any below it may be forged. Resend gives repeated
 * headers as a JSON list.
 */
function firstHeaderValue(value: string): string {
  if (!value.trimStart().startsWith("[")) return value;
  try {
    const values: unknown = JSON.parse(value);
    return Array.isArray(values) && typeof values[0] === "string" ? values[0] : "";
  } catch {
    return "";
  }
}

function getAuthoritativeDmarcResult(
  headers: Record<string, string> | null | undefined,
  senderDomain: string,
): DmarcResult {
  const authenticationResults = firstHeaderValue(getHeader(headers, "authentication-results") ?? "");
  if (!RECEIVING_SERVER.test(authenticationResults)) return "missing";

  // Last match: DMARC follows the SPF part, which repeats text chosen by the sender.
  const dmarcSegment = authenticationResults
    .split(";")
    .findLast((segment) => /^\s*dmarc=/i.test(segment));

  if (!dmarcSegment) return "missing";

  const rawResult = dmarcSegment
    .match(/^\s*dmarc=([^\s;]+)/i)?.[1]
    ?.toLowerCase();
  const result: DmarcResult =
    rawResult === "pass" ||
    rawResult === "fail" ||
    rawResult === "none" ||
    rawResult === "neutral" ||
    rawResult === "policy" ||
    rawResult === "temperror" ||
    rawResult === "permerror"
      ? rawResult
      : rawResult
        ? "unknown"
        : "missing";
  const authenticatedDomain = dmarcSegment
    .match(/\bheader\.from=([^\s;]+)/i)?.[1]
    ?.toLowerCase();

  if (result !== "pass") return result;
  return normalizeDomain(authenticatedDomain ?? "") === senderDomain
    ? "pass"
    : "misaligned";
}

export function getProtectedEmailDomains(): string[] {
  const configured = process.env.INBOX_PROTECTED_DOMAINS;
  if (!configured) return DEFAULT_PROTECTED_DOMAINS;

  return configured
    .split(",")
    .map(normalizeDomain)
    .filter(Boolean);
}

export function getInboundAuthenticationVerdict({
  from,
  headers,
  protectedDomains = getProtectedEmailDomains(),
}: InboundAuthenticationInput): InboundAuthenticationVerdict {
  const senderDomain = getSenderDomain(from);
  if (!senderDomain) return { filter: false };

  const protectedSet = new Set(protectedDomains.map(normalizeDomain));
  if (!protectedSet.has(senderDomain)) return { filter: false };

  const dmarc = getAuthoritativeDmarcResult(headers, senderDomain);
  return dmarc === "pass"
    ? { filter: false }
    : { filter: true, domain: senderDomain, dmarc };
}
