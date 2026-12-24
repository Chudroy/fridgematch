"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Bookmark, ChevronDown, CircleHelp, Globe, LogOut } from "lucide-react";
import { SUPPORTED_LOCALES, type Locale } from "@/lib/i18n/locale";
import { formatTemplate, type AppMessages } from "@/lib/i18n/messages";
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

function AccountAvatar({
  user,
  displayName,
}: {
  user: SessionUser;
  displayName: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  if (user.image && !imgFailed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={user.image}
        alt={displayName}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className="h-5 w-5 shrink-0 rounded-full object-cover"
      />
    );
  }

  return (
    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-matcha-soft text-[10px] font-semibold text-matcha">
      {getUserInitials(user)}
    </span>
  );
}

function AccountMenu({
  user,
  view,
  savedLabel,
  locale,
  headerMessages,
  onSelectLocale,
  onToggleSaved,
  onOpenIntro,
  onSignOut,
}: {
  user: SessionUser;
  view: "search" | "saved";
  savedLabel: string;
  locale: Locale;
  headerMessages: AppMessages["header"];
  onSelectLocale: (next: Locale) => void;
  onToggleSaved: () => void;
  onOpenIntro: () => void;
  onSignOut: () => void;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const displayName = user.name.trim() || user.email.split("@")[0];

  useEffect(() => {
    if (!open) {
      return;
    }

    const handlePointerDown = (e: PointerEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative min-w-0">
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`${displayName} — ${headerMessages.accountMenuLabel}`}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex min-h-9 max-w-[144px] cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card py-1 pl-1.5 pr-2 text-xs text-foreground transition-colors hover:border-foreground/45 sm:min-h-0 sm:max-w-[220px] sm:pr-2.5"
      >
        <AccountAvatar user={user} displayName={displayName} />
        <span data-allow-truncate="true" className="truncate font-medium">
          {displayName}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          id={menuId}
          className="absolute right-0 top-full z-50 mt-2 w-60 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-border bg-card p-1.5 shadow-lg"
        >
          <div className="px-3 py-2">
            <p
              data-allow-truncate="true"
              className="truncate text-[13px] font-medium text-foreground"
            >
              {displayName}
            </p>
            <p
              data-allow-truncate="true"
              className="truncate text-[11.5px] text-muted-foreground"
            >
              {user.email}
            </p>
          </div>

          <div className="my-1 border-t border-border" />

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onToggleSaved();
            }}
            className={`flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] transition-colors ${
              view === "saved"
                ? "bg-background font-medium text-foreground"
                : "text-foreground hover:bg-background"
            }`}
          >
            <Bookmark className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span>{savedLabel}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onOpenIntro();
            }}
            className="flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] text-foreground transition-colors hover:bg-background"
          >
            <CircleHelp className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span>{headerMessages.howItWorks}</span>
          </button>

          <div className="flex min-h-10 items-center justify-between gap-2 rounded-xl px-3 py-1.5">
            <span className="inline-flex items-center gap-2.5 text-[13px] text-foreground">
              <Globe className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span>{headerMessages.languageShort}</span>
            </span>
            <LanguageSwitcher
              locale={locale}
              label={headerMessages.languageLabel}
              onSelect={onSelectLocale}
            />
          </div>

          <div className="my-1 border-t border-border" />

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onSignOut();
            }}
            className="flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] text-muted-foreground transition-colors hover:bg-terracotta-soft/60 hover:text-terracotta"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span>{headerMessages.signOut}</span>
          </button>
        </div>
      )}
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

        <nav className="flex min-w-0 shrink-0 items-center gap-1.5 text-[13.5px] text-muted-foreground sm:gap-2.5">
          {user ? (
            <>
              <button
                type="button"
                onClick={onOpenUpgrade}
                className="inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-card px-2.5 py-1 text-[11.5px] font-medium tabular-nums text-foreground transition-colors hover:border-foreground/40 sm:min-h-0 sm:px-3 sm:text-xs"
              >
                {user.credits <= 1 && (
                  <span className="h-1.5 w-1.5 rounded-full bg-terracotta" />
                )}
                {creditsLabel}
              </button>
              <AccountMenu
                user={user}
                view={view}
                savedLabel={savedLabel}
                locale={locale}
                headerMessages={messages.header}
                onSelectLocale={setLocale}
                onToggleSaved={onToggleSaved}
                onOpenIntro={onOpenIntro}
                onSignOut={onSignOut}
              />
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex min-h-9 items-center whitespace-nowrap rounded-full border border-border bg-card px-2.5 py-1.5 text-[11.5px] font-medium text-foreground transition-colors hover:border-foreground/50 sm:min-h-0 sm:px-3.5 sm:py-1.5 sm:text-xs"
              >
                {messages.header.signIn}
              </button>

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
            </>
          )}
        </nav>
      </div>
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
