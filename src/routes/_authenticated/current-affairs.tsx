import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, EmptyState, Card } from "@/components/rk/ui";

export const Route = createFileRoute("/_authenticated/current-affairs")({
  head: () => ({ meta: [{ title: "Articles & Current Affairs — Rise OS" }, { name: "description", content: "Daily current affairs and short explainers." }, { property: "og:title", content: "Articles & Current Affairs — Rise OS" }, { property: "og:description", content: "Daily current affairs and short explainers." }] }),
  component: Page,
});

function Page() {
  const q = useQuery({
    queryKey: ["current-affairs"],
    queryFn: async () => {
      const { data, error } = await supabase.from("current_affairs").select("id, title, category, content, ssc_relevance, date, source").order("date", { ascending: false }).limit(40);
      if (error) throw error;
      return data;
    },
  });
  return (
    <div className="space-y-3">
      <PageHeader title="Articles & Current Affairs" subtitle="Updated every morning." />
      {q.isLoading && <p className="text-sm text-muted-foreground">Loading today's news...</p>}
      {q.isError && <p className="text-sm text-destructive">Something went wrong. Please try again.</p>}
      {q.data && !q.data.length && <EmptyState title="No current affairs yet" text="New items arrive every morning." />}
      {q.data?.map((a) => (
        <Card key={a.id} className="p-4">
          <p className="text-xs font-semibold text-primary">{a.category} • {a.date}</p>
          <h2 className="mt-1 font-bold">{a.title}</h2>
          <p className="mt-1 text-sm">{a.content}</p>
          {a.ssc_relevance && <p className="mt-2 text-xs text-muted-foreground">Why it matters: {a.ssc_relevance}</p>}
          {a.source?.startsWith("https://") && <a href={a.source} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs font-semibold text-primary">Read source</a>}
        </Card>
      ))}
    </div>
  );
}
