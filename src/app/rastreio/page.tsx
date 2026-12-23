import { TrackingClient } from "@/components/TrackingClient";

export const metadata = {
  title: "Rastrear Pedido | LNStore • Studio Laura Nascimento",
  description: "Acompanhe em tempo real o status de entrega do seu pedido na LNStore.",
};

export default async function RastreioPage({
  searchParams,
}: {
  searchParams: Promise<{ codigo?: string }>;
}) {
  const sp = await searchParams;
  return <TrackingClient initialCode={sp.codigo || ""} />;
}
