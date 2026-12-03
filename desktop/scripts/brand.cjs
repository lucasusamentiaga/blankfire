// Crea node_modules/electron/dist/Blankfire.exe: una copia de electron.exe con el nombre, la descripción y el icono
// de Blankfire, para que el Administrador de tareas y la barra de tareas digan «Blankfire» y no «Electron».
// Se ejecuta solo tras `npm install` (postinstall) y a mano con `npm run brand`. En Linux/Mac no hace nada.
const fs = require('node:fs');
const path = require('node:path');
if (process.platform !== 'win32') process.exit(0);
const root = path.join(__dirname, '..');
const dist = path.join(root, 'node_modules', 'electron', 'dist');
const src = path.join(dist, 'electron.exe'), dst = path.join(dist, 'Blankfire.exe');
if (!fs.existsSync(src)) { console.log('brand: no está electron.exe, nada que hacer'); process.exit(0); }
const { version } = require(path.join(root, 'package.json'));
(async () => {
  let rcedit;
  try { const m = require('rcedit'); rcedit = m.rcedit || m.default || m; } catch { console.log('brand: falta rcedit (npm install)'); process.exit(0); }
  const tmp = dst + '.tmp';
  fs.copyFileSync(src, tmp);
  const ico = path.join(root, 'blankfire.ico');
  await rcedit(tmp, {
    ...(fs.existsSync(ico) ? { icon: ico } : {}),
    'version-string': { FileDescription: 'Blankfire', ProductName: 'Blankfire', InternalName: 'Blankfire', OriginalFilename: 'Blankfire.exe', CompanyName: 'Lucas Usamentiaga' },
    'file-version': version, 'product-version': version,
  });
  try { fs.renameSync(tmp, dst); } catch (e) {
    // Si Blankfire.exe está abierto no se puede sustituir: se queda el anterior y se avisa.
    fs.rmSync(tmp, { force: true });
    console.log('brand: Blankfire.exe está en uso; ciérralo y vuelve a ejecutar «npm run brand»'); process.exit(0);
  }
  console.log('brand: listo →', dst);
})().catch((e) => { console.log('brand: no se pudo (' + e.message + ')'); process.exit(0); });
