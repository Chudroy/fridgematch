import type { Metadata } from "next";
import { DM_Sans, JetBrains_Mono } from "next/font/google";
import { Toaster } from "sonner";
import { LocaleProvider } from "@/components/locale-provider";
import { VercelAnalytics } from "@/components/vercel-analytics";
import { env } from "@/env";
import { toHtmlLang, toOpenGraphLocale } from "@/lib/i18n/locale";
import { getMessages } from "@/lib/i18n/messages";
import { getServerLocale } from "@/lib/i18n/server";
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

const appUrl = env.NEXT_PUBLIC_APP_URL;

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  const { meta } = getMessages(locale);

  return {
    metadataBase: new URL(appUrl),
    title: meta.title,
    description: meta.description,
    openGraph: {
      type: "website",
      url: appUrl,
      siteName: "FridgeMatch",
      locale: toOpenGraphLocale(locale),
      title: meta.title,
      description: meta.description,
    },
    twitter: {
      card: "summary_large_image",
      title: meta.title,
      description: meta.description,
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getServerLocale();

  return (
    <html
      lang={toHtmlLang(locale)}
      className={`${dmSans.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground selection:bg-matcha-soft selection:text-matcha">
        <LocaleProvider initialLocale={locale}>
          {children}
          <Toaster
            position="bottom-right"
            closeButton
            toastOptions={{
              className:
                "!bg-card !text-foreground !border !border-border !rounded-xl !shadow-sm",
            }}
          />
        </LocaleProvider>
        <VercelAnalytics />
      </body>
    </html>
  );
}
