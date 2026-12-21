import { useState } from 'react';
import { Box, Image as ImageIcon } from 'lucide-react';
import { BRANDS, type BikeModel, type BrandId } from '../data/bikes';
import { BikeVisual } from './BikeVisual';
import { ShowroomFilmCard } from './ShowroomFilmCard';

interface GallerySectionProps {
  bikes: BikeModel[];
  onInspect3D: (bikeId: string) => void;
}

export function GallerySection({ bikes, onInspect3D }: GallerySectionProps) {
  const [brandFilter, setBrandFilter] = useState<'all' | BrandId>('all');

  const galleryBikes =
    brandFilter === 'all'
      ? BRANDS.map((br) => bikes.find((b) => b.brand === br.id && b.image)).filter(
          (b): b is BikeModel => Boolean(b)
        )
      : bikes.filter((b) => b.brand === brandFilter && b.image);

  const leadBike = galleryBikes[0];
  const gridBikes = galleryBikes.slice(1, 5);

  return (
    <section id="gallery" className="py-16 border-t border-zinc-900">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-6">
          <div>
            <p className="text-xs font-medium tracking-wider text-[#39FF14] uppercase">
              Studio Archive
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-white mt-1">
              Showroom Gallery
            </h2>
          </div>
          <p className="text-sm text-zinc-400 max-w-md">
            High-contrast studio photography from the BNL Carbon Atelier. Filter by brand or click
            any photograph to view it on stage or inspect each brand&apos;s flagship 3D model.
          </p>
        </div>

        <ShowroomFilmCard onInspect3D={onInspect3D} />

        {/* Brand Filter Row */}
        <div className="flex flex-wrap items-center gap-1.5 mb-6" role="tablist" aria-label="Filter gallery by brand">
          <button
            type="button"
            role="tab"
            aria-selected={brandFilter === 'all'}
            onClick={() => setBrandFilter('all')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              brandFilter === 'all'
                ? 'bg-[#39FF14] text-black'
                : 'bg-zinc-900 text-zinc-300 border border-zinc-800 hover:border-zinc-700'
            }`}
          >
            All 5 Flagships
          </button>
          {BRANDS.map((br) => (
            <button
              key={br.id}
              type="button"
              role="tab"
              aria-selected={brandFilter === br.id}
              onClick={() => setBrandFilter(br.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                brandFilter === br.id
                  ? 'bg-[#39FF14] text-black'
                  : 'bg-zinc-900 text-zinc-300 border border-zinc-800 hover:border-zinc-700'
              }`}
            >
              {br.name}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {leadBike && (
            <div className="lg:col-span-7 group relative rounded-2xl overflow-hidden border border-zinc-800 bg-[#0b0d12] min-h-[320px]">
              <BikeVisual bike={leadBike} className="lg:h-full" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
              <div className="absolute bottom-0 inset-x-0 p-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <div className="text-xs text-[#39FF14] font-medium">
                    {leadBike.maker} · {leadBike.series}
                  </div>
                  <h3 className="font-display text-3xl font-bold text-white mt-1">
                    {leadBike.name}
                  </h3>
                  <p className="text-xs text-zinc-300 mt-1 max-w-md">
                    {leadBike.power} · {leadBike.topSpeed}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onInspect3D(leadBike.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#39FF14] px-4 py-2.5 text-xs font-semibold text-black hover:bg-[#4dff2b] transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  {leadBike.has3d ? (
                    <>
                      <Box className="h-3.5 w-3.5" />
                      Launch 3D Model
                    </>
                  ) : (
                    <>
                      <ImageIcon className="h-3.5 w-3.5" />
                      View Studio Photo
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-5">
            {gridBikes.map((bike) => (
              <button
                key={bike.id}
                type="button"
                onClick={() => onInspect3D(bike.id)}
                className="group relative aspect-[4/3] rounded-2xl overflow-hidden border border-zinc-800 bg-[#0b0d12] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#39FF14]"
              >
                <BikeVisual bike={bike} />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                <div className="absolute bottom-0 inset-x-0 p-4">
                  <div className="text-[11px] text-zinc-400">
                    {bike.maker} · {bike.series}
                  </div>
                  <div className="font-display text-lg font-bold text-white group-hover:text-[#39FF14] transition-colors">
                    {bike.shortName}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
