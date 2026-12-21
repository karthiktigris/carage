import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: { default: "DRVYN", template: "%s · DRVYN" },
  description: "Your car's service history, reminders and running costs in one place.",
  applicationName: "DRVYN",
  manifest: "/drvyn/manifest.webmanifest",
  icons: { icon: "/drvyn/icon-192.png", apple: "/drvyn/icon-192.png" },
  appleWebApp: { capable: true, title: "DRVYN", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { themeColor: "#0f172a" };

export default function DrvynLayout({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-dvh flex-1 flex-col bg-canvas">{children}</div>;
}
