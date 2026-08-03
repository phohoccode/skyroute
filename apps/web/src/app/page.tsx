import {
  BatteryCharging,
  ClipboardCheck,
  FileClock,
  Gauge,
  MapPinned,
  Plane,
  Route,
  ShieldCheck,
} from 'lucide-react';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';

import { LandingActions } from '@web/features/landing/components/landing-actions';
import { OperationalDisclaimer } from '@web/features/landing/components/operational-disclaimer';
import {
  SOCIAL_IMAGE,
  indexRobots,
  noIndexRobots,
  siteConfig,
  type SiteConfig,
} from '@web/lib/site-config';

const landingTitle = 'Lập kế hoạch và đánh giá chuyến bay drone';
const landingMetadataTitle = `SkyRoute - ${landingTitle}`;
const landingDescription =
  'Lập lộ trình, kiểm tra pin, thời tiết, địa hình và khu vực hạn chế trước chuyến bay với SkyRoute.';

export function createLandingMetadata(config: SiteConfig): Metadata {
  return {
    alternates: { canonical: '/' },
    description: landingDescription,
    openGraph: {
      description: landingDescription,
      images: [
        {
          alt: SOCIAL_IMAGE.alt,
          height: SOCIAL_IMAGE.height,
          url: SOCIAL_IMAGE.path,
          width: SOCIAL_IMAGE.width,
        },
      ],
      locale: config.locale,
      siteName: config.name,
      title: landingMetadataTitle,
      type: 'website',
      url: '/',
    },
    robots: config.allowIndexing ? indexRobots : noIndexRobots,
    title: landingMetadataTitle,
    twitter: {
      card: 'summary_large_image',
      description: landingDescription,
      images: [SOCIAL_IMAGE.path],
      title: landingMetadataTitle,
    },
  };
}

export function createWebsiteStructuredData(config: SiteConfig) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    description: config.description,
    inLanguage: 'vi',
    name: config.name,
    url: config.url.toString(),
  } as const;
}

export const metadata: Metadata = createLandingMetadata(siteConfig);

const values = [
  {
    description:
      'Kết hợp drone và pin đã chọn với lộ trình theo lịch, sau đó tính quãng đường, thời lượng, thời gian bay treo và mức dự phòng.',
    Icon: Route,
    title: 'Lập kế hoạch theo bối cảnh vận hành',
  },
  {
    description:
      'Xem xét giao cắt khu vực hạn chế, dữ liệu thời tiết và địa hình, vấn đề chặn, cảnh báo, mức tin cậy và mức sẵn sàng.',
    Icon: ShieldCheck,
    title: 'Hiểu rõ từng phát hiện',
  },
  {
    description: 'Lưu dữ liệu và kết quả của từng lần phân tích để xem lại khi cần.',
    Icon: FileClock,
    title: 'Lưu lịch sử quyết định',
  },
  {
    description:
      'Ghi nhật ký chuyến bay thủ công hoặc từ CSV và so sánh giá trị dự đoán với kết quả thực tế đã xác nhận cùng trạng thái chất lượng.',
    Icon: Gauge,
    title: 'So sánh dự đoán với thực tế',
  },
] as const;

const workflow = [
  ['Thêm thông tin drone', 'Khai báo drone, cấu hình, dung lượng pin, sức khỏe và số chu kỳ.'],
  [
    'Thiết lập lộ trình',
    'Đặt điểm xuất phát, các điểm hành trình, tốc độ, độ cao, thời gian bay treo và lịch dự kiến.',
  ],
  [
    'Chạy phân tích',
    'Dùng lộ trình đã lưu để đánh giá pin, thời tiết, địa hình và khu vực hạn chế.',
  ],
  [
    'Xem báo cáo',
    'Kiểm tra vấn đề chặn, cảnh báo, mức tin cậy, nguồn dữ liệu và các điều kiện cần xem xét trước khi quyết định.',
  ],
  [
    'Ghi nhận chuyến bay',
    'Ghi lại quãng đường, thời gian và mức dùng pin thực tế mà không tự động tin cậy nhật ký chất lượng thấp.',
  ],
] as const;

export default function HomePage() {
  const structuredData = JSON.stringify(createWebsiteStructuredData(siteConfig)).replaceAll(
    '<',
    '\\u003c',
  );

  return (
    <div className="min-h-screen bg-background text-foreground">
      <script dangerouslySetInnerHTML={{ __html: structuredData }} type="application/ld+json" />
      <a
        className="sr-only z-50 bg-background px-4 py-2 focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
        href="#main-content"
      >
        Chuyển đến nội dung chính
      </a>
      <header className="absolute inset-x-0 top-0 z-20 border-b border-white/25 text-white">
        <nav
          aria-label="Điều hướng công khai"
          className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8"
        >
          <Link className="motion-control flex items-center gap-2 font-semibold" href="/">
            <Plane aria-hidden="true" className="size-5" />
            SkyRoute
          </Link>
          <div className="hidden items-center gap-5 text-sm md:flex">
            <a className="motion-control hover:underline" href="#capabilities">
              Khả năng
            </a>
            <a className="motion-control hover:underline" href="#workflow">
              Quy trình
            </a>
            <a className="motion-control hover:underline" href="#responsibility">
              Trách nhiệm
            </a>
          </div>
          <LandingActions compact inverse />
        </nav>
      </header>

      <main id="main-content">
        <section className="relative flex h-[calc(100svh-3rem)] min-h-96 max-h-[46rem] items-end overflow-hidden bg-slate-950 text-white">
          <Image
            alt="Toàn cảnh khu vực khảo sát ven biển với drone đang bay"
            className="object-cover object-center"
            fill
            priority
            sizes="100vw"
            src="/images/skyroute-hero-aerial.png"
          />
          <div aria-hidden="true" className="absolute inset-0 bg-slate-950/55" />
          <div className="relative mx-auto w-full max-w-7xl px-4 pb-12 pt-28 sm:px-6 sm:pb-16 lg:px-8">
            <div className="motion-page-enter max-w-3xl">
              <p className="text-sm font-semibold uppercase text-blue-200">
                Lập kế hoạch bay drone
              </p>
              <h1 className="mt-3 text-4xl font-semibold sm:text-5xl lg:text-6xl">SkyRoute</h1>
              <p className="mt-5 max-w-2xl text-lg leading-8 text-slate-100 sm:text-xl">
                Lập kế hoạch bay drone với đầy đủ thông tin về lộ trình, thời lượng pin, khu vực hạn
                chế, thời tiết, địa hình và các quy tắc an toàn.
              </p>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-200 sm:text-base">
                Thiết lập lộ trình trực quan, xem thông tin cần thiết trước chuyến bay và lưu kế
                hoạch để quản lý, chỉnh sửa hoặc sử dụng lại khi cần. SkyRoute là công cụ hỗ trợ lập
                kế hoạch và quản lý chuyến bay, không tự động phê duyệt hoặc điều khiển drone.
              </p>
              <div className="mt-7">
                <LandingActions inverse />
              </div>
            </div>
          </div>
        </section>

        <section className="border-b" id="capabilities">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold text-primary">
                Thông tin cần thiết trước chuyến bay
              </p>
              <h2 className="mt-2 text-3xl font-semibold">Hiểu rõ kế hoạch trước khi bay</h2>
              <p className="mt-3 leading-7 text-muted-foreground">
                SkyRoute kết hợp lộ trình, thông tin drone, dữ liệu bên ngoài và các cảnh báo dựa
                trên quy tắc. Mọi kết quả đều là thông tin hỗ trợ, không phải điều chắc chắn.
              </p>
            </div>
            <div className="mt-10 grid border-y sm:grid-cols-2 lg:grid-cols-4">
              {values.map(({ description, Icon, title }) => (
                <article className="border-b p-5 sm:border-r lg:border-b-0" key={title}>
                  <Icon aria-hidden="true" className="size-5 text-primary" />
                  <h3 className="mt-4 font-semibold">{title}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="border-b bg-card" id="workflow">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
            <div className="grid gap-10 lg:grid-cols-[18rem_minmax(0,1fr)]">
              <div>
                <p className="text-sm font-semibold text-primary">Quy trình lập kế hoạch</p>
                <h2 className="mt-2 text-3xl font-semibold">
                  Từ thiết lập drone đến chuyến bay thực tế
                </h2>
                <div className="mt-5 flex gap-3 text-muted-foreground">
                  <MapPinned aria-hidden="true" className="size-5 shrink-0" />
                  <p className="text-sm leading-6">
                    Phân tích có thể kết thúc với vấn đề chặn hoặc yêu cầu xem xét lại. SkyRoute
                    không tự đánh dấu kế hoạch là Sẵn sàng.
                  </p>
                </div>
              </div>
              <ol className="grid gap-0 border-y">
                {workflow.map(([title, description], index) => (
                  <li
                    className="grid gap-3 border-b py-5 last:border-b-0 sm:grid-cols-[3rem_1fr]"
                    key={title}
                  >
                    <span className="font-mono text-sm text-primary">0{index + 1}</span>
                    <div>
                      <h3 className="font-semibold">{title}</h3>
                      <p className="mt-1 text-sm leading-6 text-muted-foreground">{description}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        <section className="border-b" id="responsibility">
          <div className="mx-auto grid max-w-7xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:px-8">
            <OperationalDisclaimer />
            <div className="border-y py-5">
              <BatteryCharging aria-hidden="true" className="size-5 text-primary" />
              <h2 className="mt-4 text-xl font-semibold">Kết quả chỉ mang tính tham khảo</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Các thông tin như mức tiêu thụ pin, thời gian bay, quãng đường, điều kiện thời tiết
                và địa hình được ước tính dựa trên dữ liệu hiện có và thông tin bạn cung cấp. Kết
                quả thực tế có thể thay đổi tùy theo điều kiện môi trường, thiết bị và quá trình vận
                hành.
              </p>

              <ClipboardCheck aria-hidden="true" className="mt-6 size-5 text-primary" />
              <h3 className="mt-3 font-semibold">Người vận hành chịu trách nhiệm cuối cùng</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Trước mỗi chuyến bay, hãy kiểm tra các quy định hiện hành, giấy phép cần thiết, khu
                vực hạn chế bay, điều kiện thời tiết và hướng dẫn từ nhà sản xuất. SkyRoute chỉ hỗ
                trợ lập kế hoạch và cung cấp thông tin, không thay thế quyết định của người vận
                hành.
              </p>
            </div>
          </div>
        </section>

        <section className="bg-slate-950 text-white">
          <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-14 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-semibold">Bắt đầu lập kế hoạch bay</h2>
              <p className="mt-2 text-sm leading-6 text-slate-300">
                Bắt đầu với drone và pin, sau đó lưu lộ trình cùng kết quả phân tích để xem lại khi
                cần.
              </p>
            </div>
            <LandingActions inverse />
          </div>
        </section>
      </main>

      <footer className="border-t bg-background">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-8 text-sm text-muted-foreground sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
          <p>SkyRoute | Hỗ trợ lập kế hoạch bay drone và đánh giá rủi ro.</p>
          <nav aria-label="Điều hướng cuối trang" className="flex flex-wrap gap-5">
            <a className="motion-control hover:text-foreground" href="#capabilities">
              Khả năng
            </a>
            <a className="motion-control hover:text-foreground" href="#workflow">
              Quy trình
            </a>
            <a className="motion-control hover:text-foreground" href="#responsibility">
              Trách nhiệm
            </a>
            <Link className="motion-control hover:text-foreground" href="/login">
              Đăng nhập
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
