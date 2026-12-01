import { createServerFn } from '@tanstack/react-start';
import { setResponseHeader } from '@tanstack/react-start/server';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

// The caller's RPC atomically consumes the image before privileged file access.
// No reusable image URL or storage read permission is given to either client.
export const openChatImage = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ message: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const { data: path, error } = await context.supabase.rpc('chat_consume_image', { _message: data.message });
    if (error || !path) throw new Error('الصورة غير متاحة أو فُتحت سابقًا');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: blob, error: downloadError } = await supabaseAdmin.storage.from('chat-attachments').download(path);
    if (downloadError || !blob) throw new Error('تعذر فتح الصورة؛ انتهت فرصة المشاهدة');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    await supabaseAdmin.storage.from('chat-attachments').remove([path]);
    return { image: `data:image/jpeg;base64,${btoa(binary)}` };
  });