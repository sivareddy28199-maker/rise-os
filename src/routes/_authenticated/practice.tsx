import { createFileRoute, redirect } from "@tanstack/react-router";

// Old path kept so saved links land on the working Learn hub.
export const Route = createFileRoute("/_authenticated/practice")({
  beforeLoad: () => { throw redirect({ to: "/learn", replace: true }); },
});
