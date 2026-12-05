import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
export const contentJobStatus = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: admin, error: roleError } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (roleError) throw roleError;
  if (!admin) return null;
  const { data, error } = await context.supabase.from("content_job_control").select("paused_reason, resume_after, updated_at").eq("name", "daily-content").maybeSingle();
  if (error) throw error;
  return data;
});
export const resumeContentJob = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: admin, error: roleError } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (roleError || !admin) throw new Error("Administrator access required.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.from("content_job_control").update({ paused_reason: null, resume_after: null }).eq("name", "daily-content");
  if (error) throw error;
  return { ok: true };
});
