import { createFileRoute } from "@tanstack/react-router";
import { InfoPage } from "@/components/rk/PublicLayout";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "About Rise OS" },
      { name: "description", content: "Rise OS is your personal command center for study, productivity and self-development. Plan your day, build habits, track goals, learn with practice and mock tests, and get help from Max, all in one place." },
      { property: "og:title", content: "About Rise OS" },
      { property: "og:description", content: "Rise OS is your personal command center for study, productivity and self-development. Plan your day, build habits, track goals, learn with practice and mock tests, and get help from Max, all in one place." },
    ],
  }),
  component: AboutPage,
});

function AboutPage() {
  return (
    <InfoPage title="About Rise OS">
      <p>Rise OS is your personal command center for study, productivity and self-development. Plan your day, build habits, track goals, learn with practice and mock tests, and get help from Max, all in one place.</p>
      <p className="text-muted-foreground">Our principle is simple: accuracy over quantity, clarity over complexity, and practice over passive reading.</p>
    </InfoPage>
  );
}
