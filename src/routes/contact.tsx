import { createFileRoute } from "@tanstack/react-router";
import { InfoPage } from "@/components/rk/PublicLayout";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { title: "Contact — Rise OS" },
      { name: "description", content: "Have a question, found an error in a question, or want to suggest a feature? Email us at support@riseos.app." },
      { property: "og:title", content: "Contact — Rise OS" },
      { property: "og:description", content: "Have a question, found an error in a question, or want to suggest a feature? Email us at support@riseos.app." },
    ],
  }),
  component: ContactPage,
});

function ContactPage() {
  return (
    <InfoPage title="Contact">
      <p>Have a question, found an error in a question, or want to suggest a feature? Email us at support@riseos.app.</p>
      <p className="text-muted-foreground">You can also use the Report button on any question inside the app.</p>
    </InfoPage>
  );
}
