import { useEffect, useMemo, useRef, useState } from 'react';
import { Heart, FileText, Menu, X } from 'lucide-react';
import {
  BIKES,
  BRANDS,
  type BackdropId,
  type BikeModel,
  type BrandId,
} from './data/bikes';
import { EngineAudioSystem } from './audio/engineAudio';
import { Showroom3DStage, type CameraPreset } from './components/Showroom3DStage';
import { BikeAiChat } from './components/BikeAiChat';
import { CollectionSection } from './components/CollectionSection';
import { ComparisonSection } from './components/ComparisonSection';
import { GallerySection } from './components/GallerySection';
import { ContactSection } from './components/ContactSection';
import { BikeSpecsModal, WishlistDrawer } from './components/SpecsAndWishlistModals';

const WISHLIST_STORAGE_KEY = 'bnl_showroom_wishlist';

export default function App() {
  const [selectedBikeId, setSelectedBikeId] = useState<string>('h2r');
  const [stageBrand, setStageBrand] = useState<BrandId>('kawasaki');
  const [collectionBrand, setCollectionBrand] = useState<'all' | BrandId>('kawasaki');
  const [variantIdx, setVariantIdx] = useState<number>(0);
  const [backdrop, setBackdrop] = useState<BackdropId>('atelier');
  const [spin360, setSpin360] = useState<boolean>(true);
  const [spinWheels, setSpinWheels] = useState<boolean>(false);

  // Audio & Engine Telemetry state
  const [engineRunning, setEngineRunning] = useState<boolean>(false);
  const [isRevving, setIsRevving] = useState<boolean>(false);
  const [rpm, setRpm] = useState<number>(0);
  const [volume, setVolume] = useState<number>(0.75);
  const [muted, setMuted] = useState<boolean>(false);
  const [audioLabel, setAudioLabel] = useState<string>(
    'Click "Start Engine" or hold "Hold to Rev" to hear exhaust audio.'
  );

  // Camera trigger
  const [cameraPresetTrigger, setCameraPresetTrigger] = useState<{
    preset: CameraPreset;
    seq: number;
  } | null>(null);

  // Wishlist (persisted in localStorage) & Comparison
  const [wishlistIds, setWishlistIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(WISHLIST_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return ['h2r'];
  });
  const [compareIds, setCompareIds] = useState<string[]>(['h2r', 'panigale-v4']);
  const [wishlistOpen, setWishlistOpen] = useState<boolean>(false);
  const [specsModalBike, setSpecsModalBike] = useState<BikeModel | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [aiPromptTrigger, setAiPromptTrigger] = useState<{ prompt: string; seq: number } | null>(
    null
  );

  const audioSysRef = useRef<EngineAudioSystem | null>(null);
  if (!audioSysRef.current) {
    audioSysRef.current = new EngineAudioSystem();
  }

  const selectedBike = useMemo(
    () => BIKES.find((b) => b.id === selectedBikeId) ?? BIKES[0],
    [selectedBikeId]
  );

  const stageBrandBikes = useMemo(
    () => BIKES.filter((b) => b.brand === stageBrand),
    [stageBrand]
  );

  const stageBrandFlagship = useMemo(
    () => stageBrandBikes.find((b) => b.has3d) ?? stageBrandBikes[0],
    [stageBrandBikes]
  );

  // Persist wishlist
  useEffect(() => {
    try {
      localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(wishlistIds));
    } catch {}
  }, [wishlistIds]);

  // Sync audio volume
  useEffect(() => {
    audioSysRef.current?.setVolume(volume, muted);
  }, [volume, muted]);

  // Engine RPM simulation loop
  const engineStateRef = useRef({
    engineRunning,
    isRevving,
    rpm,
    bike: selectedBike,
  });
  engineStateRef.current = { engineRunning, isRevving, rpm, bike: selectedBike };

  useEffect(() => {
    if (!engineRunning) return;
    let frameId = 0;
    let lastTick = performance.now();
    let lastUiUpdate = 0;

    const step = (now: number) => {
      const dt = Math.min(0.05, (now - lastTick) / 1000);
      lastTick = now;
      const st = engineStateRef.current;
      let nextRpm = st.rpm;

      if (st.isRevving) {
        const target = st.bike.redlineRpm * 0.96 + Math.sin(now * 0.045) * 280;
        const rate = (st.bike.redlineRpm - st.bike.idleRpm) * 0.92;
        nextRpm = Math.min(st.bike.redlineRpm, nextRpm + rate * dt);
        if (nextRpm > st.bike.redlineRpm * 0.94) {
          nextRpm = target;
        }
      } else {
        const idleWobble = Math.sin(now * 0.018) * 35;
        const targetIdle = st.bike.idleRpm + idleWobble;
        nextRpm += (targetIdle - nextRpm) * Math.min(1, dt * 4.5);
      }

      engineStateRef.current.rpm = nextRpm;
      audioSysRef.current?.updateRpm(nextRpm, st.bike, st.isRevving);

      if (now - lastUiUpdate >= 50) {
        lastUiUpdate = now;
        setRpm(nextRpm);
      }

      frameId = requestAnimationFrame(step);
    };

    frameId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frameId);
  }, [engineRunning]);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      audioSysRef.current?.stopAll();
    };
  }, []);

  const stopEngine = () => {
    setEngineRunning(false);
    setIsRevving(false);
    setRpm(0);
    audioSysRef.current?.stopAll();
    setAudioLabel('Engine stopped. Click "Start Engine" or hold "Hold to Rev".');
  };

  const startEngine = async (targetBike = selectedBike) => {
    if (!targetBike.has3d) {
      stopEngine();
      setAudioLabel('Exhaust audio is available on each brand’s flagship 3D model.');
      return;
    }
    setEngineRunning(true);
    setRpm(targetBike.idleRpm);
    if (audioSysRef.current) {
      const label = await audioSysRef.current.startEngine(targetBike);
      if (label) setAudioLabel(label);
    }
  };

  const handleSelectBike = (bikeId: string, scrollToTop = false) => {
    const nextBike = BIKES.find((b) => b.id === bikeId) ?? BIKES[0];
    setSelectedBikeId(nextBike.id);
    setStageBrand(nextBike.brand);
    setVariantIdx(0);
    if (engineRunning) {
      if (nextBike.has3d) {
        startEngine(nextBike);
      } else {
        stopEngine();
      }
    }
    if (scrollToTop) {
      document.getElementById('stage')?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleSelectStageBrand = (brandId: BrandId) => {
    setStageBrand(brandId);
    setCollectionBrand(brandId);
    const firstOfBrand = BIKES.find((b) => b.brand === brandId);
    if (firstOfBrand && firstOfBrand.brand !== selectedBike.brand) {
      handleSelectBike(firstOfBrand.id);
    }
  };

  const handleToggleEngine = () => {
    if (!selectedBike.has3d) return;
    if (engineRunning) {
      stopEngine();
    } else {
      startEngine();
    }
  };

  const handleStartRev = () => {
    if (!selectedBike.has3d) return;
    if (!engineRunning) {
      startEngine();
    }
    setIsRevving(true);
  };

  const handleEndRev = () => {
    setIsRevving(false);
  };

  const handleToggleSoundDemo = () => {
    if (!selectedBike.has3d) return;
    if (engineRunning) {
      stopEngine();
    } else {
      startEngine().then(() => {
        setIsRevving(true);
        if (audioSysRef.current) {
          audioSysRef.current.revDemoTimer = window.setTimeout(() => {
            setIsRevving(false);
          }, 1400);
        }
      });
    }
  };

  const handleToggleWishlist = (bikeId: string) => {
    setWishlistIds((prev) =>
      prev.includes(bikeId) ? prev.filter((id) => id !== bikeId) : [...prev, bikeId]
    );
  };

  const handleToggleCompare = (bikeId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(bikeId)) {
        return prev.length > 2 ? prev.filter((id) => id !== bikeId) : prev;
      }
      if (prev.length >= 3) {
        return [prev[1], prev[2], bikeId];
      }
      return [...prev, bikeId];
    });
    document.getElementById('compare')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleSetCompareSlot = (slotIndex: number, bikeId: string) => {
    setCompareIds((prev) => {
      const next = [...prev];
      next[slotIndex] = bikeId;
      return next;
    });
  };

  const handleAddThirdSlot = () => {
    const unused = BIKES.find((b) => !compareIds.includes(b.id));
    if (unused && compareIds.length < 3) {
      setCompareIds((prev) => [...prev, unused.id]);
    }
  };

  const handleAskAiCompare = (comparedBikes: BikeModel[]) => {
    const names = comparedBikes.map((b) => b.name).join(' vs ');
    setAiPromptTrigger({
      prompt: `Compare ${names} across power, weight, aerodynamics, pricing, and which rider each suits best.`,
      seq: Date.now(),
    });
    document.getElementById('stage')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#050608] text-zinc-100 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-zinc-900 bg-[#050608]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#stage"
            className="font-display text-2xl font-extrabold tracking-wider text-white whitespace-nowrap shrink-0"
          >
            BNL <span className="text-[#39FF14]">SHOWROOM</span>
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-400">
            <a
              href="#stage"
              className="hover:text-[#39FF14] transition-colors whitespace-nowrap shrink-0"
            >
              3D Stage
            </a>
            <a
              href="#collection"
              className="hover:text-[#39FF14] transition-colors whitespace-nowrap shrink-0"
            >
              Brands
            </a>
            <a
              href="#compare"
              className="hover:text-[#39FF14] transition-colors whitespace-nowrap shrink-0"
            >
              Compare
            </a>
            <a
              href="#gallery"
              className="hover:text-[#39FF14] transition-colors whitespace-nowrap shrink-0"
            >
              Gallery
            </a>
            <a
              href="#contact"
              className="hover:text-[#39FF14] transition-colors whitespace-nowrap shrink-0"
            >
              Contact
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setWishlistOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-zinc-800 bg-[#0c0e13] px-4 py-2 text-xs font-semibold text-zinc-100 hover:border-[#39FF14] hover:text-[#39FF14] transition-colors whitespace-nowrap shrink-0"
            >
              <Heart
                className={`h-3.5 w-3.5 ${
                  wishlistIds.length > 0 ? 'fill-[#39FF14] text-[#39FF14]' : ''
                }`}
              />
              Wishlist ({wishlistIds.length})
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((o) => !o)}
              aria-label="Toggle navigation menu"
              className="md:hidden flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-800 bg-[#0c0e13] text-zinc-200"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav className="md:hidden border-t border-zinc-900 bg-[#080a0e] px-4 py-3 flex flex-wrap gap-4 text-sm text-zinc-300">
            {[
              ['#stage', '3D Stage'],
              ['#collection', 'Brands'],
              ['#compare', 'Compare'],
              ['#gallery', 'Gallery'],
              ['#contact', 'Contact'],
            ].map(([href, label]) => (
              <a
                key={href}
                href={href}
                onClick={() => setMobileMenuOpen(false)}
                className="hover:text-[#39FF14] whitespace-nowrap shrink-0"
              >
                {label}
              </a>
            ))}
          </nav>
        )}
      </header>

      <main className="flex-1">
        {/* Hero & Interactive 3D Superbike Showroom Stage */}
        <section id="stage" className="py-8 sm:py-10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-6">
              <div>
                <p className="text-xs font-medium tracking-wider text-[#39FF14] uppercase">
                  {selectedBike.maker} · {selectedBike.series} · {selectedBike.country}
                </p>
                <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold text-white tracking-tight mt-1 text-balance">
                  {selectedBike.name}
                </h1>
                <p className="mt-2 text-sm text-zinc-400 max-w-2xl">
                  {selectedBike.description}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setSpecsModalBike(selectedBike)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-[#0c0e13] px-4 py-2.5 text-xs font-medium text-zinc-200 hover:border-[#39FF14] hover:text-[#39FF14] transition-colors whitespace-nowrap shrink-0"
                >
                  <FileText className="h-3.5 w-3.5" />
                  Full Specs
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleWishlist(selectedBike.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    wishlistIds.includes(selectedBike.id)
                      ? 'border-[#39FF14] bg-[#39FF14] text-black'
                      : 'border-zinc-800 bg-[#0c0e13] text-zinc-100 hover:border-[#39FF14]'
                  }`}
                >
                  <Heart
                    className={`h-3.5 w-3.5 ${
                      wishlistIds.includes(selectedBike.id) ? 'fill-current' : ''
                    }`}
                  />
                  {wishlistIds.includes(selectedBike.id) ? 'Wishlisted' : 'Save Bike'}
                </button>
              </div>
            </div>

            {/* 2-Row Grouped Brand & Model Switcher */}
            <div className="space-y-2.5 mb-5">
              {/* Row 1: 5 Brand Selector Tabs */}
              <div
                className="flex items-center gap-2 overflow-x-auto pb-1"
                role="tablist"
                aria-label="Select brand for 3D showroom stage"
              >
                {BRANDS.map((brand) => {
                  const active = brand.id === stageBrand;
                  return (
                    <button
                      key={brand.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => handleSelectStageBrand(brand.id)}
                      className={`rounded-xl px-4 py-2 text-xs font-bold tracking-wide transition-colors whitespace-nowrap shrink-0 border ${
                        active
                          ? 'bg-[#39FF14] text-black border-[#39FF14]'
                          : 'bg-[#0b0d12] text-zinc-200 border-zinc-800 hover:border-zinc-600'
                      }`}
                    >
                      {brand.name}
                      <span
                        className={`ml-1.5 font-normal ${
                          active ? 'text-black/75' : 'text-zinc-500'
                        }`}
                      >
                        {brand.series}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Row 2: 4 Models of the selected brand */}
              <div
                className="flex items-center gap-2 overflow-x-auto pb-1"
                role="tablist"
                aria-label="Select model for 3D showroom stage"
              >
                {stageBrandBikes.map((bike) => {
                  const active = bike.id === selectedBike.id;
                  return (
                    <button
                      key={bike.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => handleSelectBike(bike.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 border ${
                        active
                          ? 'border-[#39FF14] bg-[#39FF14]/15 text-[#39FF14]'
                          : 'border-zinc-800 bg-[#090b10] text-zinc-300 hover:border-zinc-600 hover:text-white'
                      }`}
                    >
                      {bike.shortName}
                      {bike.has3d ? ' · 3D' : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Main 2-Column Showroom Layout: 3D Stage (Left) + BIKE AI Concierge (Right) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-8 flex flex-col gap-4">
                <Showroom3DStage
                  bike={selectedBike}
                  variantIdx={variantIdx}
                  onSelectVariant={setVariantIdx}
                  backdrop={backdrop}
                  onChangeBackdrop={setBackdrop}
                  spin360={spin360}
                  onToggleSpin360={() => setSpin360((s) => !s)}
                  spinWheels={spinWheels}
                  onToggleSpinWheels={() => setSpinWheels((s) => !s)}
                  engineRunning={engineRunning}
                  onToggleEngine={handleToggleEngine}
                  isRevving={isRevving}
                  onStartRev={handleStartRev}
                  onEndRev={handleEndRev}
                  rpm={rpm}
                  volume={volume}
                  muted={muted}
                  onChangeVolume={(v) => {
                    setVolume(v);
                    if (v > 0 && muted) setMuted(false);
                  }}
                  onToggleMute={() => setMuted((m) => !m)}
                  audioLabel={audioLabel}
                  cameraPresetTrigger={cameraPresetTrigger}
                  onRequestPreset={(preset) =>
                    setCameraPresetTrigger({ preset, seq: Date.now() })
                  }
                  brandFlagshipBike={stageBrandFlagship}
                  onOpenFlagship3D={(id) => handleSelectBike(id)}
                />

                {/* Full-width 4-Column Telemetry Strip directly below 3D stage */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-zinc-800/90 bg-[#0b0d12] p-3.5">
                    <div className="text-[11px] text-zinc-500">Power Output</div>
                    <div className="mt-1 font-mono-tabular text-sm sm:text-base font-semibold text-white">
                      {selectedBike.power}
                    </div>
                  </div>
                  <div className="rounded-xl border border-zinc-800/90 bg-[#0b0d12] p-3.5">
                    <div className="text-[11px] text-zinc-500">Top Speed</div>
                    <div className="mt-1 font-mono-tabular text-sm sm:text-base font-semibold text-[#39FF14]">
                      {selectedBike.topSpeed}
                    </div>
                  </div>
                  <div className="rounded-xl border border-zinc-800/90 bg-[#0b0d12] p-3.5">
                    <div className="text-[11px] text-zinc-500">Engine</div>
                    <div className="mt-1 font-mono-tabular text-sm sm:text-base font-semibold text-zinc-100">
                      {selectedBike.engineType}
                    </div>
                  </div>
                  <div className="rounded-xl border border-zinc-800/90 bg-[#0b0d12] p-3.5">
                    <div className="text-[11px] text-zinc-500">Showroom Price</div>
                    <div className="mt-1 font-mono-tabular text-sm sm:text-base font-semibold text-white">
                      {selectedBike.priceFormatted}
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-4">
                <BikeAiChat
                  selectedBike={selectedBike}
                  wishlistIds={wishlistIds}
                  compareIds={compareIds}
                  engineRunning={engineRunning}
                  onToggleSoundDemo={handleToggleSoundDemo}
                  externalPromptTrigger={aiPromptTrigger}
                />
              </div>
            </div>
          </div>
        </section>

        {/* 5-Brand Collection Showcase */}
        <CollectionSection
          bikes={BIKES}
          selectedBikeId={selectedBike.id}
          activeBrand={collectionBrand}
          onSelectBrand={setCollectionBrand}
          wishlistIds={wishlistIds}
          compareIds={compareIds}
          onInspect3D={(id) => handleSelectBike(id, true)}
          onOpenSpecs={(bike) => setSpecsModalBike(bike)}
          onToggleWishlist={handleToggleWishlist}
          onToggleCompare={handleToggleCompare}
        />

        {/* Comparison Matrix */}
        <ComparisonSection
          bikes={BIKES}
          compareIds={compareIds}
          onSetCompareSlot={handleSetCompareSlot}
          onRemoveCompare={(id) =>
            setCompareIds((prev) => (prev.length > 2 ? prev.filter((x) => x !== id) : prev))
          }
          onAddThirdSlot={handleAddThirdSlot}
          onAskAiCompare={handleAskAiCompare}
          onInspect3D={(id) => handleSelectBike(id, true)}
        />

        {/* Showroom Gallery */}
        <GallerySection bikes={BIKES} onInspect3D={(id) => handleSelectBike(id, true)} />

        {/* Private Concierge & Contact */}
        <ContactSection bikes={BIKES} selectedBikeId={selectedBike.id} />
      </main>

      {/* Clean Footer */}
      <footer className="border-t border-zinc-900 bg-[#050608] py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
          <div>
            <span className="font-display text-sm font-bold text-zinc-200 tracking-wide">
              BNL SHOWROOM
            </span>{' '}
            · Luxury Superbike Atelier & 3D Studio
          </div>
          <p className="text-center sm:text-right">
            *Maker figures are approximate; track-only machines such as the Ninja H2R and YZF-R6 are
            restricted to closed circuits.
          </p>
        </div>
      </footer>

      {/* Modals & Drawers */}
      <BikeSpecsModal
        bike={specsModalBike}
        isWishlisted={specsModalBike ? wishlistIds.includes(specsModalBike.id) : false}
        onClose={() => setSpecsModalBike(null)}
        onInspect3D={(id) => handleSelectBike(id, true)}
        onToggleWishlist={handleToggleWishlist}
      />

      <WishlistDrawer
        open={wishlistOpen}
        bikes={BIKES}
        wishlistIds={wishlistIds}
        onClose={() => setWishlistOpen(false)}
        onInspect3D={(id) => handleSelectBike(id, true)}
        onToggleCompare={handleToggleCompare}
        onRemoveWishlist={handleToggleWishlist}
      />
    </div>
  );
}
