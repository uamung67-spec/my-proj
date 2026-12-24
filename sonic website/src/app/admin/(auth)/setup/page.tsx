import { redirect } from "next/navigation";
import { AuthForm } from "@/components/admin/AuthForm";
import { hasAnyAdmin } from "@/lib/auth/session";

export const metadata = { title: "راه‌اندازی" };

export default async function SetupPage() {
  if (await hasAnyAdmin()) redirect("/admin/login");
  return <AuthForm mode="setup" needsToken={Boolean(process.env.ADMIN_SETUP_TOKEN)} />;
}
