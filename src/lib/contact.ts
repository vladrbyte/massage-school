// Contact values never appear in the HTML as plain tel:/mailto: links: they are
// reversed + base64 encoded at build time and decoded in the browser on click,
// so address-harvesting bots reading raw HTML find nothing.
export type ContactKind = "tel" | "mail" | "wa";

export function encodeContact(value: string): string {
  return btoa([...value].reverse().join(""));
}

export function decodeContact(encoded: string): string {
  return [...atob(encoded)].reverse().join("");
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
