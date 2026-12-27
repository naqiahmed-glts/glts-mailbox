import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginCard } from "@/components/auth/login-card";
import { getMailboxDomain } from "@/lib/db/accounts";
import { getCurrentAccount } from "@/lib/session";

export const metadata: Metadata = {
  title: "Sign in",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ signedOut?: string }>;
}) {
  if (await getCurrentAccount()) redirect("/");
  const { signedOut } = await searchParams;

  return (
    <LoginCard
      title="Sign in"
      description="Sign in to read and reply to your emails."
      endpoint="/api/auth/login"
      defaultRedirect="/"
      captchaPurpose="staff"
      emailDomain={getMailboxDomain()}
      notice={
        signedOut === "attempts"
          ? "You were signed out after 5 incorrect password attempts. Sign in again to continue."
          : undefined
      }
    />
  );
}
