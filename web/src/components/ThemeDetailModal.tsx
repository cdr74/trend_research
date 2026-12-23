import React from "react";
import { RadarItem, ThemeBlip } from "../types";

interface ThemeDetailModalProps {
  themeBlip: ThemeBlip | null;
  onClose: () => void;
  onSelectMember: (item: RadarItem) => void;
  onInspectInTable: (topicName: string) => void;
}

export const ThemeDetailModal: React.FC<ThemeDetailModalProps> = ({
  themeBlip,
  onClose,
  onSelectMember,
  onInspectInTable,
}) => {
  if (!themeBlip) return null;

  const ringBadgeStyle =
    themeBlip.recommended_ring === "Adopt"
      ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
      : themeBlip.recommended_ring === "Trial"
      ? "bg-blue-500/20 text-blue-300 border-blue-500/30"
      : themeBlip.recommended_ring === "Assess"
      ? "bg-amber-500/20 text-amber-300 border-amber-500/30"
      : "bg-red-500/20 text-red-300 border-red-500/30";

  const pillarEntries = Object.entries(themeBlip.categoryCounts).sort(
    (a, b) => (b[1] || 0) - (a[1] || 0)
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="bg-[#121826] border border-[#1f293d] rounded-2xl w-full max-w-3xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex justify-between items-start p-6 border-b border-[#1f293d]">
          <div>
            <div className="flex items-center space-x-2 flex-wrap gap-y-1">
              <span className="px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-wider border bg-purple-950/60 text-purple-300 border-purple-500/40">
                Collapsed Macro Theme
              </span>
              <span className="text-xs uppercase font-bold tracking-widest text-slate-400">
                • Pillar: {themeBlip.category}
              </span>
            </div>
            <h2 className="text-2xl font-bold text-slate-100 mt-1.5">
              {themeBlip.topicName}
            </h2>
            <div className="flex items-center space-x-2.5 mt-2.5 flex-wrap gap-y-1.5">
              <span
                className={`px-2.5 py-0.5 text-xs font-semibold rounded-full border ${ringBadgeStyle}`}
              >
                Ring: {themeBlip.recommended_ring}
              </span>
              <span className="px-2.5 py-0.5 text-xs font-semibold rounded-md bg-amber-500/20 text-amber-300 border border-amber-500/30">
                {themeBlip.memberCount}{" "}
                {themeBlip.memberCount === 1 ? "Signal" : "Collapsed Implementations"}
              </span>
              {pillarEntries.map(([pillar, count]) => (
                <span
                  key={pillar}
                  className="px-2 py-0.5 text-[11px] font-medium rounded-md bg-[#161f33] text-slate-300 border border-[#1f293d]"
                >
                  {pillar}: {count}
                </span>
              ))}
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-200 text-xl font-bold p-1"
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-6 max-h-[72vh] overflow-y-auto">
          {/* Aggregate Scores */}
          <div className="grid grid-cols-4 gap-3">
            <div className="bg-[#0b0f19] border border-[#1f293d] p-3 rounded-xl text-center">
              <div className="text-[11px] text-slate-400 uppercase font-semibold">
                Peak Viability
              </div>
              <div className="text-xl font-bold font-mono text-emerald-400 mt-1">
                {(themeBlip.maxViability * 100).toFixed(0)}%
              </div>
            </div>
            <div className="bg-[#0b0f19] border border-[#1f293d] p-3 rounded-xl text-center">
              <div className="text-[11px] text-slate-400 uppercase font-semibold">
                Median Viability
              </div>
              <div className="text-xl font-bold font-mono text-teal-400 mt-1">
                {(themeBlip.medianViability * 100).toFixed(0)}%
              </div>
            </div>
            <div className="bg-[#0b0f19] border border-[#1f293d] p-3 rounded-xl text-center">
              <div className="text-[11px] text-slate-400 uppercase font-semibold">
                Median Hype
              </div>
              <div className="text-xl font-bold font-mono text-amber-400 mt-1">
                {(themeBlip.medianHype * 100).toFixed(0)}%
              </div>
            </div>
            <div className="bg-[#0b0f19] border border-[#1f293d] p-3 rounded-xl text-center">
              <div className="text-[11px] text-slate-400 uppercase font-semibold">
                Corroboration
              </div>
              <div className="text-xl font-bold font-mono text-sky-400 mt-1">
                {themeBlip.totalCorroboration}x
              </div>
            </div>
          </div>

          {/* Synthesized Theme Summary */}
          {themeBlip.summary && (
            <div>
              <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Synthesized Technique & Engineering Scope
              </h3>
              <p className="text-sm text-slate-200 leading-relaxed bg-[#0b0f19] p-4 rounded-xl border border-[#1f293d]">
                {themeBlip.summary}
              </p>
            </div>
          )}

          {/* Canonical Implementations */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-amber-300">
                ★ Top Canonical Implementations ({themeBlip.canonicalMembers.length})
              </h3>
              <button
                onClick={() => onInspectInTable(themeBlip.topicName)}
                className="text-xs text-blue-400 hover:text-blue-300 underline font-semibold"
              >
                Open Full Theme in Matrix Table ↗
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {themeBlip.canonicalMembers.map((member) => (
                <div
                  key={member.id}
                  onClick={() => onSelectMember(member)}
                  className="bg-[#0b0f19] border border-[#1f293d] hover:border-blue-500/60 rounded-xl p-3.5 cursor-pointer transition-all group"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-slate-100 group-hover:text-blue-300 truncate">
                      {member.name}
                    </span>
                    <span className="text-[11px] font-mono text-emerald-400 shrink-0">
                      {(member.viability_score * 100).toFixed(0)}%
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                    {member.key_innovation}
                  </p>
                  <div className="flex items-center justify-between text-[10px] text-slate-500 mt-2 pt-2 border-t border-[#1f293d]/80">
                    <span>{member.category}</span>
                    <span>
                      {member.evidence_tier} • Vel {member.velocity_score.toFixed(1)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* All Collapsed Signals in this (Theme, Ring) */}
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-400 mb-2">
              All {themeBlip.allMembers.length} Signals in {themeBlip.recommended_ring}
            </h3>
            <div className="bg-[#0b0f19] border border-[#1f293d] rounded-xl divide-y divide-[#1f293d] max-h-60 overflow-y-auto">
              {themeBlip.allMembers.map((member) => (
                <div
                  key={member.id}
                  onClick={() => onSelectMember(member)}
                  className="px-4 py-2.5 flex items-center justify-between hover:bg-[#161f33] cursor-pointer transition-colors text-xs"
                >
                  <div className="min-w-0 pr-3">
                    <div className="flex items-center space-x-2">
                      {member.is_canonical !== false && (
                        <span className="text-amber-400 text-[10px]" title="Canonical Exemplar">
                          ★
                        </span>
                      )}
                      <span className="font-semibold text-slate-200 truncate">
                        {member.name}
                      </span>
                      <span className="text-[10px] text-slate-500 shrink-0">
                        ({member.category})
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center space-x-3 shrink-0 font-mono text-[11px]">
                    <span className="text-emerald-400">
                      V:{(member.viability_score * 100).toFixed(0)}%
                    </span>
                    <span className="text-amber-400">
                      H:{(member.hype_score * 100).toFixed(0)}%
                    </span>
                    <span className="text-slate-400">{member.lifecycle_stage}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
