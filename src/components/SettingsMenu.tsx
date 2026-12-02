import { Settings, Moon, Sun, MessageCircle } from "lucide-react";
import { Link } from '@tanstack/react-router';
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTheme } from "@/hooks/useTheme";
import { useSession } from "@/hooks/useSession";
import { lovable } from "@/integrations/lovable/index";
import { GoogleLogo } from "@/components/GoogleButton";
import { toast } from "sonner";

/** Settings menu with the dark / light mode switch. */
export function SettingsMenu() {
  const { mode, toggle } = useTheme();
  const { user } = useSession();
  const googleLinked = !!user?.identities?.some((i) => i.provider === "google");
  async function linkGoogle() {
    if (!user?.email) return;
    if (!window.confirm(`اختر في Google نفس البريد: ${user.email}\nبهذا يرتبط Gmail بحسابك الحالي وتبقى بياناتك كما هي. اختيار بريد مختلف يفتح حسابًا آخر.`)) return;
    const result = await lovable.auth.signInWithOAuth("google", { redirect_uri: window.location.origin, extraParams: { login_hint: user.email, prompt: "select_account" } });
    if (result.error) toast.error("تعذر ربط Google");
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="rounded-full" aria-label="الإعدادات">
          <Settings className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48 text-right">
        <DropdownMenuLabel>الإعدادات</DropdownMenuLabel>
        <DropdownMenuItem asChild><Link to="/chat" className="gap-2"><MessageCircle className="h-4 w-4" />المحادثات الخاصة</Link></DropdownMenuItem>
        {user && (
          <DropdownMenuItem disabled={googleLinked} onClick={() => void linkGoogle()} className="gap-2">
            <GoogleLogo /> {googleLinked ? "Gmail مرتبط بحسابك" : "ربط Gmail بحسابي"}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={toggle} className="gap-2 font-semibold">
          {mode === "dark" ? (
            <>
              <Sun className="h-4 w-4 text-primary" /> الوضع النهاري
            </>
          ) : (
            <>
              <Moon className="h-4 w-4 text-primary" /> الوضع الليلي
            </>
          )}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
