/* ข้อมูลหน่วยกลั่นน้ำมันดิบ (CDU): Tag, ปั๊ม, ค่าคงที่กระบวนการ, Ladder, ลำดับการทำงาน, Faults, Alarm — ไม่แตะ DOM */
(function () {
'use strict';
const VP = window.VP = window.VP || {};

/* range = ช่วงวัดจริงของ transmitter หน้างาน */
const tag = (name, desc, unit, hi, dec) => ({ name, desc, unit, range: [0, hi], dec });
VP.TAGS = {
  LT101: tag('LT-101', 'ระดับถังน้ำมันดิบ', 'm', 15, 1),
  FT101: tag('FT-101', 'อัตราป้อนน้ำมันดิบ', 'm³/h', 800, 0),
  PIT101: tag('PIT-101', 'ความดันด้านจ่ายปั๊มน้ำมันดิบ', 'bar', 40, 1),
  LT102: tag('LT-102', 'ระดับโคลนก้น Desalter', '%', 100, 0),
  AT102: tag('AIT-102', 'เกลือในน้ำมันหลัง Desalter', 'PTB', 30, 1),
  TT101: tag('TT-101', 'อุณหภูมิน้ำมันก่อนเข้าเตา', '°C', 400, 0),
  TT201: tag('TT-201', 'อุณหภูมิน้ำมันออกจากเตา (COT)', '°C', 500, 0),
  FT201: tag('FT-201', 'อัตราไหลก๊าซเชื้อเพลิง', 'Nm³/h', 6000, 0),
  AT201: tag('AIT-201', 'ออกซิเจนในไอเสียเตา', '%', 21, 1),
  TT301: tag('TT-301', 'อุณหภูมิยอดหอกลั่น', '°C', 250, 0),
  PT301: tag('PIT-301', 'ความดันยอดหอกลั่น', 'bar', 5, 2),
  FT301: tag('FT-301', 'อัตราไหล Reflux', 'm³/h', 400, 0),
  LT301: tag('LT-301', 'ระดับก้นหอกลั่น', '%', 100, 0),
  LT302: tag('LT-302', 'ระดับถัง Reflux Drum', '%', 100, 0),
  AT401: tag('AIT-401', 'จุดเดือดสุดท้าย (End Point) ของ Naphtha', '°C', 300, 0),
  AT402: tag('AIT-402', 'จุดวาบไฟ (Flash Point) ของ Diesel', '°C', 120, 0),
  FT401: tag('FT-401', 'อัตราผลิต Naphtha', 'm³/h', 300, 0),
  FT402: tag('FT-402', 'อัตราผลิต Kerosene', 'm³/h', 300, 0),
  FT403: tag('FT-403', 'อัตราผลิต Diesel', 'm³/h', 300, 0),
  FT404: tag('FT-404', 'อัตราผลิต Residue', 'm³/h', 700, 0)
};
VP.PRODUCTS = ['FT401', 'FT402', 'FT403', 'FT404'];

/* ---------- ค่าคงที่กระบวนการ: จุดทำงานปกติคือป้อน 500 m³/h, COT 360 °C ----------
   ท่อป้อน    P = A − B·Q²  ·  ΔP = R·Q²  ·  Q = Kv·√ΔP
   เตา        ΔT = heat · เชื้อเพลิง · ค่าความร้อน · ประสิทธิภาพ / Q
   ถัง        dL/dt = (ไหลเข้า − ไหลออก) · hold */
VP.PROC = {
  P101: { A: 32, B: 2.4e-5 }, feed: { static: 2.5, R: 5.6e-5, blocked: 3e-4 }, kv: 3.5355, stroke: 10, /* % ต่อวินาที */
  fuelMax: 6000, heat: 0.458333, preheat: 2 / 3, reflux: 3, naphtha: 2.2, residue: 6.5, hold: 0.012
};
/* ปัจจัยภายนอกที่ระบบควบคุมสั่งไม่ได้ */
VP.ENV = {
  api: { name: 'ความเบาของน้ำมันดิบ', unit: '°API', def: 34, lo: 24, hi: 42 },
  lhv: { name: 'ค่าความร้อนก๊าซเชื้อเพลิง', unit: 'MJ/Nm³', def: 40, lo: 30, hi: 50 },
  amb: { name: 'อุณหภูมิอากาศ', unit: '°C', def: 32, lo: 15, hi: 45 }
};
VP.LC302_SP = 50;

/* ปั๊มเป็นคู่ Duty/Standby · perm ขึ้นต้นด้วย ! = ต้องไม่เป็นจริง */
VP.GROUPS = [
  { id: 'P101', name: 'ปั๊มป้อนน้ำมันดิบ', perm: ['EN_P101', 'TANK_OK', 'BOT_NOT_HH'] },
  { id: 'P102', name: 'ปั๊มน้ำล้างเกลือ', perm: ['EN_P102', 'FEED_OK'] },
  { id: 'K201', name: 'พัดลมอากาศเตา', perm: ['EN_K201'] },
  { id: 'P301', name: 'ปั๊ม Reflux / Naphtha', perm: ['EN_P301', 'DRUM_OK'] },
  { id: 'P302', name: 'ปั๊ม Residue ก้นหอ', perm: ['EN_P302', 'BOT_OK'] },
  { id: 'P303', name: 'ปั๊ม Diesel', perm: ['EN_P303', 'FEED_OK'] }
];
VP.PUMPS = VP.GROUPS.flatMap(g => [g.id + 'A', g.id + 'B']);
VP.FANS = ['EF301', 'EF302'];
VP.MOTORS = [...VP.PUMPS, ...VP.FANS];
VP.label = id => id.replace(/^(EF|P|K|FV|LV|XV|V|FIC|TIC|LIC)(\d+)/, '$1-$2');

VP.AO = { FV101: 'วาล์ว FV-101 (น้ำมันดิบ)', FV201: 'วาล์ว FV-201 (ก๊าซเชื้อเพลิง)', FV301: 'วาล์ว FV-301 (Reflux)', FV302: 'วาล์ว FV-302 (Residue)', LV302: 'วาล์ว LV-302 (Naphtha)', K201: 'Damper อากาศเตา', P102: 'อัตราน้ำล้างเกลือ', FV303: 'วาล์ว FV-303 (Stripping Steam)' };
/* dir -1 = ค่าสูงกว่าเป้าต้องเปิดเพิ่ม (Direct Acting) */
VP.LOOPS = {
  FIC101: { name: 'FIC-101', title: 'อัตราป้อนน้ำมันดิบ', pv: 'FT101', ao: 'FV101', sp: 500, out: 50, dir: 1 },
  TIC201: { name: 'TIC-201', title: 'อุณหภูมิน้ำมันออกจากเตา', pv: 'TT201', ao: 'FV201', sp: 360, out: 50, dir: 1 },
  TIC301: { name: 'TIC-301', title: 'อุณหภูมิยอดหอกลั่น', pv: 'TT301', ao: 'FV301', sp: 115, out: 50, dir: -1 },
  LIC301: { name: 'LIC-301', title: 'ระดับก้นหอกลั่น', pv: 'LT301', ao: 'FV302', sp: 50, out: 30, dir: -1 }
};
VP.LOOP_ON = { FIC101: s => s.run('P101'), TIC201: s => s.dout.XV201, TIC301: s => s.run('P301'), LIC301: s => s.run('P302') };
VP.DEF_GAINS = { FIC101: { kp: 1, ki: 0.5, kd: 0 }, TIC201: { kp: 6, ki: 0.1, kd: 40 }, TIC301: { kp: 6, ki: 0.2, kd: 20 }, LIC301: { kp: 3, ki: 0.03, kd: 0 } };
VP.DOSE = { P102: { name: 'น้ำล้างเกลือ', tag: 'AT102' }, K201: { name: 'อัตราส่วนอากาศต่อเชื้อเพลิง', tag: 'AT201' }, FV303: { name: 'Stripping Steam', tag: 'AT402' } };

/* ---------- ค่าจำกัดที่ตั้งได้ใน Engineering ---------- */
const L = (group, label, def, hi, unit) => ({ group, label, def, hi, unit });
const H = 'ตัดเตา (Heater Trip)', V = 'ระดับและปั๊ม', Q = 'คุณภาพผลิตภัณฑ์', D = 'Desalter และ Alarm';
VP.LIMITS = {
  feedMin: L(H, 'อัตราป้อนต่ำสุด ต่ำกว่านี้ตัดเชื้อเพลิง', 200, 800, 'm³/h'),
  cotHH: L(H, 'อุณหภูมิออกจากเตาสูงสุด', 385, 500, '°C'),
  presHH: L(H, 'ความดันหอสูงสุด', 2.8, 5, 'bar'),
  tankMin: L(V, 'ระดับถังน้ำมันดิบต่ำสุดที่ให้ P-101 ทำงาน', 2, 15, 'm'),
  botHH: L(V, 'ระดับก้นหอสูงสุด หยุด P-101', 88, 100, '%'),
  botMin: L(V, 'ระดับก้นหอต่ำสุดที่ให้ P-302 ทำงาน', 12, 100, '%'),
  drumMin: L(V, 'ระดับ Reflux Drum ต่ำสุดที่ให้ P-301 ทำงาน', 10, 100, '%'),
  epMax: L(Q, 'End Point ของ Naphtha สูงสุด', 190, 300, '°C'),
  flashMin: L(Q, 'Flash Point ของ Diesel ต่ำสุด', 55, 120, '°C'),
  saltMax: L(D, 'เกลือหลัง Desalter สูงสุด', 3, 30, 'PTB'),
  mudMax: L(D, 'ระดับโคลนที่ต้องล้าง (Mud Wash)', 35, 100, '%'),
  o2Min: L(D, 'ออกซิเจนในไอเสียต่ำสุด', 1.5, 21, '%'),
  alarmDb: L(D, 'Alarm Deadband', 1, 10, '% ของช่วงวัด')
};
VP.DEF_INTERLOCK = Object.fromEntries(Object.entries(VP.LIMITS).map(([k, l]) => [k, l.def]));
/* ช่วง Setpoint ที่ยอมให้ตั้ง */
VP.spRange = (id, il) => ({ FIC101: [il.feedMin, 560], TIC201: [335, il.cotHH], TIC301: [95, 140], LIC301: [il.botMin, il.botHH] }[id]);

/* ความสัมพันธ์ระหว่างค่า: คืนรายการ { keys, msg } · hard = ใช้ไม่ได้, ไม่ hard = เตือน */
VP.checkLimits = (il, sp, scale) => {
  const out = [], need = (ok, keys, msg, hard = true) => { if (!ok) out.push({ keys, msg, hard }); };
  need(il.feedMin < sp.FIC101, ['feedMin'], 'อัตราป้อน: Setpoint FIC-101 (' + sp.FIC101 + ' m³/h) ต้องสูงกว่าจุดตัดเตา');
  need(sp.TIC201 + 5 <= il.cotHH, ['cotHH'], 'เตา: จุดตัดต้องสูงกว่า Setpoint TIC-201 (' + sp.TIC201 + ' °C) อย่างน้อย 5 °C ไม่งั้นเตาจะตัดบ่อย');
  need(il.botMin + 20 <= il.botHH, ['botMin', 'botHH'], 'ก้นหอ: ระดับต่ำสุดต้องต่ำกว่าระดับสูงสุดอย่างน้อย 20 %');
  need(il.botMin < sp.LIC301 && sp.LIC301 < il.botHH, ['botMin', 'botHH'], 'ก้นหอ: Setpoint LIC-301 (' + sp.LIC301 + ' %) ต้องอยู่ระหว่างระดับต่ำสุดกับสูงสุด');
  need(il.drumMin < VP.LC302_SP, ['drumMin'], 'Reflux Drum: ระดับต่ำสุดต้องต่ำกว่าระดับควบคุม ' + VP.LC302_SP + ' %');
  need(il.presHH > 1.7, ['presHH'], 'ความดันหอ: จุดตัดต้องสูงกว่าความดันใช้งานปกติ 1.5 bar อย่างน้อย 0.2 bar');
  for (const [k, t] of [['feedMin', 'FT101'], ['cotHH', 'TT201'], ['presHH', 'PT301'], ['tankMin', 'LT101'], ['botHH', 'LT301']]) {
    need(scale[t][0] < il[k] && il[k] < scale[t][1], [k], VP.LIMITS[k].label + ': ' + il[k] + ' ' + VP.LIMITS[k].unit + ' อยู่นอกช่วงที่ ' + VP.TAGS[t].name + ' อ่านได้ Interlock จะไม่มีวันทำงาน');
  }
  need(il.presHH > 2.1, ['presHH'], 'ความดันหอ: จุดตัดต่ำกว่า alarm ความดันสูง (2.1 bar) เตาจะตัดก่อนมีคำเตือน', false);
  need(il.cotHH > 372, ['cotHH'], 'เตา: จุดตัดต่ำกว่า alarm อุณหภูมิสูง (372 °C) เตาจะตัดก่อนมีคำเตือน', false);
  need(il.botHH > 75, ['botHH'], 'ก้นหอ: จุดหยุดปั๊มต่ำกว่า alarm ระดับสูง (75 %) ปั๊มจะหยุดก่อนมีคำเตือน', false);
  return out;
};

/* ---------- Ladder (ใช้ทั้งรันจริงและวาดหน้าจอ) · ton = Timer On-Delay เป็นวินาที ---------- */
const no = c => c[0] === '!' ? { c: c.slice(1), nc: true } : { c }, nc = c => ({ c, nc: true });
const and = (...a) => ({ and: a }), or = (...a) => ({ or: a });
const R = (area, title, out, expr, ton) => ({ area, title, out, expr, ton });

/* FSM: แต่ละ step เป็นบิตเดียว ไปต่อเมื่อ Timer ของ step นั้นครบ (TON เดินเมื่อเงื่อนไขผ่านเท่านั้น) */
VP.STEPS = {
  ST1: { name: 'เดินน้ำมันดิบหมุนเวียนแบบเย็น', wait: 'มีน้ำมันไหลพอและเตาไม่ค้าง Trip', sec: 3 },
  ST2: { name: 'ไล่ก๊าซค้างในเตาด้วยอากาศ (Purge)', wait: 'พัดลมเดินต่อเนื่อง', sec: 8 },
  ST3: { name: 'จุดเตาและไต่อุณหภูมิ', wait: 'น้ำมันออกจากเตาเกิน 330 °C', sec: 4 },
  ST4: { name: 'ปรับหอกลั่น ผลิตภัณฑ์ลงถัง Slop', wait: 'คุณภาพผ่านต่อเนื่อง', sec: 10 },
  ST_RUN: { name: 'เดินปกติ ส่งผลิตภัณฑ์เข้าถังเก็บ' },
  SD1: { name: 'ตัดเชื้อเพลิง ไล่ก๊าซในเตา', wait: 'ครบเวลา', sec: 8 },
  SD2: { name: 'หมุนเวียนน้ำมันให้เตาเย็น', wait: 'น้ำมันออกจากเตาต่ำกว่า 200 °C', sec: 3 },
  SD3: { name: 'หยุดป้อน ระบายก้นหอ', wait: 'ครบเวลา', sec: 5 },
  MW1: { name: 'เปิดน้ำเข้าหัวฉีดใต้ Desalter', wait: 'ครบเวลา', sec: 4 },
  MW2: { name: 'ฉีดน้ำกวนโคลนให้ลอย', wait: 'ครบเวลา', sec: 8 },
  MW3: { name: 'ระบายโคลนไปบำบัด', wait: 'ครบเวลา', sec: 12 },
  MW4: { name: 'รอชั้นน้ำกับน้ำมันแยกตัว', wait: 'ครบเวลา', sec: 6 }
};
const START = ['ST1', 'ST2', 'ST3', 'ST4'], from = i => [...START.slice(i), 'ST_RUN'].map(no);
const S = 'Sequence', B = 'Mud Wash', W = 'คุณภาพ', T = 'Heater Trip';
const ton = (area, k, ...cond) => R(area, 'Timer ของ ' + k + ' (' + VP.STEPS[k].wait + ')', k + '_DN', and(no(k), ...cond), VP.STEPS[k].sec);
const step = (area, k, prev, next, hold, start) => R(area, k + ' ' + VP.STEPS[k].name, k, and(...hold, or(start || and(no(prev), no(prev + '_DN')), no(k)), ...(next ? [nc(next)] : [])));
const HOT = [no('SYS_RUN'), nc('HTR_TRIP')], COLD = [nc('SYS_RUN'), no('ESTOP_OK')];

const rungs = [
  R('ระบบ', 'Start / Stop ระบบ (Seal-in)', 'SYS_RUN', and(or(no('START_PB'), no('SYS_RUN')), nc('STOP_PB'), no('ESTOP_OK'))),

  R(T, 'เงื่อนไขความปลอดภัยของเตาครบ', 'HTR_OK', and(no('FEED_OK'), no('COT_OK'), no('PRES_OK'), no('AIR_OK'))),
  R(T, 'เงื่อนไขเตาไม่ครบต่อเนื่อง', 'HTR_BAD_DN', and(no('EN_FUEL'), nc('HTR_OK')), 1),
  R(T, 'ล็อกเตาไว้จนกว่าจะกด RESET (Latch)', 'HTR_TRIP', and(or(no('HTR_BAD_DN'), no('HTR_TRIP')), nc('RESET_PB'))),

  ton(S, 'ST1', no('FEED_OK'), nc('HTR_TRIP')), ton(S, 'ST2', no('AIR_OK')), ton(S, 'ST3', no('COT_HOT')), ton(S, 'ST4', no('QUAL_OK')), ton(S, 'SD1'), ton(S, 'SD2', no('COT_COOL')), ton(S, 'SD3'),
  step(S, 'SD1', '', 'SD2', COLD, no('SEQ_ACTIVE')), step(S, 'SD2', 'SD1', 'SD3', COLD), step(S, 'SD3', 'SD2', 'SD3_DN', COLD),
  step(S, 'ST1', '', 'ST2', [no('SYS_RUN')], or(nc('SEQ_ACTIVE'), no('HTR_TRIP'))),
  step(S, 'ST2', 'ST1', 'ST3', HOT), step(S, 'ST3', 'ST2', 'ST4', HOT), step(S, 'ST4', 'ST3', 'ST_RUN', HOT), step(S, 'ST_RUN', 'ST4', '', HOT),
  R(S, 'มีลำดับเดินเครื่องทำงานอยู่', 'SEQ_ACTIVE', or(...from(0))),
  R(S, 'อนุญาตพัดลมคอนเดนเซอร์', 'EN_FAN', or(...from(0), no('SD1'), no('SD2'), no('SD3'))),
  R(S, 'อนุญาต P-101', 'EN_P101', or(...from(0), no('SD1'), no('SD2'))),
  R(S, 'อนุญาต P-302', 'EN_P302', or(...from(0), no('SD1'), no('SD2'), no('SD3'))),
  R(S, 'อนุญาต K-201', 'EN_K201', or(...from(1), no('SD1'))),
  R(S, 'อนุญาตเชื้อเพลิง', 'EN_FUEL', or(...from(2))),
  R(S, 'อนุญาต P-102', 'EN_P102', or(...from(2))),
  R(S, 'อนุญาต P-301', 'EN_P301', or(...from(0), no('SD1'), no('SD2'))),
  R(S, 'อนุญาต P-303', 'EN_P303', or(...from(3), no('SD1'))),
  R(T, 'วาล์วตัดเชื้อเพลิง XV-201 เปิด', 'XV201_DO', and(no('EN_FUEL'), no('HTR_OK'), nc('HTR_TRIP'))),

  R(B, 'ระดับโคลนสูงต่อเนื่อง', 'MUD_HIGH_DN', no('MUD_HIGH'), 3),
  ton(B, 'MW1'), ton(B, 'MW2'), ton(B, 'MW3'), ton(B, 'MW4'),
  step(B, 'MW1', '', 'MW2', [no('ST_RUN')], and(or(no('MW_PB'), and(no('MW_AUTO'), no('MUD_HIGH_DN'))), no('MW_READY'), nc('MW_ACTIVE'))),
  step(B, 'MW2', 'MW1', 'MW3', [no('ST_RUN')]), step(B, 'MW3', 'MW2', 'MW4', [no('ST_RUN')]), step(B, 'MW4', 'MW3', 'MW4_DN', [no('ST_RUN')]),
  R(B, 'กำลัง Mud Wash', 'MW_ACTIVE', or(no('MW1'), no('MW2'), no('MW3'), no('MW4'))),

  R(W, 'คุณภาพผลิตภัณฑ์ผ่านทุกข้อ', 'QUAL_OK', and(no('EP_OK'), no('FLASH_OK'))),
  R(W, 'คุณภาพไม่ผ่านต่อเนื่อง', 'QUAL_BAD_DN', and(no('ST_RUN'), nc('QUAL_OK')), 10),
  R(W, 'คุณภาพกลับมาผ่านต่อเนื่อง', 'QUAL_GOOD_DN', no('QUAL_OK'), 10),
  R(W, 'เบี่ยงผลิตภัณฑ์ลงถัง Slop (XV-501)', 'SLOP', or(no('ST1'), no('ST2'), no('ST3'), no('ST4'), no('SD1'), no('SD2'), no('QUAL_BAD_DN'), and(no('SLOP'), nc('QUAL_GOOD_DN'))))
];
for (const g of VP.GROUPS) {
  const G = g.id, n = VP.label(G);
  rungs.push(R(n, n + ' เงื่อนไขขอเดิน (Interlock)', G + '_REQ', and(...g.perm.map(no))));
  for (const [me, other] of [['A', 'B'], ['B', 'A']]) {
    const p = G + me, q = G + other;
    rungs.push(R(n, n + me + ' เดินเมื่อเป็น Duty หรืออีกตัวใช้ไม่ได้', p + '_DO',
      and(no(G + '_REQ'), no('CMD_' + p), nc(p + '_OL'), nc(p + '_FAIL'),
        or(no(G + '_DUTY_' + me), nc('CMD_' + q), no(q + '_OL'), no(q + '_FAIL')))));
  }
}
for (const m of VP.FANS) rungs.push(R('Condenser', VP.label(m) + ' พัดลมคอนเดนเซอร์', m + '_DO', and(no('EN_FAN'), nc(m + '_OL'), nc(m + '_FAIL'))));
for (const p of VP.MOTORS) rungs.push(R('Fault Latch', VP.label(p) + ' สั่งแล้วไม่มี Run Feedback 3 วินาที (Latch)', p + '_FAIL',
  and(or(no(p + '_FB_TMO'), no(p + '_FAIL')), nc('RESET_PB'))));
rungs.push(R('ระบบ', 'แตรเตือน', 'HORN_DO', no('UNACK_ALARM')));
VP.RUNGS = rungs;
VP.evalExpr = function ev(e, bits) {
  if (e.and) return e.and.every(x => ev(x, bits));
  if (e.or) return e.or.some(x => ev(x, bits));
  return e.nc ? !bits[e.c] : !!bits[e.c];
};

/* ---------- Training ---------- */
VP.EQUIPMENT = ['P-101A', 'ตะแกรงน้ำมันดิบ', 'E-101', 'P-102A', 'FV-201', 'TT-201', 'EF-301', 'TT-301', 'Reflux Drum V-301', 'LT-301', 'P-302A'];
const F = (id, eq, name, fix, report) => ({ id, eq, name, fix, report });
VP.FAULTS = [
  F('P101A_OL', 'P-101A', 'มอเตอร์ Overload ตัด', 'ตรวจภาระมอเตอร์ แล้ว Reset overload relay', 'ช่างเวรแจ้ง: ได้ยินเสียงแตรจากตู้ไฟปั๊มน้ำมันดิบ'),
  F('P101A_MECH', 'P-101A', 'ปั๊มเสียทางกล (coupling ขาด) มอเตอร์หมุนแต่ไม่สูบ', 'เปลี่ยน coupling (ระหว่างรอ สลับ Duty ไปตัว B ได้)', 'พนักงานเตาแจ้ง: เตาดับเอง ทั้งที่ไฟปั๊มน้ำมันดิบยังติด'),
  F('PIPE_BLOCK', 'ตะแกรงน้ำมันดิบ', 'ตะแกรงอุดตัน', 'สลับไปใช้ตะแกรงสำรองแล้วล้าง', 'ฝ่ายวางแผนแจ้ง: กลั่นได้น้อยกว่าแผนมาก'),
  F('E101_FOUL', 'E-101', 'เครื่องแลกเปลี่ยนความร้อนมีคราบเกาะ', 'ล้างท่อด้านใน', 'ฝ่ายพลังงานแจ้ง: เตาใช้ก๊าซเชื้อเพลิงมากขึ้นทั้งที่กลั่นเท่าเดิม'),
  F('P102A_MECH', 'P-102A', 'ปั๊มน้ำล้างเสียทางกล หมุนแต่ไม่จ่ายน้ำ', 'เปลี่ยน coupling (ระหว่างรอ สลับ Duty ไปตัว B ได้)', 'ห้องแล็บแจ้ง: น้ำมันหลัง Desalter เค็มขึ้น'),
  F('FV201_STUCK', 'FV-201', 'วาล์วเชื้อเพลิงค้าง ไม่ขยับตามคำสั่ง', 'ซ่อม actuator', 'พนักงานเตาแจ้ง: อุณหภูมิเตาตก เร่งไฟไม่ขึ้น'),
  F('TT201_BREAK', 'TT-201', 'สาย Thermocouple ขาด', 'เปลี่ยน Thermocouple', 'พนักงานเตาแจ้ง: เตาดับเองกะทันหัน'),
  F('EF301_OL', 'EF-301', 'มอเตอร์พัดลมคอนเดนเซอร์ Overload', 'ตรวจใบพัด แล้ว Reset overload', 'พนักงานหอกลั่นแจ้ง: ความดันยอดหอสูงขึ้น'),
  F('TT301_DRIFT', 'TT-301', 'เครื่องวัดเพี้ยน (อ่านสูงเกินจริง)', 'สอบเทียบเครื่องวัดใหม่', 'ห้องแล็บแจ้ง: Naphtha เบาผิดปกติ ทั้งที่อุณหภูมิยอดหอบนจอปกติ'),
  F('DRUM_LEAK', 'Reflux Drum V-301', 'ท่อใต้ถังรั่ว', 'แยกระบบแล้วซ่อมรอยรั่ว', 'พนักงานแจ้ง: ได้กลิ่นน้ำมันเบาแถวคอนเดนเซอร์'),
  F('LT301_FROZEN', 'LT-301', 'Sensor ค่าค้าง', 'เปลี่ยน transmitter (ถ้าก้นหอเต็มจนเตาตัด ให้รอระดับลดแล้วกด RESET)', 'พนักงานแจ้ง: ปรับ Setpoint ระดับก้นหอเป็น 55 % แล้ว แต่ค่าที่จอไม่ขยับ'),
  F('P302A_CONTACTOR', 'P-302A', 'Contactor เสีย สั่งแล้วมอเตอร์ไม่ทำงาน', 'เปลี่ยน contactor แล้วกด Reset', 'พนักงานแจ้ง: มีเสียงสลับปั๊มที่ก้นหอ')
];

/* ---------- Alarms ----------
   cond(sim, on): on = alarm นี้เกิดอยู่แล้ว ใช้ทำ Deadband (ต้องกลับมาลึกกว่าขีดเดิมจึงถือว่าหาย) */
const AL = [];
const A = (id, pri, msg, delay, cond, causes) => AL.push({ id, pri, msg, delay, cond, causes });
const good = (s, k) => !s.bad[k], db = (s, k, on) => on ? s.interlock.alarmDb / 100 * VP.TAGS[k].range[1] : 0;
const above = (k, lim) => (s, on) => good(s, k) && s.pv[k] > (typeof lim === 'string' ? s.interlock[lim] : lim) - db(s, k, on);
const below = (k, lim) => (s, on) => good(s, k) && s.pv[k] < (typeof lim === 'string' ? s.interlock[lim] : lim) + db(s, k, on);
const running = c => (s, on) => s.bits.ST_RUN && c(s, on);
for (const k in VP.TAGS) A('SIG_' + k, 'HIGH', VP.TAGS[k].name + ' สัญญาณผิดปกติ (นอกช่วง 4–20 mA)', 0.5, s => s.bad[k], ['สายสัญญาณขาดหรือลัดวงจร', 'Transmitter เสียหรือไม่มีไฟเลี้ยง']);
A('HTRIP', 'HIGH', 'เตา H-101 ถูกตัด (Heater Trip) แก้เหตุแล้วกด RESET', 0, s => s.bits.HTR_TRIP, ['น้ำมันไหลผ่านเตาน้อยเกิน', 'อุณหภูมิออกจากเตาหรือความดันหอสูงเกิน', 'พัดลมอากาศหยุด', 'เครื่องวัดของเตาเสีย']);
A('LT101_L', 'MED', 'ระดับถังน้ำมันดิบต่ำ', 2, below('LT101', 4), ['รับน้ำมันดิบเข้าไม่ทัน']);
A('FAL', 'MED', 'อัตราป้อนต่ำกว่า Setpoint เกิน 40 m³/h', 15, s => s.run('P101') && good(s, 'FT101') && s.loops.FIC101.mode === 'AUTO' && s.pv.FT101 < s.loops.FIC101.sp - 40, ['ตะแกรงอุดตัน', 'ปั๊มไม่สร้างแรงดัน', 'น้ำมันดิบหนืดขึ้น']);
A('TT101_L', 'MED', 'น้ำมันก่อนเข้าเตาเย็นกว่าปกติ (< 225 °C)', 10, running(below('TT101', 225)), ['เครื่องแลกเปลี่ยนความร้อนมีคราบเกาะ', 'อุณหภูมิเตาตก']);
A('SALT', 'MED', 'เกลือหลัง Desalter เกินเกณฑ์', 5, running(above('AT102', 'saltMax')), ['น้ำล้างเกลือไม่พอ', 'โคลนสะสมมาก ต้อง Mud Wash']);
A('MUD', 'MED', 'โคลนก้น Desalter สูง', 3, above('LT102', 'mudMax'), ['ต้อง Mud Wash']);
A('TT201_H', 'HIGH', 'อุณหภูมิออกจากเตาสูง (> 372 °C)', 2, above('TT201', 372), ['PID TIC-201 ไม่เหมาะสม', 'น้ำมันไหลน้อยลง', 'ก๊าซเชื้อเพลิงให้ความร้อนสูงขึ้น']);
A('TT201_L', 'MED', 'อุณหภูมิออกจากเตาต่ำ (< 345 °C)', 15, running(below('TT201', 345)), ['วาล์วเชื้อเพลิงค้าง', 'ก๊าซเชื้อเพลิงให้ความร้อนต่ำ', 'น้ำมันเข้าเตาเย็นลง']);
A('O2_L', 'HIGH', 'ออกซิเจนในไอเสียต่ำ เผาไหม้ไม่หมด', 5, (s, on) => s.dout.XV201 && below('AT201', 'o2Min')(s, on), ['อัตราส่วนอากาศต่ำเกินไป', 'ก๊าซเชื้อเพลิงให้ความร้อนสูงขึ้น']);
A('O2_H', 'MED', 'ออกซิเจนในไอเสียสูง (> 7 %) เปลืองเชื้อเพลิง', 15, running(above('AT201', 7)), ['อัตราส่วนอากาศสูงเกินไป']);
A('PT301_H', 'HIGH', 'ความดันยอดหอสูง (> 2.1 bar)', 3, above('PT301', 2.1), ['พัดลมคอนเดนเซอร์หยุด', 'อากาศร้อน', 'ไอขึ้นยอดหอมากเกินไป']);
A('PSV', 'HIGH', 'วาล์วนิรภัยเปิด ระบายก๊าซไป Flare', 0, s => s.real.flare, ['ความดันหอเกิน 3.2 bar']);
for (const [k, n, lo, hi, a, b] of [['LT301', 'ก้นหอกลั่น', 25, 75, 'ปั๊ม P-302 หรือวาล์ว FV-302 มีปัญหา', 'น้ำมันระเหยมากขึ้นหรือป้อนน้อยลง'], ['LT302', ' Reflux Drum ', 25, 75, 'ปั๊ม P-301 หรือวาล์ว LV-302 มีปัญหา', 'ไอยอดหอน้อยลง หรือถังรั่ว']]) {
  A(k + '_H', 'MED', 'ระดับ' + n + 'สูง', 3, above(k, hi), [a, 'PID ไม่เหมาะสม']);
  A(k + '_L', 'MED', 'ระดับ' + n + 'ต่ำ', 3, s => s.bits.SYS_RUN && below(k, lo)(s), [b, 'PID ไม่เหมาะสม']);
}
A('TT301_DEV', 'MED', 'อุณหภูมิยอดหอเบี่ยงจาก Setpoint เกิน 8 °C', 20, running(s => good(s, 'TT301') && s.steadyFor.TIC301 > 90 && Math.abs(s.pv.TT301 - s.loops.TIC301.sp) > 8), ['Reflux ไม่พอ', 'PID ไม่เหมาะสม']);
A('EP_LOW', 'MED', 'Naphtha เบากว่าปกติ (End Point < 163 °C) เสียผลผลิต', 15, running(below('AT401', 163)), ['Reflux มากเกินไป', 'TT-301 อ่านสูงเกินจริง']);
A('QUAL', 'HIGH', 'คุณภาพไม่ผ่าน เบี่ยงผลิตภัณฑ์ลงถัง Slop', 0, s => s.bits.ST_RUN && s.bits.SLOP && !s.bits.QUAL_OK, ['End Point หรือ Flash Point นอกเกณฑ์', 'เครื่องวัดคุณภาพเสีย']);
A('BAL', 'MED', 'น้ำมันเข้ากับผลิตภัณฑ์ออกไม่สมดุล (ต่างกันเกิน 30 m³/h)', 30, running(s => ['FT101', ...VP.PRODUCTS].every(k => good(s, k)) && Math.min(s.steadyFor.FIC101, s.steadyFor.LIC301) > 90 && s.slowBal > 30 && Math.abs(s.pv.LT302 - s.slowDrum) < 1.5 && Math.abs(s.pv.LT301 - s.slowBot) < 1.5), ['ถังหรือท่อรั่ว', 'เครื่องวัดอัตราไหลเพี้ยน']);
A('LDEV', 'MED', 'ระดับก้นหอเบี่ยงจาก Setpoint เกิน 4 %', 20, running(s => good(s, 'LT301') && Math.abs(s.pv.LT301 - s.loops.LIC301.sp) > 4 && s.steadyFor.LIC301 > 150), ['LT-301 ค่าค้าง', 'วาล์ว FV-302 ค้าง', 'ค่า PID ไม่เหมาะสม']);
A('SEQ', 'MED', 'ลำดับเดินเครื่องค้างเกิน 4 นาที', 0, s => s.stepT > 240 && !s.bits.ST_RUN && s.bits.SYS_RUN, ['เงื่อนไขของ step ปัจจุบันไม่ผ่าน ดูหน้า Sequence']);
for (const m of VP.MOTORS) {
  const n = VP.label(m);
  A(m + '_OL', 'HIGH', n + ' Overload ตัด', 0, s => s.di[m + '_OL'], ['ติดขัด/ภาระเกิน', 'ไฟตกหรือเฟสหาย', 'ตั้งค่า overload relay ต่ำเกิน']);
  A(m + '_FAIL', 'HIGH', n + ' สั่งเดินแล้วไม่มี Run Feedback', 0, s => s.bits[m + '_FAIL'], ['Contactor เสีย', 'สาย feedback ขาด', 'เบรกเกอร์ปลด']);
}
A('ESTOP', 'HIGH', 'กด Emergency Stop', 0, s => !s.di.ESTOP_OK, ['มีการกดปุ่มฉุกเฉิน']);
VP.ALARM_DEFS = AL;
})();
