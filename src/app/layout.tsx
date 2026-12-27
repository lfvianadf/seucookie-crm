import type { Metadata, Viewport } from "next";
import { DM_Sans } from "next/font/google";
import { ToastProvider } from "@/components/ui/toast";
import "./globals.css";

const fonte = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Seu Cookie CRM",
  applicationName: "Seu Cookie CRM",
  appleWebApp: { capable: true, title: "Seu Cookie" },
  description: "Gestão de pedidos, cardápio e insumos da Seu Cookie",
};

export const viewport: Viewport = { themeColor: "#f7f7f5" };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className={`${fonte.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
