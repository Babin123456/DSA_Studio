import { ClientOnly, Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { CustomSceneEditor } from "@/components/visualizations/CustomSceneEditor";

export const Route = createFileRoute("/visualizations/custom")({
  head: () => ({
    meta: [
      { title: "Custom Visualizations | DSA Studio" },
      { name: "description", content: "Build, explore, and save your own 2D and 3D scenes." },
    ],
  }),
  component: CustomVisualization,
});

function CustomVisualization() {
  return (
    <AppShell title="Custom Visualizations">
      <div className="mx-auto w-full max-w-[100rem] space-y-4 pb-8">
        <Button variant="ghost" size="sm" asChild>
          <Link to="/visualizations">
            <ArrowLeft /> Visualization Lab
          </Link>
        </Button>
        <header>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Custom Visualizations</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Build a scene with shapes and data structures, then explore it from different angles.
          </p>
        </header>
        <ClientOnly fallback={<p role="status">Opening the scene editor…</p>}>
          <CustomSceneEditor />
        </ClientOnly>
      </div>
    </AppShell>
  );
}
