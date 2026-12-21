import { AdminDashboardClient } from "@/components/AdminDashboardClient";
import { isAdminAuthenticated } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Painel do Gestor | LNStore",
  description: "Configurações de precificação, dólar automático e curadoria CJ Dropshipping.",
};

export default async function AdminPage() {
  const authenticated = await isAdminAuthenticated();
  return <AdminDashboardClient initialAuthenticated={authenticated} />;
}
