/**
 * Pure-JS electron-builder afterPack hook using `resedit` to stamp
 * JustConnect's custom multi-size icon.ico and Windows metadata directly
 * into JustConnect.exe without needing winCodeSign (which fails symlinks on Windows).
 */
const fs = require('fs');
const path = require('path');
const ResEdit = require('resedit');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;

  const exePath = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.exe`);
  const icoPath = path.resolve(__dirname, 'icon.ico');

  if (!fs.existsSync(exePath) || !fs.existsSync(icoPath)) {
    console.warn('[afterPack] Missing exe or icon.ico, skipping icon stamp.');
    return;
  }

  const exeData = fs.readFileSync(exePath);
  const exe = ResEdit.NtExecutable.from(exeData, { ignoreCert: true });
  const res = ResEdit.NtExecutableResource.from(exe);

  // Replace executable icon group with our multi-size JustConnect icon.ico
  const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));
  const iconGroups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
  const iconGroupId = iconGroups.length > 0 ? iconGroups[0].id : 1;
  const iconLang = iconGroups.length > 0 ? iconGroups[0].lang : 1033;

  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    iconGroupId,
    iconLang,
    iconFile.icons.map((item) => item.data)
  );

  // Update Windows File Properties / Task Manager metadata
  const viList = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
  if (viList.length > 0) {
    const vi = viList[0];
    vi.setFileVersion(1, 0, 0, 0, 1033);
    vi.setProductVersion(1, 0, 0, 0, 1033);
    vi.setStringValues(
      { lang: 1033, codepage: 1200 },
      {
        ProductName: 'JustConnect',
        FileDescription: 'JustConnect by Kochan — Remote Desktop',
        CompanyName: 'www.melihkochan.com',
        LegalCopyright: 'Copyright © 2026 www.melihkochan.com',
        OriginalFilename: 'JustConnect.exe',
        InternalName: 'JustConnect'
      }
    );
    vi.outputToResourceEntries(res.entries);
  }

  res.outputResource(exe);
  const newBinary = exe.generate();
  fs.writeFileSync(exePath, Buffer.from(newBinary));
  console.log('[afterPack] Stamped custom JustConnect icon & metadata onto', path.basename(exePath));
};
