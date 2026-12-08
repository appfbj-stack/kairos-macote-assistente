import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "KAIROS Assistente — Seu WhatsApp atendendo seus clientes de forma inteligente",
  description:
    "Você cuida da sua empresa. O KAIROS cuida dos primeiros atendimentos. Receba contatos, responda dúvidas e encaminhe oportunidades no WhatsApp.",
  icons: {
    icon: "/mascot/kairos-avatar.webp",
    apple: "/mascot/kairos-avatar-180.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#040d1e",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body className="font-sans antialiased bg-[#040d1e] text-slate-100 selection:bg-[#2bff4d]/30 selection:text-white">
        {children}
      </body>
    </html>
  );
}
