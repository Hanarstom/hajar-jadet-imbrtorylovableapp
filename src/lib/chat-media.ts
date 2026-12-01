import { supabase } from '@/integrations/supabase/client';
import { MAX_ATTACHMENT_BYTES } from './chat-message-rules';

export async function sendChatMessage(input: { friendship: string; kind?: 'text' | 'audio' | 'view_once' | 'reel'; body?: string; path?: string; duration?: number; reel?: string; reply?: string }) {
  const { data, error } = await supabase.rpc('chat_send', {
    _friendship: input.friendship, _kind: input.kind ?? 'text',
    ...(input.body ? { _body: input.body } : {}), ...(input.path ? { _path: input.path } : {}),
    ...(input.duration !== undefined ? { _duration: input.duration } : {}),
    ...(input.reel ? { _reel: input.reel } : {}), ...(input.reply ? { _reply: input.reply } : {}),
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function uploadChatAttachment(user: string, friendship: string, blob: Blob) {
  if (blob.size > MAX_ATTACHMENT_BYTES) throw new Error('الحد الأقصى للملف 5 ميغابايت');
  const mime = blob.type.split(';')[0] ?? '';
  const ext = mime === 'image/jpeg' ? 'jpg' : mime === 'audio/mp4' ? 'm4a' : mime === 'audio/ogg' ? 'ogg' : 'webm';
  const path = `${user}/${friendship}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from('chat-attachments').upload(path, blob, { contentType: mime, upsert: false });
  if (error) throw new Error('تعذر رفع الملف؛ حاول مجددًا');
  return path;
}

export async function compressChatImage(file: File) {
  if (!file.type.startsWith('image/')) throw new Error('اختر صورة من الاستوديو');
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) { bitmap.close(); throw new Error('تعذر معالجة الصورة'); }
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close();
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('تعذر ضغط الصورة')), 'image/jpeg', 0.78));
}