import type { Metadata } from "next";
import { Playfair_Display, Plus_Jakarta_Sans } from "next/font/google";
import { CartDrawer } from "@/components/CartDrawer";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { CartProvider } from "@/context/CartContext";
import { PUBLIC_CONFIG } from "@/lib/config";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
});

const playfair = Playfair_Display({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  style: ["normal", "italic"],
  variable: "--font-playfair",
});

export const metadata: Metadata = {
  title: `${PUBLIC_CONFIG.storeName} | Laura Nascimento • Beleza, Autoestima & Achados Selecionados`,
  description:
    "Vitrine oficial LNStore por Laura Nascimento: curadoria de beleza, autocuidado, casa e achados selecionados com o melhor preço real.",
  icons: {
    icon: "/images/brand/logo-ln.jpg",
    apple: "/images/brand/logo-ln.jpg",
  },
  other: {
    "mitgo-verification": "eb76dd0a-2219-4c04-8bd2-31238cf61954",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className={`${plusJakarta.variable} ${playfair.variable}`}>
      <body className="min-h-screen flex flex-col font-[family-name:var(--font-jakarta)] antialiased bg-[#fdf8f5] text-[#3b2117]">
        <CartProvider>
          <Header />
          <CartDrawer />
          <div className="flex-1">{children}</div>
          <Footer />
        </CartProvider>
      </body>
    </html>
  );
}
