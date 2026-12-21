import { Sparkles, X, Plus } from 'lucide-react';
import type { BikeModel } from '../data/bikes';

interface ComparisonSectionProps {
  bikes: BikeModel[];
  compareIds: string[];
  onSetCompareSlot: (slotIndex: number, bikeId: string) => void;
  onRemoveCompare: (bikeId: string) => void;
  onAddThirdSlot: () => void;
  onAskAiCompare: (comparedBikes: BikeModel[]) => void;
  onInspect3D: (bikeId: string) => void;
}

export function ComparisonSection({
  bikes,
  compareIds,
  onSetCompareSlot,
  onRemoveCompare,
  onAddThirdSlot,
  onAskAiCompare,
  onInspect3D,
}: ComparisonSectionProps) {
  const comparedBikes = compareIds
    .map((id) => bikes.find((b) => b.id === id))
    .filter((b): b is BikeModel => Boolean(b));

  const maxPower = Math.max(...bikes.map((b) => b.powerPs));
  const maxSpeed = Math.max(...bikes.map((b) => b.topSpeedKmh));
  const maxTorque = Math.max(...bikes.map((b) => b.torqueNm));

  return (
    <section id="compare" className="py-16 border-t border-zinc-900 bg-[#07090d]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
          <div>
            <p className="text-xs font-medium tracking-wider text-[#39FF14] uppercase">
              Engineering Benchmark
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-white mt-1">
              Side-by-Side Comparison
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {comparedBikes.length < 3 && (
              <button
                type="button"
                onClick={onAddThirdSlot}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-[#0c0e13] px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-[#39FF14]/60 hover:text-[#39FF14] transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Add 3rd Bike
              </button>
            )}
            <button
              type="button"
              disabled={comparedBikes.length < 2}
              onClick={() => onAskAiCompare(comparedBikes)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#39FF14] px-4 py-2 text-xs font-semibold text-black hover:bg-[#4dff2b] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Ask BIKE AI to Compare
            </button>
          </div>
        </div>

        {/* Comparison Matrix Table */}
        <div className="rounded-2xl border border-zinc-800 bg-[#0b0d12] overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-zinc-800">
                <th className="p-4 sm:p-5 w-48 text-xs font-medium text-zinc-400 align-bottom">
                  Specification
                </th>
                {comparedBikes.map((bike, idx) => (
                  <th key={`${bike.id}-${idx}`} className="p-4 sm:p-5 align-top">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-[11px] font-mono-tabular text-zinc-500">
                        Slot 0{idx + 1}
                      </span>
                      {comparedBikes.length > 2 && (
                        <button
                          type="button"
                          onClick={() => onRemoveCompare(bike.id)}
                          aria-label={`Remove ${bike.name} from comparison`}
                          className="text-zinc-500 hover:text-zinc-200 transition-colors"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                    <select
                      value={bike.id}
                      onChange={(e) => onSetCompareSlot(idx, e.target.value)}
                      aria-label={`Select bike for comparison slot ${idx + 1}`}
                      className="w-full rounded-xl border border-zinc-800 bg-[#07090d] px-3 py-2 text-sm font-semibold text-white focus:border-[#39FF14] focus:outline-none"
                    >
                      {bikes.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.name}
                        </option>
                      ))}
                    </select>
                    <div className="mt-2.5 flex items-center justify-between text-xs">
                      <span className="font-mono-tabular font-semibold text-[#39FF14]">
                        {bike.priceFormatted}
                      </span>
                      <button
                        type="button"
                        onClick={() => onInspect3D(bike.id)}
                        className="text-zinc-400 hover:text-white underline underline-offset-4 transition-colors"
                      >
                        {bike.has3d ? 'Load 3D' : 'View Photo'}
                      </button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 text-xs sm:text-sm">
              <tr>
                <td className="p-4 font-medium text-zinc-400">Category</td>
                {comparedBikes.map((b) => (
                  <td key={b.id} className="p-4 text-zinc-200">
                    {b.category} · {b.country}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-medium text-zinc-400">Engine Architecture</td>
                {comparedBikes.map((b) => (
                  <td key={b.id} className="p-4 text-zinc-100 font-medium">
                    {b.engineType}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-medium text-zinc-400">Peak Power</td>
                {comparedBikes.map((b) => (
                  <td key={b.id} className="p-4">
                    <div className="font-mono-tabular font-semibold text-white">
                      {b.powerPs} PS
                    </div>
                    <div className="mt-1.5 h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                      <div
                        className="h-full bg-[#39FF14]"
                        style={{ width: `${Math.round((b.powerPs / maxPower) * 100)}%` }}
                      />
                    </div>
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-medium text-zinc-400">Peak Torque</td>
                {comparedBikes.map((b) => (
                  <td key={b.id} className="p-4">
                    <div className="font-mono-tabular font-semibold text-zinc-100">
                      {b.torque}
                    </div>
                    <div className="mt-1.5 h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                      <div
                        className="h-full bg-zinc-300"
                        style={{ width: `${Math.round((b.torqueNm / maxTorque) * 100)}%` }}
                      />
                    </div>
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-medium text-zinc-400">Top Speed</td>
                {comparedBikes.map((b) => (
                  <td key={b.id} className="p-4">
                    <div className="font-mono-tabular font-semibold text-white">
                      {b.topSpeed}
                    </div>
                    <div className="mt-1.5 h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                      <div
                        className="h-full bg-[#39FF14]"
                        style={{ width: `${Math.round((b.topSpeedKmh / maxSpeed) * 100)}%` }}
                      />
                    </div>
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-medium text-zinc-400">Weight</td>
                {comparedBikes.map((b) => (
                  <td key={b.id} className="p-4 font-mono-tabular text-zinc-200">
                    {b.weight}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-medium text-zinc-400">Power-to-Weight</td>
                {comparedBikes.map((b) => (
                  <td key={b.id} className="p-4 font-mono-tabular font-semibold text-[#39FF14]">
                    {(b.powerPs / b.weightKg).toFixed(2)} PS/kg
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-medium text-zinc-400">Suspension</td>
                {comparedBikes.map((b) => (
                  <td key={b.id} className="p-4 text-zinc-300">
                    {b.suspension}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-medium text-zinc-400">Braking System</td>
                {comparedBikes.map((b) => (
                  <td key={b.id} className="p-4 text-zinc-300">
                    {b.brakes}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-medium text-zinc-400">Redline Limit</td>
                {comparedBikes.map((b) => (
                  <td key={b.id} className="p-4 font-mono-tabular text-zinc-200">
                    {b.redlineRpm.toLocaleString()} RPM
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
