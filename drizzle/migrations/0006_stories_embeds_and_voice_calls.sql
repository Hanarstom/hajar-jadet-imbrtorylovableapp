ALTER TABLE public.stories ADD COLUMN IF NOT EXISTS embed_url text;
ALTER TABLE public.stories ALTER COLUMN expires_at SET DEFAULT 'infinity'::timestamptz;
UPDATE public.stories SET expires_at='infinity'::timestamptz WHERE expires_at IS NULL OR expires_at < 'infinity'::timestamptz;

CREATE TABLE public.call_signals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  call_id uuid NOT NULL,
  from_id uuid NOT NULL,
  to_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('offer','answer','ice','end','reject','busy')),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX call_signals_to_idx ON public.call_signals(to_id, created_at);
GRANT SELECT ON public.call_signals TO authenticated;
GRANT ALL ON public.call_signals TO service_role;
ALTER TABLE public.call_signals ENABLE ROW LEVEL SECURITY;
CREATE POLICY call_signals_participants ON public.call_signals FOR SELECT TO authenticated USING (auth.uid() = to_id OR auth.uid() = from_id);
ALTER PUBLICATION supabase_realtime ADD TABLE public.call_signals;

CREATE FUNCTION public.send_call_signal(_to uuid, _call uuid, _kind text, _payload jsonb DEFAULT '{}'::jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE u uuid := auth.uid(); fid uuid; e uuid;
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'not signed in'; END IF;
  IF _kind NOT IN ('offer','answer','ice','end','reject','busy') THEN RAISE EXCEPTION 'bad kind'; END IF;
  IF octet_length(_payload::text) > 20000 THEN RAISE EXCEPTION 'payload too large'; END IF;
  SELECT id INTO fid FROM public.chat_friendships
   WHERE status='accepted' AND ((requester_id=u AND recipient_id=_to) OR (requester_id=_to AND recipient_id=u)) LIMIT 1;
  IF fid IS NULL THEN RAISE EXCEPTION 'not friends'; END IF;
  IF EXISTS (SELECT 1 FROM public.chat_blocks WHERE (blocker_id=u AND blocked_id=_to) OR (blocker_id=_to AND blocked_id=u)) THEN RAISE EXCEPTION 'blocked'; END IF;
  IF _kind='offer' AND (SELECT count(*) FROM public.call_signals WHERE from_id=u AND kind='offer' AND created_at > now()-interval '1 minute') >= 5 THEN RAISE EXCEPTION 'too many calls'; END IF;
  DELETE FROM public.call_signals WHERE created_at < now()-interval '1 hour';
  INSERT INTO public.call_signals(call_id,from_id,to_id,kind,payload) VALUES(_call,u,_to,_kind,_payload);
  IF _kind='offer' AND EXISTS(SELECT 1 FROM public.push_subscriptions WHERE user_id=_to) THEN
    INSERT INTO public.push_events(kind,actor_id,recipient_id,chat_id) VALUES('call',u,_to,fid) RETURNING id INTO e;
    INSERT INTO public.push_deliveries(event_id,subscription_id) SELECT e,id FROM public.push_subscriptions WHERE user_id=_to;
    PERFORM net.http_post(url:='https://hajar-jadet-imbrtorylovableapp.lovable.app/api/public/web-push',body:=(SELECT jsonb_build_object('eventId',id,'secret',secret) FROM public.push_events WHERE id=e),timeout_milliseconds:=10000);
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.send_call_signal(uuid,uuid,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_call_signal(uuid,uuid,text,jsonb) TO authenticated;