import { phoneToWaDigits } from "@/lib/phone";
import { formatDate } from "@/lib/utils";

export interface TemplateContext {
  guestName: string;
  coupleNames: string;
  weddingDate?: string | null;
  rsvpDeadline?: string | null;
  baseUrl: string;
  inviteCode: string;
  partySize?: number;
  messageType?: "invitation" | "reminder" | "update";
}

export const DEFAULT_INVITATION_TEMPLATE =
  "Hi {guest_name}, you are warmly invited to celebrate the wedding of {couple_names} on {wedding_date}! Please confirm your attendance by {rsvp_deadline} using your personal RSVP link: {rsvp_link}\n\n{plus_one_note}";

export const DEFAULT_REMINDER_TEMPLATE =
  "Hi {guest_name}, just a gentle reminder to RSVP for the wedding of {couple_names} by {rsvp_deadline} so we can finalize seating and catering. Here is your link: {rsvp_link}\n\n{plus_one_note}";

export function getPlusOneNote(partySize = 1): string {
  if (partySize > 1) {
    return "Please kindly include your plus one's details when you submit your RSVP so we can plan accordingly.";
  }
  return "NB: With sincere apologies, due to limited seating, this invitation is reserved for one guest and does not include a plus one. Thank you so much for your understanding.";
}

export function buildPersonalRsvpLink(baseUrl: string, inviteCode: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const sep = cleanBase.includes("?") ? "&" : "?";
  return `${cleanBase}${sep}invite=${encodeURIComponent(inviteCode)}`;
}

export function renderWhatsAppMessage(template: string, ctx: TemplateContext): string {
  const firstName = ctx.guestName.trim().split(/\s+/)[0] || ctx.guestName;
  const rsvpLink = buildPersonalRsvpLink(ctx.baseUrl, ctx.inviteCode);
  const plusOneNote = getPlusOneNote(ctx.partySize ?? 1);
  const hasPlaceholder = template.includes("{plus_one_note}");

  let message = template
    .replaceAll("{guest_name}", firstName)
    .replaceAll("{full_name}", ctx.guestName)
    .replaceAll("{couple_names}", ctx.coupleNames)
    .replaceAll("{wedding_date}", formatDate(ctx.weddingDate))
    .replaceAll("{rsvp_deadline}", formatDate(ctx.rsvpDeadline))
    .replaceAll("{rsvp_link}", rsvpLink)
    .replaceAll("{plus_one_note}", plusOneNote);

  // Also apply for existing saved templates that predate the {plus_one_note} placeholder
  const shouldAppendFallback =
    !hasPlaceholder &&
    typeof ctx.partySize === "number" &&
    ctx.messageType !== "update";

  if (shouldAppendFallback) {
    message = `${message.trim()}\n\n${plusOneNote}`;
  }

  return message;
}

export function buildWhatsAppUrl(phoneE164: string, message: string): string {
  const digits = phoneToWaDigits(phoneE164);
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
