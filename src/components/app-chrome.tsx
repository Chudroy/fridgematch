"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Bookmark, ChevronDown, CircleHelp, Globe, LogOut } from "lucide-react";
import { SUPPORTED_LOCALES, type Locale } from "@/lib/i18n/locale";
import { formatTemplate, type AppMessages } from "@/lib/i18n/messages";
import type { SessionUser } from "@/lib/types";
import { BrandLogo } from "@/components/brand-logo";
import { useLocale } from "@/components/locale-provider";
import { Button } from "@/components/ui/button";
import {
  SegmentedControl,
  type SegmentedOption,
} from "@/components/ui/segmented-control";
import { Separator } from "@/components/ui/separator";

const LOCALE_OPTIONS: readonly SegmentedOption<Locale>[] =
  SUPPORTED_LOCALES.map((code) => ({
    value: code,
    label: code,
  }));

function getUserInitials(user: SessionUser): string {
  const source = user.name.trim() || user.email.trim();
  const parts = source.split(/\s+/).filter(Boolean);
  const first = parts[0];
  const second = parts[1];
  if (first && second) {
    return `${first.charAt(0)}${second.charAt(0)}`.toUpperCase();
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
    <SegmentedControl
      ariaLabel={label}
      size="sm"
      value={locale}
      options={LOCALE_OPTIONS}
      onValueChange={onSelect}
    />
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

function AccountMenuItem({
  icon,
  label,
  active = false,
  tone = "default",
  onClick,
}: {
  icon: ReactNode;
  label: string;
  active?: boolean;
  tone?: "default" | "danger";
  onClick: () => void;
}) {
  const toneClass =
    tone === "danger"
      ? "text-muted-foreground hover:bg-terracotta-soft/60 hover:text-terracotta"
      : active
        ? "bg-background font-medium text-foreground"
        : "text-foreground hover:bg-background";

  return (
    <Button
      type="button"
      variant="ghost"
      onClick={onClick}
      className={`min-h-10 w-full justify-start gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-normal ${toneClass}`}
    >
      {icon}
      <span>{label}</span>
    </Button>
  );
}

function AccountMenuDropdown({
  menuId,
  displayName,
  email,
  view,
  savedLabel,
  locale,
  headerMessages,
  onSelectLocale,
  onToggleSaved,
  onOpenIntro,
  onSignOut,
  onClose,
}: {
  menuId: string;
  displayName: string;
  email: string;
  view: "search" | "saved";
  savedLabel: string;
  locale: Locale;
  headerMessages: AppMessages["header"];
  onSelectLocale: (next: Locale) => void;
  onToggleSaved: () => void;
  onOpenIntro: () => void;
  onSignOut: () => void;
  onClose: () => void;
}) {
  return (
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
          {email}
        </p>
      </div>

      <Separator className="my-1" />

      <AccountMenuItem
        icon={<Bookmark className="h-4 w-4 shrink-0 text-muted-foreground" />}
        label={savedLabel}
        active={view === "saved"}
        onClick={() => {
          onClose();
          onToggleSaved();
        }}
      />

      <AccountMenuItem
        icon={<CircleHelp className="h-4 w-4 shrink-0 text-muted-foreground" />}
        label={headerMessages.howItWorks}
        onClick={() => {
          onClose();
          onOpenIntro();
        }}
      />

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

      <Separator className="my-1" />

      <AccountMenuItem
        icon={<LogOut className="h-4 w-4 shrink-0" />}
        label={headerMessages.signOut}
        tone="danger"
        onClick={() => {
          onClose();
          onSignOut();
        }}
      />
    </div>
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
  const displayName =
    user.name.trim() || (user.email.split("@")[0] ?? user.email);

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
      <Button
        ref={triggerRef}
        type="button"
        variant="surface"
        size="pill"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`${displayName} — ${headerMessages.accountMenuLabel}`}
        onClick={() => setOpen((prev) => !prev)}
        className="max-w-[144px] py-1 pl-1.5 pr-2 text-xs hover:bg-card sm:max-w-[220px] sm:py-1 sm:pl-1.5 sm:pr-2.5"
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
      </Button>

      {open && (
        <AccountMenuDropdown
          menuId={menuId}
          displayName={displayName}
          email={user.email}
          view={view}
          savedLabel={savedLabel}
          locale={locale}
          headerMessages={headerMessages}
          onSelectLocale={onSelectLocale}
          onToggleSaved={onToggleSaved}
          onOpenIntro={onOpenIntro}
          onSignOut={onSignOut}
          onClose={() => setOpen(false)}
        />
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
        <Button
          type="button"
          variant="text"
          onClick={onSelectHome}
          className="min-h-11 gap-1.5 rounded-xl px-0 py-0 text-[15px] font-semibold tracking-tight text-foreground hover:opacity-75 sm:gap-2 sm:text-base"
        >
          <BrandLogo className="h-5.5 w-5.5 shrink-0 sm:h-6 sm:w-6" />
          <span>FridgeMatch</span>
        </Button>

        <nav className="flex min-w-0 shrink-0 items-center gap-1.5 text-[13.5px] text-muted-foreground sm:gap-2.5">
          {user ? (
            <>
              <Button
                type="button"
                variant="surface"
                size="pill"
                onClick={onOpenUpgrade}
                className="tabular-nums hover:bg-card"
              >
                {user.credits <= 1 && (
                  <span className="h-1.5 w-1.5 rounded-full bg-terracotta" />
                )}
                {creditsLabel}
              </Button>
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
              <Button
                type="button"
                variant="surface"
                size="pill"
                onClick={onOpenAuth}
                className="py-1.5 hover:bg-card sm:px-3.5"
              >
                {messages.header.signIn}
              </Button>

              <LanguageSwitcher
                locale={locale}
                label={messages.header.languageLabel}
                onSelect={setLocale}
              />

              <Button
                type="button"
                variant="surface"
                size="icon"
                onClick={onOpenIntro}
                title={messages.header.howItWorks}
                aria-label={messages.header.howItWorks}
                className="font-mono text-xs text-muted-foreground hover:bg-card hover:text-foreground"
              >
                ?
              </Button>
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
