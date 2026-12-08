import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(path.join(root, 'package.json'));
const ts = require('typescript');
const THREE = await import('three');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const parse = name => ts.createSourceFile(name, read(name), ts.ScriptTarget.Latest, true);

function declaration(file, name) {
  for (const statement of file.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    const node = statement.declarationList.declarations.find(d => d.name.getText(file) === name);
    if (node) return node;
  }
  throw new Error(`Missing declaration: ${name}`);
}

function numericArray(node) {
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(numericArray);
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken) return -numericArray(node.operand);
  throw new Error('Section perimeters must contain only numeric coordinate arrays.');
}

function functionSource(file, name) {
  const node = file.statements.find(s => ts.isFunctionDeclaration(s) && s.name?.text === name);
  if (!node) throw new Error(`Missing projection function: ${name}`);
  return node.getText(file).replace(/^export\s+/, '');
}

// Reuse the loader's pure camera functions without importing its WebGL app.
const cameras = parse('src/explore/herocam.ts');
const backdrop = parse('src/explore/backdrop.ts');
const garden = parse('src/explore/garden.ts');
const perimeters = numericArray(declaration(garden, 'sectionPerimeters').initializer);
if (perimeters.length !== 3) throw new Error('Expected three section perimeters.');
const cameraMath = [
  ...['W', 'T', 'SEC_CAMS'].map(name => `const ${declaration(cameras, name).getText(cameras)};`),
  functionSource(cameras, 'stillView'),
  functionSource(cameras, 'camView'),
  functionSource(backdrop, 'stillVP'),
].join('\n');
const compiled = ts.transpileModule(cameraMath, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
}).outputText;
const { stillView, stillVP } = new Function('THREE', `${compiled}\nreturn { stillView, stillVP };`)(THREE);
const groundY = JSON.parse(read('public/data/estate.json')).lawnY;

const width = 1600;
const height = 900;
// The homepage exports use the centered 4:3 crop of the 16:9 loading image.
const cropWidth = height * 4 / 3;
const cropX = (width - cropWidth) / 2;
const summaries = [];
const overlays = perimeters.map((ring, index) => {
  const section = index + 1;
  const view = stillView(section, false, width, height, groundY);
  if (!view) throw new Error(`No camera for Section ${section}.`);
  const vp = stillVP(view.pos, view.target, view.fov, width / height, view.shift);
  const coordinates = ring.map(([x, z]) => {
    const p = new THREE.Vector3(x, groundY, z).applyMatrix4(vp);
    const result = [(1 + p.x) * width / 2, (1 - p.y) * height / 2];
    if (!result.every(Number.isFinite)) throw new Error(`Invalid projection in Section ${section}.`);
    return result;
  });
  const points = coordinates.map(p => p.map(n => n.toFixed(2)).join(',')).join(' ');
  summaries.push({ section, vertices: coordinates.length, viewBox: [cropX, 0, cropWidth, height],
    projectedBounds: [Math.min(...coordinates.map(p => p[0])), Math.min(...coordinates.map(p => p[1])),
      Math.max(...coordinates.map(p => p[0])), Math.max(...coordinates.map(p => p[1]))].map(n => +n.toFixed(2)) });
  return `<svg class="section-card-boundary" data-section="${section}" viewBox="${cropX} 0 ${cropWidth} ${height}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"><polygon points="${points}"></polygon></svg>`;
});

const originalHtml = read('index.html');
const originalCss = read('src/site/site.css');
let count = 0;
const seen = new Set();
const html = originalHtml.replace(/(<a class="sec-pic" href="explore\.html#section=([123])">)([\s\S]*?)(<\/a>)/g,
  (_, open, number, content, close) => {
    const section = Number(number);
    if (seen.has(section)) throw new Error(`Duplicate Section ${section} card.`);
    seen.add(section); count++;
    if (!content.includes(`media/site/section${section}-card-`) && !content.includes(`media/site/sec${section}_wide.webp`)) {
      throw new Error(`Section ${section} card no longer uses the expected loading-image camera.`);
    }
    const image = content.replace(/<svg\b[^>]*class="section-card-boundary"[\s\S]*?<\/svg>/g, '');
    return open + image + overlays[section - 1] + close;
  });
if (count !== 3) throw new Error(`Expected three homepage section cards, found ${count}.`);

let css = originalCss.replace(/(\.sec:nth-child\(even\) \.sec-pic \{) position: relative;/, '$1');
css = css.replace(/^\.sec-pic \{([^}]*)\}/m, (whole, body) =>
  /\bposition\s*:/.test(body) ? whole : `.sec-pic { position: relative;${body}}`);
const cardRule = /^\.sec-pic \{([^}]*)\}/m.exec(css);
if (!cardRule || !/\bposition\s*:\s*relative\b/.test(cardRule[1])) {
  throw new Error('All section cards must provide their own positioning frame.');
}
const selectorChanges = [
  ['.rv .sec-pic img, .rv .type-pic img', '.rv .sec-pic img, .rv .sec-pic .section-card-boundary, .rv .type-pic img'],
  ['.rv.in .sec-pic img, .rv.in .type-pic img', '.rv.in .sec-pic img, .rv.in .sec-pic .section-card-boundary, .rv.in .type-pic img'],
  ['.sec-pic img, .gal figure img { transition:', '.sec-pic img, .sec-pic .section-card-boundary, .gal figure img { transition:'],
  ['.sec-pic:hover img, .gal figure button:hover img', '.sec-pic:hover img, .sec-pic:hover .section-card-boundary, .gal figure button:hover img'],
  ['.rv img, .sec-pic img, .gal figure img { scale:', '.rv img, .sec-pic img, .sec-pic .section-card-boundary, .gal figure img { scale:'],
];
for (const [before, after] of selectorChanges) {
  if (css.includes(before)) css = css.replace(before, after);
  else if (!css.includes(after)) throw new Error(`Image animation rule changed: ${before}`);
}
const marker = '/* section-card boundaries: loader geometry with the homepage crop */';
if (!css.includes(marker)) {
  const eol = css.includes('\r\n') ? '\r\n' : '\n';
  css += '\n\n' + marker + '\n' + [
    '.sec-pic .section-card-boundary { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; stroke: #ffe198; }',
    '.section-card-boundary polygon { fill: none; stroke-width: 2.25px; vector-effect: non-scaling-stroke; stroke-linejoin: round; filter: drop-shadow(0 1px 1px #463110) drop-shadow(0 0 3px #ffc34f); }',
  ].join('\n') + '\n';
  if (eol === '\r\n') css = css.replace(/(?<!\r)\n/g, '\r\n');
}

if (process.argv.includes('--check')) {
  if (html !== originalHtml || css !== originalCss) throw new Error('Homepage boundaries need regeneration.');
} else {
  if (read('index.html') !== originalHtml || read('src/site/site.css') !== originalCss) {
    throw new Error('Another agent changed the homepage files. No files written.');
  }
  fs.writeFileSync(path.join(root, 'index.html'), html);
  fs.writeFileSync(path.join(root, 'src/site/site.css'), css);
}
console.log(JSON.stringify({ groundY, check: process.argv.includes('--check'), sections: summaries }, null, 2));
