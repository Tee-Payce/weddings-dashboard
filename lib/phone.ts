import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";

export const DEFAULT_COUNTRY: CountryCode = "ZW";

export const COUNTRY_OPTIONS: { code: CountryCode; label: string; dial: string }[] = [
  { code: "ZW", label: "Zimbabwe", dial: "+263" },
  { code: "GB", label: "United Kingdom", dial: "+44" },
  { code: "ZA", label: "South Africa", dial: "+27" },
  { code: "US", label: "United States", dial: "+1" },
  { code: "CA", label: "Canada", dial: "+1" },
  { code: "AU", label: "Australia", dial: "+61" },
  { code: "BW", label: "Botswana", dial: "+267" },
  { code: "ZM", label: "Zambia", dial: "+260" },
];

export function normalizePhone(
  raw: string | null | undefined,
  defaultCountry: CountryCode = DEFAULT_COUNTRY,
): string | null {
  if (!raw) return null;
  const cleaned = raw.trim();
  if (!cleaned) return null;

  try {
    const parsed = parsePhoneNumberFromString(cleaned, defaultCountry);
    if (parsed && parsed.isValid()) {
      return parsed.format("E.164");
    }
    // Try stripping non-digit chars and prefixing +
    const digitsOnly = cleaned.replace(/[^\d+]/g, "");
    if (/^\+\d{8,15}$/.test(digitsOnly)) {
      const retry = parsePhoneNumberFromString(digitsOnly);
      if (retry && retry.isValid()) return retry.format("E.164");
    }
  } catch {
    return null;
  }
  return null;
}

export function normalizeEmail(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) return null;
  return cleaned;
}

export function phoneToWaDigits(phoneE164: string): string {
  return phoneE164.replace(/\D/g, "");
}
