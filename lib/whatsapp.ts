import { phoneToWaDigits } from "@/lib/phone";
import { formatDate } from "@/lib/utils";

export interface TemplateContext {
  guestName: string;
  coupleNames: string;
  weddingDate?: string | null;
  rsvpDeadline?: string | null;
  baseUrl: string;
  inviteCode: string;
}

export const DEFAULT_INVITATION_TEMPLATE =
  "Hi {guest_name}, you are warmly invited to celebrate the wedding of {couple_names} on {wedding_date}! Please confirm your attendance by {rsvp_deadline} using your personal RSVP link: {rsvp_link}";

export const DEFAULT_REMINDER_TEMPLATE =
  "Hi {guest_name}, just a gentle reminder to RSVP for the wedding of {couple_names} by {rsvp_deadline} so we can finalize seating and catering. Here is your link: {rsvp_link}";

export function buildPersonalRsvpLink(baseUrl: string, inviteCode: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const sep = cleanBase.includes("?") ? "&" : "?";
  return `${cleanBase}${sep}invite=${encodeURIComponent(inviteCode)}`;
}

export function renderWhatsAppMessage(template: string, ctx: TemplateContext): string {
  const firstName = ctx.guestName.trim().split(/\s+/)[0] || ctx.guestName;
  const rsvpLink = buildPersonalRsvpLink(ctx.baseUrl, ctx.inviteCode);

  return template
    .replaceAll("{guest_name}", firstName)
    .replaceAll("{full_name}", ctx.guestName)
    .replaceAll("{couple_names}", ctx.coupleNames)
    .replaceAll("{wedding_date}", formatDate(ctx.weddingDate))
    .replaceAll("{rsvp_deadline}", formatDate(ctx.rsvpDeadline))
    .replaceAll("{rsvp_link}", rsvpLink);
}

export function buildWhatsAppUrl(phoneE164: string, message: string): string {
  const digits = phoneToWaDigits(phoneE164);
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
