import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Eye, EyeOff, Loader2, ShieldCheck } from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo, Card } from "@/components/rk/ui";

function GoogleIcon() {
  return <svg className="size-5" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M21.6 12.23c0-.71-.06-1.39-.18-2.05H12v3.88h5.38a4.6 4.6 0 0 1-2 3.02v2.51h3.24c1.89-1.74 2.98-4.31 2.98-7.36ZM12 22c2.7 0 4.97-.9 6.63-2.41l-3.24-2.51c-.9.6-2.04.95-3.39.95-2.6 0-4.81-1.76-5.6-4.13H3.07v2.58A10 10 0 0 0 12 22ZM6.4 13.9a6 6 0 0 1 0-3.8V7.52H3.07a10 10 0 0 0 0 8.96L6.4 13.9ZM12 5.97c1.47 0 2.79.5 3.82 1.5l2.87-2.87A10 10 0 0 0 3.07 7.52L6.4 10.1c.79-2.37 3-4.13 5.6-4.13Z" /></svg>;
}
export const Route = createFileRoute("/auth")({
  validateSearch: z.object({ mode: z.enum(["login", "signup"]).optional() }),
  head: () => ({ meta: [
    { title: "Sign in or create an account — Rise OS" },
    { name: "description", content: "Continue your SSC CGL preparation with Google or email and password." },
    { property: "og:title", content: "Sign in — Rise OS" },
    { property: "og:description", content: "Your study progress, saved securely in one account." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }), component: AuthPage,
});
function AuthPage() {
  const { mode: m } = Route.useSearch();
  const [mode, setMode] = useState<"login" | "signup">(m ?? "login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState<"email" | "google" | null>(null);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  useEffect(() => {
    let active = true;
    const goHome = () => { if (active) void navigate({ to: "/home", replace: true }); };
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && (event === "SIGNED_IN" || event === "INITIAL_SESSION")) goHome();
    });
    void supabase.auth.getUser().then(({ data }) => { if (data.user) goHome(); });
    return () => { active = false; data.subscription.unsubscribe(); };
  }, [navigate]);
  useEffect(() => { setMode(m ?? "login"); setError(""); }, [m]);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (busy) return;
    setBusy("email"); setError("");
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: window.location.origin, data: { name: name.trim() } } });
        if (error) throw error;
        if (!data.session) setError("Your account was created, but sign-in needs confirmation. Please check your email.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : "";
      setError(/already registered/i.test(message) ? "This email already has an account. Please sign in." : /invalid login|invalid credentials/i.test(message) ? "Incorrect email or password. Please try again." : /rate|too many/i.test(message) ? "Too many attempts. Please wait a little and try again." : "We couldn't sign you in. Please check your connection and try again.");
    } finally { setBusy(null); }
  }
  async function signInWithGoogle() {
    if (busy) return; setBusy("google"); setError("");
    try {
      const result = await lovable.auth.signInWithOAuth("google", { redirect_uri: window.location.origin, extraParams: { prompt: "select_account" } });
      if (result.error) { setError("Google sign-in wasn't completed. Please allow the sign-in window and try again."); return; }
      if (result.redirected) return;
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user) { setError("Google didn't finish signing you in. Please try again."); return; }
      await navigate({ to: "/home", replace: true });
    } catch { setError("Google sign-in couldn't connect. Please try again."); }
    finally { setBusy(null); }
  }
  return <main className="flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-8">
    <Link to="/" aria-label="Rise OS home" className="mb-6"><Logo className="h-24 sm:h-28" /></Link>
    <Card className="w-full max-w-sm p-6 sm:p-7">
      <div className="mb-6 grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" aria-label="Account options">
        <Button variant={mode === "login" ? "secondary" : "ghost"} disabled={!!busy} aria-pressed={mode === "login"} onClick={() => { setMode("login"); setError(""); }}>Sign in</Button>
        <Button variant={mode === "signup" ? "secondary" : "ghost"} disabled={!!busy} aria-pressed={mode === "signup"} onClick={() => { setMode("signup"); setError(""); }}>Sign up</Button>
      </div>
      <h1 className="text-xl font-bold">{mode === "login" ? "Welcome back" : "Your next chapter starts here"}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{mode === "login" ? "Pick up where you left off." : "Create your account and start preparing."}</p>
      <Button variant="outline" className="mt-6 h-12 w-full gap-3" disabled={!!busy} onClick={signInWithGoogle}>
        {busy === "google" ? <Loader2 className="size-5 animate-spin" /> : <GoogleIcon />}{busy === "google" ? "Connecting to Google…" : "Continue with Google"}
      </Button>
      <div className="my-5 flex items-center gap-3"><span className="h-px flex-1 bg-border" /><span className="text-xs text-muted-foreground">or continue with email</span><span className="h-px flex-1 bg-border" /></div>
      <form onSubmit={submit} className="space-y-4">
        {mode === "signup" && <div className="space-y-2"><Label htmlFor="name">Full name</Label><Input id="name" required autoComplete="name" maxLength={120} value={name} onChange={e => setName(e.target.value)} className="h-11" /></div>}
        <div className="space-y-2"><Label htmlFor="email">Email address</Label><Input id="email" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} className="h-11" /></div>
        <div className="space-y-2"><div className="flex items-center justify-between"><Label htmlFor="pw">Password</Label>{mode === "login" && <Link to="/forgot-password" className="text-xs font-medium text-primary">Forgot password?</Link>}</div>
          <div className="relative"><Input id="pw" type={showPassword ? "text" : "password"} minLength={6} autoComplete={mode === "login" ? "current-password" : "new-password"} required value={password} onChange={e => setPassword(e.target.value)} className="h-11 pr-12" /><Button type="button" variant="ghost" size="icon" className="absolute right-1 top-0.5 size-10" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</Button></div>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" className="h-11 w-full" disabled={!!busy}>{busy === "email" && <Loader2 className="mr-2 size-4 animate-spin" />}{busy === "email" ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}</Button>
      </form>
      <p className="mt-5 text-center text-xs leading-relaxed text-muted-foreground">By continuing, you agree to our <Link to="/terms" className="underline">Terms</Link> and <Link to="/privacy" className="underline">Privacy Policy</Link>.</p>
    </Card>
    <p className="mt-5 flex items-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="size-4" />Your progress stays with you.</p>
  </main>;
}
