"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ACTIVE_OUTLET_COOKIE, getOutlets } from "@/lib/auth/dal";

export async function switchOutlet(formData: FormData) {
  const id = String(formData.get("workshopId") ?? "");
  const outlets = await getOutlets();
  if (outlets.some((o) => o.workshopId === id)) {
    (await cookies()).set(ACTIVE_OUTLET_COOKIE, id, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  redirect("/dashboard");
}
