// Recopie la version de package.json dans l'app web (app/js/version.js), Android et l'installateur.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const { version } = require(path.join(root, 'package.json'));

fs.writeFileSync(path.join(root, 'app', 'js', 'version.js'), `window.VEYL_VERSION = '${version}';\n`);

const [maj, min, pat] = version.split('.').map(n => parseInt(n, 10) || 0);
const code = maj * 10000 + min * 100 + pat;
const gp = path.join(root, 'android', 'gradle.properties');
if (fs.existsSync(gp)) {
  let txt = fs.readFileSync(gp, 'utf8').replace(/^(fortdex|veyl)Version(Name|Code)=.*\n?/gm, '');
  txt = txt.trimEnd() + `\nveylVersionName=${version}\nveylVersionCode=${code}\n`;
  fs.writeFileSync(gp, txt);
}
console.log(`Veyl ${version} (code ${code})`);
