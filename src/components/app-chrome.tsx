"use client";

import { useState } from "react";
import type { SessionUser } from "@/lib/types";
import { BrandLogo } from "@/components/brand-logo";

function getUserInitials(user: SessionUser): string {
  const source = user.name.trim() || user.email.trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function AccountChip({ user }: { user: SessionUser }) {
  const [imgFailed, setImgFailed] = useState(false);
  const displayName = user.name.trim() || user.email.split("@")[0];
  const showAvatar = Boolean(user.image && !imgFailed);

  return (
    <div
      title={user.email}
      className="inline-flex items-center gap-2 rounded-full border border-border bg-card py-1 pl-1.5 pr-3 text-xs text-foreground"
    >
      {showAvatar ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={user.image!}
          alt={displayName}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-5 w-5 rounded-full object-cover"
        />
      ) : (
        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-matcha-soft text-[10px] font-semibold text-matcha">
          {getUserInitials(user)}
        </span>
      )}
      <span className="hidden max-w-[130px] truncate font-medium sm:inline">
        {displayName}
      </span>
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
  const savedLabel = savedCount > 0 ? `Saved (${savedCount})` : "Saved";

  return (
    <header className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
      <button
        type="button"
        onClick={onSelectHome}
        className="inline-flex cursor-pointer items-center gap-2 text-base font-semibold tracking-tight text-foreground transition-opacity hover:opacity-75"
      >
        <BrandLogo className="h-6 w-6 shrink-0" />
        <span>FridgeMatch</span>
      </button>

      <nav className="flex items-center gap-3 text-[13.5px] text-muted-foreground sm:gap-4">
        {user ? (
          <>
            <button
              type="button"
              onClick={onToggleSaved}
              className={`transition-colors hover:text-foreground ${
                view === "saved" ? "font-medium text-foreground" : ""
              }`}
            >
              {savedLabel}
            </button>
            <button
              type="button"
              onClick={onOpenUpgrade}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium tabular-nums text-foreground transition-colors hover:border-foreground/40"
            >
              {user.credits <= 1 && (
                <span className="h-1.5 w-1.5 rounded-full bg-terracotta" />
              )}
              {user.credits} {user.credits === 1 ? "credit" : "credits"}
            </button>
            <AccountChip user={user} />
            <button
              type="button"
              onClick={onSignOut}
              className="text-xs transition-colors hover:text-foreground"
            >
              Sign out
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={onOpenAuth}
            className="rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-foreground/50"
          >
            Sign in
          </button>
        )}

        <button
          type="button"
          onClick={onOpenIntro}
          title="How FridgeMatch works"
          aria-label="How FridgeMatch works"
          className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-border bg-card font-mono text-xs font-medium text-muted-foreground transition-colors hover:border-foreground/50 hover:text-foreground"
        >
          ?
        </button>
      </nav>
    </header>
  );
}

export function AppFooter() {
  return (
    <footer className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 border-t border-border/70 px-5 py-5 text-xs text-muted-foreground sm:px-8">
      <span>FridgeMatch · Reverse recipe search</span>
      <div className="flex items-center gap-3">
        <a
          href="https://ngaritagoitia.com"
          target="_blank"
          rel="noopener noreferrer"
          className="transition-colors hover:text-foreground"
        >
          Built by Nicolás Garitagoitia
        </a>
        <span aria-hidden="true" className="opacity-40">
          ·
        </span>
        <a
          href="https://github.com/Chudroy"
          target="_blank"
          rel="noopener noreferrer"
          className="transition-colors hover:text-foreground"
        >
          GitHub
        </a>
      </div>
    </footer>
  );
}
