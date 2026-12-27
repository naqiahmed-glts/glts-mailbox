// Ready-made email signatures. Email clients ignore stylesheets and strip embedded
// (data:) images, so these use tables, inline styles and a hosted icon URL.

export type SignatureFields = {
  name: string;
  title: string;
  email: string;
  phone: string;
  website: string;
  /** Absolute URL of the hosted GeekBridge icon (public/brand/geekbridge-icon.png). */
  iconUrl: string;
};

export type SignatureTemplate = {
  id: string;
  name: string;
  render: (fields: SignatureFields) => string;
};

const FONT = "Arial,Helvetica,sans-serif";
const NAVY = "#0B1A2B";
const MUTED = "#64738A";
// Darker blue so links stay readable on white (brand blue is too light for text).
const LINK = "#275D8C";
const ACCENT = "#458FCB";

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function websiteHref(website: string): string {
  const trimmed = website.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function websiteLabel(website: string): string {
  return website.trim().replace(/^https?:\/\//i, "").replace(/\/$/, "");
}

/** Escaped values plus ready-made contact links; empty fields stay empty. */
function prepare(fields: SignatureFields) {
  const name = escapeHtml(fields.name.trim() || "Your Name");
  const title = escapeHtml(fields.title.trim());
  const email = fields.email.trim();
  const phone = fields.phone.trim();
  const website = fields.website.trim();
  const link = (href: string, label: string) =>
    `<a href="${escapeHtml(href)}" style="color:${LINK};text-decoration:none;">${escapeHtml(label)}</a>`;

  return {
    name,
    title,
    icon: (size: number) =>
      `<img src="${escapeHtml(fields.iconUrl)}" width="${size}" height="${size}" alt="GeekBridge" style="display:block;border:0;width:${size}px;height:${size}px;border-radius:${Math.round(size / 5)}px;">`,
    emailLink: email ? link(`mailto:${email}`, email) : "",
    phoneLink: phone ? link(`tel:${phone.replace(/[^\d+]/g, "")}`, phone) : "",
    websiteLink: website ? link(websiteHref(website), websiteLabel(website)) : "",
  };
}

const joinDots = (parts: string[]) => parts.filter(Boolean).join(`<span style="color:${MUTED};"> &middot; </span>`);

export const SIGNATURE_TEMPLATES: SignatureTemplate[] = [
  {
    id: "classic",
    name: "Classic",
    render: (fields) => {
      const f = prepare(fields);
      return `<table cellpadding="0" cellspacing="0" border="0" style="font-family:${FONT};color:${NAVY};font-size:13px;line-height:1.5;">
  <tr>
    <td style="vertical-align:top;padding-right:14px;">${f.icon(44)}</td>
    <td style="vertical-align:top;border-left:2px solid ${ACCENT};padding-left:14px;">
      <div style="font-size:15px;font-weight:bold;color:${NAVY};">${f.name}</div>
      ${f.title ? `<div style="color:${MUTED};">${f.title}</div>` : ""}
      <div style="margin-top:4px;">${joinDots([f.emailLink, f.phoneLink])}</div>
      ${f.websiteLink ? `<div>${f.websiteLink}</div>` : ""}
    </td>
  </tr>
</table>`;
    },
  },
  {
    id: "minimal",
    name: "Minimal",
    render: (fields) => {
      const f = prepare(fields);
      return `<table cellpadding="0" cellspacing="0" border="0" style="font-family:${FONT};color:${NAVY};font-size:13px;line-height:1.5;">
  <tr><td style="font-weight:bold;font-size:14px;">${f.name}</td></tr>
  ${f.title ? `<tr><td style="color:${MUTED};">${f.title}</td></tr>` : ""}
  <tr>
    <td style="padding-top:6px;">
      <table cellpadding="0" cellspacing="0" border="0"><tr>
        <td style="vertical-align:middle;padding-right:6px;">${f.icon(18)}</td>
        <td style="vertical-align:middle;font-family:${FONT};font-size:13px;color:${NAVY};">${joinDots([`<strong>GeekBridge</strong>`, f.websiteLink, f.phoneLink])}</td>
      </tr></table>
    </td>
  </tr>
</table>`;
    },
  },
  {
    id: "accent",
    name: "Accent",
    render: (fields) => {
      const f = prepare(fields);
      return `<table cellpadding="0" cellspacing="0" border="0" style="font-family:${FONT};color:${NAVY};font-size:13px;line-height:1.5;">
  <tr>
    <td style="width:4px;background:${ACCENT};border-radius:2px;"></td>
    <td style="padding:4px 0 4px 14px;">
      <table cellpadding="0" cellspacing="0" border="0"><tr>
        <td style="vertical-align:middle;padding-right:10px;">${f.icon(32)}</td>
        <td style="vertical-align:middle;font-family:${FONT};">
          <div style="font-size:15px;font-weight:bold;color:${NAVY};">${f.name}</div>
          ${f.title ? `<div style="font-size:13px;color:${MUTED};">${f.title}</div>` : ""}
        </td>
      </tr></table>
      <div style="margin-top:6px;">${joinDots([f.emailLink, f.phoneLink, f.websiteLink])}</div>
    </td>
  </tr>
</table>`;
    },
  },
  {
    id: "compact",
    name: "Compact",
    render: (fields) => {
      const f = prepare(fields);
      return `<table cellpadding="0" cellspacing="0" border="0" style="font-family:${FONT};color:${NAVY};font-size:13px;line-height:1.5;">
  <tr>
    <td style="vertical-align:middle;padding-right:8px;">${f.icon(24)}</td>
    <td style="vertical-align:middle;font-family:${FONT};font-size:13px;color:${NAVY};">${joinDots([
      `<strong>${f.name}</strong>`,
      f.title ? `<span style="color:${MUTED};">${f.title}</span>` : "",
      f.emailLink,
    ])}</td>
  </tr>
</table>`;
    },
  },
  {
    id: "brand",
    name: "Brand",
    render: (fields) => {
      const f = prepare(fields);
      // Icon and name get their own nested table so the long contact row below
      // can't stretch the icon column.
      return `<table cellpadding="0" cellspacing="0" border="0" style="font-family:${FONT};color:${NAVY};font-size:13px;line-height:1.5;">
  <tr>
    <td>
      <table cellpadding="0" cellspacing="0" border="0"><tr>
        <td style="vertical-align:middle;padding-right:12px;">${f.icon(40)}</td>
        <td style="vertical-align:middle;font-family:${FONT};">
          <div style="font-size:15px;font-weight:bold;color:${NAVY};">${f.name}</div>
          ${f.title ? `<div style="font-size:13px;color:${MUTED};">${f.title}</div>` : ""}
        </td>
      </tr></table>
    </td>
  </tr>
  <tr><td style="padding-top:8px;border-bottom:1px solid #E5EAF0;"></td></tr>
  <tr><td style="padding-top:8px;">${joinDots([f.emailLink, f.phoneLink, f.websiteLink])}</td></tr>
  <tr><td style="padding-top:4px;font-size:11px;letter-spacing:2px;color:${MUTED};">BUILD &bull; AUTOMATE &bull; SCALE</td></tr>
</table>`;
    },
  },
];
