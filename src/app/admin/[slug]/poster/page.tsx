import { notFound } from "next/navigation";
import { connection } from "next/server";
import QRCode from "qrcode";
import { Suspense } from "react";
import { getDb } from "@/db";
import { publicOrigin } from "@/lib/admin-auth";
import { getBuildingBySlug } from "@/lib/data";

export default function PosterPage({ params }: PageProps<"/admin/[slug]/poster">) {
  return (
    <Suspense fallback={null}>
      <Poster params={params} />
    </Suspense>
  );
}

async function Poster({ params }: { params: Promise<{ slug: string }> }) {
  await connection();
  const { slug } = await params;
  const building = await getBuildingBySlug(await getDb(), slug);
  if (!building) notFound();
  const url = `${await publicOrigin()}/b/${building.slug}`;
  const svg = await QRCode.toString(url, { type: "svg", margin: 1, width: 320 });

  return (
    <div className="space-y-6 text-center">
      <p className="text-sm font-semibold uppercase tracking-wide text-accent">{building.name}</p>
      <h1 className="text-4xl font-bold leading-tight">Who lives here?</h1>
      <p className="text-xl">
        Meet 6 to 10 neighbors, one night a week, in the {building.clubroom}. Free. Two minutes.
      </p>
      <div className="mx-auto w-72" dangerouslySetInnerHTML={{ __html: svg }} />
      <p className="text-sm text-muted">Scan to join · {url.replace(/^https?:\/\//, "")}</p>
    </div>
  );
}
