import { useEffect, useRef, useState } from 'react';
import { Box, Maximize2, Pause, Play, Volume2, VolumeX, X } from 'lucide-react';

interface ShowroomFilmCardProps {
  onInspect3D: (bikeId: string) => void;
}

const VIDEO_SRC = '/assets/aistudio/bnl_showroom_732aa7f2.mp4';

interface FilmChapter {
  bikeId: string;
  label: string;
  displayName: string;
  time: number;
  endTime: number;
  timestamp: string;
}

const FILM_CHAPTERS: FilmChapter[] = [
  {
    bikeId: 'hayabusa',
    label: 'Suzuki',
    displayName: 'Suzuki Hayabusa',
    time: 2,
    endTime: 3,
    timestamp: '00:02',
  },
  {
    bikeId: 'h2r',
    label: 'Kawasaki',
    displayName: 'Kawasaki Ninja H2R',
    time: 3,
    endTime: 4,
    timestamp: '00:03',
  },
  {
    bikeId: 'm1000rr',
    label: 'BMW Motorrad',
    displayName: 'BMW S 1000 RR (3D Flagship)',
    time: 4,
    endTime: 5,
    timestamp: '00:04',
  },
  {
    bikeId: 'panigale-v4',
    label: 'Ducati',
    displayName: 'Ducati Panigale V4',
    time: 5,
    endTime: 6,
    timestamp: '00:05',
  },
  {
    bikeId: 'r1m',
    label: 'Yamaha',
    displayName: 'Yamaha YZF-R1 (3D Flagship)',
    time: 6,
    endTime: 7,
    timestamp: '00:06',
  },
];

export function ShowroomFilmCard({ onInspect3D }: ShowroomFilmCardProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const modalVideoRef = useRef<HTMLVideoElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);

  const activeChapter = FILM_CHAPTERS.find(
    (c) => currentTime >= c.time && currentTime < c.endTime
  );

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

  const togglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {});
      setIsPlaying(true);
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const toggleMute = () => {
    const el = videoRef.current;
    if (!el) return;
    const next = !isMuted;
    el.muted = next;
    setIsMuted(next);
    if (!next && el.paused) {
      el.play().catch(() => {});
      setIsPlaying(true);
    }
  };

  const jumpToChapter = (chapter: FilmChapter) => {
    const el = videoRef.current;
    if (!el) return;
    el.currentTime = chapter.time;
    setCurrentTime(chapter.time);
    el.play().catch(() => {});
    setIsPlaying(true);
  };

  const openTheater = () => {
    videoRef.current?.pause();
    setIsPlaying(false);
    setModalOpen(true);
  };

  const closeTheater = () => {
    setModalOpen(false);
    const el = videoRef.current;
    if (el) {
      el.play().catch(() => {});
      setIsPlaying(true);
    }
  };

  return (
    <>
      <div className="mb-10 rounded-2xl border border-zinc-800 bg-[#0b0d12] p-5 sm:p-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
          {/* Left: Vertical 9:16 Showcase Reel */}
          <div className="lg:col-span-4 flex justify-center">
            <div className="relative w-full max-w-[290px] aspect-[9/16] rounded-xl overflow-hidden border border-zinc-800 bg-black shadow-2xl">
              <video
                ref={videoRef}
                src={VIDEO_SRC}
                autoPlay
                loop
                muted={isMuted}
                playsInline
                preload="metadata"
                aria-label="BNL Showroom Ride Your Dream launch film"
                onClick={togglePlay}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                className="h-full w-full object-cover cursor-pointer"
              />

              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />

              <div className="absolute bottom-3 inset-x-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={togglePlay}
                    aria-label={isPlaying ? 'Pause showroom film' : 'Play showroom film'}
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/75 border border-zinc-700/80 text-white hover:border-[#39FF14] hover:text-[#39FF14] transition-colors"
                  >
                    {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={isMuted ? 'Unmute showroom film' : 'Mute showroom film'}
                    className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
                      isMuted
                        ? 'bg-black/75 border-zinc-700/80 text-zinc-200 hover:border-[#39FF14] hover:text-[#39FF14]'
                        : 'bg-[#39FF14] border-[#39FF14] text-black'
                    }`}
                  >
                    {isMuted ? (
                      <>
                        <VolumeX className="h-3.5 w-3.5" /> Sound
                      </>
                    ) : (
                      <>
                        <Volume2 className="h-3.5 w-3.5" /> On
                      </>
                    )}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={openTheater}
                  aria-label="Expand showroom film"
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/75 border border-zinc-700/80 text-white hover:border-[#39FF14] hover:text-[#39FF14] transition-colors"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Right: Editorial Details & Interactive 5-Bike Chapters */}
          <div className="lg:col-span-8 flex flex-col gap-5">
            <div>
              <p className="text-xs font-medium tracking-wider text-[#39FF14] uppercase">
                Showroom Film
              </p>
              <h3 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
                Ride Your Dream — Five Flagship Icons
              </h3>
              <p className="mt-2 text-sm text-zinc-400 max-w-xl">
                Watch the vault doors open on all five BNL Showroom flagship superbikes in one
                reveal. Select any timestamp below to jump directly to that frame or open the bike
                on the interactive 3D stage.
              </p>
            </div>

            <div className="divide-y divide-zinc-800/80 rounded-xl border border-zinc-800/90 bg-[#07090d]">
              {FILM_CHAPTERS.map((chapter) => {
                const isActive = activeChapter?.bikeId === chapter.bikeId;
                return (
                  <div
                    key={chapter.bikeId}
                    className={`flex items-center justify-between gap-3 px-4 py-3 transition-colors ${
                      isActive ? 'bg-[#39FF14]/10' : 'hover:bg-zinc-900/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => jumpToChapter(chapter)}
                      className="flex items-center gap-3 text-left min-w-0 flex-1"
                    >
                      <span
                        className={`font-mono-tabular text-xs font-semibold px-2 py-0.5 rounded border shrink-0 ${
                          isActive
                            ? 'border-[#39FF14] text-[#39FF14] bg-[#39FF14]/10'
                            : 'border-zinc-800 text-zinc-400 bg-zinc-900/80'
                        }`}
                      >
                        {chapter.timestamp}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[11px] text-zinc-500">{chapter.label}</div>
                        <div
                          className={`text-sm font-medium truncate ${
                            isActive ? 'text-[#39FF14]' : 'text-zinc-100'
                          }`}
                        >
                          {chapter.displayName}
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onInspect3D(chapter.bikeId)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#39FF14] hover:text-[#39FF14] transition-colors whitespace-nowrap shrink-0"
                    >
                      <Box className="h-3.5 w-3.5" />
                      3D Stage
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={openTheater}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#39FF14] px-4 py-2.5 text-xs font-semibold text-black hover:bg-[#4dff2b] transition-colors whitespace-nowrap shrink-0"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                Watch Fullscreen
              </button>
              <button
                type="button"
                onClick={toggleMute}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-[#0c0e13] px-4 py-2.5 text-xs font-medium text-zinc-200 hover:border-[#39FF14] hover:text-[#39FF14] transition-colors whitespace-nowrap shrink-0"
              >
                {isMuted ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                {isMuted ? 'Unmute Film Audio' : 'Mute Film Audio'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Fullscreen Theater Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="BNL Showroom Film"
          onClick={closeTheater}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex flex-col items-center max-h-[92vh] w-full max-w-[440px]"
          >
            <button
              type="button"
              onClick={closeTheater}
              aria-label="Close fullscreen video"
              className="self-end mb-2 flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-700 bg-[#0c0e13] text-zinc-200 hover:border-[#39FF14] hover:text-[#39FF14] transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
            <video
              ref={modalVideoRef}
              src={VIDEO_SRC}
              autoPlay
              controls
              loop
              playsInline
              className="max-h-[84vh] w-full aspect-[9/16] rounded-2xl border border-zinc-800 bg-black object-contain shadow-2xl"
            />
          </div>
        </div>
      )}
    </>
  );
}
