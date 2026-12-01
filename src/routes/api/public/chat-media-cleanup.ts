import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

export const Route = createFileRoute('/api/public/chat-media-cleanup')({
  server: { handlers: { POST: async ({ request }) => {
    const parsed = z.object({ id: z.string().uuid(), secret: z.string().length(64) }).safeParse(await request.json().catch(() => null));
    if (!parsed.success) return new Response('bad request', { status: 400 });
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: job } = await supabaseAdmin.from('chat_cleanup_jobs').select('secret,created_at').eq('id', parsed.data.id).maybeSingle();
    if (!job || job.secret !== parsed.data.secret || Date.parse(job.created_at) < Date.now() - 86400000) return new Response('forbidden', { status: 403 });
    const { data: paths, error } = await supabaseAdmin.rpc('chat_cleanup_paths');
    if (error) return new Response('retry later', { status: 503 });
    if (paths?.length) {
      const { error: removeError } = await supabaseAdmin.storage.from('chat-attachments').remove(paths);
      if (removeError) return new Response('retry later', { status: 503 });
    }
    await supabaseAdmin.from('chat_cleanup_jobs').delete().eq('id', parsed.data.id);
    return Response.json({ removed: paths?.length ?? 0 }, { headers: { 'Cache-Control': 'no-store' } });
  } } },
});