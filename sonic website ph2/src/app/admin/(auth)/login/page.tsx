import { redirect } from "next/navigation";
import { AuthForm } from "@/components/admin/AuthForm";
import { getCurrentAdmin, hasAnyAdmin } from "@/lib/auth/session";

export const metadata = { title: "ورود" };

export default async function LoginPage() {
  if (await getCurrentAdmin()) redirect("/admin");
  if (!(await hasAnyAdmin())) redirect("/admin/setup");
  return <AuthForm mode="login" />;
}
