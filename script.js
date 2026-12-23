const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- Code panels: highlight Python, stripe lines by device ---------- */
const TOKEN = /(#.*)|('[^']*'|"[^"]*")|\b(def|class|return|for|in|if|else|with|as|import|from|not|and|or|None|True|False|self)\b|\b(\d[\d.e-]*)\b|\b([A-Za-z_]\w*)(?=\()/g;
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
function paint(line) {
  let out = '', at = 0;
  for (const m of line.matchAll(TOKEN)) {
    const cls = m[1] ? 'r' : m[2] ? 's' : m[3] ? 'k' : m[4] ? 'm' : 'f';
    out += esc(line.slice(at, m.index)) + `<span class="${cls}">${esc(m[0])}</span>`;
    at = m.index + m[0].length;
  }
  return out + esc(line.slice(at));
}
for (const box of $$('.code')) {
  const code = $('code', box);
  let device = null;                       // { cls, indent } of the open tf.device block
  code.innerHTML = code.textContent.split('\n').map(line => {
    const indent = line.search(/\S/);
    if (device && indent >= 0 && indent <= device.indent) device = null;
    const m = line.match(/tf\.device\('\/([cg])pu/i);
    if (m) device = { cls: m[1].toLowerCase() === 'c' ? 'dc' : 'dg', indent };
    return `<span class="l ${device ? device.cls : ''}">${paint(line)}</span>`;
  }).join('');
  $('pre', box).tabIndex = 0;
  const bar = document.createElement('div');
  bar.className = 'code-name';
  bar.innerHTML = `<span>${box.dataset.name}</span><a href="${box.dataset.src}">Full source</a>`;
  box.prepend(bar);
}

/* ---------- Steps: link a diagram region to the lines that implement it ---------- */
function setStep(section, n) {
  const items = $$('.walk li', section);
  if (!items.length) return;
  const item = items.find(li => li.dataset.s === n);
  const code = $('.code', section);
  items.forEach(li => $('button', li).setAttribute('aria-pressed', li === item));
  $$('.hot', section).forEach(h => h.classList.toggle('on', !!item && h.dataset.s === n));
  section.dataset.step = item ? n : '';     // the FL drawing highlights its parts from this
  if (!code) return;
  const lines = $$('.l', code);
  lines.forEach(l => l.classList.remove('on'));
  code.classList.toggle('stepping', !!item);
  if (!item) return;
  item.dataset.lines.split(',').forEach(r => {
    const [a, b = a] = r.split('-').map(Number);
    lines.slice(a - 1, b).forEach(l => l.classList.add('on'));
  });
  const pre = $('pre', code), first = $('.l.on', code);
  if (first) pre.scrollTo({
    top: first.getBoundingClientRect().top - pre.getBoundingClientRect().top + pre.scrollTop - 48,
    behavior: calm ? 'auto' : 'smooth'
  });
}
const pressed = section => $('.walk button[aria-pressed=true]', section)?.dataset.n;
for (const li of $$('.walk li')) {
  const b = document.createElement('button'), span = document.createElement('span');
  b.type = 'button'; b.dataset.n = li.dataset.s; b.setAttribute('aria-pressed', 'false');
  span.append(...li.childNodes); b.append(span); li.append(b);
}
document.addEventListener('click', e => {
  const t = e.target.closest('.walk button, .hot');
  if (!t) return;
  const section = t.closest('section'), n = t.dataset.n || t.dataset.s;
  setStep(section, pressed(section) === n ? null : n);
});

/* ---------- Enlarge a figure ---------- */
const dialog = $('#zoom');
for (const plate of $$('.plate')) {
  const img = $('img', plate);
  if (!img) continue;
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'zoom'; b.textContent = 'Enlarge';
  b.onclick = () => {
    const big = $('img', dialog);
    big.src = img.src; big.alt = img.alt;
    big.style.filter = plate.classList.contains('invert') ? 'invert(1) brightness(1.08)' : '';
    dialog.showModal();
  };
  plate.append(b);
}
dialog.onclick = e => { if (e.target === dialog) dialog.close(); };

/* ---------- Networks. Shapes, parameters and MACs follow from the layer definitions. ---------- */
/* layer: [name, detail, side, height, channels, parameters, MACs]; height 0 = dense layer */
const NETS = {
  lenet: {
    input: [32, 3], cut: '14×14×6',
    note: 'CIFAR-10, 62,006 parameters. The cut follows the second layer. The device holds under 1% of the weights but performs 54% of the arithmetic, because the first convolution produces the largest feature map.',
    layers: [
      ['C1', '5×5 conv, 6 filters, tanh', 'c', 28, 6, 456, 352800],
      ['S2', '2×2 average pool', 'c', 14, 6, 0, 0],
      ['C3', '5×5 conv, 16 filters, tanh', 'g', 10, 16, 2416, 240000],
      ['S4', '2×2 average pool', 'g', 5, 16, 0, 0],
      ['F5', 'Dense 120, tanh', 'g', 0, 120, 48120, 48000],
      ['F6', 'Dense 84, tanh', 'g', 0, 84, 10164, 10080],
      ['Out', 'Dense 10, softmax', 'g', 0, 10, 850, 840]]
  },
  alexnet: {
    input: [28, 1], cut: '14×14×64',
    note: 'Fashion-MNIST, 2.0 million parameters. The cut follows the third layer. The two wide dense layers contain most of the weights and remain on the edge server.',
    layers: [
      ['Conv1', '5×5 conv, 32 filters, ReLU', 'c', 28, 32, 832, 627200],
      ['Conv2', '3×3 conv, 64 filters, ReLU', 'c', 28, 64, 18496, 14450688],
      ['Pool2', '2×2 max pool', 'c', 14, 64, 0, 0],
      ['Conv3', '3×3 conv, 64 filters, ReLU', 'g', 14, 64, 36928, 7225344],
      ['Conv4', '3×3 conv, 64 filters, ReLU', 'g', 14, 64, 36928, 7225344],
      ['Conv5', '3×3 conv, 64 filters, ReLU', 'g', 14, 64, 36928, 7225344],
      ['Pool3', '2×2 max pool', 'g', 7, 64, 0, 0],
      ['FC1', 'Dense 512, ReLU, dropout 0.5', 'g', 0, 512, 1606144, 1605632],
      ['FC2', 'Dense 512, ReLU, dropout 0.5', 'g', 0, 512, 262656, 262144],
      ['Out', 'Dense 10, softmax', 'g', 0, 10, 5130, 5120]]
  },
  resnet1: {
    input: [28, 1], cut: '28×28×32',
    note: 'MNIST, about 0.70 million parameters. The cut precedes the first residual block, so the device runs a single convolution, which accounts for 0.3% of the arithmetic.',
    layers: [
      ['Stem', '3×3 conv, 32 filters, BN, ReLU', 'c', 28, 32, 416, 225792],
      ['Res 1a', 'Residual block, 32', 'g', 28, 32, 18688, 14450688],
      ['Res 1b', 'Residual block, 32', 'g', 28, 32, 18688, 14450688],
      ['Res 2a', 'Residual block, 64, stride 2', 'g', 14, 64, 58112, 11239424],
      ['Res 2b', 'Residual block, 64', 'g', 14, 64, 74240, 14450688],
      ['Res 3a', 'Residual block, 128, stride 2', 'g', 7, 128, 230912, 11239424],
      ['Res 3b', 'Residual block, 128', 'g', 7, 128, 295936, 14450688],
      ['Out', 'Global average pool, dense 10', 'g', 0, 10, 1290, 1280]]
  },
  resnet2: {
    input: [28, 1], cut: '28×28×32',
    note: 'MNIST, about 0.68 million parameters. The cut follows the first residual block, which raises the share computed on the device to 22% of the arithmetic. This version has one 32-filter block instead of two.',
    layers: [
      ['Stem', '3×3 conv, 32 filters, BN, ReLU', 'c', 28, 32, 416, 225792],
      ['Res 1', 'Residual block, 32', 'c', 28, 32, 18688, 14450688],
      ['Res 2a', 'Residual block, 64, stride 2', 'g', 14, 64, 58112, 11239424],
      ['Res 2b', 'Residual block, 64', 'g', 14, 64, 74240, 14450688],
      ['Res 3a', 'Residual block, 128, stride 2', 'g', 7, 128, 230912, 11239424],
      ['Res 3b', 'Residual block, 128', 'g', 7, 128, 295936, 14450688],
      ['Out', 'Global average pool, dense 10', 'g', 0, 10, 1290, 1280]]
  }
};

function drawNet(id, animate) {
  const { layers, cut } = NETS[id];
  const W = 760, H = 330, mid = 160, gapCut = 96, pad = 26;
  const width = l => l[3] ? 12 + l[4] / 128 * 34 : 12;
  const height = l => l[3] ? 28 + l[3] / 28 * 172 : 24 + l[4] / 512 * 130;
  const total = layers.reduce((a, l) => a + width(l), 0);
  const gap = (W - 2 * pad - gapCut - total) / (layers.length - 2);
  let x = pad, cutX = 0, svg = '';
  layers.forEach((l, i) => {
    const w = width(l), h = height(l);
    svg += `<rect class="${l[2] === 'c' ? 'dev' : 'edg'}" x="${x}" y="${mid - h / 2}" width="${w}" height="${h}" rx="3"><title>${l[0]}: ${l[1]}</title></rect>
      <text x="${x + w / 2}" y="${mid + 122}" text-anchor="middle">${l[0]}</text>`;
    x += w;
    if (layers[i + 1] && l[2] !== layers[i + 1][2]) { cutX = x + gapCut / 2; x += gapCut; } else x += gap;
  });
  const y = 304;
  const run = (fwd) => `<circle class="dot" r="6" cy="${y}" opacity="0">
      <animate attributeName="cx" dur="6s" repeatCount="indefinite" calcMode="linear" keyTimes="0;${fwd ? '.5;1' : '.5;1'}" values="${fwd ? `${pad};${W - pad};${W - pad}` : `${W - pad};${W - pad};${pad}`}"/>
      <animate attributeName="opacity" dur="6s" repeatCount="indefinite" calcMode="discrete" keyTimes="0;.5" values="${fwd ? '1;0' : '0;1'}"/></circle>`;
  const rail = animate ? `<line class="rail" x1="${pad}" x2="${W - pad}" y1="${y}" y2="${y}"/>${calm ? '' : run(true) + run(false)}` : '';
  return `<svg viewBox="0 0 ${W} ${animate ? H : 292}" role="img" aria-label="${layers.filter(l => l[2] === 'c').map(l => l[0]).join(', ')} on the device; ${layers.filter(l => l[2] === 'g').map(l => l[0]).join(', ')} on the edge server. ${cut} activations cross the cut.">
    <text class="big" x="${pad}" y="20">Device</text><text class="big" x="${W - pad}" y="20" text-anchor="end">Edge server</text>
    <line class="cut" x1="${cutX}" x2="${cutX}" y1="44" y2="${animate ? y + 14 : 288}"/>
    <text x="${cutX}" y="18" text-anchor="middle">Cut layer output</text><text class="sub" x="${cutX}" y="35" text-anchor="middle">${cut}</text>
    ${svg}${rail}</svg>`;
}

const num = n => n.toLocaleString('en-US');
function showNet(id) {
  const { layers, note } = NETS[id];
  const macs = layers.reduce((a, l) => a + l[6], 0);
  $('#net-draw').innerHTML = drawNet(id);
  $('#net-note').textContent = note;
  $('#net-table').innerHTML = '<thead><tr><th scope="col">Layer</th><th scope="col">What it does</th><th scope="col">Output</th><th scope="col">Parameters</th><th scope="col">MACs</th></tr></thead><tbody>' +
    layers.map(l => `<tr class="${l[2]}"><th scope="row">${l[0]}</th><td>${l[1]}</td><td>${l[3] ? `${l[3]}×${l[3]}×${l[4]}` : l[4]}</td><td>${num(l[5])}</td><td>${l[6] / macs >= .001 ? (l[6] / macs * 100).toFixed(1) + '%' : l[6] ? '<0.1%' : '0'}</td></tr>`).join('') + '</tbody>';
  $$('#net-panel .code').forEach(c => { c.hidden = c.dataset.net !== id; });
}
/* Tabs: `key` is the data attribute that names each tab's content, `show` displays it */
function makeTabs(section, key, show, first) {
  const tabs = $$('.tabs button', section);
  const pick = t => {
    tabs.forEach(b => { b.setAttribute('aria-selected', b === t); b.tabIndex = b === t ? 0 : -1; });
    $('[role=tabpanel]', section).setAttribute('aria-labelledby', t.id);
    show(t.dataset[key]);
  };
  tabs.forEach((b, i) => {
    b.onclick = () => pick(b);
    b.onkeydown = e => {
      const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!d) return;
      e.preventDefault(); e.stopPropagation();
      const t = tabs[(i + d + tabs.length) % tabs.length];
      t.focus(); pick(t);
    };
  });
  pick(tabs.find(b => b.dataset[key] === first));
}
$('#hero-net').innerHTML = drawNet('alexnet', true);
makeTabs($('#networks'), 'net', showNet, 'alexnet');

/* ---------- Uneven data: one figure and one table column per share of offloading clients ---------- */
makeTabs($('#noniid-results'), 'share', share => {
  $$('#share-panel figure').forEach(f => { f.hidden = f.dataset.share !== share; });
  $$('#share-table [data-share]').forEach(c => c.classList.toggle('on', c.dataset.share === share));
}, '20');

/* ---------- Results: [name, conventional FL, FSL, % saved] ---------- */
const CHARTS = {
  time: { max: 159.41, unit: '', rows: [['LeNet', 14.92, 11.63, 22.1], ['AlexNet', 57.34, 21.09, 63.2], ['ResNet-i', 159.41, 56.76, 64.4], ['ResNet-ii', 159.41, 55.88, 64.9]] },
  cpu: { max: 280, unit: '%', rows: [['LeNet', 171, 119, 30.4], ['AlexNet', 280, 138, 50.7], ['ResNet-i', 250, 105, 58.0], ['ResNet-ii', 250, 120, 52.0]] },
  algos: { max: 275, unit: '%', rows: [['FedAvg', 273, 104, 61.9], ['FedProx', 275, 106, 61.5], ['FedDyn', 268, 108, 59.7], ['FedAdam', 274, 105, 61.7]] }
};
for (const el of $$('.bars')) {
  const { max, unit, rows } = CHARTS[el.dataset.chart];
  el.innerHTML = rows.map(([n, a, b, s]) => `<div class="bar-row"><b>${n}</b><div class="track">
    <div title="${n}, conventional FL"><i style="--v:${a / max}"></i>${a}${unit}</div>
    <div class="fsl" title="${n}, FSL"><i style="--v:${b / max}"></i>${b}${unit}</div></div>
    <span class="saved">${s.toFixed(1)}% less</span></div>`).join('');
}

/* ---------- Client data matrix, from the partitioning cell ---------- */
const PAIRS = [[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[6,7],[7,8],[8,9],[9,0],[0,5],[1,6],[2,7],[3,8],[4,9],[0,9]];
$('#matrix').setAttribute('role', 'img');
$('#matrix').setAttribute('aria-label', 'Clients 1 to 4 hold 50 samples of all ten classes. Clients 5 to 20 hold 500 samples of two classes each.');
$('#matrix').innerHTML = '<span>Class</span>' + [...Array(10).keys()].map(c => `<span class="col">${c}</span>`).join('') +
  [...Array(20).keys()].map(k => `<span>Client ${k + 1}</span>` + [...Array(10).keys()].map(c => {
    const n = k < 4 ? 50 : PAIRS[k - 4].includes(c) ? 500 : 0;
    return `<i class="${n === 50 ? 's1' : n ? 's2' : ''}" title="Client ${k + 1}, class ${c}: ${n} samples"></i>`;
  }).join('')).join('');

/* ---------- Moving through the talk ---------- */
const stops = $$('main > section'), barH = () => $('.bar').offsetHeight;
$('#toc-list').innerHTML = stops.map(s => `<li><a href="#${s.id}">${s.dataset.title}</a></li>`).join('');
let here = -1;
function locate() {
  let i = stops.findLastIndex(s => s.getBoundingClientRect().top <= innerHeight * .35);
  if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2) i = stops.length - 1;
  i = Math.max(0, i);
  if (i === here) return;
  here = i;
  $('#now').textContent = `${i + 1} of ${stops.length}: ${stops[i].dataset.title}`;
  $('#prev').disabled = i === 0; $('#next').disabled = i === stops.length - 1;
  $$('#toc-list a').forEach((a, j) => j === i ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'));
}
const go = i => {
  const s = stops[Math.min(stops.length - 1, Math.max(0, i))];
  history.replaceState(null, '', '#' + s.id);
  scrollTo({ top: s.offsetTop - barH() + 1, behavior: calm ? 'auto' : 'smooth' });
};
$('#prev').onclick = () => go(here - 1);
$('#next').onclick = () => go(here + 1);
$('#toc-list').onclick = () => { $('#toc').open = false; };
document.addEventListener('click', e => { if (!e.target.closest('#toc')) $('#toc').open = false; });
addEventListener('scroll', locate, { passive: true });
addEventListener('resize', locate);
locate();

/* Left and right change section, 1 to 4 pick a step, Esc clears it.
   Page keys (what presentation remotes send) finish a tall section before moving on. */
addEventListener('keydown', e => {
  if (dialog.open || e.ctrlKey || e.metaKey || e.altKey) return;
  const inCode = e.target.closest?.('pre');
  const s = stops[here], box = s.getBoundingClientRect(), page = innerHeight * .8;
  const pan = d => scrollBy({ top: d, behavior: calm ? 'auto' : 'smooth' });
  if (e.key === 'ArrowRight' && !inCode) go(here + 1);
  else if (e.key === 'ArrowLeft' && !inCode) go(here - 1);
  else if (e.key === 'PageDown') box.bottom > innerHeight + 60 ? pan(Math.min(page, box.bottom - innerHeight)) : go(here + 1);
  else if (e.key === 'PageUp') box.top < -60 ? pan(-Math.min(page, barH() - box.top)) : go(here - 1);
  else if (/^[1-9]$/.test(e.key) && $(`.walk li[data-s="${e.key}"]`, s)) setStep(s, pressed(s) === e.key ? null : e.key);
  else if (e.key === 'Escape') { setStep(s, null); $('#toc').open = false; return; }
  else return;
  e.preventDefault();
});
