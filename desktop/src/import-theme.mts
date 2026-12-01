import { isAbsolute } from 'node:path';
import { downloadCommunityTheme, stageCommunityTheme } from './community-theme.mjs';
import { downloadLibraryTheme } from './library-theme.mjs';
import { defaultTheme, readCatalogEntries } from './theme-assets.mjs';
import { maxThemePackageBytes } from './theme-package.mjs';
import { readSmallFile } from './wallpaper-library.mjs';

try {
  const [, , mode, input, extra] = process.argv;
  if (!input || extra !== undefined) throw new Error('请从主题社区或开始菜单打开主题导入。');
  if (mode === '--select' && (input === defaultTheme.id || (await readCatalogEntries()).some(({ id }) => id === input))) {
    console.log(input);
  } else {
    if (mode !== '--select' && mode !== '--online' && !(mode === '--file' && isAbsolute(input) && /\.zip$/i.test(input))) {
      throw new Error('请选择工作室导出的 ZIP 主题包。');
    }
    const version = mode === '--select' ? await downloadLibraryTheme(input)
      : mode === '--online' ? await downloadCommunityTheme(input)
        : await stageCommunityTheme(await readSmallFile(input, maxThemePackageBytes));
    console.log(`${version.id} ${version.digest}`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : '无法读取主题包。');
  process.exitCode = 1;
}
