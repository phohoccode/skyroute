import { Separator } from '@web/components/ui/separator';

export default function HomePage() {
  return (
    <main className="grid min-h-screen place-items-center bg-background p-6 text-foreground">
      <div className="w-full max-w-xs">
        <h1 className="text-2xl font-semibold">SkyRoute</h1>
        <Separator className="my-4" />
        <p className="text-sm text-muted-foreground">Drone Flight Planning</p>
      </div>
    </main>
  );
}
