import { useEffect, useRef, useState } from "react";
import { Play, Pause, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { claimReel, releaseReel, subscribeReel } from "@/lib/videoBus";
import type { Platform } from "@/lib/neon";


/**
 * Single-audio reel player.
 * - The iframe mounts only while this reel is the active one, so scrolling away
 *   fully stops the previous video and its sound.
 * - Instagram embeds get a replay control (and remount on every activation) so a
 *   finished reel can be watched again here instead of pushing the viewer to Instagram.
 */
export function ReelFrame({
  postId,
  embed,
  platform,
  title,
  onVisibleTwoSeconds,
  immersive = false,
}: {
  immersive?: boolean;
  postId: string;
  embed: string;
  platform: Platform | null;
  title: string;
  onVisibleTwoSeconds?: () => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);
  const [replayKey, setReplayKey] = useState(0);
  const counted = useRef(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const [muted, setMuted] = useState(true);
  const [controls, setControls] = useState(true);
  const [paused, setPaused] = useState(false);
  const touchStart = useRef<number | undefined>(undefined);
  const swiped = useRef(false);
  useEffect(() => { if (!active) { setPaused(false); return; } if (!immersive || !controls) return; const timer = window.setTimeout(() => setControls(false), 3000); return () => window.clearTimeout(timer); }, [active, immersive, controls]);
  function togglePlayback() { const next = !paused; setPaused(next); frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func: next ? "pauseVideo" : "playVideo", args: [] }), "https://www.youtube.com"); }
  function toggleMute() {
    const next = !muted; setMuted(next);
    if (platform === 'youtube') frame.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: next ? 'mute' : 'unMute', args: [] }), 'https://www.youtube.com');
  }
  const playerUrl = platform === 'youtube' ? `${embed}&enablejsapi=1&controls=${immersive ? 0 : 1}` : embed;


  useEffect(() => {
    const unsub = subscribeReel((id) => setActive(id === postId));
    return () => {
      unsub();
    };
  }, [postId]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    let timer: number | undefined;
    let watchTimer: number | undefined;
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry && entry.isIntersecting && entry.intersectionRatio >= 0.6) {
          claimReel(postId);
          if (onVisibleTwoSeconds) {
            timer ??= window.setTimeout(() => onVisibleTwoSeconds(), 2000);
          }
          // Real 3 seconds inside the reel before it counts towards the activity meter.
          if (!counted.current) {
            watchTimer ??= window.setTimeout(() => {
              counted.current = true;
              void supabase.rpc("register_reel_watch", { _post_id: postId });
            }, 3000);
          }
        } else {
          releaseReel(postId);
          if (timer) {
            window.clearTimeout(timer);
            timer = undefined;
          }
          if (watchTimer) {
            window.clearTimeout(watchTimer);
            watchTimer = undefined;
          }
        }
      },
      { threshold: [0, 0.6, 1] },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      releaseReel(postId);
      if (timer) window.clearTimeout(timer);
      if (watchTimer) window.clearTimeout(watchTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postId]);


  // Instagram/TikTok embeds sometimes post an "ended" style message — reset on it.
  useEffect(() => {
    if (platform !== "instagram") return;
    function onMsg(e: MessageEvent) {
      const raw = typeof e.data === "string" ? e.data : JSON.stringify(e.data ?? "");
      if (/ended|finish|complete/i.test(raw)) setReplayKey((k) => k + 1);
    }
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [platform]);

  return (
    <div
      ref={wrapRef}
      className={`reel-frame relative overflow-hidden bg-secondary ${immersive ? "reel-frame-immersive" : "rounded-lg"}`}
      data-controls={controls}
      data-platform={platform}
    >
      {active ? (
        <iframe
          key={`${postId}-${replayKey}`}
          ref={frame}
          src={playerUrl}
          onLoad={() => { if (!muted && platform === "youtube") frame.current?.contentWindow?.postMessage(JSON.stringify({event:"command",func:"unMute",args:[]}), "https://www.youtube.com"); }}
          title={title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          loading="lazy"
          className="aspect-[9/16] w-full border-0"
        />
      ) : (
        <Button variant="ghost"
          type="button"
          onClick={() => claimReel(postId)}
          className="grid aspect-[9/16] w-full place-items-center bg-secondary/50"
          aria-label="تشغيل الريل"
        >
          <span className="grid h-16 w-16 place-items-center rounded-full border border-border bg-background/70 text-foreground">
            <Play className="h-7 w-7" />
          </span>
        </Button>
      )}

      {immersive && active && <>
        <Button variant="ghost" aria-label={paused ? 'متابعة الريل' : 'إيقاف الريل'} className="reel-controls-toggle" onClick={togglePlayback}>{paused ? <Play className="h-5 w-5" /> : <Pause className="h-5 w-5" />}</Button>
        {platform === 'youtube' && <Button variant="ghost" size="icon" className="reel-mute" aria-label={muted ? 'تشغيل صوت الريل' : 'كتم صوت الريل'} onClick={toggleMute}>{muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}</Button>}
        <div className="reel-tap-surface" onClick={() => { if (!swiped.current) setControls(v => !v); swiped.current = false; }} onTouchStart={e => { touchStart.current = e.touches[0]?.clientY; swiped.current = false; }} onTouchEnd={e => { const touch = e.changedTouches[0]; const start = touchStart.current; touchStart.current = undefined; if (!touch || start === undefined) return; const delta = start - touch.clientY; if (Math.abs(delta) > 45) { swiped.current = true; const item = wrapRef.current?.closest('.reel-slide'); const target = delta > 0 ? item?.nextElementSibling : item?.previousElementSibling; if (target?.classList.contains('reel-slide')) target.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' }); } }} />
      </>}
      {platform === "instagram" && active && (
        <Button variant="ghost"
          type="button"
          onClick={() => setReplayKey((k) => k + 1)}
          className="absolute bottom-2 left-2 z-10 flex items-center gap-1 rounded-full border border-primary/40 bg-background/85 px-3 py-1.5 text-xs font-bold text-primary"
        >
          <RotateCcw className="h-4 w-4" /> إعادة التشغيل هنا
        </Button>
      )}
    </div>
  );
}
