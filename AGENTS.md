<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Presentation architecture
- Keep the shared social-video theme in `src/styles.css` and apply semantic tokens through existing presentation components; this preserves behavior and keeps light/dark surfaces consistent.
- UI-only redesigns must leave handlers, queries, hooks, routes, media activation thresholds and advertising scripts unchanged; visual previews are references, never a source of new content or features.

## Shared posts
- Admin announcements use the separate public `/terms` route linked from profiles, with paginated reads and periodic refresh of `platform_ads`; keep home free of this component and preserve the admin write flow.
- Keep the home feed inclusive of text and video posts and periodically refresh its existing query; members viewing an open feed must also receive new public text posts without changing publishing or advertising behavior.

## Phone notifications
- Background notifications use standard Web Push (public/push-sw.js, VAPID keys derived from WEB_PUSH_KEY_SEED); database triggers call /api/public/web-push on the published URL with a per-event secret, so no third-party push account is needed.

## Private chat
- Keep chat under the authenticated chat route with exact-ID discovery; private IDs, friendships, blocks and message mutations are authorized by database RPCs rather than client-supplied identity, so public profiles never expose chat IDs.
- Reuse push_events, notifications and the existing Web Push endpoint for targeted chat alerts; verify recipient and blocks again at delivery to avoid stale or misdirected notifications.
- Chat uses participant-scoped Realtime with paginated reads and polling fallback; sender deletion clears stored message content for both participants without changing public post behavior.
- Rich messages extend the existing message table and RPCs; atomic reply insertion avoids linking a reply to the wrong concurrent message.
- Chat attachments live in a private bucket: audio reads require an unblocked accepted friendship, and view-once images use an atomic recipient RPC followed by server delivery and removal so no reusable image URL is exposed.
- Chat uses private per-user data-free doorbells, authenticated typing RPCs, and owner-scoped per-conversation appearance/nickname settings to avoid leaking private activity.
- Scale every existing banner slot proportionally through the shared advertising component; preserve provider scripts and native creative ratios because a genuinely wide slim placement requires provider-issued ad code.
- Voice calls use the existing participant-authorized call_signals RPC/table for WebRTC signaling and the existing targeted Web Push route; do not add a separate call notification backend.
- Floating chat heads live inside the app shell, reuse existing chat queries/RPCs, and never expose message content on the avatar bubble.

## Google sign-in
- Google uses the managed Lovable OAuth helper; linking relies on same verified email merging into the existing account, so no duplicate accounts or manual identity linking.

## Private-space completion
- Mount the private-space provider above calls and routes; keep unlock tokens in memory and revoke them on lock so private reads and call alerts share one gate.
- Read hidden lists, pages and old quotes through token-checked owner RPCs, never through the normal message query; retain the original friendships and attachments.
- Scrub hidden chat notifications again at push delivery and suppress named incoming-call panels outside the unlocked space to prevent cached events revealing peers.
- Record completed shares with the owner-authorized RPC and expose only aggregate counts in the reel interface.
