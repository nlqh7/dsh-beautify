/**
 * High-Performance IndexedDB + LocalStorage Wallpaper Persistence.
 * Integrates Built-in Default Packaged Wallpapers + User Custom Uploads.
 */
/** A built-in or uploaded wallpaper and its playable media. */
export interface WallpaperItem {
    localPath?: string;
    id: string;
    name: string;
    type: 'image' | 'video';
    blob?: Blob;
    url: string;
    poster?: string;
    isBuiltin?: boolean;
}
/** Persisted wallpaper inventory and active selections. */
export interface WallpaperStoreState {
    customWallpapers: WallpaperItem[];
    activeBuiltinId: string;
    activeCustomId: string;
}
/**
 * Persists wallpaper selection and custom assets in IndexedDB and localStorage.
 * @param state Wallpaper inventory and selection to save.
 */
export declare function saveWallpaperStore(state: WallpaperStoreState): Promise<void>;
/**
 * Loads the saved wallpaper inventory and selection, sharing concurrent hydration.
 * @returns Saved or default wallpaper state.
 */
export declare function loadWallpaperStore(): Promise<WallpaperStoreState>;
//# sourceMappingURL=wallpaper-storage.d.ts.map