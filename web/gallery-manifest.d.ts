declare module '@gallery/manifest' {
  type GalleryTheme = import('./lib/catalog.mts').GalleryTheme;

  const manifest: {
    legacy: (Omit<GalleryTheme, 'description' | 'appearance'> & { appearance: string })[];
  };

  export default manifest;
}
