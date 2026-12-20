"use client";

import { Icon } from "@/components/icons";
import { canMessage, followUpMessage, mailtoLink, telLink, TASK_KIND_LABELS, whatsappLink, type TaskKind } from "@/lib/crm/messages";
import { formatPhone } from "@/lib/format";

export type ContactTarget = {
  kind: TaskKind;
  customerName: string | null;
  phone: string | null;
  email: string | null;
  whatsappOptIn: boolean;
  remindersConsent: boolean | null;
  registrationNo: string | null;
  vehicleName: string | null;
  date: string | null;
  outletName: string;
  today: string;
};

/** Call, WhatsApp and email buttons with the message already written. */
export function ContactLinks({ target, onContact }: { target: ContactTarget; onContact?: (channel: "call" | "whatsapp" | "email") => void }) {
  const text = followUpMessage({
    kind: target.kind,
    customerName: target.customerName,
    outletName: target.outletName,
    registrationNo: target.registrationNo,
    vehicleName: target.vehicleName,
    date: target.date,
    today: target.today,
  });
  const allowed = canMessage(target.remindersConsent, target.whatsappOptIn, target.kind);
  const tel = telLink(target.phone);
  const wa = allowed ? whatsappLink(target.phone, text) : null;
  const mail = allowed ? mailtoLink(target.email, `${TASK_KIND_LABELS[target.kind]}: ${target.vehicleName ?? target.registrationNo ?? "your car"}`, text) : null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {tel ? (
        <a href={tel} className="btn-secondary btn-sm" onClick={() => onContact?.("call")}>
          <Icon name="phone" size={18} />
          <span className="num">{formatPhone(target.phone)}</span>
        </a>
      ) : (
        <span className="chip bg-amber-100 text-amber-800">No valid mobile number</span>
      )}
      {wa && (
        <a href={wa} target="_blank" rel="noopener noreferrer" className="btn-secondary btn-sm" onClick={() => onContact?.("whatsapp")}>
          <Icon name="message" size={18} />
          WhatsApp
        </a>
      )}
      {mail && (
        <a href={mail} className="btn-secondary btn-sm" onClick={() => onContact?.("email")}>
          <Icon name="mail" size={18} />
          Email
        </a>
      )}
      {!allowed && tel && (
        <span className="text-sm text-muted">
          {target.remindersConsent === false ? "Said no to reminders: call only if they asked." : "No yes to reminders on file yet, so call. Ask if they'd like WhatsApp reminders."}
        </span>
      )}
    </div>
  );
}
