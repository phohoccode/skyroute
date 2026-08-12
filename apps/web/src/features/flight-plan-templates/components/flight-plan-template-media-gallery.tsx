'use client';

import { Images } from 'lucide-react';
import { useState } from 'react';

import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@web/components/ui/dialog';

import type { FlightPlanTemplateMedia } from '../types';

export function FlightPlanTemplateMediaGallery({
  gallery,
}: Readonly<{ gallery: readonly FlightPlanTemplateMedia[] }>) {
  const [selected, setSelected] = useState<FlightPlanTemplateMedia | null>(null);
  if (gallery.length === 0) return null;

  return (
    <section aria-labelledby="template-gallery-heading" className="space-y-3">
      <div className="flex items-center gap-2">
        <Images aria-hidden="true" className="size-5 text-primary" />
        <h2 className="text-lg font-semibold" id="template-gallery-heading">
          Thư viện ảnh
        </h2>
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {gallery.map((media) => (
          <li key={media.id}>
            <button
              aria-label={`Mở ảnh: ${media.altText}`}
              className="group relative block aspect-[4/3] w-full overflow-hidden border bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => setSelected(media)}
              type="button"
            >
              {/* Signed object-storage URLs are dynamic and intentionally bypass Next image proxy. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                alt={media.altText}
                className="size-full object-cover transition-transform group-hover:scale-[1.02] motion-reduce:transition-none"
                height={media.height}
                loading="lazy"
                src={media.url}
                width={media.width}
              />
            </button>
            {media.caption === null ? null : (
              <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{media.caption}</p>
            )}
          </li>
        ))}
      </ul>

      <Dialog onOpenChange={(open) => !open && setSelected(null)} open={selected !== null}>
        <DialogContent size="xl">
          <DialogHeader>
            <DialogTitle>Xem ảnh mẫu kế hoạch</DialogTitle>
            <DialogDescription>{selected?.altText ?? ''}</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-3 pb-5">
            {selected === null ? null : (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  alt={selected.altText}
                  className="max-h-[70dvh] w-full object-contain"
                  height={selected.height}
                  src={selected.fullUrl}
                  width={selected.width}
                />
                {selected.caption === null ? null : (
                  <p className="text-sm text-muted-foreground">{selected.caption}</p>
                )}
              </>
            )}
          </DialogBody>
        </DialogContent>
      </Dialog>
    </section>
  );
}
