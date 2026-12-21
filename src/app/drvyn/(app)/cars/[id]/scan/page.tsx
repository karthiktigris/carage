import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { carName, getCar } from "@/lib/drvyn/data";
import { SCAN_KINDS, type ScanKind } from "@/lib/drvyn/scan";
import { formatPlate } from "@/lib/format";
import { ScanForm } from "./scan-form";

export const metadata: Metadata = { title: "Scan a document" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ kind?: string }> };

export default async function ScanPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { kind } = await searchParams;
  const car = await getCar(id);
  if (!car) notFound();
  const initial = SCAN_KINDS.includes(kind as ScanKind) ? (kind as ScanKind) : "insurance";
  return (
    <>
      <Link href={`/drvyn/cars/${car.id}`} className="btn-link -ml-2 self-start text-muted">
        <Icon name="arrowLeft" size={18} />
        {carName(car)}
      </Link>
      <div>
        <h1 className="text-[26px] leading-tight font-semibold">Scan a document</h1>
        <p className="text-sm text-muted">
          <span className="num">{formatPlate(car.registration_no)}</span> · We read the dates and numbers for you. You check them before
          anything is saved, and we don&apos;t keep the photo.
        </p>
      </div>
      <ScanForm carId={car.id} initialKind={initial} />
    </>
  );
}
