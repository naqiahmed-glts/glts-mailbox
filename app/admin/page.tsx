import type { Metadata } from "next";
import { AdminPanel } from "@/components/admin/admin-panel";
import { LoginCard } from "@/components/auth/login-card";
import { getAdminSessionStatus } from "@/lib/session";

export const metadata: Metadata = {
  title: "Admin",
};

export default async function AdminPage() {
  const status = await getAdminSessionStatus();
  if (status === "active") return <AdminPanel />;

  return (
    <LoginCard
      title="Admin login"
      description="Sign in with your admin account to manage email accounts."
      endpoint="/api/admin/login"
      defaultRedirect="/admin"
      captchaPurpose="admin"
      notice={
        status === "superseded"
          ? "You were signed out because the admin account signed in on another browser."
          : undefined
      }
    />
  );
}
