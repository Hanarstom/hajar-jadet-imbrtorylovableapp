import { createFileRoute } from "@tanstack/react-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Layout } from "@/components/Layout";
import { PostCard, POST_SELECT, type FeedPost } from "@/components/PostCard";
import { SponsoredSlot } from "@/components/SponsoredSlot";
import { InfiniteScrollTrigger } from "@/components/InfiniteScrollTrigger";
import { useSession } from "@/hooks/useSession";


const REELS_PAGE_SIZE = 9;

export const Route = createFileRoute("/reels")({
  head: () => ({
    meta: [
      { title: "الريلز — Jadit" },
      {
        name: "description",
        content:
          "شاهد الريلز العمودية وتفاعل مع صانعي المحتوى في Jadit.",
      },
      { property: "og:title", content: "ريلز Jadit" },
      {
        property: "og:description",
        content: "ريلز عمودية من مجتمع Jadit.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Reels,
});

function Reels() {
  const { user } = useSession();

  const reels = useInfiniteQuery({
    queryKey: ["reels"],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await supabase
        .from("posts")
        .select(POST_SELECT)
        .not("video_url", "is", null)
        .order("created_at", { ascending: false })
        .range(pageParam, pageParam + REELS_PAGE_SIZE - 1);
      if (error) throw error;
      return (data ?? []) as unknown as FeedPost[];
    },
    getNextPageParam: (lastPage, pages) =>
      lastPage.length === REELS_PAGE_SIZE ? pages.length * REELS_PAGE_SIZE : undefined,
  });
  const reelPosts = reels.data?.pages.flat() ?? [];

  return (
    <Layout immersive>
      <div className="reels-stream" aria-label="الريلز">
        {reels.isLoading && <p className="text-sm text-muted-foreground">جارٍ تحميل الريلز…</p>}
        {reelPosts.map((post, i) => (
          <div key={post.id} className="reel-slide">
            <PostCard post={post} currentUserId={user?.id} variant="reel" />
            <SponsoredSlot id={`reels-${i}`} />
          </div>
        ))}
        {reelPosts.length === 0 && !reels.isLoading && (
          <p className="text-sm text-muted-foreground">لا ريلز بعد.</p>
        )}

        <InfiniteScrollTrigger
          hasMore={!!reels.hasNextPage}
          loading={reels.isFetchingNextPage}
          onLoadMore={() => void reels.fetchNextPage()}
        />
      </div>
    </Layout>
  );
}
