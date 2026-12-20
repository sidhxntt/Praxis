import { Button } from "@/components/ui/button";

export default function App() {
  return (
    <main className="grid min-h-screen place-items-center bg-background px-gutter text-foreground">
      <div className="text-center">
        <h1 className="type-display">{{projectName}}</h1>
        <p className="my-4 type-body-lg text-muted-foreground">Built with Praxis Flow.</p>
        <Button>Get started</Button>
      </div>
    </main>
  );
}
