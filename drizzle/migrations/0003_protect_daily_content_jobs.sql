CREATE TABLE public.content_job_control (name text PRIMARY KEY, lease_token uuid, lease_until timestamptz, paused_reason text, resume_after timestamptz, updated_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.content_job_control TO service_role;
GRANT SELECT ON public.content_job_control TO authenticated;
ALTER TABLE public.content_job_control ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin job read" ON public.content_job_control FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
INSERT INTO public.content_job_control(name) VALUES ('daily-content');
CREATE TABLE public.content_job_runs (run_date date PRIMARY KEY, stages jsonb NOT NULL DEFAULT '{}', updated_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.content_job_runs TO service_role;
GRANT SELECT ON public.content_job_runs TO authenticated;
ALTER TABLE public.content_job_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin run read" ON public.content_job_runs FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE OR REPLACE FUNCTION public.claim_content_job(p_token uuid, p_date date) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c content_job_control; s jsonb;
BEGIN
 SELECT * INTO c FROM content_job_control WHERE name='daily-content' FOR UPDATE;
 IF c.paused_reason IS NOT NULL AND (c.resume_after IS NULL OR c.resume_after > now()) THEN RETURN jsonb_build_object('acquired',false,'reason',c.paused_reason); END IF;
 IF c.lease_until > now() THEN RETURN jsonb_build_object('acquired',false,'reason','already_running'); END IF;
 UPDATE content_job_control SET lease_token=p_token, lease_until=now()+interval '15 minutes', paused_reason=NULL, resume_after=NULL, updated_at=now() WHERE name='daily-content';
 INSERT INTO content_job_runs(run_date) VALUES(p_date) ON CONFLICT DO NOTHING;
 SELECT stages INTO s FROM content_job_runs WHERE run_date=p_date;
 RETURN jsonb_build_object('acquired',true,'stages',s);
END $$;
CREATE OR REPLACE FUNCTION public.complete_content_stage(p_token uuid, p_date date, p_stage text, p_rows jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c content_job_control; s jsonb; r jsonb;
BEGIN
 SELECT * INTO c FROM content_job_control WHERE name='daily-content' FOR UPDATE;
 IF c.lease_token IS DISTINCT FROM p_token OR c.lease_until <= now() THEN RAISE EXCEPTION 'job lease lost'; END IF;
 SELECT stages INTO s FROM content_job_runs WHERE run_date=p_date FOR UPDATE;
 IF s ? p_stage THEN RETURN; END IF;
 IF jsonb_typeof(p_rows) <> 'array' THEN RAISE EXCEPTION 'invalid content'; END IF;
 IF p_stage='affairs' THEN
  IF jsonb_array_length(p_rows)>8 THEN RAISE EXCEPTION 'affairs batch exceeds 8'; END IF;
  FOR r IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
   INSERT INTO current_affairs(title,category,content,ssc_relevance,date,source) VALUES(r->>'title',r->>'category',r->>'content',r->>'ssc_relevance',p_date,r->>'source');
  END LOOP;
 ELSIF p_stage='questions' THEN
  IF jsonb_array_length(p_rows)>5 THEN RAISE EXCEPTION 'questions batch exceeds 5'; END IF;
  FOR r IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
   IF NOT EXISTS(SELECT 1 FROM topics WHERE id=(r->>'topic_id')::uuid AND subject_id=(r->>'subject_id')::uuid) THEN RAISE EXCEPTION 'topic subject mismatch'; END IF;
   IF NOT EXISTS(SELECT 1 FROM questions WHERE question=r->>'question') THEN
    INSERT INTO questions(subject_id,topic_id,question,option_a,option_b,option_c,option_d,correct_answer,explanation,difficulty,source) VALUES((r->>'subject_id')::uuid,(r->>'topic_id')::uuid,r->>'question',r->>'option_a',r->>'option_b',r->>'option_c',r->>'option_d',r->>'correct_answer',r->>'explanation',r->>'difficulty',r->>'source');
   END IF;
  END LOOP;
 ELSIF p_stage='notes' THEN
  IF jsonb_array_length(p_rows)>1 THEN RAISE EXCEPTION 'notes batch exceeds 1'; END IF;
  FOR r IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
   UPDATE topics SET notes=r->'notes' WHERE id=(r->>'topic_id')::uuid AND notes IS NULL;
  END LOOP;
 ELSE RAISE EXCEPTION 'invalid stage'; END IF;
 UPDATE content_job_runs SET stages=stages || jsonb_build_object(p_stage,jsonb_array_length(p_rows)),updated_at=now() WHERE run_date=p_date;
END $$;
CREATE OR REPLACE FUNCTION public.finish_content_job(p_token uuid, p_reason text DEFAULT NULL, p_resume_after timestamptz DEFAULT NULL) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 UPDATE content_job_control SET lease_token=NULL,lease_until=NULL,paused_reason=p_reason,resume_after=p_resume_after,updated_at=now() WHERE name='daily-content' AND lease_token=p_token;
$$;
REVOKE EXECUTE ON FUNCTION public.claim_content_job(uuid,date),public.complete_content_stage(uuid,date,text,jsonb),public.finish_content_job(uuid,text,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_content_job(uuid,date),public.complete_content_stage(uuid,date,text,jsonb),public.finish_content_job(uuid,text,timestamptz) TO service_role;
ALTER POLICY "auth read" ON public.questions TO authenticated USING (auth.uid() IS NOT NULL);
ALTER POLICY "auth read" ON public.tests TO authenticated USING (auth.uid() IS NOT NULL);