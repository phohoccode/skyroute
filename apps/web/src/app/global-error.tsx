'use client';

import { House, RefreshCw } from 'lucide-react';
import { useEffect } from 'react';

import { logClientError } from '@web/features/errors/client-error-logging';
import { getErrorReference } from '@web/features/errors/normalize-ui-error';

export default function GlobalError({
  error,
  reset,
}: Readonly<{ error: Error & { digest?: string }; reset(): void }>) {
  const referenceId = getErrorReference(error);

  useEffect(() => {
    logClientError({ category: 'UNKNOWN', path: 'global', referenceId });
  }, [referenceId]);

  return (
    <html lang="vi">
      <body>
        <main className="grid min-h-screen place-items-center bg-background px-4 py-10 text-foreground">
          <section
            aria-labelledby="global-error-title"
            className="w-full max-w-xl border-y py-10 text-center"
            role="alert"
          >
            <p className="text-sm font-semibold text-muted-foreground">Lỗi 500</p>
            <h1 className="mt-2 text-2xl font-semibold" id="global-error-title">
              Không thể khởi động SkyRoute
            </h1>
            <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted-foreground">
              Một sự cố không mong muốn đã làm gián đoạn ứng dụng. Vui lòng thử lại hoặc về trang
              chủ.
            </p>
            {referenceId ? (
              <p className="mt-4 break-all text-xs text-muted-foreground">
                Mã hỗ trợ: <span className="font-mono">{referenceId}</span>
              </p>
            ) : null}
            <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
              <button
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
                onClick={reset}
                type="button"
              >
                <RefreshCw aria-hidden="true" className="size-4" />
                Thử lại
              </button>
              {/* This fallback must remain usable when Next providers and routing have failed. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border px-4 text-sm font-medium"
                href="/"
              >
                <House aria-hidden="true" className="size-4" />
                Về trang chủ
              </a>
            </div>
          </section>
        </main>
      </body>
    </html>
  );
}
