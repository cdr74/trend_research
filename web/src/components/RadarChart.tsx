import React, { useRef, useState } from "react";
import { RadarItem, RadarRing, QECategory, GranularityMode, ThemeBlip } from "../types";
import { useZoomPan, svgToContainerPoint } from "../hooks/useZoomPan";
import { ZoomControls } from "./ZoomControls";
import { shortenThemeLabel } from "../utils/themeAggregation";

interface RadarChartProps {
  items: RadarItem[];
  selectedItem: RadarItem | null;
  onSelectItem: (item: RadarItem) => void;
  granularity?: GranularityMode;
  themeBlips?: ThemeBlip[];
  selectedThemeBlip?: ThemeBlip | null;
  onSelectThemeBlip?: (blip: ThemeBlip) => void;
}

const RING_CONFIG: Record<RadarRing, { radius: number; color: string; label: string }> = {
  Adopt: { radius: 110, color: "#10b981", label: "ADOPT" },
  Trial: { radius: 200, color: "#3b82f6", label: "TRIAL" },
  Assess: { radius: 290, color: "#f59e0b", label: "ASSESS" },
  Hold: { radius: 370, color: "#ef4444", label: "HOLD" },
};

const CATEGORIES: QECategory[] = [
  "Spec & Model",
  "Test Synthesis",
  "Execution & Optimization",
  "Triage & Self-Healing",
  "Agent Systems",
  "Governance & Evals",
];

// Invariant 32-bit FNV-1a hash to guarantee static spatial placement per item
const getItemHash = (id: string): number => {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};

export const RadarChart: React.FC<RadarChartProps> = ({
  items,
  selectedItem,
  onSelectItem,
  granularity = "all",
  themeBlips = [],
  selectedThemeBlip = null,
  onSelectThemeBlip,
}) => {
  const size = 800;
  const center = size / 2;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hoveredItem, setHoveredItem] = useState<RadarItem | null>(null);
  const [hoveredTheme, setHoveredTheme] = useState<ThemeBlip | null>(null);

  const isThemesMode = granularity === "themes" && onSelectThemeBlip !== undefined;

  const {
    svgRef,
    transform,
    zoomIn,
    zoomOut,
    resetZoom,
    hasDraggedRef,
    handlers,
  } = useZoomPan({ minZoom: 0.6, maxZoom: 6.0 });

  // Calculate position of a blip deterministically from identity (100% stable across filter toggles)
  const getCoordsForKey = (
    identityKey: string,
    category: QECategory,
    ring: RadarRing
  ) => {
    const catIndex = CATEGORIES.indexOf(category);
    const validCatIndex = catIndex >= 0 ? catIndex : 0;
    const sliceAngle = (2 * Math.PI) / CATEGORIES.length;
    const baseAngle = validCatIndex * sliceAngle + sliceAngle / 2;

    const ringCfg = RING_CONFIG[ring];
    const prevRadius =
      ring === "Adopt"
        ? 35
        : ring === "Trial"
        ? 110
        : ring === "Assess"
        ? 200
        : 290;

    const hash = getItemHash(identityKey);
    const bandWidth = ringCfg.radius - prevRadius;
    const rRatio = 0.20 + ((hash % 1000) / 1000.0) * 0.60;
    const r = prevRadius + bandWidth * rRatio;

    // Angle offset: strictly unsigned shift so offset stays within [-18°, +18°] inside the ±30° pillar slice
    const angleOffset = ((((hash >>> 8) % 360) / 10.0) - 18.0) * (Math.PI / 180.0);
    const angle = baseAngle + angleOffset;

    return {
      x: center + r * Math.cos(angle),
      y: center + r * Math.sin(angle),
    };
  };

  const getBlipPosition = (item: RadarItem) =>
    getCoordsForKey(item.id || item.name, item.category, item.recommended_ring);

  const getThemePosition = (blip: ThemeBlip) =>
    getCoordsForKey(blip.id, blip.category, blip.recommended_ring);

  const hoveredPos = hoveredItem ? getBlipPosition(hoveredItem) : null;
  const hoveredThemePos = hoveredTheme ? getThemePosition(hoveredTheme) : null;
  const scalePow = Math.pow(transform.k, 0.45);

  const hoveredThemeScreen = hoveredThemePos
    ? svgToContainerPoint(
        svgRef.current,
        containerRef.current,
        hoveredThemePos.x * transform.k + transform.x,
        hoveredThemePos.y * transform.k + transform.y
      )
    : null;
  const hoveredItemScreen = hoveredPos
    ? svgToContainerPoint(
        svgRef.current,
        containerRef.current,
        hoveredPos.x * transform.k + transform.x,
        hoveredPos.y * transform.k + transform.y
      )
    : null;

  return (
    <div
      ref={containerRef}
      className="relative w-full h-[calc(100vh-165px)] min-h-[620px] flex justify-center items-center bg-[#121826] border border-[#1f293d] rounded-2xl p-4 shadow-2xl overflow-hidden select-none"
    >
      {/* Responsive full-viewport SVG with exact viewBox pan/zoom */}
      <svg
        ref={svgRef}
        {...handlers}
        viewBox="-95 -75 990 950"
        preserveAspectRatio="xMidYMid meet"
        className="w-full h-full cursor-grab active:cursor-grabbing"
      >
        <g transform={`translate(${transform.x}, ${transform.y}) scale(${transform.k})`}>
          {/* Background Concentric Rings */}
          {(Object.keys(RING_CONFIG) as RadarRing[]).reverse().map((ring) => {
            const cfg = RING_CONFIG[ring];
            return (
              <g key={ring}>
                <circle
                  cx={center}
                  cy={center}
                  r={cfg.radius}
                  fill="none"
                  stroke="#1f293d"
                  strokeWidth="1.5"
                  strokeDasharray={ring === "Hold" ? "4 4" : "none"}
                />
                <text
                  x={center}
                  y={center - cfg.radius + 18}
                  fill={cfg.color}
                  fontSize="11"
                  fontWeight="700"
                  letterSpacing="0.1em"
                  textAnchor="middle"
                  opacity="0.8"
                >
                  {cfg.label}
                </text>
              </g>
            );
          })}

          {/* Category dividing axes & un-clipped boundary labels */}
          {CATEGORIES.map((cat, i) => {
            const angle = i * ((2 * Math.PI) / CATEGORIES.length);
            const x2 = center + 380 * Math.cos(angle);
            const y2 = center + 380 * Math.sin(angle);

            const labelAngle = angle + Math.PI / CATEGORIES.length;
            const lx = center + 415 * Math.cos(labelAngle);
            const ly = center + 415 * Math.sin(labelAngle);

            // Dynamic typography anchors based on circular position
            const dominantBaseline =
              ly < center - 120 ? "auto" : ly > center + 120 ? "hanging" : "central";
            const textAnchor =
              lx > center + 50 ? "start" : lx < center - 50 ? "end" : "middle";

            return (
              <g key={cat}>
                <line
                  x1={center}
                  y1={center}
                  x2={x2}
                  y2={y2}
                  stroke="#1f293d"
                  strokeWidth="1.5"
                />
                <text
                  x={lx}
                  y={ly}
                  fill="#94a3b8"
                  fontSize="12"
                  fontWeight="600"
                  textAnchor={textAnchor}
                  dominantBaseline={dominantBaseline}
                  className="select-none"
                >
                  {cat}
                </text>
              </g>
            );
          })}

          {/* Blips (Macro Themes mode vs Individual Items mode) */}
          {isThemesMode
            ? themeBlips.map((blip) => {
                const pos = getThemePosition(blip);
                const isSelected = selectedThemeBlip?.id === blip.id;
                const isHovered = hoveredTheme?.id === blip.id;
                const color = RING_CONFIG[blip.recommended_ring].color;
                const isCluster = blip.memberCount > 1;

                const baseRadius = isCluster
                  ? isSelected || isHovered
                    ? 13.0
                    : 10.5
                  : isSelected || isHovered
                  ? 8.5
                  : 6.5;
                const blipRadius = Math.max(5.0, baseRadius / scalePow);
                const outerRingRadius = blipRadius + Math.max(2.5, 4.0 / scalePow);
                const haloRadius = Math.max(10.0, 22 / scalePow);
                const fontSize = Math.max(7.5, (isSelected || isHovered ? 11 : 9.5) / scalePow);
                const countFontSize = Math.max(6.5, 8.5 / scalePow);
                const textOffset = Math.max(11, (isCluster ? 17 : 12) / scalePow);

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
                        cx={pos.x}
                        cy={pos.y}
                        r={haloRadius}
                        fill={color}
                        fillOpacity="0.22"
                        className="pointer-events-none animate-pulse"
                      />
                    )}
                    {isCluster && (
                      <circle
                        cx={pos.x}
                        cy={pos.y}
                        r={outerRingRadius}
                        fill="none"
                        stroke={color}
                        strokeWidth={Math.max(0.9, 1.4 / scalePow)}
                        strokeOpacity="0.6"
                        className="pointer-events-none"
                      />
                    )}
                    <circle
                      cx={pos.x}
                      cy={pos.y}
                      r={blipRadius}
                      fill={color}
                      stroke="#0b0f19"
                      strokeWidth="1.5"
                      className="transition-all duration-150"
                    />
                    {isCluster && (
                      <text
                        x={pos.x}
                        y={pos.y + countFontSize * 0.35}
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
                      x={pos.x}
                      y={pos.y - textOffset}
                      fill={isSelected || isHovered ? "#ffffff" : "#e2e8f0"}
                      fontSize={fontSize}
                      fontWeight={isSelected || isHovered ? "700" : "600"}
                      textAnchor="middle"
                      className="pointer-events-none drop-shadow-md select-none transition-colors duration-150"
                    >
                      {shortenThemeLabel(blip.displayName, 30)}
                    </text>
                  </g>
                );
              })
            : items.map((item) => {
                const pos = getBlipPosition(item);
                const isSelected = selectedItem?.id === item.id;
                const isHovered = hoveredItem?.id === item.id;
                const color = RING_CONFIG[item.recommended_ring].color;

                // Inversely scale blip circle and text slightly so zoomed clusters stay readable
                const baseRadius = isSelected || isHovered ? 8.5 : 6.5;
                const blipRadius = Math.max(3.5, baseRadius / scalePow);
                const haloRadius = Math.max(8.0, 16 / scalePow);
                const fontSize = Math.max(7.5, (isSelected || isHovered ? 11 : 9.5) / scalePow);
                const textOffset = Math.max(8, 12 / scalePow);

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
                    {/* Soft ambient halo on hover or selection */}
                    {(isSelected || isHovered) && (
                      <circle
                        cx={pos.x}
                        cy={pos.y}
                        r={haloRadius}
                        fill={color}
                        fillOpacity="0.25"
                        className="pointer-events-none animate-pulse"
                      />
                    )}
                    {isSelected && (
                      <circle
                        cx={pos.x}
                        cy={pos.y}
                        r={haloRadius * 1.15}
                        fill="none"
                        stroke={color}
                        strokeWidth="1.5"
                        className="pointer-events-none animate-ping opacity-75"
                      />
                    )}
                    <circle
                      cx={pos.x}
                      cy={pos.y}
                      r={blipRadius}
                      fill={color}
                      stroke="#0b0f19"
                      strokeWidth="1.5"
                      className="transition-all duration-150"
                    />
                    <text
                      x={pos.x}
                      y={pos.y - textOffset}
                      fill={isSelected || isHovered ? "#ffffff" : "#cbd5e1"}
                      fontSize={fontSize}
                      fontWeight={isSelected || isHovered ? "700" : "600"}
                      textAnchor="middle"
                      className="pointer-events-none drop-shadow-md select-none transition-colors duration-150"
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

      {/* Floating Tooltip for Macro Theme Blip */}
      {isThemesMode && hoveredTheme && hoveredThemeScreen && (
        <div
          className="absolute z-50 bg-[#1e293b] border border-slate-700 text-slate-100 rounded-xl p-3 shadow-2xl pointer-events-none max-w-xs transition-opacity duration-150"
          style={{
            left: Math.min(
              Math.max(hoveredThemeScreen.x - 60, 16),
              Math.max(16, hoveredThemeScreen.width - 300)
            ),
            top: Math.max(hoveredThemeScreen.y - 120, 16),
          }}
        >
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="font-bold text-xs text-white">{hoveredTheme.displayName}</span>
            <span
              className="text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0"
              style={{
                backgroundColor: `${RING_CONFIG[hoveredTheme.recommended_ring].color}20`,
                color: RING_CONFIG[hoveredTheme.recommended_ring].color,
              }}
            >
              {hoveredTheme.recommended_ring} • {hoveredTheme.memberCount}
            </span>
          </div>
          {hoveredTheme.summary && (
            <div className="text-[11px] text-slate-400 mb-1.5 line-clamp-2">
              {hoveredTheme.summary}
            </div>
          )}
          {hoveredTheme.memberCount > 1 && (
            <div className="text-[10px] text-slate-300 mb-1.5">
              <span className="text-amber-300 font-semibold">Top Tools:</span>{" "}
              {hoveredTheme.canonicalMembers
                .slice(0, 3)
                .map((m) => m.name)
                .join(", ")}
            </div>
          )}
          <div className="flex justify-between text-[10px] text-slate-400 border-t border-slate-700/60 pt-1">
            <span>
              Viability:{" "}
              <strong className="text-emerald-400">
                {hoveredTheme.medianViability.toFixed(2)}
              </strong>
            </span>
            <span>
              Hype:{" "}
              <strong className="text-amber-400">
                {hoveredTheme.medianHype.toFixed(2)}
              </strong>
            </span>
            <span>
              Corrob: <strong>{hoveredTheme.totalCorroboration}x</strong>
            </span>
          </div>
        </div>
      )}

      {/* Floating Tooltip for Individual Item */}
      {!isThemesMode && hoveredItem && hoveredItemScreen && (
        <div
          className="absolute z-50 bg-[#1e293b] border border-slate-700 text-slate-100 rounded-xl p-3 shadow-2xl pointer-events-none max-w-xs transition-opacity duration-150"
          style={{
            left: Math.min(
              Math.max(hoveredItemScreen.x - 60, 16),
              Math.max(16, hoveredItemScreen.width - 280)
            ),
            top: Math.max(hoveredItemScreen.y - 105, 16),
          }}
        >
          <div className="flex items-center justify-between mb-1">
            <span className="font-bold text-xs text-white">{hoveredItem.name}</span>
            <span
              className="text-[10px] font-semibold px-1.5 py-0.5 rounded"
              style={{
                backgroundColor: `${RING_CONFIG[hoveredItem.recommended_ring].color}20`,
                color: RING_CONFIG[hoveredItem.recommended_ring].color,
              }}
            >
              {hoveredItem.recommended_ring}
            </span>
          </div>
          <div className="text-[11px] text-slate-400 mb-1.5 line-clamp-2">
            {hoveredItem.key_innovation}
          </div>
          <div className="flex justify-between text-[10px] text-slate-400 border-t border-slate-700/60 pt-1">
            <span>
              Viability:{" "}
              <strong className="text-emerald-400">
                {hoveredItem.viability_score.toFixed(2)}
              </strong>
            </span>
            <span>
              Hype:{" "}
              <strong className="text-amber-400">
                {hoveredItem.hype_score.toFixed(2)}
              </strong>
            </span>
            <span>
              Corrob: <strong>{hoveredItem.corroboration_count}x</strong>
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
