import { useState } from "react";
import { X } from "lucide-react";
import { AVATAR_GROUPS } from "@/lib/avatars";
import { Button } from "@/components/ui/button";

/** In-app avatar library; only the chosen preset id is saved. */
export function AvatarPicker({ current, saving, onPick, onClose }: { current: string | null; saving: boolean; onPick: (id: string) => void; onClose: () => void }) {
  const [group, setGroup] = useState(AVATAR_GROUPS[0]!.key);
  const items = AVATAR_GROUPS.find((g) => g.key === group)?.items ?? [];
  return (
    <div dir="rtl" role="dialog" aria-label="اختر صورتك" className="fixed inset-0 z-50 grid place-items-end bg-background/80 sm:place-items-center">
      <div className="glass w-full max-w-md rounded-t-2xl p-4 sm:rounded-2xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold">اختر صورتك</h2>
          <Button size="icon" variant="ghost" aria-label="إغلاق" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>
        <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
          {AVATAR_GROUPS.map((g) => (
            <Button key={g.key} size="sm" variant={g.key === group ? "default" : "secondary"} className="shrink-0 rounded-full" onClick={() => setGroup(g.key)}>{g.label}</Button>
          ))}
        </div>
        <div className="grid max-h-[50vh] grid-cols-6 gap-2 overflow-y-auto">
          {items.map((a) => (
            <button key={a.id} type="button" disabled={saving} aria-label={`أفاتار ${a.emoji}`} onClick={() => onPick(a.id)}
              className={`grid aspect-square place-items-center rounded-full text-2xl ${current === `preset:${a.id}` ? "ring-3 ring-primary" : ""}`} style={{ background: a.bg }}>
              {a.emoji}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
