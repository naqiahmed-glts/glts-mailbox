// Split an email into the new message and the quoted earlier messages that
// mail clients append to replies, so the quote can be collapsed like Gmail's "•••".

// Containers that start a quoted reply in Gmail, Apple Mail, Outlook and Yahoo.
const QUOTE_SELECTORS = [
  ".gmail_quote_container",
  ".gmail_quote",
  "blockquote[type=cite]",
  "#divRplyFwdMsg",
  "#appendonsend",
  ".yahoo_quoted",
  "#mail-editor-reference-message-container",
].join(",");

export type SplitBody = { main: string; quoted: string | null };

/** Browser-only (uses DOMParser). Everything from the first quote marker to the end is "quoted". */
export function splitQuotedHtml(html: string): SplitBody {
  if (typeof DOMParser === "undefined") return { main: html, quoted: null };

  const doc = new DOMParser().parseFromString(html, "text/html");
  const marker = doc.body.querySelector(QUOTE_SELECTORS);
  if (!marker || !doc.body.lastChild) return { main: html, quoted: null };

  // Outlook draws an <hr> just above its quote header; hide it with the quote.
  const previous = marker.previousElementSibling;
  const start = previous?.tagName === "HR" ? previous : marker;

  const range = doc.createRange();
  range.setStartBefore(start);
  range.setEndAfter(doc.body.lastChild);
  const quotedFragment = range.extractContents();

  // Nothing new above the quote (e.g. a bare forward): show everything.
  if (!doc.body.textContent?.trim() && !doc.body.querySelector("img")) {
    return { main: html, quoted: null };
  }

  const holder = doc.createElement("div");
  holder.appendChild(quotedFragment);
  return { main: doc.body.innerHTML, quoted: holder.innerHTML };
}

/** Plain-text replies: quote starts at an "On … wrote:" line or the first ">" line. */
export function splitQuotedText(text: string): SplitBody {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex(
    (line, index) =>
      /^\s*On\b.*\bwrote:\s*$/.test(line) ||
      (/^\s*>/.test(line) && lines.slice(index).every((rest) => /^\s*(>|$)/.test(rest))),
  );
  if (start <= 0) return { main: text, quoted: null };

  const main = lines.slice(0, start).join("\n").trimEnd();
  if (!main.trim()) return { main: text, quoted: null };
  return { main, quoted: lines.slice(start).join("\n") };
}
