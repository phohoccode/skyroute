import { CloudSun, MapPinned, Navigation, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { cn } from '@web/lib/utils';

type AuthPageLayoutProps = Readonly<{
  children: ReactNode;
  compact?: boolean;
  description: string;
  heading: string;
}>;

const productHighlights = [
  {
    description: 'Xây dựng lộ trình và kiểm tra khu vực hạn chế trên bản đồ.',
    icon: MapPinned,
    title: 'Lập kế hoạch theo tuyến bay',
  },
  {
    description: 'Đối chiếu pin, thời tiết và địa hình theo dữ liệu hiện có.',
    icon: CloudSun,
    title: 'Tổng hợp dữ liệu vận hành',
  },
  {
    description: 'Ghi rõ cảnh báo, giả định và cơ sở của kết quả phân tích.',
    icon: ShieldCheck,
    title: 'Đánh giá có thể truy vết',
  },
] as const;

function BrandMark() {
  return (
    <Link
      aria-label="Về trang chủ SkyRoute"
      className="motion-control inline-flex w-fit items-center gap-3 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      href="/"
    >
      <span className="grid size-10 place-items-center rounded-md bg-primary text-primary-foreground">
        <Navigation aria-hidden="true" className="size-5" />
      </span>
      <span>
        <span className="block text-lg font-semibold leading-5 text-foreground">SkyRoute</span>
        <span className="block text-xs text-muted-foreground">Lập kế hoạch bay drone</span>
      </span>
    </Link>
  );
}

function BrandPanel() {
  return (
    <aside className="hidden min-h-[100svh] flex-col overflow-hidden border-r bg-muted/40 px-10 py-8 lg:flex xl:px-14 xl:py-10">
      <BrandMark />
      <div className="mt-12 max-w-xl">
        <p className="text-sm font-medium text-primary">Không gian lập kế hoạch chuyến bay</p>
        <h2 className="mt-3 text-3xl font-semibold leading-tight text-foreground xl:text-4xl">
          Chuẩn bị lộ trình với dữ liệu và cảnh báo rõ ràng.
        </h2>
        <p className="mt-4 max-w-lg text-base leading-7 text-muted-foreground">
          SkyRoute hỗ trợ tổng hợp các yếu tố cần xem xét trước chuyến bay. Người vận hành vẫn chịu
          trách nhiệm kiểm tra điều kiện thực tế và quy định áp dụng.
        </p>
      </div>
      <ul className="mt-9 grid max-w-xl gap-5" aria-label="Khả năng chính của SkyRoute">
        {productHighlights.map((item) => {
          const Icon = item.icon;

          return (
            <li className="flex gap-3" key={item.title}>
              <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-md border bg-background text-primary">
                <Icon aria-hidden="true" className="size-4" />
              </span>
              <span>
                <span className="block text-sm font-semibold text-foreground">{item.title}</span>
                <span className="mt-1 block text-sm leading-5 text-muted-foreground">
                  {item.description}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

export function AuthPageLayout({
  children,
  compact = false,
  description,
  heading,
}: AuthPageLayoutProps) {
  return (
    <main
      className="min-h-[100svh] bg-background lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(28rem,0.95fr)]"
      data-testid="auth-shell"
    >
      <BrandPanel />
      <div
        className={cn(
          'flex min-h-[100svh] items-center justify-center px-4 py-8 sm:px-6 lg:px-10',
          compact ? 'lg:py-6' : 'lg:py-10',
        )}
      >
        <div className="motion-page-enter w-full max-w-[30rem]">
          <div className="mb-8 lg:hidden">
            <BrandMark />
            <p className="mt-4 max-w-md text-sm leading-6 text-muted-foreground">
              Lập kế hoạch lộ trình với dữ liệu pin, thời tiết, địa hình và cảnh báo có thể truy
              vết.
            </p>
          </div>
          <section
            aria-labelledby="auth-heading"
            className={cn(
              'w-full rounded-lg border bg-card p-6 shadow-sm sm:p-8',
              compact && 'sm:p-7',
            )}
          >
            <p className="text-sm font-medium text-primary">Tài khoản SkyRoute</p>
            <h1
              className="mt-2 text-2xl font-semibold leading-tight text-foreground"
              id="auth-heading"
            >
              {heading}
            </h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
            <div className={cn(compact ? 'mt-5' : 'mt-6')}>{children}</div>
          </section>
          <p className="mt-5 text-center text-xs leading-5 text-muted-foreground">
            Kết quả hỗ trợ lập kế hoạch, không thay thế đánh giá của người vận hành.
          </p>
        </div>
      </div>
    </main>
  );
}
