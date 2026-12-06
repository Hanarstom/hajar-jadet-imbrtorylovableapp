import { useEffect, useRef, useState } from "react";
import { captureReferralFromUrl } from "@/lib/fingerprint";
import { Link, useNavigate } from "@tanstack/react-router";
import { Search, LogOut, BarChart3, Bell } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSession } from "@/hooks/useSession";
import { BottomNav } from "@/components/BottomNav";
import { usePresenceHeartbeat } from "@/hooks/usePresence";
import { useNotificationAlerts } from "@/hooks/useNotificationAlerts";
import { useWebPush } from "@/hooks/useWebPush";
import { SettingsMenu } from "@/components/SettingsMenu";
import { TextPostFab } from "@/components/TextPostFab";
import { usePrivateSpace } from "@/components/chat/PrivateSpace";
import { SEARCH_HOLD_MS } from "@/lib/chat-space-rules";
import { SocialBar } from "@/components/SocialBar";

export const PLATFORM_NAME = "منصة حجر الجاديت الإمبراطوري";

export function Layout({ children, immersive = false }: { children: React.ReactNode; immersive?: boolean }) {
  const { user } = useSession();
  const navigate = useNavigate();
  const { openGate } = usePrivateSpace();
  const hold = useRef<number | undefined>(undefined);
  const cancelHold = () => window.clearTimeout(hold.current);
  useEffect(() => () => window.clearTimeout(hold.current), []);
  const [term, setTerm] = useState("");
  useEffect(() => captureReferralFromUrl(), []);
  usePresenceHeartbeat();
  useNotificationAlerts();
  useWebPush();

  async function signOut() {
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className={`min-h-screen bg-background text-foreground ${immersive ? "reels-shell" : "social-shell"}`}>
      <header className="sticky top-0 z-20 border-b border-border bg-background/95 backdrop-blur-md">
        <div className="mx-auto max-w-3xl px-4 py-3">
          <div dir="rtl" className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:gap-4">
            <Link to="/" className="flex min-w-0 items-center gap-2">
              <img src="/icon-192.png" alt="" className="hidden h-9 w-9 shrink-0 rounded-lg sm:block" />
              <span className="block min-w-0 font-bold leading-relaxed text-primary">
                <span className="block text-xl">Jadit</span><span className="hidden text-xs sm:block">{PLATFORM_NAME}</span>
              </span>
            </Link>
            <div className="platform-header-tools flex shrink-0 items-center gap-0.5 sm:gap-1">
            <Button asChild variant="ghost" size="sm" className="rounded-full">
              <Link to="/notifications" aria-label="الإشعارات">
                <Bell className="h-4 w-4 text-destructive" />
              </Link>
            </Button>
            <SettingsMenu />
            <Button asChild variant="ghost" size="sm" className="rounded-full">
              <Link to="/earnings" aria-label="تحقيق الشروط">
                <BarChart3 className="h-4 w-4" />
              </Link>
            </Button>
            {user ? (
              <Button
                variant="ghost"
                size="sm"
                className="rounded-full"
                onClick={signOut}
                aria-label="خروج"
              >
                <LogOut className="h-4 w-4" />
              </Button>
            ) : (
              <Button asChild size="sm" className="rounded-full bg-foreground font-bold text-background hover:bg-foreground/90">
                <Link to="/auth">دخول</Link>
              </Button>
            )}
            </div>
          </div>

          <form
            dir="rtl"
            className="relative mt-3 flex items-center gap-3 rounded-full border border-border bg-secondary px-4 py-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              navigate({ to: "/friends" });
            }}
          >
            <span aria-hidden="true" className="absolute inset-y-0 left-0 w-10 touch-none" onPointerDown={e => { e.preventDefault(); hold.current = window.setTimeout(() => openGate(), SEARCH_HOLD_MS); }} onPointerUp={cancelHold} onPointerLeave={cancelHold} onPointerCancel={cancelHold} onContextMenu={e => e.preventDefault()} />
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
            <Input
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="ابحث في المنصة"
              className="h-8 border-0 bg-transparent p-0 text-base focus-visible:ring-0"
            />
          </form>
        </div>
      </header>
      <main className={immersive ? "platform-main reels-main" : "platform-main mx-auto max-w-3xl px-3 pb-44 pt-3 sm:px-6"}>{children}</main>
      {!immersive && <TextPostFab />}
      <SocialBar />
      <BottomNav />
    </div>
  );
}
