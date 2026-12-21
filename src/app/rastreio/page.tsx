import { TrackingClient } from "@/components/TrackingClient";

export const metadata = {
  title: "Rastrear Pedido | LNStore",
  description: "Acompanhe o status do seu pedido importado pela LNStore via CJ Dropshipping.",
};

export default async function RastreioPage({
  searchParams,
}: {
  searchParams: Promise<{ codigo?: string }>;
}) {
  const sp = await searchParams;
  return <TrackingClient initialCode={sp.codigo || ""} />;
}
