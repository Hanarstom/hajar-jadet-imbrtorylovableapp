import { cn } from "@/lib/utils";
import { useMediaUrl } from "@/lib/media";
import { presetAvatar } from "@/lib/avatars";

export function Avatar({
  src,
  name,
  className,
}: {
  src: string | null | undefined;
  name: string | null | undefined;
  className?: string;
}) {
  const preset = presetAvatar(src);
  const url = useMediaUrl(preset ? null : src);
  return (
    <span
      className={cn(
        "grid place-items-center overflow-hidden rounded-full border border-primary/30 bg-secondary font-semibold",
        className,
      )}
    >
      {preset ? (
        <span role="img" aria-label={`${name ?? "User"} avatar`} className="grid h-full w-full place-items-center text-[1.6em]" style={{ background: preset.bg }}>{preset.emoji}</span>
      ) : url ? (
        <img src={url} alt={`${name ?? "User"} avatar`} className="h-full w-full object-cover" />
      ) : (
        (name || "?").charAt(0).toUpperCase()
      )}
    </span>
  );
}
