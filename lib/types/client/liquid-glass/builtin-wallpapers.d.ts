/** A packaged image or video available without a user upload. */
export interface BuiltinWallpaper {
    id: string;
    name: string;
    type: 'image' | 'video';
    url: string;
    poster?: string;
    isBuiltin: boolean;
}
/** Packaged wallpapers shown in the built-in picker. */
export declare const BUILTIN_WALLPAPERS: BuiltinWallpaper[];
//# sourceMappingURL=builtin-wallpapers.d.ts.map