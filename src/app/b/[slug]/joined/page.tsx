import Link from "next/link";
import { Suspense } from "react";

export default function JoinedPage(props: PageProps<"/b/[slug]/joined">) {
  return (
    <Suspense fallback={null}>
      <Joined {...props} />
    </Suspense>
  );
}

async function Joined({ params, searchParams }: PageProps<"/b/[slug]/joined">) {
  const { slug } = await params;
  const { host } = await searchParams;
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold">You&apos;re in.</h1>
      <p className="text-lg">
        We&apos;ll text you when your circle is ready: who&apos;s in it, the night, the room and
        what to bring. Most circles form within a week.
      </p>
      {host === "1" && (
        <p className="rounded-xl border border-accent/30 bg-white p-4">
          Thanks for offering to host. We&apos;ll be in touch about a short onboarding and your
          plan for the first four nights.
        </p>
      )}
      <p className="text-muted">
        One ask: when your circle is ready, come three times before you decide. It usually
        clicks by the third night.
      </p>
      <Link href={`/b/${slug}`} className="text-accent underline">
        Back to your building
      </Link>
    </div>
  );
}
