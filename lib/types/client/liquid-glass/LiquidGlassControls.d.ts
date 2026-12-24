/**
 * Media preprocessing helpers for custom liquid-glass wallpapers.
 */
export declare function extractVideoPoster(fileOrBlob: Blob): Promise<string>;
export declare function processWallpaperFile(file: File): Promise<{
    type: 'image' | 'video';
    blob: Blob;
    url: string;
    poster?: string;
}>;
export declare function fileToDataUrl(file: File): Promise<string>;
//# sourceMappingURL=LiquidGlassControls.d.ts.map