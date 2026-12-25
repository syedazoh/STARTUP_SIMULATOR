import type { Metadata } from "next";
import { readProfileBundle } from "./actions";
import ProfileClient from "./profile-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Business Profile — AutoSim",
  description: "View and edit startup profile, simulated budget, human team, and live agent sync updates.",
};

export default async function BusinessProfilePage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  try {
    const initial = await readProfileBundle(businessId);
    return <ProfileClient initial={initial} />;
  } catch (e) {
    return (
      <section className="card">
        <a href={`/workspace/${encodeURIComponent(businessId)}`}>← Command center</a>
        <h1>Business profile unavailable</h1>
        <p role="alert" className="error">
          {e instanceof Error ? e.message : "Could not load business profile."}
        </p>
        <a href={`/workspace/${encodeURIComponent(businessId)}/profile`}>Retry</a>
      </section>
    );
  }
}
