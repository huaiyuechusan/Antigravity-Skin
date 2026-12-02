export const libraryReleaseRepository = 'huaiyuechusan/Antigravity-Skin';
export const libraryReleaseTag = 'theme-packs';
export const libraryVersionIdPattern = /^ver_[0-9a-f]{20}$/;
export const maxLibraryPackageBytes = 32 * 1024 * 1024;

export function libraryPackageUrl(versionId: string): string {
  if (!libraryVersionIdPattern.test(versionId)) throw new Error('主题库版本无效。');
  return `https://github.com/${libraryReleaseRepository}/releases/download/${libraryReleaseTag}/${versionId}.zip`;
}
