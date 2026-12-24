"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";
import { SUPPORTED_LOCALES, type Locale } from "@/lib/i18n/locale";
import { formatTemplate } from "@/lib/i18n/messages";
import type { SessionUser } from "@/lib/types";
import { BrandLogo } from "@/components/brand-logo";
import { useLocale } from "@/components/locale-provider";

function getUserInitials(user: SessionUser): string {
  const source = user.name.trim() || user.email.trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function LanguageSwitcher({
  locale,
  label,
  onSelect,
}: {
  locale: Locale;
  label: string;
  onSelect: (next: Locale) => void;
}) {
  return (
    <fieldset
      aria-label={label}
      className="m-0 inline-flex h-8 shrink-0 items-center rounded-full border border-border bg-card p-0.5 font-mono text-[11px] md:h-7"
    >
      {SUPPORTED_LOCALES.map((code) => {
        const active = locale === code;
        return (
          <button
            key={code}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(code)}
            className={`inline-flex h-full min-w-[26px] cursor-pointer items-center justify-center rounded-full px-1.5 uppercase transition-colors sm:min-w-[30px] sm:px-2 ${
              active
                ? "bg-foreground font-medium text-card"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {code}
          </button>
        );
      })}
    </fieldset>
  );
}

function AccountChip({
  user,
  compact = false,
}: {
  user: SessionUser;
  compact?: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const displayName = user.name.trim() || user.email.split("@")[0];
  const showAvatar = Boolean(user.image && !imgFailed);

  return (
    <div
      title={user.email}
      className={`inline-flex min-w-0 items-center gap-1.5 rounded-full text-xs text-foreground ${
        compact
          ? "py-0.5 pr-1"
          : "border border-border bg-card py-1 pl-1.5 pr-3"
      }`}
    >
      {showAvatar ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={user.image!}
          alt={displayName}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-5 w-5 shrink-0 rounded-full object-cover"
        />
      ) : (
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-matcha-soft text-[10px] font-semibold text-matcha">
          {getUserInitials(user)}
        </span>
      )}
      <span
        className={`truncate font-medium ${
          compact ? "max-w-[96px] sm:max-w-[140px]" : "max-w-[110px] lg:max-w-[130px]"
        }`}
      >
        {displayName}
      </span>
    </div>
  );
}

function MobileAccountStrip({
  user,
  view,
  savedLabel,
  creditsLabel,
  signOutLabel,
  onToggleSaved,
  onOpenUpgrade,
  onSignOut,
}: {
  user: SessionUser;
  view: "search" | "saved";
  savedLabel: string;
  creditsLabel: string;
  signOutLabel: string;
  onToggleSaved: () => void;
  onOpenUpgrade: () => void;
  onSignOut: () => void;
}) {
  return (
    <div className="mt-1.5 flex min-h-11 items-center justify-between gap-2 rounded-full border border-border bg-card/85 px-3 py-1.5 md:hidden">
      <div className="flex min-w-0 items-center gap-2.5">
        <AccountChip user={user} compact />
        <button
          type="button"
          onClick={onToggleSaved}
          className={`inline-flex min-h-9 shrink-0 items-center whitespace-nowrap text-xs transition-colors hover:text-foreground ${
            view === "saved"
              ? "font-medium text-foreground"
              : "text-muted-foreground"
          }`}
        >
          {savedLabel}
        </button>
        <button
          type="button"
          onClick={onOpenUpgrade}
          className="inline-flex min-h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-border bg-background px-2.5 py-0.5 text-[11.5px] font-medium tabular-nums text-foreground transition-colors hover:border-foreground/40"
        >
          {user.credits <= 1 && (
            <span className="h-1.5 w-1.5 rounded-full bg-terracotta" />
          )}
          {creditsLabel}
        </button>
      </div>

      <button
        type="button"
        onClick={onSignOut}
        title={signOutLabel}
        aria-label={signOutLabel}
        className="inline-flex min-h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
      >
        <LogOut className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">{signOutLabel}</span>
      </button>
    </div>
  );
}

export function AppHeader({
  user,
  view,
  savedCount,
  onSelectHome,
  onToggleSaved,
  onOpenIntro,
  onOpenUpgrade,
  onOpenAuth,
  onSignOut,
}: {
  user: SessionUser | null;
  view: "search" | "saved";
  savedCount: number;
  onSelectHome: () => void;
  onToggleSaved: () => void;
  onOpenIntro: () => void;
  onOpenUpgrade: () => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
}) {
  const { locale, setLocale, messages } = useLocale();
  const savedLabel =
    savedCount > 0
      ? formatTemplate(messages.header.savedWithCount, { count: savedCount })
      : messages.header.saved;
  const creditsLabel = `${user?.credits ?? 0} ${
    user?.credits === 1
      ? messages.header.creditSingular
      : messages.header.creditPlural
  }`;

  return (
    <header className="mx-auto w-full max-w-6xl px-3 pt-2 pb-1 sm:px-8 md:py-0">
      <div className="flex h-12 items-center justify-between gap-1.5 md:h-16 md:gap-4">
        <button
          type="button"
          onClick={onSelectHome}
          className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap text-[15px] font-semibold tracking-tight text-foreground transition-opacity hover:opacity-75 sm:gap-2 sm:text-base"
        >
          <BrandLogo className="h-5.5 w-5.5 shrink-0 sm:h-6 sm:w-6" />
          <span>FridgeMatch</span>
        </button>

        <nav className="flex shrink-0 items-center gap-1.5 text-[13.5px] text-muted-foreground sm:gap-3">
          {user ? (
            <div className="hidden items-center gap-3 md:flex lg:gap-3.5">
              <button
                type="button"
                onClick={onToggleSaved}
                className={`whitespace-nowrap transition-colors hover:text-foreground ${
                  view === "saved" ? "font-medium text-foreground" : ""
                }`}
              >
                {savedLabel}
              </button>
              <button
                type="button"
                onClick={onOpenUpgrade}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-card px-3 py-1 text-xs font-medium tabular-nums text-foreground transition-colors hover:border-foreground/40"
              >
                {user.credits <= 1 && (
                  <span className="h-1.5 w-1.5 rounded-full bg-terracotta" />
                )}
                {creditsLabel}
              </button>
              <AccountChip user={user} />
              <button
                type="button"
                onClick={onSignOut}
                className="whitespace-nowrap text-xs transition-colors hover:text-foreground"
              >
                {messages.header.signOut}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex min-h-9 items-center whitespace-nowrap rounded-full border border-border bg-card px-2.5 py-1.5 text-[11.5px] font-medium text-foreground transition-colors hover:border-foreground/50 sm:min-h-0 sm:px-3.5 sm:py-1.5 sm:text-xs"
            >
              {messages.header.signIn}
            </button>
          )}

          <LanguageSwitcher
            locale={locale}
            label={messages.header.languageLabel}
            onSelect={setLocale}
          />

          <button
            type="button"
            onClick={onOpenIntro}
            title={messages.header.howItWorks}
            aria-label={messages.header.howItWorks}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-card font-mono text-xs font-medium text-muted-foreground transition-colors hover:border-foreground/50 hover:text-foreground md:h-7 md:w-7"
          >
            ?
          </button>
        </nav>
      </div>

      {user && (
        <MobileAccountStrip
          user={user}
          view={view}
          savedLabel={savedLabel}
          creditsLabel={creditsLabel}
          signOutLabel={messages.header.signOut}
          onToggleSaved={onToggleSaved}
          onOpenUpgrade={onOpenUpgrade}
          onSignOut={onSignOut}
        />
      )}
    </header>
  );
}

export function AppFooter() {
  const { messages } = useLocale();

  return (
    <footer className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 border-t border-border/70 px-5 py-5 text-xs text-muted-foreground sm:px-8">
      <span>{messages.footer.tagline}</span>
      <div className="flex items-center gap-3">
        <a
          href="https://ngaritagoitia.com"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center py-2 transition-colors hover:text-foreground"
        >
          {messages.footer.builtBy}
        </a>
        <span aria-hidden="true" className="opacity-40">
          ·
        </span>
        <a
          href="https://github.com/Chudroy"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center py-2 transition-colors hover:text-foreground"
        >
          GitHub
        </a>
      </div>
    </footer>
  );
}
