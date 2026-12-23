import type { Metadata } from "next";
import { DM_Sans, JetBrains_Mono } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";

const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: "FridgeMatch — Cook with what you have",
  description:
    "Enter what is already in your fridge to find real recipes from across the web, ranked by what you have on hand.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${dmSans.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground selection:bg-matcha-soft selection:text-matcha">
        {children}
        <Toaster
          position="bottom-right"
          closeButton
          toastOptions={{
            className:
              "!bg-card !text-foreground !border !border-border !rounded-xl !shadow-sm",
          }}
        />
      </body>
    </html>
  );
}
