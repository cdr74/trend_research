import React, { useEffect, useState, useMemo } from "react";
import {
  RadarData,
  RadarItem,
  RadarRing,
  QECategory,
  EvidenceTier,
  GranularityMode,
  ThemeBlip,
} from "./types";
import { RadarChart } from "./components/RadarChart";
import { TableView } from "./components/TableView";
import { ClusterMap } from "./components/ClusterMap";
import { FilterSidebar } from "./components/FilterSidebar";
import { ItemDetailModal } from "./components/ItemDetailModal";
import { ThemeDetailModal } from "./components/ThemeDetailModal";
import { parseSearchQuery, matchesQuery } from "./utils/tokenSearch";
import { aggregateThemeBlips, selectTopExemplars } from "./utils/themeAggregation";

type ViewMode = "radar" | "table" | "cluster";

export const App: React.FC = () => {
  const [data, setData] = useState<RadarData | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeView, setActiveView] = useState<ViewMode>("radar");

  // Filter States
  const [selectedRings, setSelectedRings] = useState<Set<RadarRing>>(
    new Set(["Adopt", "Trial", "Assess", "Hold"])
  );
  const [selectedCategories, setSelectedCategories] = useState<Set<QECategory>>(
    new Set([
      "Spec & Model",
      "Test Synthesis",
      "Execution & Optimization",
      "Triage & Self-Healing",
      "Agent Systems",
      "Governance & Evals",
    ])
  );
  const [selectedEvidenceTiers, setSelectedEvidenceTiers] = useState<Set<EvidenceTier>>(
    new Set([
      "Academic Peer-Reviewed",
      "Open Source Repo",
      "Engineering Post-Mortem",
      "Vendor Announcement",
    ])
  );
  const [selectedTrack, setSelectedTrack] = useState<"all" | "testing" | "evaluation">("all");
  const [selectedTheme, setSelectedTheme] = useState<string | null>(null);
  const [minViability, setMinViability] = useState<number>(0.0);
  const [maxHype, setMaxHype] = useState<number>(1.0);
  const [granularity, setGranularity] = useState<GranularityMode>("themes");
  const [minVelocity, setMinVelocity] = useState<number>(0);
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [selectedItem, setSelectedItem] = useState<RadarItem | null>(null);
  const [selectedThemeBlip, setSelectedThemeBlip] = useState<ThemeBlip | null>(null);

  useEffect(() => {
    fetch("./radar.json")
      .then((res) => res.json())
      .then((json: RadarData) => {
        setData(json);
        setLoading(false);
      })
      .catch((err) => {
        console.error("Failed to load radar.json:", err);
        setLoading(false);
      });
  }, []);

  const toggleRing = (ring: RadarRing) => {
    setSelectedRings((prev) => {
      const next = new Set(prev);
      if (next.has(ring)) next.delete(ring);
      else next.add(ring);
      return next;
    });
  };

  const toggleCategory = (cat: QECategory) => {
    setSelectedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  };

  const toggleEvidenceTier = (tier: EvidenceTier) => {
    setSelectedEvidenceTiers((prev) => {
      const next = new Set(prev);
      if (next.has(tier)) next.delete(tier);
      else next.add(tier);
      return next;
    });
  };

  const resetFilters = () => {
    setSelectedRings(new Set(["Adopt", "Trial", "Assess", "Hold"]));
    setSelectedCategories(
      new Set([
        "Spec & Model",
        "Test Synthesis",
        "Execution & Optimization",
        "Triage & Self-Healing",
        "Agent Systems",
        "Governance & Evals",
      ])
    );
    setSelectedEvidenceTiers(
      new Set([
        "Academic Peer-Reviewed",
        "Open Source Repo",
        "Engineering Post-Mortem",
        "Vendor Announcement",
      ])
    );
    setMinViability(0.0);
    setMaxHype(1.0);
    setMinVelocity(0);
    setSearchTerm("");
    setSelectedTrack("all");
    setSelectedTheme(null);
  };

  const testingCount = useMemo(
    () => (data ? data.items.filter((it) => (it.track || "testing") === "testing").length : 0),
    [data]
  );
  const evaluationCount = useMemo(
    () => (data ? data.items.filter((it) => it.track === "evaluation").length : 0),
    [data]
  );

  const availableThemes = useMemo(() => {
    if (!data) return [];
    const themes = new Set<string>();
    for (const it of data.items) {
      if (it.topic_name) themes.add(it.topic_name);
    }
    return Array.from(themes).sort();
  }, [data]);

  const baseFilteredItems = useMemo(() => {
    if (!data) return [];
    const parsedQuery = parseSearchQuery(searchTerm);

    return data.items.filter((item) => {
      if (selectedTrack !== "all") {
        const itemTrack = item.track || "testing";
        if (itemTrack !== selectedTrack) return false;
      }
      if (selectedTheme && item.topic_name !== selectedTheme) return false;
      if (!selectedRings.has(item.recommended_ring)) return false;
      if (!selectedCategories.has(item.category)) return false;
      if (!selectedEvidenceTiers.has(item.evidence_tier)) return false;
      if (item.viability_score < minViability) return false;
      if (item.hype_score > maxHype) return false;
      if (minVelocity > 0 && (item.velocity_score || 0) < minVelocity) return false;
      if (!matchesQuery(item, parsedQuery)) return false;
      return true;
    });
  }, [
    data,
    selectedTrack,
    selectedTheme,
    selectedRings,
    selectedCategories,
    selectedEvidenceTiers,
    minViability,
    maxHype,
    minVelocity,
    searchTerm,
  ]);

  const themeBlips = useMemo(
    () => aggregateThemeBlips(baseFilteredItems, data?.topic_summaries),
    [baseFilteredItems, data?.topic_summaries]
  );

  const filteredItems = useMemo(() => {
    if (granularity === "exemplars") {
      return selectTopExemplars(themeBlips, 3);
    }
    return baseFilteredItems;
  }, [baseFilteredItems, granularity, themeBlips]);

  const handleSelectThemeBlip = (blip: ThemeBlip) => {
    if (blip.singleItem) {
      setSelectedItem(blip.singleItem);
      return;
    }
    setSelectedThemeBlip(blip);
  };

  const handleInspectThemeInTable = (topicName: string) => {
    setSelectedThemeBlip(null);
    setSelectedTheme(topicName);
    setGranularity("all");
    setActiveView("table");
  };

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center text-slate-400">
        Loading Horizon Radar Intelligence...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0b0f19] flex flex-col font-sans">
      {/* Top Header */}
      <header className="border-b border-[#1f293d] bg-[#121826]/80 backdrop-blur sticky top-0 z-40 px-8 py-4 flex justify-between items-center">
        <div>
          <div className="flex items-center space-x-3">
            <span className="w-3 h-3 rounded-full bg-emerald-400 animate-pulse"></span>
            <h1 className="text-xl font-bold tracking-tight text-slate-100">
              AI Test Engineering Horizon Radar
            </h1>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Deterministic Anti-Hype Penalties & Tier-1 Banking Enterprise Viability Vetting
          </p>
        </div>

        {/* 3 View Modes Switcher */}
        <div className="flex items-center space-x-1.5 bg-[#0b0f19] p-1 rounded-xl border border-[#1f293d]">
          <button
            onClick={() => setActiveView("radar")}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
              activeView === "radar"
                ? "bg-blue-600 text-white shadow"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Radar Quadrant
          </button>
          <button
            onClick={() => setActiveView("table")}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
              activeView === "table"
                ? "bg-blue-600 text-white shadow"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Matrix Table ({granularity === "themes" ? themeBlips.length : filteredItems.length})
          </button>
          <button
            onClick={() => setActiveView("cluster")}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
              activeView === "cluster"
                ? "bg-blue-600 text-white shadow"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Semantic Clusters (UMAP)
          </button>
        </div>
      </header>

      {/* Sub-Header / Dual-Track & Curation Switcher Bar */}
      <div className="border-b border-[#1f293d] bg-[#101622] px-8 py-2.5 flex items-center justify-between flex-wrap gap-y-2">
        <div className="flex items-center space-x-5 flex-wrap gap-y-2">
          {/* 3-Level Granularity Switcher (ADR-0030) */}
          <div className="flex items-center space-x-1 bg-[#0b0f19] p-1 rounded-xl border border-[#1f293d]">
            <button
              onClick={() => setGranularity("themes")}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all flex items-center space-x-1.5 ${
                granularity === "themes"
                  ? "bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow"
                  : "text-slate-400 hover:text-slate-200 border border-transparent"
              }`}
              title="Collapse each dynamic theme into 1 macro blip per ring"
            >
              <span>★</span>
              <span>Themes</span>
            </button>
            <button
              onClick={() => setGranularity("exemplars")}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all flex items-center space-x-1.5 ${
                granularity === "exemplars"
                  ? "bg-purple-500/20 text-purple-300 border border-purple-500/40 shadow"
                  : "text-slate-400 hover:text-slate-200 border border-transparent"
              }`}
              title="Show top 2–3 canonical tool implementations per theme"
            >
              <span>◆</span>
              <span>Top Exemplars</span>
            </button>
            <button
              onClick={() => setGranularity("all")}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all flex items-center space-x-1.5 ${
                granularity === "all"
                  ? "bg-blue-600/20 text-blue-300 border border-blue-500/40 shadow"
                  : "text-slate-400 hover:text-slate-200 border border-transparent"
              }`}
              title="Show every individual evaluated signal"
            >
              <span>🌐</span>
              <span>All Signals</span>
            </button>
          </div>

          {/* Domain Track Switcher */}
          <div className="flex items-center space-x-2">
            <span className="text-xs uppercase font-bold text-slate-400 tracking-wider mr-1">
              Track:
            </span>
            <button
              onClick={() => setSelectedTrack("all")}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                selectedTrack === "all"
                  ? "bg-slate-700 text-white shadow"
                  : "text-slate-400 hover:text-slate-200 hover:bg-[#1a233a]"
              }`}
            >
              All ({data?.items.length ?? 0})
            </button>
            <button
              onClick={() => setSelectedTrack("testing")}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                selectedTrack === "testing"
                  ? "bg-blue-600 text-white shadow"
                  : "text-slate-400 hover:text-slate-200 hover:bg-[#1a233a]"
              }`}
            >
              Testing ({testingCount})
            </button>
            <button
              onClick={() => setSelectedTrack("evaluation")}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                selectedTrack === "evaluation"
                  ? "bg-purple-600 text-white shadow"
                  : "text-slate-400 hover:text-slate-200 hover:bg-[#1a233a]"
              }`}
            >
              AI Evaluation ({evaluationCount})
            </button>
          </div>
        </div>

        <div className="text-xs text-slate-400 flex items-center space-x-2">
          {granularity === "themes" ? (
            <span>
              Showing <span className="font-semibold text-amber-300">{themeBlips.length}</span>{" "}
              Collapsed Theme Blips covering{" "}
              <span className="font-semibold text-slate-200">{baseFilteredItems.length}</span> of{" "}
              <span className="font-semibold text-slate-200">{data?.items.length ?? 0}</span>{" "}
              signals
            </span>
          ) : (
            <span>
              Showing <span className="font-semibold text-slate-200">{filteredItems.length}</span>{" "}
              {granularity === "exemplars" ? "Top Exemplars" : "Signals"} of{" "}
              <span className="font-semibold text-slate-200">{data?.items.length ?? 0}</span> total
            </span>
          )}
          {granularity !== "all" && (
            <button
              onClick={() => setGranularity("all")}
              className="text-[11px] text-blue-400 hover:text-blue-300 underline font-medium"
            >
              (Show All)
            </button>
          )}
        </div>
      </div>

      {/* Main Container */}
      <main className="flex-1 px-6 py-5 flex gap-6 min-w-0">
        {/* Left Filter Sidebar */}
        <FilterSidebar
          selectedRings={selectedRings}
          onToggleRing={toggleRing}
          selectedCategories={selectedCategories}
          onToggleCategory={toggleCategory}
          selectedEvidenceTiers={selectedEvidenceTiers}
          onToggleEvidenceTier={toggleEvidenceTier}
          minViability={minViability}
          onChangeMinViability={setMinViability}
          maxHype={maxHype}
          onChangeMaxHype={setMaxHype}
          minVelocity={minVelocity}
          onChangeMinVelocity={setMinVelocity}
          granularity={granularity}
          onChangeGranularity={setGranularity}
          searchTerm={searchTerm}
          onChangeSearchTerm={setSearchTerm}
          onResetFilters={resetFilters}
          availableThemes={availableThemes}
          selectedTheme={selectedTheme}
          onSelectTheme={setSelectedTheme}
        />

        {/* Center Presentation View */}
        <div className="flex-1 min-w-0 flex flex-col items-stretch">
          {activeView === "radar" && (
            <RadarChart
              items={filteredItems}
              selectedItem={selectedItem}
              onSelectItem={setSelectedItem}
              granularity={granularity}
              themeBlips={themeBlips}
              selectedThemeBlip={selectedThemeBlip}
              onSelectThemeBlip={handleSelectThemeBlip}
            />
          )}
          {activeView === "table" && (
            <TableView
              items={filteredItems}
              selectedItem={selectedItem}
              onSelectItem={setSelectedItem}
              selectedTheme={selectedTheme}
              onSelectTheme={setSelectedTheme}
              granularity={granularity}
              themeBlips={themeBlips}
              onSelectThemeBlip={handleSelectThemeBlip}
            />
          )}
          {activeView === "cluster" && (
            <ClusterMap
              items={filteredItems}
              selectedItem={selectedItem}
              onSelectItem={setSelectedItem}
              granularity={granularity}
              themeBlips={themeBlips}
              selectedThemeBlip={selectedThemeBlip}
              onSelectThemeBlip={handleSelectThemeBlip}
            />
          )}
        </div>
      </main>

      {/* Modal Inspectors */}
      <ThemeDetailModal
        themeBlip={selectedThemeBlip}
        onClose={() => setSelectedThemeBlip(null)}
        onSelectMember={(member) => {
          setSelectedThemeBlip(null);
          setSelectedItem(member);
        }}
        onInspectInTable={handleInspectThemeInTable}
      />
      <ItemDetailModal item={selectedItem} onClose={() => setSelectedItem(null)} />
    </div>
  );
};
