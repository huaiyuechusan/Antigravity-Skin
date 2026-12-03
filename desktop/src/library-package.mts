export const libraryPackageBucket = 'theme-packs';
export const libraryVersionIdPattern = /^ver_[0-9a-f]{20}$/;
export const maxLibraryPackageBytes = 32 * 1024 * 1024;

export function libraryPackageFilename(versionId: string): string {
  if (!libraryVersionIdPattern.test(versionId)) throw new Error('主题库版本无效。');
  return `${versionId}.zip`;
}

export function libraryPackagePath(versionId: string): string {
  return `/storage/v1/object/public/${libraryPackageBucket}/${libraryPackageFilename(versionId)}`;
}
