export const galleryArtFilename = /^(?:legacy-ver_[0-9a-f]{20}|community-[0-9a-f-]{36})\.jpg$/;

export function galleryTarget() {
  const host = URL.parse(process.env.SITE_URL ?? '')?.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' ? 'local' : 'public';
}
