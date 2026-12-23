export type RadarRing = "Adopt" | "Trial" | "Assess" | "Hold";

export type QECategory =
  | "Spec & Model"
  | "Test Synthesis"
  | "Execution & Optimization"
  | "Triage & Self-Healing"
  | "Agent Systems"
  | "Governance & Evals";

export type EvidenceTier =
  | "Academic Peer-Reviewed"
  | "Open Source Repo"
  | "Engineering Post-Mortem"
  | "Vendor Announcement";

export type LifecycleStage = "Emerging" | "Consolidated" | "Fading";

export type TrackType = "testing" | "evaluation";

export type GranularityMode = "themes" | "exemplars" | "all";

export interface RadarItem {
  id: string;
  name: string;
  topic_name?: string;
  track?: TrackType;
  category: QECategory;
  evidence_tier: EvidenceTier;
  hype_score: number;
  viability_score: number;
  validity_score: number;
  recommended_ring: RadarRing;
  lifecycle_stage: LifecycleStage;
  corroboration_count: number;
  velocity_score: number;
  corroborating_sources: string[];
  key_innovation: string;
  enterprise_risks: string[];
  prerequisites: string[];
  source_url: string;
  is_canonical?: boolean;
  cluster_x?: number;
  cluster_y?: number;
}

export interface ThemeBlip {
  id: string;
  topicName: string;
  displayName: string;
  recommended_ring: RadarRing;
  category: QECategory;
  categoryCounts: Partial<Record<QECategory, number>>;
  track: TrackType | "mixed";
  summary: string;
  memberCount: number;
  maxViability: number;
  medianViability: number;
  medianHype: number;
  totalCorroboration: number;
  cluster_x?: number;
  cluster_y?: number;
  canonicalMembers: RadarItem[];
  allMembers: RadarItem[];
  singleItem?: RadarItem;
}

export interface RadarData {
  radar_title: string;
  generated_at: string;
  rings: RadarRing[];
  categories: QECategory[];
  topic_summaries?: Record<string, string>;
  items: RadarItem[];
}
