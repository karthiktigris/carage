import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getGarage } from "@/lib/drvyn/data";

export const metadata: Metadata = { title: "Costs" };

export default async function CostsIndex() {
  const cars = await getGarage();
  if (cars.length === 1) redirect(`/drvyn/costs/${cars[0].id}`);
  if (cars.length === 0) {
    return (
      <>
        <h1 className="text-[26px] leading-tight font-semibold">Costs</h1>
        <p className="text-muted">Add a car to your garage to track fuel and running costs.</p>
        <Link href="/drvyn/cars/new" className="btn-primary">Add your car</Link>
      </>
    );
  }
  redirect(`/drvyn/costs/${cars[0].id}`);
}
