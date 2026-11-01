import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { User, ChevronRight, Target, LayoutGrid, Moon, Bell, Sparkles, Database, Workflow, Info, LogOut } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { profileQuery } from "@/lib/data";
import { useTheme } from "@/lib/theme";
import { useRiseMutation, must } from "@/services/dashboard";
import { Card, PageHeader, ProfileRow, PrimaryButton, LoadingState, ErrorState } from "@/components/rise/ui";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/_authenticated/profile")({
  head: () => ({ meta: [{ title: "Profile — Rise OS" }, { name: "description", content: "Manage your account and preferences." }, { property: "og:title", content: "Profile — Rise OS" }, { property: "og:description", content: "Manage your account and preferences." }] }),
  component: Profile,
});

type Form = { name: string; target_exam: string; target_year: number; study_goal: string };

async function exportData() {
  const tables = ["tasks", "habits", "habit_logs", "goals", "study_sessions", "notes", "test_attempts", "study_progress"] as const;
  const out: Record<string, unknown> = { exported_at: new Date().toISOString() };
  for (const t of tables) out[t] = await must(supabase.from(t).select("*"));
  const url = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `rise-os-backup-${new Date().toISOString().slice(0, 10)}.json` });
  a.click();
  URL.revokeObjectURL(url);
}

function Profile() {
  const p = useQuery(profileQuery);
  const nav = useNavigate();
  const qc = useQueryClient();
  const { theme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<Form>({ name: "", target_exam: "SSC CGL", target_year: 2027, study_goal: "" });
  useEffect(() => { if (p.data && open) setF({ name: p.data.name, target_exam: p.data.target_exam, target_year: p.data.target_year, study_goal: p.data.study_goal ?? "" }); }, [p.data, open]);
  const save = useRiseMutation(async (v: Form) => {
    if (!v.name.trim()) throw new Error("check constraint");
    await must(supabase.from("profiles").update({ name: v.name.trim(), target_exam: v.target_exam.trim() || "SSC CGL", target_year: v.target_year, study_goal: v.study_goal.trim() || null }).eq("id", p.data!.id).select("id").single());
    await qc.invalidateQueries({ queryKey: ["profile"] });
  }, { success: "Profile saved" });
  const backup = useRiseMutation(exportData, { success: "Backup downloaded" });

  if (p.isLoading) return <LoadingState text="Loading profile..." />;
  if (p.error || !p.data) return <ErrorState onRetry={() => p.refetch()} />;
  const nextTheme = theme === "light" ? "dark" : theme === "dark" ? "system" : "light";
  const soon = (what: string) => () => toast(`${what} isn't available yet`, { description: "This setting will appear once it's connected." });

  return (
    <div className="space-y-4">
      <PageHeader title="Profile" subtitle="Manage your account and preferences." />
      <button type="button" onClick={() => setOpen(true)} className="block w-full text-left">
        <Card className="flex items-center gap-3">
          <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-full bg-secondary text-primary">
            {p.data.avatar_url ? <img src={p.data.avatar_url} alt="" className="size-full object-cover" /> : <User className="size-6" aria-hidden />}
          </span>
          <div className="min-w-0 flex-1"><p className="truncate font-bold">{p.data.name || "Add your name"}</p><p className="truncate text-sm text-muted-foreground">{p.data.email}</p></div>
          <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
        </Card>
      </button>
      <Card className="divide-y overflow-hidden p-0">
        <ProfileRow icon={Target} title="Study Goals" subtitle={p.data.study_goal || "Set your study goal"} onClick={() => setOpen(true)} />
        <ProfileRow icon={LayoutGrid} title="Subjects & Preferences" subtitle={`${p.data.target_exam} • ${p.data.target_year}`} onClick={() => setOpen(true)} />
        <ProfileRow icon={Moon} title="Appearance" value={theme[0]!.toUpperCase() + theme.slice(1)} onClick={() => setTheme(nextTheme)} />
        <ProfileRow icon={Bell} title="Notifications" subtitle="Not available yet" onClick={soon("Notifications")} />
        <ProfileRow icon={Sparkles} title="AI Settings" subtitle="Max uses Lovable AI • no settings yet" onClick={soon("AI settings")} />
        <ProfileRow icon={Database} title="Data & Backup" subtitle={backup.isPending ? "Preparing..." : "Download all your data"} onClick={() => backup.mutate(undefined)} />
        <ProfileRow icon={Workflow} title="Automation & Integrations" subtitle="Not available yet" onClick={soon("Integrations")} />
      </Card>
      <Card className="divide-y overflow-hidden p-0">
        <ProfileRow icon={Info} title="About Rise OS" value="v1.0.0" />
        <ProfileRow icon={LogOut} title="Log Out" danger onClick={async () => { await supabase.auth.signOut(); qc.clear(); nav({ to: "/auth" }); }} />
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader><DialogTitle>Edit profile</DialogTitle><DialogDescription>Your email is {p.data.email}.</DialogDescription></DialogHeader>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(f, { onSuccess: () => setOpen(false) }); }}>
            <div className="space-y-1.5"><Label htmlFor="pf-name">Name</Label><Input id="pf-name" required maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5"><Label htmlFor="pf-exam">Target exam</Label><Input id="pf-exam" maxLength={40} value={f.target_exam} onChange={(e) => setF({ ...f, target_exam: e.target.value })} /></div>
              <div className="space-y-1.5"><Label htmlFor="pf-year">Target year</Label><Input id="pf-year" type="number" min={2024} max={2035} value={f.target_year} onChange={(e) => setF({ ...f, target_year: Number(e.target.value) })} /></div>
            </div>
            <div className="space-y-1.5"><Label htmlFor="pf-goal">Study goal</Label><Input id="pf-goal" maxLength={200} placeholder="e.g. 4 hours a day, 150+ in Tier-I" value={f.study_goal} onChange={(e) => setF({ ...f, study_goal: e.target.value })} /></div>
            <PrimaryButton type="submit" className="w-full" disabled={save.isPending || !f.name.trim()}>{save.isPending ? "Saving..." : "Save"}</PrimaryButton>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
