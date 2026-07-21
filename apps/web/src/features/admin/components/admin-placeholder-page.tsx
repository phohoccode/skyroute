type AdminPlaceholderPageProps = Readonly<{
  description: string;
  title: string;
}>;

export function AdminPlaceholderPage({ description, title }: AdminPlaceholderPageProps) {
  return (
    <section aria-labelledby="admin-page-title" className="max-w-2xl">
      <p className="text-sm font-medium text-muted-foreground">Administration</p>
      <h1 className="mt-2 text-2xl font-semibold" id="admin-page-title">
        {title}
      </h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">{description}</p>
      <p className="mt-6 text-sm text-muted-foreground" role="status">
        This section is not available yet.
      </p>
    </section>
  );
}
