import { X, Box, Heart, Scale, Trash2, Image as ImageIcon } from 'lucide-react';
import type { BikeModel } from '../data/bikes';
import { BikeVisual } from './BikeVisual';

interface SpecsModalProps {
  bike: BikeModel | null;
  isWishlisted: boolean;
  onClose: () => void;
  onInspect3D: (bikeId: string) => void;
  onToggleWishlist: (bikeId: string) => void;
}

export function BikeSpecsModal({
  bike,
  isWishlisted,
  onClose,
  onInspect3D,
  onToggleWishlist,
}: SpecsModalProps) {
  if (!bike) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`${bike.name} Specifications`}
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-zinc-800 bg-[#0b0d12] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close specifications modal"
          className="absolute top-4 right-4 flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="text-xs text-[#39FF14] font-medium">
          {bike.maker} · {bike.country} · {bike.category}
        </div>
        <div className="mt-1 flex flex-wrap items-baseline justify-between gap-3 pr-10">
          <h3 className="font-display text-3xl font-bold text-white">{bike.name}</h3>
          <span className="font-mono-tabular text-xl font-semibold text-[#39FF14]">
            {bike.priceFormatted}
          </span>
        </div>

        <p className="mt-3 text-sm text-zinc-300 leading-relaxed">{bike.description}</p>

        <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            ['Engine', bike.engineType],
            ['Peak Output', bike.power],
            ['Peak Torque', bike.torque],
            ['Top Speed', bike.topSpeed],
            ['Weight', bike.weight],
            ['Seat Height', `${bike.seatHeightMm} mm`],
            ['Fuel Tank', `${bike.fuelCapacityL} L`],
            ['Redline', `${bike.redlineRpm.toLocaleString()} RPM`],
          ].map(([label, val]) => (
            <div
              key={label}
              className="rounded-xl border border-zinc-800/80 bg-[#07090d] p-3"
            >
              <div className="text-[11px] text-zinc-500">{label}</div>
              <div className="mt-1 text-xs font-semibold font-mono-tabular text-zinc-100">
                {val}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-5 space-y-3 text-xs border-t border-zinc-800/80 pt-4">
          <div className="flex justify-between gap-4">
            <span className="text-zinc-500">Suspension</span>
            <span className="text-zinc-200 text-right">{bike.suspension}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-zinc-500">Brakes</span>
            <span className="text-zinc-200 text-right">{bike.brakes}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-zinc-500">Rider Electronics</span>
            <span className="text-zinc-200 text-right">{bike.electronics.join(' · ')}</span>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3 pt-4 border-t border-zinc-800">
          <button
            type="button"
            onClick={() => {
              onInspect3D(bike.id);
              onClose();
            }}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#39FF14] px-4 py-2.5 text-xs font-semibold text-black hover:bg-[#4dff2b] transition-colors"
          >
            {bike.has3d ? (
              <>
                <Box className="h-4 w-4" />
                Inspect in 3D Stage
              </>
            ) : (
              <>
                <ImageIcon className="h-4 w-4" />
                View Studio Photo
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => onToggleWishlist(bike.id)}
            className={`inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium transition-colors ${
              isWishlisted
                ? 'border-[#39FF14] bg-[#39FF14]/15 text-[#39FF14]'
                : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-[#39FF14]'
            }`}
          >
            <Heart className={`h-4 w-4 ${isWishlisted ? 'fill-current' : ''}`} />
            {isWishlisted ? 'Saved in Wishlist' : 'Save to Wishlist'}
          </button>
        </div>
      </div>
    </div>
  );
}

interface WishlistDrawerProps {
  open: boolean;
  bikes: BikeModel[];
  wishlistIds: string[];
  onClose: () => void;
  onInspect3D: (bikeId: string) => void;
  onToggleCompare: (bikeId: string) => void;
  onRemoveWishlist: (bikeId: string) => void;
}

export function WishlistDrawer({
  open,
  bikes,
  wishlistIds,
  onClose,
  onInspect3D,
  onToggleCompare,
  onRemoveWishlist,
}: WishlistDrawerProps) {
  if (!open) return null;

  const savedBikes = bikes.filter((b) => wishlistIds.includes(b.id));
  const totalValue = savedBikes.reduce((sum, b) => sum + b.priceInr, 0);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Saved Superbikes Wishlist"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md h-full bg-[#0b0d12] border-l border-zinc-800 flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800">
          <div>
            <h3 className="font-display text-2xl font-bold text-white">Showroom Wishlist</h3>
            <p className="text-xs text-zinc-400">
              {savedBikes.length} saved {savedBikes.length === 1 ? 'motorcycle' : 'motorcycles'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close wishlist drawer"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {savedBikes.length === 0 ? (
            <div className="py-16 text-center space-y-2">
              <Heart className="h-8 w-8 text-zinc-600 mx-auto" />
              <p className="text-sm font-medium text-zinc-200">Your wishlist is empty.</p>
              <p className="text-xs text-zinc-400">
                Tap the heart icon on any superbike in the collection or stage to save it here.
              </p>
            </div>
          ) : (
            savedBikes.map((bike) => (
              <div
                key={bike.id}
                className="rounded-xl border border-zinc-800 bg-[#07090d] overflow-hidden flex flex-col"
              >
                <div className="flex gap-3 p-3">
                  <div className="w-24 h-20 rounded-lg overflow-hidden shrink-0 bg-zinc-900">
                    <BikeVisual bike={bike} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-[11px] text-zinc-400">{bike.maker}</div>
                    <div className="font-display text-lg font-bold text-white truncate">
                      {bike.name}
                    </div>
                    <div className="font-mono-tabular text-xs font-semibold text-[#39FF14] mt-0.5">
                      {bike.priceFormatted} · {bike.powerPs} PS
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveWishlist(bike.id)}
                    aria-label={`Remove ${bike.name} from wishlist`}
                    className="self-start p-1.5 text-zinc-500 hover:text-red-400 transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-2 border-t border-zinc-800/80 divide-x divide-zinc-800/80 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      onInspect3D(bike.id);
                      onClose();
                    }}
                    className="flex items-center justify-center gap-1.5 py-2.5 text-zinc-200 hover:bg-zinc-900 hover:text-[#39FF14] transition-colors"
                  >
                    {bike.has3d ? (
                      <>
                        <Box className="h-3.5 w-3.5" />
                        Inspect 3D
                      </>
                    ) : (
                      <>
                        <ImageIcon className="h-3.5 w-3.5" />
                        View Photo
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onToggleCompare(bike.id);
                      onClose();
                    }}
                    className="flex items-center justify-center gap-1.5 py-2.5 text-zinc-200 hover:bg-zinc-900 hover:text-[#39FF14] transition-colors"
                  >
                    <Scale className="h-3.5 w-3.5" />
                    Compare
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {savedBikes.length > 0 && (
          <div className="p-5 border-t border-zinc-800 bg-[#07090d]">
            <div className="flex items-center justify-between text-xs mb-3">
              <span className="text-zinc-400">Combined Collection Value</span>
              <span className="font-mono-tabular text-base font-semibold text-[#39FF14]">
                ₹{totalValue.toLocaleString('en-IN')}
              </span>
            </div>
            <a
              href="#contact"
              onClick={onClose}
              className="block w-full text-center rounded-xl bg-[#39FF14] py-2.5 text-xs font-semibold text-black hover:bg-[#4dff2b] transition-colors"
            >
              Inquire About Saved Models
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
