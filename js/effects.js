/* ติดตามว่าค่าที่คนเพิ่งปรับส่งผลต่อค่าไหนในผัง Overview (ตามความสัมพันธ์ใน core.js)
   id: ชื่อ Tag, V-วาล์ว, D-อัตราจ่าย, S-Setpoint, หรือชื่อมอเตอร์ */
(function () {
'use strict';
const HEAT = ['V-FV201', 'FT201', 'TT201', 'TT101', 'D-K201', 'AT201'], TOP = ['V-FV301', 'FT301', 'TT301', 'PT301', 'AT401', 'AT402'], BOTTOM = ['V-FV302', 'FT404', 'LT301'], NAP = ['FT401', 'V-LV302', 'LT302'];
const pumps = g => [g + 'A', g + 'B'];
/* หยุดปั๊มกลุ่มนี้แล้วค่าไหนเปลี่ยน */
const GROUP = {
  P101: ['PIT101', 'FT101', 'V-FV101', 'AT102', ...HEAT, ...TOP, ...BOTTOM, ...NAP, 'FT402', 'FT403'], P102: ['D-P102', 'AT102', 'TT101'], K201: ['D-K201', 'AT201', 'TT201', 'V-FV201', 'FT201'],
  P301: [...TOP, ...NAP], P302: BOTTOM, P303: ['FT403', ...BOTTOM]
};
const LOOP = { FIC101: ['V-FV101', 'FT101', 'PIT101', ...HEAT, ...TOP, ...BOTTOM, ...NAP, 'FT402', 'FT403'], TIC201: [...HEAT, ...TOP, ...BOTTOM, ...NAP, 'FT402', 'FT403'], TIC301: [...TOP, ...NAP, 'FT403'], LIC301: BOTTOM };
const DOSE = { P102: GROUP.P102, K201: GROUP.K201, FV303: ['D-FV303', 'AT402', 'PT301'] };
const ENV = { api: ['FT101', 'V-FV101', 'PIT101', ...BOTTOM, ...NAP, 'FT402', 'FT403', ...TOP], lhv: HEAT, amb: ['PT301', 'TT301', 'V-FV301', 'FT301'] };
const INTERLOCK = { feedMin: 'HTR', cotHH: 'HTR', presHH: 'HTR', tankMin: 'P101', botHH: 'P101', botMin: 'P302', drumMin: 'P301' };
const ALL = [...new Set(Object.keys(GROUP).flatMap(g => [...pumps(g), ...GROUP[g]])), 'EF301', 'EF302', 'D-FV303'];

/* ทุกอย่างที่คนปรับได้: [ชื่อ, ค่า, ค่าที่ได้รับผล] */
function settings(sim) {
  const s = [['START / STOP', sim.bits.SYS_RUN, ALL], ['E-STOP', sim.di.ESTOP_OK, ALL]];
  for (const id in sim.loops) {
    const l = sim.loops[id], out = LOOP[id];
    s.push([l.name + ' Setpoint', l.sp, ['S-' + id, ...out]], [l.name + ' PID', [l.kp, l.ki, l.kd].join(), out], [l.name + ' โหมด', l.mode, out]);
    s.push([l.name + ' Output', l.mode === 'MAN' ? l.out : null, out]); /* ใน AUTO PID เป็นคนเปลี่ยน ไม่ใช่คน */
  }
  for (const g in sim.dose) s.push([VP.DOSE[g].name, sim.dose[g], DOSE[g]]);
  for (const g in GROUP) {
    s.push([VP.label(g) + ' Duty', sim.duty[g], [...pumps(g), ...GROUP[g]]]);
    for (const p of pumps(g)) s.push([VP.label(p) + ' ON/OFF', sim.cmd[p], [...pumps(g), ...GROUP[g]]]);
  }
  for (const k in sim.scale) { const id = Object.keys(sim.loops).find(x => sim.loops[x].pv === k); s.push([VP.TAGS[k].name + ' Scaling', sim.scale[k].join(), [k, ...(id ? LOOP[id] : [])]]); }
  for (const k in VP.ENV) s.push([VP.ENV[k].name, sim.env[k], ENV[k]]);
  for (const k in INTERLOCK) s.push([VP.LIMITS[k].label, sim.interlock[k], INTERLOCK[k] === 'HTR' ? HEAT : [...pumps(INTERLOCK[k]), ...GROUP[INTERLOCK[k]]]]);
  return s;
}
const valueOf = (sim, id) => id in VP.TAGS ? sim.pv[id] : /^[VD]-/.test(id) ? sim.ao[id.slice(2)] : id.startsWith('S-') ? sim.loops[id.slice(2)].sp : sim.di[id + '_FB'] ? 1 : 0;
const step = id => id in VP.TAGS ? 10 ** -VP.TAGS[id].dec : id.startsWith('S-') ? 0.01 : 1;
const IDS = [...new Set([...ALL, ...Object.keys(LOOP).map(k => 'S-' + k), ...Object.keys(VP.TAGS)])];
const snap = sim => Object.fromEntries(IDS.map(id => [id, valueOf(sim, id)]));

let owner = null, before, values, fault, marks = {}, label = '', changedAt = 0, still = {}, quietFrom = 0;
VP.effects = { label: () => label, of: id => marks[id] };

VP.trackEffects = sim => {
  const now = settings(sim), vals = snap(sim), wall = Date.now();
  if (owner !== sim) { owner = sim; marks = {}; label = ''; }
  else {
    /* เหตุที่ระบบสุ่มให้ฝึกต้องไม่เฉลยตัวเองผ่านแถบสี */
    const hit = sim.fault === fault ? now.filter((x, i) => x[1] !== before[i][1] && x[1] !== null && !(before[i][1] === null && x[0].endsWith('Output'))) : [];
    if (hit.length) {
      if (wall - changedAt > 2000) marks = {}; /* ลากแถบเลื่อนต่อเนื่องนับเป็นการปรับครั้งเดียว */
      for (const h of hit) for (const id of h[2]) if (!marks[id]) marks[id] = { base: values[id], dir: 0 };
      label = hit[0][0]; changedAt = wall; still = vals; quietFrom = sim.t;
    }
  }
  for (const id in marks) { const d = vals[id] - marks[id].base; marks[id].dir = Math.abs(d) >= step(id) * 0.99 ? Math.sign(d) : 0; }
  /* จบเมื่อทุกค่านิ่งแล้ว 15 วินาทีจำลอง และแสดงให้เห็นอย่างน้อย 6 วินาทีจริง */
  if (label) {
    if (Object.keys(marks).some(id => Math.abs(vals[id] - still[id]) >= step(id))) { still = vals; quietFrom = sim.t; }
    if (sim.t - quietFrom > 15 && wall - changedAt > 6000) { marks = {}; label = ''; }
  }
  before = now; values = vals; fault = sim.fault;
};
})();
