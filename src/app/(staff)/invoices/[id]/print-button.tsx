"use client";

import { Icon } from "@/components/icons";

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="btn-primary btn-sm">
      <Icon name="billing" size={18} />
      Print or save as PDF
    </button>
  );
}
