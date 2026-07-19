export default function DashboardPage() {
  return (
    <section aria-labelledby="workspace-heading" className="max-w-2xl">
      <p className="text-sm font-medium text-primary">Workspace</p>
      <h1 className="mt-2 text-2xl font-semibold" id="workspace-heading">
        Flight planning workspace
      </h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        Your protected workspace is ready. Operational planning screens will be added with their
        corresponding MVP modules.
      </p>
    </section>
  );
}
