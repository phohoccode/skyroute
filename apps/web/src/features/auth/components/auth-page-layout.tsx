import type { ReactNode } from 'react';

type AuthPageLayoutProps = Readonly<{
  children: ReactNode;
  description: string;
  heading: string;
}>;

export function AuthPageLayout({ children, description, heading }: AuthPageLayoutProps) {
  return (
    <main className="grid min-h-screen place-items-center bg-muted/50 p-4 sm:p-6">
      <section
        aria-labelledby="auth-heading"
        className="w-full max-w-md rounded-lg border bg-card p-6 shadow-sm sm:p-8"
      >
        <p className="text-sm font-medium text-primary">SkyRoute</p>
        <h1 className="mt-2 text-2xl font-semibold" id="auth-heading">
          {heading}
        </h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
        <div className="mt-6">{children}</div>
      </section>
    </main>
  );
}
