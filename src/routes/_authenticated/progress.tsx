import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Clock, Flame, ClipboardCheck } from "lucide-react";
import { dashboardQuery } from "@/services/dashboard";
import { fmtDuration, pct } from "@/lib/format";
import { Card, IconTile, PageHeader, ProgressBar, ProgressCard, SectionHeader, SegmentedTabs, EmptyState, LoadingState, ErrorState } from "@/components/rise/ui";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/progress")({
  head: () => ({ meta: [{ title: "Progress — Rise OS" }, { name: "description", content: "Track your growth and stay consistent." }, { property: "og:title", content: "Progress — Rise OS" }, { property: "og:description", content: "Track your growth and stay consistent." }] }),
  component: Progress,
});

const TABS = ["Overview", "Study", "Tasks", "Habits", "Goals"] as const;
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function Progress() {
  const { data: d, isLoading, error, refetch } = useQuery(dashboardQuery);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Overview");
  if (isLoading) return <LoadingState text="Loading progress..." />;
  if (error || !d) return <ErrorState onRetry={() => refetch()} />;

  const show = (...t: (typeof TABS)[number][]) => tab === "Overview" || t.includes(tab);
  const max = Math.max(1, ...d.weekly.map((w) => w.seconds));
  const peak = d.weekly.findIndex((w) => w.seconds === max && w.seconds > 0);
  const p = d.practice;
  const acc = pct(p.correct, p.attempted);
  const delta = p.week_attempted && p.prev_attempted ? pct(p.week_correct, p.week_attempted) - pct(p.prev_correct, p.prev_attempted) : null;

  return (
    <div className="space-y-4">
      <PageHeader title="Progress" subtitle="Track your growth and stay consistent." />
      <SegmentedTabs tabs={TABS} value={tab} onChange={setTab} />
      {show("Study") && (
        <div className="grid grid-cols-2 gap-2.5">
          <Card className="flex items-center gap-3 p-3.5"><IconTile icon={Clock} t="blue" size="lg" /><div className="min-w-0"><p className="text-[11px] text-muted-foreground">Study Time</p><p className="text-lg font-extrabold leading-tight">{fmtDuration(d.study_week_seconds)}</p><p className="text-[11px] text-muted-foreground">This week</p></div></Card>
          <Card className="flex items-center gap-3 p-3.5"><IconTile icon={Flame} t="orange" size="lg" /><div className="min-w-0"><p className="text-[11px] text-muted-foreground">Consistency</p><p className="text-lg font-extrabold leading-tight">{d.streak} {d.streak === 1 ? "day" : "days"}</p><p className="text-[11px] text-muted-foreground">Best {d.longest_streak} days</p></div></Card>
        </div>
      )}

      {show("Study") && (
        <Card>
          <SectionHeader title="Weekly Overview" />
          <div className="flex h-36 items-end justify-between gap-2 pt-5" role="img" aria-label="Study time per day this week">
            {d.weekly.map((w, i) => (
              <div key={w.day} className="flex flex-1 flex-col items-center gap-1.5">
                <div className="relative flex h-24 w-full max-w-7 items-end rounded-lg bg-muted">
                  {i === peak && <span className="absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md bg-tone-violet px-1.5 py-0.5 text-[9px] font-bold text-primary-foreground">{fmtDuration(w.seconds)}</span>}
                  <div className={cn("w-full rounded-lg", i === peak ? "bg-tone-violet" : "bg-tone-blue/70")} style={{ height: `${(w.seconds / max) * 100}%` }} />
                </div>
                <span className="text-[10px] text-muted-foreground">{DAYS[i]}</span>
              </div>
            ))}
          </div>
          {d.study_week_seconds === 0 && <p className="mt-2 text-center text-xs text-muted-foreground">No study time logged this week. Start the timer on Home.</p>}
        </Card>
      )}

      <div className="grid grid-cols-2 gap-2.5">
        {show("Tasks") && <ProgressCard label="Tasks" value={`${d.tasks_week.done}/${d.tasks_week.total}`} sub={`${pct(d.tasks_week.done, d.tasks_week.total)}% this week`} pct={pct(d.tasks_week.done, d.tasks_week.total)} t="mint" />}
        {show("Habits") && <ProgressCard label="Habits" value={`${d.habits_week.done}/${d.habits_week.expected}`} sub={`${pct(d.habits_week.done, d.habits_week.expected)}% this week`} pct={pct(d.habits_week.done, d.habits_week.expected)} t="orange" />}
        {show("Goals") && <ProgressCard label="Goals" value={`${d.goals_summary.done}/${d.goals_summary.total}`} sub={`${d.goals_summary.pct}% average`} pct={d.goals_summary.pct} t="violet" />}
        {show("Study") && <ProgressCard label="Practice Accuracy" value={`${acc}%`} sub={delta == null ? `${p.attempted} answered` : <span className={delta >= 0 ? "text-tone-mint" : "text-tone-rose"}>{delta >= 0 ? "+" : ""}{delta}% vs last week</span>} pct={acc} t="blue" />}
      </div>

      {show("Study") && (
        <section>
          <SectionHeader title="Weak Topics" />
          {d.weak_topics.length ? (
            <Card className="divide-y py-0">
              {d.weak_topics.map((w) => (
                <Link key={w.topic_id} to="/quiz" search={{ mode: "practice", topic: w.topic_id, count: 15 }} className="block py-3">
                  <p className="text-sm font-semibold">{w.topic}</p>
                  <div className="mt-1 flex items-center gap-3"><span className="w-24 shrink-0 truncate text-xs text-muted-foreground">{w.subject}</span><ProgressBar value={w.accuracy} t="rose" className="flex-1" /><span className="text-xs font-bold">{w.accuracy}%</span></div>
                </Link>
              ))}
            </Card>
          ) : <EmptyState title="No weak topics yet" text="Answer at least 3 questions in a topic to see your accuracy here." />}
        </section>
      )}

      {show("Study") && (
        <section>
          <SectionHeader title="Quiz & Mock History" />
          {d.recent_tests.length ? (
            <Card className="divide-y py-0">
              {d.recent_tests.map((r) => (
                <Link key={r.id} to="/quiz" search={{ mode: "daily", attempt: r.id }} className="flex items-center gap-3 py-3">
                  <IconTile icon={ClipboardCheck} t={r.test_type === "mock" ? "violet" : "blue"} size="sm" />
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{r.title}</p><p className="text-xs text-muted-foreground">{new Date(r.completed_at).toLocaleDateString()} • {r.correct} right, {r.wrong} wrong, {r.skipped} skipped</p></div>
                  <span className="text-sm font-bold">{Number(r.score)}/{r.total_marks}</span>
                </Link>
              ))}
            </Card>
          ) : <EmptyState title="No attempts yet" text="Take the Daily Quiz to see your results here." action={<Link to="/quiz" search={{ mode: "daily" }} className="text-sm font-semibold text-primary">Start Daily Quiz</Link>} />}
        </section>
      )}
    </div>
  );
}
