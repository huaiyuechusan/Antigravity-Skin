declare module '@gallery/manifest' {
  type GalleryTheme = import('./lib/catalog.mts').GalleryTheme;

  type ManifestLegacyEntry = Omit<GalleryTheme, 'description' | 'appearance' | 'wallpaper' | 'downloads' | 'favorites'> & {
    appearance: string;
    coverAsset?: string;
    wallpaperAsset?: string;
  };

  const manifest: {
    legacy: ManifestLegacyEntry[];
  };

  export default manifest;
}
