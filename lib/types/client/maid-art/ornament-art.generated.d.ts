/** Decorative regions with generated artwork. */
export declare const ORNAMENT_IDS: readonly ["bow", "whaleTail", "apronCrest", "hairWave", "bubbles", "headbandCorner", "ribbonTab", "cloudTide"];
/** Identifies a decorative artwork region. */
export type OrnamentId = typeof ORNAMENT_IDS[number];
/** Color scheme selecting the ornament variant. */
export type OrnamentMode = 'light' | 'dark';
/** Embedded ornament images indexed by color scheme and region. */
export declare const ORNAMENT_ART: Record<OrnamentMode, Record<OrnamentId, string>>;
//# sourceMappingURL=ornament-art.generated.d.ts.map