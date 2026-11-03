import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { generateDailyContent } from "@/lib/content.server";

export const Route = createFileRoute("/api/public/jobs/daily-content")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        try {
          const result = await generateDailyContent();
          return Response.json(result, { status: result.ok ? 200 : 500 });
        } catch (e) {
          console.error("[daily-content] failed", e);
          return Response.json({ ok: false, error: "daily_content_failed" }, { status: 500 });
        }
      },
    },
  },
});
