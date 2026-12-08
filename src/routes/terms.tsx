import { createFileRoute } from "@tanstack/react-router";
import { InfoPage } from "@/components/rk/PublicLayout";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms — Rise OS" },
      { name: "description", content: "By using Rise OS you agree to use it for personal exam preparation. Please don't copy or redistribute the questions or content." },
      { property: "og:title", content: "Terms — Rise OS" },
      { property: "og:description", content: "By using Rise OS you agree to use it for personal exam preparation. Please don't copy or redistribute the questions or content." },
    ],
  }),
  component: TermsPage,
});

function TermsPage() {
  return (
    <InfoPage title="Terms">
      <p>By using Rise OS you agree to use it for personal exam preparation. Please don't copy or redistribute the questions or content.</p>
      <p className="text-muted-foreground">We may update features and content over time to improve the service.</p>
    </InfoPage>
  );
}
