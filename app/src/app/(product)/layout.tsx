import type { ReactNode } from "react";
import Link from "next/link";
import { PrivyProviders } from "@/components/PrivyProviders";
import { FavoritesProvider } from "@/components/FavoritesProvider";
import { InviteGateListener } from "@/components/InviteGateListener";
import { Toaster } from "@/components/ui/sonner";
import { LeaderboardNavLink } from "@/components/LeaderboardNavLink";
import { ContentLanguageSelect } from "@/components/ContentLanguageSelect";

/**
 * 产品站的 layout：页头 / 导航 / 主体 / 页脚，以及产品侧的 Provider 组合。
 *
 * `(product)` 是 route group，不参与 URL 构成——这里的每个子路由 URL
 * 与移动前逐字符一致。
 *
 * 只有这一层挂 `PrivyProviders`。harness 在 `(harness)` 下另有一套，
 * 两者永不嵌套（同 appId 的两个 PrivyProvider 实例会争抢同一批
 * `privy:` localStorage key，SDK 行为未定义）。
 */
export default function ProductLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="sticky top-0 z-20 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:gap-x-6">
          <Link href="/" className="flex items-center gap-2 font-mono text-sm font-semibold tracking-tight">
            <span className="inline-block h-2 w-2 rounded-full bg-accent" />
            FOMO<span className="text-muted">.poc</span>
          </Link>
          <nav className="order-3 flex w-full items-center gap-3 overflow-x-auto text-sm text-muted sm:order-none sm:w-auto sm:gap-4">
            <Link href="/" className="hover:text-foreground">
              Discover
            </Link>
            <Link href="/square?mode=token&lane=newest" className="hover:text-foreground">
              Square
            </Link>
            <LeaderboardNavLink />
            <Link href="/people" className="hover:text-foreground">
              People
            </Link>
            <Link href="/portfolio" className="hover:text-foreground">
              Portfolio
            </Link>
            <Link href="/limit-orders" className="hover:text-foreground">
              Limit orders
            </Link>
            <Link href="/deposit" className="hover:text-foreground">
              Deposit
            </Link>
            <Link href="/invite" className="hover:text-foreground">
              Invite
            </Link>
            <Link href="/push-test" className="whitespace-nowrap hover:text-foreground">
              推送测试
            </Link>
            <Link href="/settings" className="hover:text-foreground">
              Settings
            </Link>
            <Link href="/login" className="hover:text-foreground">
              Login
            </Link>
          </nav>
          <ContentLanguageSelect />
          <div className="ml-auto hidden text-xs text-muted lg:block">
            Powered by <span className="text-foreground/70">SmartX</span> · live WS feed
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-4">
        <PrivyProviders>
          <FavoritesProvider>
            <InviteGateListener />
            <Toaster />
            {children}
          </FavoritesProvider>
        </PrivyProviders>
      </main>
      <footer className="border-t border-border px-4 py-3 text-center text-xs text-muted">
        Proof of concept — not financial advice. Data via SmartX market API (test environment).
      </footer>
    </>
  );
}
