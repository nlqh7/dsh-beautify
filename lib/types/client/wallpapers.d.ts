/** Wallpaper media with focal coordinates and an optional preview thumbnail. */
export interface Wallpaper {
    url: string;
    focusX: number;
    focusY: number;
    thumb?: string;
}
/** Dream Skin wallpapers keyed by preset id. */
export declare const WALLPAPERS: Record<string, Wallpaper>;
//# sourceMappingURL=wallpapers.d.ts.map