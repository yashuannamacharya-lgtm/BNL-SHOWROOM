import { useMemo, useState } from 'react';
import {
  Search,
  Heart,
  Scale,
  Box,
  FileText,
  SlidersHorizontal,
  ArrowRight,
  LayoutGrid,
  Image as ImageIcon,
} from 'lucide-react';
import {
  BRANDS,
  type BikeCategory,
  type BikeModel,
  type BrandId,
} from '../data/bikes';
import { BikeVisual } from './BikeVisual';

interface CollectionSectionProps {
  bikes: BikeModel[];
  selectedBikeId: string;
  activeBrand: 'all' | BrandId;
  onSelectBrand: (brand: 'all' | BrandId) => void;
  wishlistIds: string[];
  compareIds: string[];
  onInspect3D: (bikeId: string) => void;
  onOpenSpecs: (bike: BikeModel) => void;
  onToggleWishlist: (bikeId: string) => void;
  onToggleCompare: (bikeId: string) => void;
}

type BudgetFilter = 'all' | 'under15' | 'under25' | 'over25';
type SortOption = 'featured' | 'price-asc' | 'price-desc' | 'power-desc' | 'speed-desc';

const CATEGORIES: Array<'All' | BikeCategory> = [
  'All',
  'Track-Only',
  'Homologation',
  'Literbike',
  'Supersport',
  'Hyper-Naked',
  'Hyper-Tourer',
];

export function CollectionSection({
  bikes,
  selectedBikeId,
  activeBrand,
  onSelectBrand,
  wishlistIds,
  compareIds,
  onInspect3D,
  onOpenSpecs,
  onToggleWishlist,
  onToggleCompare,
}: CollectionSectionProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [category, setCategory] = useState<'All' | BikeCategory>('All');
  const [budget, setBudget] = useState<BudgetFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('featured');

  const activeBrandMeta = useMemo(
    () => (activeBrand === 'all' ? null : BRANDS.find((br) => br.id === activeBrand) || null),
    [activeBrand]
  );

  const filteredBikes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = bikes.filter((b) => {
      if (activeBrand !== 'all' && b.brand !== activeBrand) return false;
      if (category !== 'All' && b.category !== category) return false;
      if (budget === 'under15' && b.priceInr >= 1300000) return false;
      if (budget === 'under25' && b.priceInr >= 2200000) return false;
      if (budget === 'over25' && b.priceInr < 2200000) return false;
      if (q) {
        const hay =
          `${b.name} ${b.maker} ${b.series} ${b.country} ${b.engineType} ${b.category} ${b.editorialTag}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === 'price-asc') sorted.sort((a, b) => a.priceInr - b.priceInr);
    if (sortBy === 'price-desc') sorted.sort((a, b) => b.priceInr - a.priceInr);
    if (sortBy === 'power-desc') sorted.sort((a, b) => b.powerPs - a.powerPs);
    if (sortBy === 'speed-desc') sorted.sort((a, b) => b.topSpeedKmh - a.topSpeedKmh);
    return sorted;
  }, [bikes, activeBrand, searchQuery, category, budget, sortBy]);

  return (
    <section id="collection" className="py-16 border-t border-zinc-900">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Heading */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
          <div>
            <p className="text-xs font-medium tracking-wider text-[#39FF14] uppercase">
              5 Iconic Brands · {bikes.length} Superbikes
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-white mt-1 text-balance">
              Explore by Brand
            </h2>
          </div>
          <p className="text-sm text-zinc-400 max-w-md">
            Select any brand below to browse its complete series lineup with studio photography,
            specs, pricing, and instant 3D turntable preview.
          </p>
        </div>

        {/* 5-Brand Interactive Showcase Cards */}
        <div
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 mb-8"
          role="tablist"
          aria-label="Filter collection by motorcycle brand"
        >
          {BRANDS.map((brand) => {
            const count = bikes.filter((b) => b.brand === brand.id).length;
            const isActive = activeBrand === brand.id;
            return (
              <button
                key={brand.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  onSelectBrand(brand.id);
                  setCategory('All');
                  document.getElementById('brand-models')?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'nearest',
                  });
                }}
                className={`group relative overflow-hidden rounded-2xl border text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#39FF14] ${
                  isActive
                    ? 'border-[#39FF14] ring-1 ring-[#39FF14]/40 bg-[#0d1410]'
                    : 'border-zinc-800 bg-[#0b0d12] hover:border-zinc-600'
                }`}
              >
                <div className="relative h-28 w-full overflow-hidden bg-[#06080c]">
                  <img
                    src={brand.heroImage}
                    alt={`${brand.name} ${brand.series}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 opacity-85 group-hover:opacity-100"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0b0d12] via-[#0b0d12]/40 to-transparent" />
                  <span
                    className="absolute top-2.5 left-2.5 h-2 w-2 rounded-full"
                    style={{ backgroundColor: isActive ? '#39FF14' : brand.accentHex }}
                    aria-hidden="true"
                  />
                </div>
                <div className="p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3
                      className={`font-display text-xl font-bold leading-none transition-colors ${
                        isActive ? 'text-[#39FF14]' : 'text-white group-hover:text-[#39FF14]'
                      }`}
                    >
                      {brand.name}
                    </h3>
                    <ArrowRight
                      className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                        isActive
                          ? 'text-[#39FF14] translate-x-0.5'
                          : 'text-zinc-500 group-hover:text-zinc-200 group-hover:translate-x-0.5'
                      }`}
                    />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px]">
                    <span className="text-zinc-300 font-medium">{brand.series}</span>
                    <span className="font-mono-tabular text-zinc-500">{count} Bikes</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Active Brand Banner (when a specific brand is clicked) */}
        <div id="brand-models" className="scroll-mt-24">
          {activeBrandMeta && (
            <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-[#39FF14]/35 bg-[#0b110d] px-5 py-4">
              <div>
                <p className="text-[11px] font-medium tracking-wider uppercase text-[#39FF14]">
                  {activeBrandMeta.country} · {activeBrandMeta.series}
                </p>
                <h3 className="font-display text-2xl sm:text-3xl font-bold text-white mt-0.5">
                  {activeBrandMeta.name} Lineup
                </h3>
                <p className="text-xs sm:text-sm text-zinc-300 mt-1 max-w-2xl">
                  {activeBrandMeta.tagline}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectBrand('all')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-[#090b10] px-4 py-2 text-xs font-semibold text-zinc-200 hover:border-[#39FF14] hover:text-[#39FF14] transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Show All 5 Brands
              </button>
            </div>
          )}

          {/* Search & Filter Toolbar */}
          <div className="rounded-2xl border border-zinc-800 bg-[#0b0d12] p-4 mb-8 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="relative md:col-span-5">
                <Search className="h-4 w-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search model, series, or engine (e.g. ZX-10R, Panigale, R6)…"
                  aria-label="Search superbikes"
                  className="w-full rounded-xl border border-zinc-800 bg-[#07090d] pl-10 pr-4 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#39FF14] focus:outline-none transition-colors"
                />
              </div>

              <div className="md:col-span-4 flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-zinc-500 shrink-0" />
                <select
                  value={budget}
                  onChange={(e) => setBudget(e.target.value as BudgetFilter)}
                  aria-label="Filter by budget"
                  className="w-full rounded-xl border border-zinc-800 bg-[#07090d] px-3 py-2.5 text-sm text-zinc-200 focus:border-[#39FF14] focus:outline-none"
                >
                  <option value="all">Budget: All Prices</option>
                  <option value="under15">Under ₹13,00,000</option>
                  <option value="under25">Under ₹22,00,000</option>
                  <option value="over25">₹22,00,000+ Flagships</option>
                </select>
              </div>

              <div className="md:col-span-3">
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  aria-label="Sort superbikes"
                  className="w-full rounded-xl border border-zinc-800 bg-[#07090d] px-3 py-2.5 text-sm text-zinc-200 focus:border-[#39FF14] focus:outline-none"
                >
                  <option value="featured">Sort: Showroom Featured</option>
                  <option value="power-desc">Highest Horsepower</option>
                  <option value="speed-desc">Highest Top Speed</option>
                  <option value="price-asc">Price: Low to High</option>
                  <option value="price-desc">Price: High to Low</option>
                </select>
              </div>
            </div>

            {/* Brand Quick Tabs + Category Filter Tabs */}
            <div className="flex items-center justify-between flex-wrap gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Bike categories">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={category === cat}
                    onClick={() => setCategory(cat)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      category === cat
                        ? 'bg-[#39FF14] text-black'
                        : 'bg-zinc-900 text-zinc-300 border border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <span className="text-xs text-zinc-400 font-mono-tabular">
                Showing {filteredBikes.length} of {bikes.length} models
              </span>
            </div>
          </div>

          {/* Collection Grid */}
          {filteredBikes.length === 0 ? (
            <div className="rounded-2xl border border-zinc-800 bg-[#0b0d12] p-12 text-center">
              <p className="text-base font-medium text-zinc-200">
                No superbikes match your current filters.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setCategory('All');
                  setBudget('all');
                  onSelectBrand('all');
                }}
                className="mt-4 rounded-xl bg-[#39FF14] px-4 py-2 text-xs font-semibold text-black hover:bg-[#4dff2b] transition-colors"
              >
                Reset All Filters
              </button>
            </div>
          ) : (
            <div
              className={`grid grid-cols-1 md:grid-cols-2 gap-6 ${
                activeBrand !== 'all' ? 'lg:grid-cols-2 xl:grid-cols-4' : 'lg:grid-cols-3'
              }`}
            >
              {filteredBikes.map((bike) => {
                const isSelected = bike.id === selectedBikeId;
                const isWishlisted = wishlistIds.includes(bike.id);
                const isCompared = compareIds.includes(bike.id);

                return (
                  <article
                    key={bike.id}
                    className={`group flex flex-col rounded-2xl border bg-[#0c0e13] overflow-hidden transition-transform duration-200 hover:-translate-y-0.5 ${
                      isSelected ? 'border-[#39FF14]/70' : 'border-zinc-800/90 hover:border-zinc-700'
                    }`}
                  >
                    {/* Studio Photograph */}
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#07090d]">
                      <BikeVisual bike={bike} />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#0c0e13] via-transparent to-black/25 pointer-events-none" />

                      {/* 3D / Studio Photo indicator on left */}
                      <span
                        className={`absolute top-3 left-3 rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                          bike.has3d
                            ? 'border-[#39FF14]/60 bg-[#09120b]/90 text-[#39FF14]'
                            : 'border-zinc-700/80 bg-[#090b10]/85 text-zinc-200'
                        }`}
                      >
                        {bike.has3d ? '3D Model' : 'Studio Photo'}
                      </span>

                      {/* Top-right wishlist heart */}
                      <button
                        type="button"
                        onClick={() => onToggleWishlist(bike.id)}
                        aria-label={
                          isWishlisted
                            ? `Remove ${bike.name} from wishlist`
                            : `Save ${bike.name} to wishlist`
                        }
                        aria-pressed={isWishlisted}
                        className={`absolute top-3 right-3 flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${
                          isWishlisted
                            ? 'border-[#39FF14] bg-[#39FF14] text-black'
                            : 'border-zinc-700/80 bg-[#090b10]/85 text-zinc-200 hover:border-[#39FF14] hover:text-[#39FF14]'
                        }`}
                      >
                        <Heart className={`h-4 w-4 ${isWishlisted ? 'fill-current' : ''}`} />
                      </button>
                    </div>

                    {/* Card Body */}
                    <div className="flex flex-1 flex-col p-4 sm:p-5">
                      <div className="flex items-center gap-2 text-xs text-zinc-400">
                        <span>{bike.maker}</span>
                        <span aria-hidden="true">·</span>
                        <span>{bike.category}</span>
                      </div>

                      <div className="mt-1.5 flex items-baseline justify-between gap-2">
                        <h3 className="font-display text-xl sm:text-2xl font-bold text-white tracking-wide">
                          {bike.shortName}
                        </h3>
                        <span className="font-mono-tabular text-sm sm:text-base font-semibold text-[#39FF14] whitespace-nowrap shrink-0">
                          {bike.priceFormatted}
                        </span>
                      </div>

                      <p className="mt-2 text-xs text-zinc-400 leading-relaxed line-clamp-2">
                        {bike.description}
                      </p>

                      {/* Clean Metric Strip */}
                      <div className="mt-4 pt-3 border-t border-zinc-800/80 grid grid-cols-3 gap-2 text-xs">
                        <div>
                          <div className="text-[10px] text-zinc-500">Output</div>
                          <div className="font-mono-tabular font-semibold text-zinc-100 mt-0.5">
                            {bike.powerPs} PS
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-zinc-500">Top Speed</div>
                          <div className="font-mono-tabular font-semibold text-zinc-100 mt-0.5">
                            {bike.topSpeedKmh} km/h
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-zinc-500">Weight</div>
                          <div className="font-mono-tabular font-semibold text-zinc-100 mt-0.5">
                            {bike.weightKg} kg
                          </div>
                        </div>
                      </div>

                      {/* Action Row */}
                      <div className="mt-4 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onInspect3D(bike.id)}
                          className={`flex-1 inline-flex items-center justify-center gap-1 rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                            isSelected
                              ? 'bg-[#39FF14] text-black'
                              : 'bg-zinc-900 text-white border border-zinc-700 hover:border-[#39FF14] hover:text-[#39FF14]'
                          }`}
                        >
                          {bike.has3d ? (
                            <>
                              <Box className="h-3.5 w-3.5" />
                              {isSelected ? 'On Stage' : '3D View'}
                            </>
                          ) : (
                            <>
                              <ImageIcon className="h-3.5 w-3.5" />
                              {isSelected ? 'Viewing' : 'View Photo'}
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => onOpenSpecs(bike)}
                          className="inline-flex items-center justify-center gap-1 rounded-xl border border-zinc-800 bg-[#090b10] px-2.5 py-2 text-xs font-medium text-zinc-200 hover:border-zinc-600 transition-colors whitespace-nowrap shrink-0"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          Specs
                        </button>

                        <button
                          type="button"
                          onClick={() => onToggleCompare(bike.id)}
                          aria-pressed={isCompared}
                          title={isCompared ? 'Remove from comparison' : 'Add to comparison'}
                          className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                            isCompared
                              ? 'border-[#39FF14] bg-[#39FF14]/15 text-[#39FF14]'
                              : 'border-zinc-800 bg-[#090b10] text-zinc-300 hover:border-zinc-600'
                          }`}
                        >
                          <Scale className="h-3.5 w-3.5" />
                          {isCompared ? 'Added' : 'Compare'}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
