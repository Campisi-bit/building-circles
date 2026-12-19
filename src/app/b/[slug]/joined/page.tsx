import Link from "next/link";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { getDb } from "@/db";
import { CIRCLE_MIN, matchFor } from "@/lib/buzz";
import { getBuildingBySlug, residentByToken } from "@/lib/data";
import { appUrl } from "@/lib/env";
import { InviteButton } from "./invite-button";

export default function JoinedPage(props: PageProps<"/b/[slug]/joined">) {
  return (
    <Suspense fallback={null}>
      <Joined {...props} />
    </Suspense>
  );
}

async function Joined({ params, searchParams }: PageProps<"/b/[slug]/joined">) {
  await connection();
  const { slug } = await params;
  const { host } = await searchParams;
  const db = await getDb();
  const building = await getBuildingBySlug(db, slug);
  if (!building) notFound();
  const token = (await cookies()).get("bc_me")?.value;
  const found = token ? await residentByToken(db, token) : null;
  const resident = found?.buildingId === building.id ? found : null;
  const match = resident ? await matchFor(db, building.id, resident.id) : null;
  const inviteUrl = resident ? `${appUrl()}/b/${building.slug}?ref=${resident.inviteCode}` : `${appUrl()}/b/${building.slug}`;

  return (
    <div className="space-y-6">
      <h1 className="text-4xl font-bold">You&apos;re in{resident ? `, ${resident.firstName}` : ""}.</h1>

      {match && (
        <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5">
          <p className="text-lg">
            {match.others === 0
              ? `You're the first one in for ${match.label}.`
              : `${match.others} ${match.others === 1 ? "neighbor" : "neighbors"} already ${match.others === 1 ? "matches" : "match"} you: ${match.label}.`}
          </p>
          <div className="flex gap-1.5">
            {Array.from({ length: CIRCLE_MIN }, (_, i) => (
              <div key={i} className={`h-3 flex-1 rounded-full ${i < match.count ? "bg-accent" : "bg-black/10"}`} />
            ))}
          </div>
          <p className="text-muted">
            {match.needed === 0
              ? "That's enough for a circle. We'll text you when it's set."
              : `${match.needed} more and your circle can start.`}
          </p>
        </section>
      )}

      <section className="space-y-3">
        <p className="font-medium">Know someone in the building? Circles fill faster with neighbors you invite.</p>
        <InviteButton url={inviteUrl} text={`I joined Building Circles for ${building.name}. Small groups of neighbors, one night a week, downstairs. Join me:`} />
      </section>

      {host === "1" && (
        <p className="rounded-xl border border-accent/30 bg-white p-4">
          Thanks for offering to host. We&apos;ll be in touch about a short onboarding. Your circle page drafts a plan
          for every night.
        </p>
      )}
      <p className="text-muted">
        We&apos;ll text you when your circle is ready. One ask: come three times before you decide. It usually clicks
        by the third night.
      </p>
      <Link href={`/b/${slug}`} className="text-accent underline">
        Back to your building
      </Link>
    </div>
  );
}
