import VerifyEmailClient from "./verify-email-client";

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const status =
    params.status === "success" ||
    params.status === "expired" ||
    params.status === "invalid"
      ? params.status
      : "pending";
  const email = typeof params.email === "string" ? params.email : "";
  return <VerifyEmailClient status={status} email={email} />;
}
