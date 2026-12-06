import { useState } from "react";
import { Plus, X, Trash2, Play } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar } from "@/components/Avatar";
import { useMediaUrl } from "@/lib/media";
import { detectPlatform, extractYouTubeId, reelEmbedUrl } from "@/lib/neon";
import { useSession } from "@/hooks/useSession";

type StoryRow = {
  id: string;
  user_id: string;
  body: string;
  image_url: string | null;
  embed_url: string | null;
  created_at: string;
  profiles: { username: string; display_name: string; avatar_url: string | null } | null;
};

/** Only YouTube and Instagram links are accepted for statuses. */
export function storyEmbed(url: string | null | undefined) {
  const platform = detectPlatform(url);
  if (platform !== "youtube" && platform !== "instagram") return null;
  const src = reelEmbedUrl(url);
  if (!src) return null;
  return { platform, src: platform === "youtube" ? src.replace("mute=1", "mute=0") : src };
}

function StoryThumb({ s }: { s: StoryRow }) {
  const yt = s.embed_url ? extractYouTubeId(s.embed_url) : null;
  if (yt) return <span className="relative block aspect-[3/4] w-24"><img src={`https://i.ytimg.com/vi/${yt}/hqdefault.jpg`} alt="" loading="lazy" className="h-full w-full object-cover" /><Play className="absolute inset-0 m-auto h-5 w-5 fill-current text-destructive-foreground" /></span>;
  if (s.embed_url) return <span className="grid aspect-[3/4] w-24 place-items-center bg-secondary text-xs font-bold text-primary">Reel</span>;
  return <Avatar src={s.image_url ?? s.profiles?.avatar_url} name={s.profiles?.display_name} className="aspect-[3/4] w-24 rounded-lg border-0 text-sm" />;
}

function StoryViewer({ story, onClose, canDelete, onDelete }: { story: StoryRow; onClose: () => void; canDelete: boolean; onDelete: () => void }) {
  const img = useMediaUrl(story.image_url);
  const embed = storyEmbed(story.embed_url);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-background/90 p-4">
      <div className="glass relative w-full max-w-sm overflow-hidden rounded-3xl p-5">
        <Button variant="ghost" size="icon"
          type="button"
          aria-label="Close story"
          onClick={onClose}
          className="absolute right-3 top-3 z-10 rounded-full bg-background/70 p-1.5"
        >
          <X className="h-4 w-4" />
        </Button>
        <div className="flex items-center gap-2">
          <Avatar
            src={story.profiles?.avatar_url}
            name={story.profiles?.display_name}
            className="h-9 w-9 text-sm"
          />
          <div>
            <p className="text-sm font-semibold leading-tight">{story.profiles?.display_name}</p>
            <p className="text-xs text-muted-foreground">
              {new Date(story.created_at).toLocaleTimeString()}
            </p>
          </div>
        </div>
        {embed && (
          <iframe
            src={embed.src}
            title="Status video"
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
            className="mt-4 aspect-[9/16] max-h-[65vh] w-full rounded-2xl border-0 bg-secondary"
          />
        )}
        {story.embed_url && !embed && <p className="mt-4 text-sm text-muted-foreground">لا يمكن عرض هذا المحتوى هنا.</p>}
        {img && (
          <img
            src={img}
            alt="Story"
            className="mt-4 aspect-square w-full rounded-2xl object-cover"
          />
        )}
        {story.body && <p className="mt-4 whitespace-pre-wrap text-sm">{story.body}</p>}
        {canDelete && <Button size="sm" variant="destructive" className="mt-4" onClick={onDelete}><Trash2 className="h-4 w-4" /> حذف الحالة</Button>}
      </div>
    </div>
  );
}

export function Stories() {
  const { user } = useSession();
  const qc = useQueryClient();
  const [composing, setComposing] = useState(false);
  const [body, setBody] = useState("");
  const [link, setLink] = useState("");
  const [active, setActive] = useState<StoryRow | null>(null);

  const stories = useQuery({
    queryKey: ["stories"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("stories")
        .select(
          "id, user_id, body, image_url, embed_url, created_at, profiles(username, display_name, avatar_url)",
        )
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data ?? []) as unknown as StoryRow[];
    },
  });

  const publish = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Sign in to add a story");
      const url = link.trim();
      if (url && !storyEmbed(url)) throw new Error("الرابط غير صالح — استخدم رابط فيديو يوتيوب أو ريلز إنستغرام");
      const { error } = await supabase
        .from("stories")
        .insert({ user_id: user.id, body: body.trim(), embed_url: url || null });
      if (error) throw error;
    },
    onSuccess: () => {
      setBody("");
      setLink("");
      setComposing(false);
      toast.success("تم نشر الحالة");
      qc.invalidateQueries({ queryKey: ["stories"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("stories").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      setActive(null);
      toast.success("تم حذف الحالة");
      qc.invalidateQueries({ queryKey: ["stories"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const preview = storyEmbed(link.trim());

  return (
    <section dir="rtl" className="stories-band pb-1 pt-0">
      <div className="flex items-center justify-between px-1 pb-2">
        <h2 className="text-base font-bold text-foreground">
          القصص · Stories
        </h2>
        
      </div>

      <div className="flex gap-2 overflow-x-auto pb-2">
        {user && (
          <Button variant="ghost"
            type="button"
            onClick={() => setComposing((v) => !v)}
            className="h-auto w-24 shrink-0 flex-col items-center gap-1 p-0"
          >
            <span className="grid aspect-[3/4] w-24 place-items-center rounded-lg border border-border bg-secondary text-primary">
               <span className="flex flex-col items-center gap-3"><Avatar src={null} name="Jadit" className="h-10 w-10"/><Plus className="h-6 w-6"/></span>
            </span>
            <span className="truncate text-xs font-semibold text-foreground">إنشاء حالة</span>
          </Button>
        )}
        {stories.data?.map((s) => (
          <Button variant="ghost"
            key={s.id}
            type="button"
            onClick={() => setActive(s)}
            className="h-auto w-24 shrink-0 flex-col items-center gap-1 p-0"
          >
            <span className="block overflow-hidden rounded-lg border border-border">
              <StoryThumb s={s} />
            </span>
            <span className="w-24 truncate text-center text-xs text-muted-foreground">
              {s.profiles?.display_name || s.profiles?.username}
            </span>
          </Button>
        ))}
        {stories.data?.length === 0 && !user && (
          <p className="py-3 text-xs text-muted-foreground">No stories yet.</p>
        )}
      </div>

      {composing && user && (
        <form
          className="mt-3 space-y-2 border-t border-border pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (body.trim() || link.trim()) publish.mutate();
          }}
        >
          <Input
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Story text…"
            maxLength={200}
          />
          <Input
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="رابط فيديو يوتيوب أو ريلز إنستغرام (اختياري)"
            inputMode="url"
            dir="ltr"
          />
          {link.trim() && !preview && <p className="text-xs text-destructive">الرابط غير صالح أو لا يسمح بالعرض داخل المنصة.</p>}
          {preview && <iframe src={reelEmbedUrl(link.trim()) ?? ""} title="معاينة" className="mx-auto aspect-[9/16] h-64 rounded-xl border-0 bg-secondary" />}
          <div className="flex items-center gap-2">
            <Button type="submit" size="sm" disabled={publish.isPending}>
              Share story
            </Button>
          </div>
        </form>
      )}

      {active && <StoryViewer story={active} onClose={() => setActive(null)} canDelete={active.user_id === user?.id} onDelete={() => { if (confirm("حذف هذه الحالة؟")) remove.mutate(active.id); }} />}
    </section>
  );
}
