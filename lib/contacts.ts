export interface PickedContact {
  fullName: string;
  phone: string;
  email: string;
}

interface NavigatorWithContacts extends Navigator {
  contacts?: {
    select: (
      properties: ("name" | "tel" | "email")[],
      options?: { multiple?: boolean },
    ) => Promise<Array<{ name?: string[]; tel?: string[]; email?: string[] }>>;
  };
}

export function isContactPickerSupported(): boolean {
  if (typeof window === "undefined") return false;
  const nav = navigator as NavigatorWithContacts;
  return Boolean(nav.contacts && typeof nav.contacts.select === "function");
}

export async function pickPhoneContacts(): Promise<PickedContact[]> {
  const nav = navigator as NavigatorWithContacts;
  if (!nav.contacts || typeof nav.contacts.select !== "function") {
    throw new Error("Contact Picker API is not supported in this browser.");
  }

  const results = await nav.contacts.select(["name", "tel", "email"], {
    multiple: true,
  });

  return results
    .map((c) => ({
      fullName: (c.name?.[0] ?? "").trim(),
      phone: (c.tel?.[0] ?? "").trim(),
      email: (c.email?.[0] ?? "").trim(),
    }))
    .filter((c) => c.fullName.length > 0 || c.phone.length > 0 || c.email.length > 0);
}

/**
 * Lightweight browser-side parser for standard .vcf (vCard 2.1 / 3.0 / 4.0) exports
 * from iPhone Apple Contacts, macOS Contacts, and Google Contacts.
 */
export function parseVCard(text: string): PickedContact[] {
  // Unfold folded lines (RFC 2425 / 6350)
  const unfolded = text.replace(/\r?\n[ \t]/g, "");
  const cards = unfolded.split(/BEGIN:VCARD/i).slice(1);
  const contacts: PickedContact[] = [];

  for (const card of cards) {
    const lines = card.split(/\r?\n/);
    let fullName = "";
    let phone = "";
    let email = "";

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || /^END:VCARD$/i.test(line)) continue;

      const colonIdx = line.indexOf(":");
      if (colonIdx === -1) continue;
      const key = line.slice(0, colonIdx).toUpperCase();
      const val = line.slice(colonIdx + 1).trim();

      if (key === "FN" || key.startsWith("FN;")) {
        fullName = val.replace(/\\,/g, ",").replace(/\\;/g, ";");
      } else if (!fullName && (key === "N" || key.startsWith("N;"))) {
        const parts = val.split(";").map((p) => p.trim()).filter(Boolean);
        // N format: Last;First;Middle;...
        fullName = parts.length >= 2 ? `${parts[1]} ${parts[0]}` : parts[0] ?? "";
      } else if (!phone && (key === "TEL" || key.startsWith("TEL;"))) {
        phone = val;
      } else if (!email && (key === "EMAIL" || key.startsWith("EMAIL;"))) {
        email = val;
      }
    }

    if (fullName || phone || email) {
      contacts.push({
        fullName: fullName || phone || email,
        phone,
        email,
      });
    }
  }

  return contacts;
}
