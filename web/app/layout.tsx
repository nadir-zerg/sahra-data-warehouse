import type { Metadata, Viewport } from "next";
import { Outfit, JetBrains_Mono, IBM_Plex_Sans_Arabic } from "next/font/google";
import { Shell } from "@/components/Shell";
import "./globals.css";

const outfit = Outfit({ variable: "--font-outfit", subsets: ["latin"], weight: ["300", "400", "500", "600"] });
const arabic = IBM_Plex_Sans_Arabic({ variable: "--font-arabic", subsets: ["arabic"], weight: ["400", "500", "600"] });
const mono = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"], weight: ["400", "500"] });

export const metadata: Metadata = {
  title: { default: "Sahra · Command Center", template: "%s · Sahra" },
  description: "Sahra streaming: the data warehouse behind every night of viewing across the Arab world.",
  icons: {
    icon: [{ url: "/favicon.ico", sizes: "48x48" }, { url: "/brand/favicon.svg", type: "image/svg+xml" }],
    apple: "/brand/apple-touch-icon.png",
  },
};

export const viewport: Viewport = { themeColor: "#0A3B34" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${outfit.variable} ${arabic.variable} ${mono.variable}`}>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
