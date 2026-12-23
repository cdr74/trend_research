import React, { useRef, useState } from "react";
import { RadarItem, QECategory, GranularityMode, ThemeBlip } from "../types";
import { useZoomPan, svgToContainerPoint } from "../hooks/useZoomPan";
import { ZoomControls } from "./ZoomControls";
import { shortenThemeLabel } from "../utils/themeAggregation";

interface ClusterMapProps {
  items: RadarItem[];
  selectedItem: RadarItem | null;
  onSelectItem: (item: RadarItem) => void;
  granularity?: GranularityMode;
  themeBlips?: ThemeBlip[];
  selectedThemeBlip?: ThemeBlip | null;
  onSelectThemeBlip?: (blip: ThemeBlip) => void;
}

const CATEGORY_COLORS: Record<QECategory, string> = {
  "Spec & Model": "#38bdf8", // sky
  "Test Synthesis": "#818cf8", // indigo
  "Execution & Optimization": "#34d399", // emerald
  "Triage & Self-Healing": "#fbbf24", // amber
  "Agent Systems": "#f472b6", // pink
  "Governance & Evals": "#a78bfa", // purple
};

export const ClusterMap: React.FC<ClusterMapProps> = ({
  items,
  selectedItem,
  onSelectItem,
  granularity = "all",
  themeBlips = [],
  selectedThemeBlip = null,
  onSelectThemeBlip,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hoveredItem, setHoveredItem] = useState<RadarItem | null>(null);
  const [hoveredTheme, setHoveredTheme] = useState<ThemeBlip | null>(null);
  const isThemesMode = granularity === "themes" && onSelectThemeBlip !== undefined;

  const width = 760;
  const height = 560;
  const padding = 60;

  const innerWidth = width - padding * 2;
  const innerHeight = height - padding * 2;

  const {
    svgRef,
    transform,
    zoomIn,
    zoomOut,
    resetZoom,
    hasDraggedRef,
    handlers,
  } = useZoomPan({ minZoom: 0.6, maxZoom: 6.0 });

  // Convert normalized [-1.0, 1.0] coordinate to canvas space
  const getCanvasCoords = (
    item: { cluster_x?: number; cluster_y?: number },
    index: number,
    totalCount: number
  ): { x: number; y: number } => {
    let nx = item.cluster_x;
    let ny = item.cluster_y;

    // Fallback if coordinates missing: arrange in a deterministic circle
    if (nx === undefined || ny === undefined) {
      const angle = (index / Math.max(totalCount, 1)) * 2 * Math.PI;
      nx = Math.cos(angle) * 0.7;
      ny = Math.sin(angle) * 0.7;
    }

    const x = padding + ((nx + 1.0) / 2.0) * innerWidth;
    const y = padding + ((ny + 1.0) / 2.0) * innerHeight;
    return { x, y };
  };

  const scalePow = Math.pow(transform.k, 0.45);
  const hoveredIdx = hoveredItem ? items.findIndex((it) => it.id === hoveredItem.id) : -1;
  const hoveredCoords =
    hoveredItem && hoveredIdx >= 0 ? getCanvasCoords(hoveredItem, hoveredIdx, items.length) : null;
  const hoveredThemeIdx = hoveredTheme
    ? themeBlips.findIndex((b) => b.id === hoveredTheme.id)
    : -1;
  const hoveredThemeCoords =
    hoveredTheme && hoveredThemeIdx >= 0
      ? getCanvasCoords(hoveredTheme, hoveredThemeIdx, themeBlips.length)
      : null;

  const hoveredThemeScreen = hoveredThemeCoords
    ? svgToContainerPoint(
        svgRef.current,
        containerRef.current,
        hoveredThemeCoords.x * transform.k + transform.x,
        hoveredThemeCoords.y * transform.k + transform.y
      )
    : null;
  const hoveredItemScreen = hoveredCoords
    ? svgToContainerPoint(
        svgRef.current,
        containerRef.current,
        hoveredCoords.x * transform.k + transform.x,
        hoveredCoords.y * transform.k + transform.y
      )
    : null;

  return (
    <div
      ref={containerRef}
      className="relative w-full flex flex-col items-center select-none bg-[#121826] border border-[#1f293d] rounded-2xl p-6 shadow-2xl overflow-hidden"
    >
      <div className="w-full flex justify-between items-center mb-4 px-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-200">
            Semantic Cluster Map (UMAP 2D Projection)
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Manifold projection of 1536-dimensional embeddings. Closer distance indicates higher semantic & architectural overlap.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-[11px] max-w-md justify-end">
          {Object.entries(CATEGORY_COLORS).map(([cat, color]) => (
            <div key={cat} className="flex items-center space-x-1.5 bg-[#1b2234] px-2 py-0.5 rounded-md border border-slate-700/50">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: color }} />
              <span className="text-slate-300 font-medium">{cat}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="relative w-full h-[calc(100vh-270px)] min-h-[520px] flex justify-center overflow-hidden rounded-xl border border-[#1f293d]/50 bg-[#0d121f]">
        <svg
          ref={svgRef}
          {...handlers}
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="xMidYMid meet"
          className="cursor-grab active:cursor-grabbing w-full h-full"
        >
          <g transform={`translate(${transform.x}, ${transform.y}) scale(${transform.k})`}>
            {/* Subtle coordinate grid lines */}
            <line x1={width / 2} y1={padding / 2} x2={width / 2} y2={height - padding / 2} stroke="#1e293b" strokeDasharray="3 3" />
            <line x1={padding / 2} y1={height / 2} x2={width - padding / 2} y2={height / 2} stroke="#1e293b" strokeDasharray="3 3" />

            {/* Semantic Nodes with scale-invariant radius */}
            {isThemesMode
              ? themeBlips.map((blip, idx) => {
                  const { x, y } = getCanvasCoords(blip, idx, themeBlips.length);
                  const isSelected = selectedThemeBlip?.id === blip.id;
                  const isHovered = hoveredTheme?.id === blip.id;
                  const color = CATEGORY_COLORS[blip.category] || "#94a3b8";

                  const sizeBoost = Math.min(8.0, Math.log2(blip.memberCount + 1) * 2.5);
                  const baseRadius = (isSelected || isHovered ? 8.5 : 6.5) + sizeBoost;
                  const nodeRadius = Math.max(4.5, baseRadius / scalePow);
                  const haloRadius = Math.max(9.0, (baseRadius + 7.0) / scalePow);
                  const fontSize = Math.max(7.5, (isSelected || isHovered ? 10.5 : 9.0) / scalePow);
                  const countFontSize = Math.max(6.5, 8.5 / scalePow);
                  const labelOffset = nodeRadius + Math.max(4.0, 5.0 / scalePow);

                  return (
                    <g
                      key={blip.id}
                      className="cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (hasDraggedRef.current) return;
                        onSelectThemeBlip(blip);
                      }}
                      onMouseEnter={() => setHoveredTheme(blip)}
                      onMouseLeave={() => setHoveredTheme(null)}
                    >
                      {(isSelected || isHovered) && (
                        <circle
                          cx={x}
                          cy={y}
                          r={haloRadius}
                          fill={color}
                          fillOpacity="0.25"
                          className="pointer-events-none animate-pulse"
                        />
                      )}
                      <circle
                        cx={x}
                        cy={y}
                        r={nodeRadius}
                        fill={color}
                        stroke="#0b0f19"
                        strokeWidth="1.5"
                        className="transition-all duration-150"
                      />
                      {blip.memberCount > 1 && (
                        <text
                          x={x}
                          y={y + countFontSize * 0.35}
                          fill="#0b0f19"
                          fontSize={countFontSize}
                          fontWeight="800"
                          textAnchor="middle"
                          className="pointer-events-none select-none"
                        >
                          {blip.memberCount}
                        </text>
                      )}
                      <text
                        x={x + labelOffset}
                        y={y + 3 / scalePow}
                        fill={isSelected || isHovered ? "#ffffff" : "#cbd5e1"}
                        fontSize={fontSize}
                        fontWeight={isSelected || isHovered ? "700" : "500"}
                        className="pointer-events-none drop-shadow-sm select-none"
                      >
                        {shortenThemeLabel(blip.displayName, 28)} ({blip.recommended_ring})
                      </text>
                    </g>
                  );
                })
              : items.map((item, idx) => {
                  const { x, y } = getCanvasCoords(item, idx, items.length);
                  const isSelected = selectedItem?.id === item.id;
                  const isHovered = hoveredItem?.id === item.id;
                  const color = CATEGORY_COLORS[item.category] || "#94a3b8";

                  const baseRadius = isSelected || isHovered ? 7.5 : 5.5;
                  const nodeRadius = Math.max(3.0, baseRadius / scalePow);
                  const haloRadius = Math.max(7.0, 14.0 / scalePow);
                  const fontSize = Math.max(7.5, (isSelected || isHovered ? 10.5 : 9.0) / scalePow);
                  const labelOffset = Math.max(6.0, 8.0 / scalePow);

                  return (
                    <g
                      key={item.id}
                      className="cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (hasDraggedRef.current) return;
                        onSelectItem(item);
                      }}
                      onMouseEnter={() => setHoveredItem(item)}
                      onMouseLeave={() => setHoveredItem(null)}
                    >
                      {(isSelected || isHovered) && (
                        <circle
                          cx={x}
                          cy={y}
                          r={haloRadius}
                          fill={color}
                          fillOpacity="0.25"
                          className="pointer-events-none animate-pulse"
                        />
                      )}
                      <circle
                        cx={x}
                        cy={y}
                        r={nodeRadius}
                        fill={color}
                        stroke="#0b0f19"
                        strokeWidth="1.5"
                        className="transition-all duration-150"
                      />
                      <text
                        x={x + labelOffset}
                        y={y + 3 / scalePow}
                        fill={isSelected || isHovered ? "#ffffff" : "#94a3b8"}
                        fontSize={fontSize}
                        fontWeight={isSelected || isHovered ? "700" : "500"}
                        className="pointer-events-none drop-shadow-sm select-none"
                      >
                        {item.name}
                      </text>
                    </g>
                  );
                })}
          </g>
        </svg>

        {/* Floating Pan/Zoom HUD Controls */}
        <ZoomControls
          zoomLevel={transform.k}
          onZoomIn={zoomIn}
          onZoomOut={zoomOut}
          onReset={resetZoom}
        />
      </div>

      {/* Floating Tooltip for Macro Theme */}
      {isThemesMode && hoveredTheme && hoveredThemeScreen && (
        <div
          className="absolute z-50 bg-[#1e293b] border border-slate-700 text-slate-100 rounded-xl p-3 shadow-2xl pointer-events-none max-w-xs transition-opacity duration-150"
          style={{
            left: Math.min(
              Math.max(hoveredThemeScreen.x - 40, 16),
              Math.max(16, hoveredThemeScreen.width - 280)
            ),
            top: Math.max(hoveredThemeScreen.y - 95, 16),
          }}
        >
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="font-bold text-xs text-white">{hoveredTheme.displayName}</span>
            <span className="text-[10px] font-semibold text-amber-300 shrink-0">
              {hoveredTheme.memberCount} signals
            </span>
          </div>
          <div className="text-[11px] text-slate-400 mb-1.5 line-clamp-2">
            {hoveredTheme.summary}
          </div>
          <div className="flex justify-between text-[10px] text-slate-400 border-t border-slate-700/60 pt-1">
            <span>
              Ring: <strong className="text-emerald-400">{hoveredTheme.recommended_ring}</strong>
            </span>
            <span>
              Viability:{" "}
              <strong className="text-blue-400">{hoveredTheme.medianViability.toFixed(2)}</strong>
            </span>
          </div>
        </div>
      )}

      {/* Floating Tooltip mapped through active transform */}
      {!isThemesMode && hoveredItem && hoveredItemScreen && (
        <div
          className="absolute z-50 bg-[#1e293b] border border-slate-700 text-slate-100 rounded-xl p-3 shadow-2xl pointer-events-none max-w-xs transition-opacity duration-150"
          style={{
            left: Math.min(
              Math.max(hoveredItemScreen.x - 40, 16),
              Math.max(16, hoveredItemScreen.width - 280)
            ),
            top: Math.max(hoveredItemScreen.y - 90, 16),
          }}
        >
          <div className="flex items-center justify-between mb-1">
            <span className="font-bold text-xs text-white">{hoveredItem.name}</span>
            <span className="text-[10px] font-semibold text-slate-300">
              {hoveredItem.category}
            </span>
          </div>
          <div className="text-[11px] text-slate-400 mb-1.5 line-clamp-2">
            {hoveredItem.key_innovation}
          </div>
          <div className="flex justify-between text-[10px] text-slate-400 border-t border-slate-700/60 pt-1">
            <span>Ring: <strong className="text-emerald-400">{hoveredItem.recommended_ring}</strong></span>
            <span>Viability: <strong className="text-blue-400">{hoveredItem.viability_score.toFixed(2)}</strong></span>
            <span>Coords: [{hoveredItem.cluster_x?.toFixed(2) ?? "0.00"}, {hoveredItem.cluster_y?.toFixed(2) ?? "0.00"}]</span>
          </div>
        </div>
      )}
    </div>
  );
};
