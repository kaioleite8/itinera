import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Itinera",
  description: "Um roteiro compartilhado, com três cenários, mapas e orçamento por etapa.",
  manifest: "/manifest.webmanifest",
  appleWebApp:{capable:true,title:"Itinera",statusBarStyle:"default"},
  robots: { index:false,follow:false },
  icons: {
    icon: "/brand/app-icon-192.png",
    shortcut: "/brand/app-icon-192.png",
    apple: "/brand/apple-touch-icon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body className="antialiased">{children}</body>
    </html>
  );
}
