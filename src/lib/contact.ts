export type ContactKind = "tel" | "mail" | "wa";

// Numeric HTML entities: invisible for people, browsers and screen readers, but a simple
// address harvester that scans the raw HTML for "name@host" finds nothing.
export function obfuscate(value: string): string {
  return [...value].map((char) => `&#${char.codePointAt(0)};`).join("");
}

interface ContactData {
  phoneHref: string;
  whatsapp: string;
  email: string;
  street: string;
  zip: string;
  city: string;
}

export function contactTarget(contact: ContactData, kind: ContactKind, waText?: string): string {
  if (kind === "tel") return contact.phoneHref;
  if (kind === "mail") return `mailto:${contact.email}`;
  return waText ? `${contact.whatsapp}?text=${encodeURIComponent(waText)}` : contact.whatsapp;
}

export function mapsUrl(contact: ContactData): string {
  const address = `${contact.street}, ${contact.zip} ${contact.city}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}
