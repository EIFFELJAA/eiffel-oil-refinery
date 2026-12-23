/* Plant Overview: ผัง P&ID หน่วยกลั่นน้ำมันดิบ 10 ขั้นตอน สองแถว + ตารางสรุป */
(function () {
'use strict';
const { $, $$, text, val, fmt } = VP;

const tip = (key, body) => `<g data-tip="${key}">${body}</g>`;
const face = (id, key, body) => `<g data-face="${id}" data-tip="${key}" role="button" tabindex="0" aria-label="เปิด Faceplate ${VP.label(id)}">${body}</g>`; /* คลิกเพื่อเปิดหน้าต่างควบคุม */
const name = (x, y, t) => `<text class="nm" x="${x}" y="${y}">${t}</text>`;
const line = (cls, d, id, arrow) => `<path class="${cls}" data-flow="${id}" d="${d}"${arrow ? ' marker-end="url(#arr)"' : ''}/><path class="mv" data-flow="${id}" d="${d}"/>`; /* เส้นที่สอง = ของไหลที่กำลังไหล */
const pipe = (d, id, arrow) => line('pipe', d, id, arrow);
const sig = (d, arrow) => `<path class="sig" d="${d}"${arrow ? ' marker-end="url(#sar)"' : ''}/>`;

/* วงกลมเครื่องมือวัด ISA: ตัวอักษรบน เลข loop ล่าง · เส้นกลาง = แสดงผลที่ห้องควบคุม */
function bubble(x, y, tag, room) {
  const [a, b] = tag.split('-');
  return `<circle class="bub" cx="${x}" cy="${y}" r="17"/>${room ? `<path class="stem" d="M${x - 17} ${y}H${x + 17}"/>` : ''}<text class="bt" x="${x}" y="${y - 3}">${a}</text><text class="bt" x="${x}" y="${y + 11}">${b}</text>`;
}
/* เครื่องมือวัด: stem = เส้นไปจุดวัด, (vx,vy) = ตำแหน่งตัวเลข */
const inst = (k, x, y, stem, vx, vy, left) => face(k, 'tag:' + k, `<path class="stem" d="${stem}"/>${bubble(x, y, VP.TAGS[k].name)}<text data-v="${k}" ${left ? 'class="l"' : ''} x="${vx}" y="${vy}"></text>`);
const loop = (id, x, y, tx, ty) => face(id, 'sp_' + id, `${bubble(x, y, VP.LOOPS[id].name, 1)}<text class="l" x="${tx}" y="${ty}" data-v="S-${id}"></text>`);
/* วาล์ว: up = ท่อแนวตั้ง · (tx,ty) = ตำแหน่งชื่อ */
const bow = (x, y, up) => up ? `M${x - 10} ${y - 13}H${x + 10}L${x - 10} ${y + 13}H${x + 10}Z` : `M${x - 13} ${y - 10}V${y + 10}L${x + 13} ${y - 10}V${y + 10}Z`;
const valve = (id, x, y, up, tx, ty, cls = '') => face(id, 'eq_' + id, `<path class="pmp" data-valve="${id}" d="${bow(x, y, up)}"/><text class="${cls}" x="${tx}" y="${ty}">${VP.label(id)}</text><text class="${cls}" x="${tx}" y="${ty + 15}" data-v="V-${id}"></text>`);

const wet = (x, y, w, h, level) => `<rect class="wet" data-water="${level}" data-h="${h}" data-bottom="${y + h}" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
const pump = (x, y, p, r = 15) => `<circle class="pmp" data-pump="${p}" cx="${x}" cy="${y}" r="${r}"/><path class="ink" d="M${x - r * .5} ${y - r * .86}L${x + r} ${y}L${x - r * .5} ${y + r * .86}"/>`;
/* ปั๊มคู่ขนาน A/B พร้อมท่อร่วมดูดและส่ง */
const pair = (x, y, g) => face(g, 'eq_' + g, `${pipe(`M${x - 42} ${y + 70}V${y}H${x - 15}M${x + 15} ${y}H${x + 42}V${y + 35}`, g + 'A')}${pipe(`M${x - 42} ${y + 70}H${x - 15}M${x + 15} ${y + 70}H${x + 42}V${y + 35}`, g + 'B')}
  ${pump(x, y, g + 'A')}${pump(x, y + 70, g + 'B')}<text x="${x}" y="${y - 24}">${VP.label(g)}</text><text class="sub" x="${x}" y="${y + 30}" data-ps="${g}A"></text><text class="sub" x="${x}" y="${y + 100}" data-ps="${g}B"></text>`);
const small = (x, y, g, n) => face(g, 'eq_' + g, `${line('thin', `M${x + 46} ${y + 20}H${x + 56}`, g)}${[[6, 'A'], [34, 'B']].map(([o, s]) => line('thin', `M${x + 56} ${y + 20}V${y + o}H${x + 65}M${x + 83} ${y + o}H${x + 94}V${y + 20}`, g + s)).join('')}
  <rect class="eq" x="${x}" y="${y}" width="46" height="40"/><text class="bt" x="${x + 23}" y="${y + 24}">${n}</text>${pump(x + 74, y + 6, g + 'A', 9)}${pump(x + 74, y + 34, g + 'B', 9)}
  <text x="${x + 32}" y="${y + 60}">${VP.label(g)}</text><text class="l" x="${x + 60}" y="${y + 60}" data-v="D-${g}"></text>`);
const fan = (x, y, id) => face(id, 'eq_' + id, `<circle class="pmp" data-pump="${id}" cx="${x}" cy="${y}" r="13"/><path class="ink spin" data-spin="${id}" d="M${x - 10} ${y - 5}L${x + 10} ${y + 5}V${y - 5}L${x - 10} ${y + 5}Z"/><text class="sub" x="${x}" y="${y + 28}">${VP.label(id)}</text><text class="sub" x="${x}" y="${y + 41}" data-ps="${id}"></text>`);
const stripper = (y, key) => tip(key, `<rect class="eq" x="205" y="${y}" width="30" height="32" rx="8"/><path class="ink" d="M208 ${y + 11}H232M208 ${y + 20}H232"/>`);
/* ท่อผลิตภัณฑ์ช่วงท้าย: เครื่องวัดอัตราไหลอยู่เหนือท่อ */
const flow = (k, y) => inst(k, 712, y - 34, `M712 ${y - 17}V${y}`, 734, y - 29, 1);

function build() {
  return `<svg class="plant" viewBox="0 0 1000 740" role="img" aria-label="ผัง P&amp;ID หน่วยกลั่นน้ำมันดิบ 10 ขั้นตอน">
  <defs>
    <marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="12" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L10 5L0 10Z" fill="#1a1e20"/></marker>
    <marker id="sar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L10 5L0 10Z" fill="#4a5256"/></marker>
    ${[['band0', '#b9d3ea'], ['band1', '#1f5fa8'], ['band2', '#6d3f96']].map(([id, c]) => `<filter id="${id}" x="-.07" y="-.08" width="1.14" height="1.16"><feFlood flood-color="${c}"/><feComposite in="SourceGraphic" operator="over"/></filter>`).join('')}
  </defs>
  <g id="fxKey" style="display:none"><text class="l" x="60" y="292" id="fxLabel"></text>
    ${[['#b9d3ea', 'ได้รับผล', 60], ['#1f5fa8', '▲ เพิ่มขึ้น', 134], ['#6d3f96', '▼ ลดลง', 216]].map(([c, t, x]) => `<rect x="${x}" y="304" width="14" height="12" fill="${c}"/><text class="l" x="${x + 19}" y="315">${t}</text>`).join('')}</g>
  ${name(66, 34, '1 Crude tank')}${name(190, 34, '2 Crude pumps')}${name(455, 34, '3 Desalter')}${name(590, 34, '4 Preheat')}${name(740, 34, '5 Fired heater')}

  ${pipe('M108 195H134', 'raw')}${pipe('M218 160H327', 'raw')}${pipe('M353 160H400', 'raw', 1)}${pipe('M510 160H568', 'raw', 1)}${pipe('M612 160H690', 'raw', 1)}${pipe('M790 160H920V350H20V600H78', 'raw', 1)}
  ${tip('eq_tank', `<path class="eq" style="stroke:none" d="M24 96L66 84L108 96V210H24Z"/>${wet(24, 96, 84, 114, 'LT101')}<path class="ink" d="M24 96L66 84L108 96V210H24ZM24 96H108"/>`)}${inst('LT101', 66, 246, 'M66 210V229', 66, 279)}
  ${pair(176, 125, 'P101')}
  ${inst('PIT101', 250, 222, 'M250 205V160', 250, 255)}${inst('FT101', 278, 98, 'M278 115V160', 278, 74)}
  ${sig('M295 98H312V215H323')}${sig('M340 198V172', 1)}${valve('FV101', 340, 160, 0, 340, 126)}${loop('FIC101', 340, 215, 362, 220)}
  ${face('V102', 'eq_V102', `<rect class="eq" x="400" y="125" width="110" height="70" rx="14"/><clipPath id="cd"><rect x="400" y="125" width="110" height="70" rx="14"/></clipPath><g clip-path="url(#cd)">${wet(400, 125, 110, 70, 'LT102')}</g><rect class="ink" x="400" y="125" width="110" height="70" rx="14"/><path class="ink" d="M418 141H492M418 150H492M455 141V125"/><text x="455" y="114">V-102</text>`)}
  <text class="trip" id="mwText" x="455" y="98"></text>
  ${line('thin', 'M394 282H424V197', 'P102', 1)}${small(300, 262, 'P102', 'Water')}${inst('LT102', 470, 240, 'M470 223V195', 470, 273)}
  ${inst('AT102', 540, 98, 'M540 115V160', 540, 74)}
  ${tip('eq_E101', '<circle class="eq" cx="590" cy="160" r="22"/><path class="ink" d="M568 160H578L584 148L596 172L602 160H612"/><text x="590" y="129">E-101</text>')}${inst('TT101', 646, 98, 'M646 115V160', 646, 74)}
  ${tip('eq_H101', `<path class="eq" d="M690 100H728V56H752V100H790V215H690Z"/><path class="ink" d="M690 160H706V118H722V184H738V118H754V184H770V160H790"/><path id="flame" d="M712 212q-7 -12 2 -22q8 10 2 22ZM738 212q-9 -14 2 -26q10 12 3 26ZM764 212q-7 -12 2 -22q8 10 2 22Z"/><text class="l" x="796" y="136">H-101</text>`)}
  ${inst('AT201', 800, 72, 'M783 72H752', 822, 77, 1)}${inst('TT201', 850, 205, 'M850 188V160', 850, 238)}
  ${line('thin', 'M614 225H688', 'K201', 1)}${small(520, 205, 'K201', 'Air')}
  ${line('thin', 'M740 322V217', 'fuel', 1)}<text class="sub" x="740" y="337">Fuel gas</text>
  ${face('XV201', 'eq_XV201', `<path class="pmp" data-valve="XV201" d="${bow(740, 241, 1)}"/><text class="l" x="756" y="245">XV-201</text>`)}${valve('FV201', 740, 280, 1, 756, 270, 'l')}
  ${inst('FT201', 814, 308, 'M797 308H740', 836, 313, 1)}
  ${sig('M657 296H700V280H728', 1)}${loop('TIC201', 640, 296, 616, 329)}

  ${name(110, 372, '6 Atmospheric column')}${name(252, 372, '7 Condenser')}${name(380, 372, '8 Reflux drum')}${name(288, 572, '9 Strippers')}${name(936, 418, '10 Products')}
  ${pipe('M108 402V390H190', 'ovh', 1)}${pipe('M300 390H380V398', 'ovh', 1)}${pipe('M380 434V475H458', 'nap')}${pipe('M542 440H570V524H160V424H140', 'rfx', 1)}
  ${pipe('M138 545H205', 'ker', 1)}${pipe('M138 606H205', 'die', 1)}${pipe('M235 548H850', 'ker', 1)}${pipe('M235 616H280V676H318', 'die')}${pipe('M402 641H430V568H640V608H850', 'die', 1)}
  ${pipe('M108 674V724H480V676H498', 'res')}${pipe('M582 641H610V668H850', 'res', 1)}${pipe('M542 440H850', 'nap', 1)}
  ${tip('eq_C301', `<rect class="eq" x="78" y="402" width="60" height="272" rx="26"/><clipPath id="cc"><rect x="78" y="402" width="60" height="272" rx="26"/></clipPath><g clip-path="url(#cc)">${wet(78, 618, 60, 56, 'LT301')}</g><rect class="ink" x="78" y="402" width="60" height="272" rx="26"/><path class="ink" d="${[440, 460, 480, 500, 520, 540, 560, 580].map((y, i) => i % 2 ? `M78 ${y}H126` : `M90 ${y}H138`).join('')}"/>`)}
  ${inst('TT301', 49, 428, 'M66 428H78', 49, 460)}${inst('PT301', 49, 492, 'M66 492H78', 49, 524)}${inst('LT301', 49, 648, 'M66 648H78', 49, 680)}
  ${tip('eq_E301', '<rect class="eq" x="190" y="380" width="110" height="22"/><path class="ink" d="M196 391L206 384L216 398L226 384L236 398L246 384L256 398L266 384L276 398L286 384L294 391"/>')}${fan(218, 422, 'EF301')}${fan(272, 422, 'EF302')}
  ${tip('eq_V301', `<rect class="eq" x="325" y="398" width="110" height="36" rx="14"/><clipPath id="cv"><rect x="325" y="398" width="110" height="36" rx="14"/></clipPath><g clip-path="url(#cv)">${wet(325, 398, 110, 36, 'LT302')}</g><rect class="ink" x="325" y="398" width="110" height="36" rx="14"/>`)}${inst('LT302', 424, 498, 'M424 481V434', 445, 503, 1)}
  ${pair(500, 405, 'P301')}
  ${inst('FT301', 186, 484, 'M169 484H160', 199, 516)}${sig('M340 505V513', 1)}${valve('FV301', 340, 524, 0, 300, 503)}${loop('TIC301', 340, 488, 361, 493)}
  ${stripper(532, 'eq_S302')}${stripper(594, 'eq_S303')}
  ${line('thin', 'M220 672V628', 'FV303', 1)}${face('FV303', 'eq_FV303', `<path class="pmp" data-valve="FV303" d="${bow(220, 655, 1)}"/><text x="196" y="688">Steam</text><text class="l" x="220" y="688" data-v="D-FV303"></text>`)}
  ${pair(360, 606, 'P303')}${pair(540, 606, 'P302')}
  ${valve('LV302', 640, 440, 0, 640, 410)}${valve('FV302', 640, 668, 0, 640, 638)}${sig('M640 687V680', 1)}${loop('LIC301', 640, 704, 662, 709)}
  ${flow('FT401', 440)}${flow('FT402', 548)}${flow('FT403', 608)}${flow('FT404', 668)}
  ${inst('AT401', 780, 484, 'M780 467V440', 801, 489, 1)}${inst('AT402', 812, 704, 'M812 687V608', 834, 709, 1)}
  ${face('XV501', 'eq_XV501', '<rect class="pmp" id="xv" x="850" y="428" width="18" height="252"/><text class="sub" x="858" y="421">XV-501</text>')}
  ${pipe('M868 480H898', 'good', 1)}${pipe('M868 625H898', 'slop', 1)}
  <rect class="eq" x="900" y="440" width="76" height="80"/><path class="ink" d="M900 452H976"/><text class="sub" x="938" y="484">ถังเก็บ</text><text class="sub" x="938" y="499">ผลิตภัณฑ์</text>
  <rect class="eq" x="900" y="585" width="76" height="80"/><path class="ink" d="M900 597H976"/><text class="sub" x="938" y="629">ถัง Slop</text><text class="sub" id="slopText" x="938" y="644"></text>
  </svg>`;
}

const SUMMARY = [['เกลือหลัง Desalter', 'AT102'], ['End Point Naphtha', 'AT401'], ['Flash Point Diesel', 'AT402'], ['O₂ ในไอเสียเตา', 'AT201']];
const LEVELS = [['ถังน้ำมันดิบ', 'LT101'], ['ก้นหอกลั่น', 'LT301'], ['Reflux Drum', 'LT302']];
const MAKE = [['Naphtha', 'FT401'], ['Kerosene', 'FT402'], ['Diesel', 'FT403'], ['Residue', 'FT404']];

VP.screens.overview = {
  title: 'Overview', heading: 'ภาพรวมโรงกลั่น',
  mount(el, sim) {
    const panel = (title, rows) => `<section class="panel"><h2>${title}</h2><table>${rows}</table></section>`, side = ([n, k]) => `<tr data-tip="tag:${k}"><td>${n}</td><td class="n" data-side="${k}"></td></tr>`;
    el.innerHTML = `<div class="overview"><section class="panel scroll">${build()}</section><div class="stackv">
      ${panel('ผลิตภัณฑ์ <small>% ของน้ำมันดิบ</small>', MAKE.map(([n, k]) => `<tr data-tip="tag:${k}"><td>${n}</td><td class="n" data-side="${k}"></td><td class="n" data-yield="${k}"></td></tr>`).join(''))}
      ${panel('คุณภาพ', SUMMARY.map(side).join(''))}
      ${panel('ระดับ', LEVELS.map(([n, k]) => `<tr data-tip="tag:${k}"><td>${n}${VP.gauge(k, VP.TAGS[k].range[1])}</td><td class="n" data-side="${k}"></td></tr>`).join(''))}
      ${panel('Control loop', '<tr><th>Loop</th><th class="n">SP</th><th class="n">PV</th><th class="n">OP %</th><th>Mode</th></tr>' + Object.entries(sim.loops).map(([id, l]) => `<tr data-tip="sp_${id}"><td style="white-space:nowrap">${l.name}</td>${['sp', 'pv', 'op'].map(f => `<td class="n" data-l="${id}:${f}"></td>`).join('')}<td data-l="${id}:mode"></td></tr>`).join(''))}
      </div></div>`;
  },
  update(sim) {
    const set = (id, t) => text($(`[data-v="${id}"]`), t), pv = sim.pv, on = k => !sim.bad[k] && pv[k] > 5;
    for (const k in VP.TAGS) {
      const n = VP.NORMAL[k], out = sim.bad[k] || (sim.bits.ST_RUN && n && (pv[k] < n[0] || pv[k] > n[1])), el = $(`[data-v="${k}"]`);
      if (!el) continue;
      text(el, val(sim, k)); el.classList.toggle('trip', !!out);
    }
    for (const id in sim.loops) { const l = sim.loops[id]; set('S-' + id, 'SP ' + fmt(l.sp, Number.isInteger(l.sp) ? 0 : 1)); }
    for (const k in sim.ao) set((k in sim.dose ? 'D-' : 'V-') + k, fmt(sim.ao[k], 0) + ' %');
    for (const c of $$('[data-pump]')) {
      const p = c.dataset.pump, bad = sim.di[p + '_OL'] || sim.bits[p + '_FAIL'], run = sim.di[p + '_FB'];
      c.setAttribute('class', 'pmp ' + (bad ? 'bad' : run ? 'run' : ''));
      const s = $(`[data-ps="${p}"]`); if (!s) continue;
      const side = /[AB]$/.test(p) ? p.slice(-1) + ' ' : '';
      text(s, side + (bad ? 'TRIP' : run ? 'RUN' : side && sim.cmd[p] ? 'STBY' : 'STOP')); s.classList.toggle('trip', !!bad);
    }
    for (const c of $$('[data-valve]')) { const k = c.dataset.valve, open = k === 'XV201' ? sim.dout.XV201 : sim.ao[k] > 1; c.setAttribute('class', 'pmp ' + (open ? 'run' : k === 'XV201' && sim.bits.HTR_TRIP ? 'bad' : '')); }
    for (const r of $$('[data-water]')) {
      const k = r.dataset.water, frac = sim.bad[k] ? 0 : Math.max(0, Math.min(1, pv[k] / VP.TAGS[k].range[1])), h = Number(r.dataset.h) * frac;
      r.setAttribute('height', h); r.setAttribute('y', Number(r.dataset.bottom) - h);
    }
    const slop = sim.dout.XV501, any = VP.PRODUCTS.some(on);
    const flows = { raw: on('FT101'), fuel: sim.dout.XV201, ovh: on('FT402'), nap: on('FT401'), ker: on('FT402'), die: on('FT403'), res: on('FT404'), rfx: on('FT301'), good: any && !slop, slop: any && slop, FV303: sim.ao.FV303 > 1 };
    for (const g of VP.GROUPS) { for (const x of 'AB') flows[g.id + x] = sim.di[g.id + x + '_FB']; if (g.id in sim.dose) flows[g.id] = sim.ao[g.id] > 1; }
    for (const s of $$('[data-spin]')) s.classList.toggle('on', !!sim.di[s.dataset.spin + '_FB']);
    for (const p of $$('[data-flow]')) p.classList.toggle('off', !flows[p.dataset.flow]);
    $('#flame').setAttribute('fill', sim.dout.XV201 ? '#d9731a' : '#d5d8d4');
    $('#xv').setAttribute('class', 'pmp ' + (slop && any ? 'warn' : any ? 'run' : ''));
    text($('#slopText'), slop && any ? 'กำลังรับ' : ''); text($('#mwText'), sim.mwStep() ? 'Mud Wash' : '');

    /* แถบสี: ค่าที่ได้รับผลจากสิ่งที่เพิ่งปรับ */
    const band = (n, id, arrow) => {
      const m = VP.effects.of(id), alarm = n.classList.contains('trip');
      const c = !m ? '' : alarm || !m.dir ? 'fx0' : m.dir > 0 ? 'fx1' : 'fx2';
      for (const x of ['fx0', 'fx1', 'fx2']) n.classList.toggle(x, x === c);
      if (arrow && m && m.dir) n.textContent += m.dir > 0 ? '▲' : '▼';
    };
    for (const n of $$('.plant [data-v]')) band(n, n.dataset.v, true);
    for (const n of $$('.plant [data-ps]')) band(n, n.dataset.ps);
    const what = VP.effects.label(); $('#fxKey').style.display = what ? '' : 'none'; if (what) text($('#fxLabel'), 'เพิ่งปรับ: ' + what);

    VP.setGauges(sim);
    for (const td of $$('[data-side]')) { text(td, val(sim, td.dataset.side)); band(td, td.dataset.side); }
    for (const td of $$('[data-yield]')) { const k = td.dataset.yield; text(td, on('FT101') && !sim.bad[k] ? fmt(pv[k] / pv.FT101 * 100, 0) + ' %' : '-'); }
    for (const td of $$('[data-l]')) {
      const [id, f] = td.dataset.l.split(':'), l = sim.loops[id];
      text(td, f === 'sp' ? fmt(l.sp, VP.TAGS[l.pv].dec) : f === 'pv' ? (sim.bad[l.pv] ? 'BAD' : fmt(pv[l.pv], VP.TAGS[l.pv].dec)) : f === 'op' ? fmt(sim.ao[l.ao], 0) : l.mode);
    }
  }
};
})();
