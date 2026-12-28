/* แกนจำลอง: กระบวนการกลั่น, PLC scan, PID, Alarm, Historian — ไม่แตะ DOM */
(function () {
'use strict';
const VP = window.VP;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lag = (cur, target, tau, dt) => cur + (target - cur) * Math.min(1, dt / tau);
const num = v => v !== '' && v !== null && Number.isFinite(Number(v));
const IDS = Object.keys(VP.LOOPS), VALVES = ['FV101', 'FV201', 'FV301', 'FV302', 'LV302'];

VP.createSim = function (saved) {
  const s = {
    t: 0, scale: {}, desc: {}, interlock: Object.assign({}, VP.DEF_INTERLOCK), loops: {},
    dose: { P102: 50, K201: 50, FV303: 50 }, env: {},
    /* สภาพจริงของโรงงาน (ผู้เรียนมองไม่เห็นโดยตรง) */
    real: { LT101: 10, FT101: 500, PIT101: 26, LT102: 10, AT102: 1, TT101: 250, TT201: 360, FT201: 3000, AT201: 3, TT301: 115, PT301: 1.5, FT301: 150, LT301: 50, LT302: 50, AT401: 175, AT402: 62, FT401: 110, FT402: 65, FT403: 130, FT404: 195, colFeed: 500, vap: 0.61, duty: 120000, blk: 0, wash: 150, flare: false },
    sens: {}, pv: {}, ai: {}, bad: {}, sigLoss: {}, pos: { FV101: 50, FV201: 50, FV301: 50, FV302: 30, LV302: 50 }, ao: { FV101: 50, FV201: 50, FV301: 50, FV302: 30, LV302: 50, K201: 50, P102: 50, FV303: 50 },
    di: { START_PB: false, STOP_PB: false, RESET_PB: false, MW_PB: false, ESTOP_OK: true },
    dout: { HORN: false, XV201: true, XV501: false }, bits: { SYS_RUN: true, SEQ_ACTIVE: true, ST_RUN: true, EN_FAN: true, EN_FUEL: true, HTR_OK: true, XV201_DO: true, QUAL_OK: true }, acc: {}, cmd: {}, duty: {}, mwAuto: false,
    hours: {}, starts: {}, stepT: 0, slowBal: 0, slowDrum: 50, slowBot: 50,
    alarms: [], alarmLog: [], history: [], events: [], fault: null, steadyFor: {}
  };
  for (const k in VP.ENV) s.env[k] = VP.ENV[k].def;
  for (const g of VP.GROUPS) { s.duty[g.id] = 'A'; s.bits[g.id + '_REQ'] = s.bits['EN_' + g.id] = true; }
  for (const m of VP.MOTORS) {
    const on = !m.endsWith('B');
    if (VP.PUMPS.includes(m)) s.cmd[m] = true;
    s.dout[m] = s.di[m + '_FB'] = s.bits[m + '_DO'] = on; s.di[m + '_OL'] = false; s.hours[m] = 0; s.starts[m] = 0;
  }
  /* ปั๊มคู่ใดตัวหนึ่งถูกสั่งเดิน / เดินจริง */
  s.run = g => s.dout[g + 'A'] || s.dout[g + 'B'];
  const running = g => s.di[g + 'A_FB'] || s.di[g + 'B_FB'];

  const pulses = {}, timers = {}, fbTimer = {}, lastSp = {};
  let histAcc = 1, lastStep = 'ST_RUN', lastTrip = false, lit = true, episode = null, lastOn = -1e9;
  for (const k in VP.TAGS) { s.scale[k] = VP.TAGS[k].range.slice(); s.desc[k] = VP.TAGS[k].desc; s.sens[k] = s.pv[k] = s.real[k]; }
  for (const k of IDS) { const l = s.loops[k] = Object.assign({ mode: 'AUTO', d: 0 }, VP.LOOPS[k], VP.DEF_GAINS[k]); l.i = l.out; l.lastPv = s.pv[l.pv]; s.steadyFor[k] = 999; lastSp[k] = l.sp; }

  const span = k => VP.TAGS[k].range[1];
  s.log = msg => { s.events.unshift({ t: s.t, msg }); s.events.length = Math.min(s.events.length, 100); };
  const scaleOk = (k, lo, hi) => !!VP.TAGS[k] && num(lo) && num(hi) && Number(lo) < Number(hi);
  const limitOk = (k, v) => k in VP.LIMITS && num(v) && Number(v) >= 0 && Number(v) <= VP.LIMITS[k].hi;
  s.setScale = (k, lo, hi) => { if (!scaleOk(k, lo, hi)) return false; s.scale[k] = [Number(lo), Number(hi)]; return true; };
  s.setInterlock = (k, v) => { if (!limitOk(k, v)) return false; s.interlock[k] = Number(v); return true; };
  s.limitIssues = (il = s.interlock, scale = s.scale) => VP.checkLimits(il, Object.fromEntries(IDS.map(k => [k, s.loops[k].sp])), scale);
  /* ตั้งพร้อมกันทั้งชุด: ค่าที่ขัดแย้งกันถูกปฏิเสธ ใช้ค่าเดิม · คืน { bad:[ชื่อ], hard:[ข้อความ], soft:[ข้อความ] } */
  s.applySettings = (scale, limits) => {
    const bad = [], sc = Object.assign({}, s.scale), il = Object.assign({}, s.interlock);
    for (const k in scale) if (scaleOk(k, ...scale[k])) sc[k] = scale[k].map(Number); else bad.push(VP.TAGS[k].name);
    for (const k in limits) if (limitOk(k, limits[k])) il[k] = Number(limits[k]); else bad.push(VP.LIMITS[k].label);
    const issues = s.limitIssues(il, sc), hard = issues.filter(x => x.hard).map(x => x.msg);
    if (!hard.length) { s.scale = sc; s.interlock = il; }
    return { bad, hard, soft: issues.filter(x => !x.hard).map(x => x.msg), keys: issues.filter(x => x.hard).flatMap(x => x.keys) };
  };
  s.setSp = (id, v) => {
    const [lo, hi] = VP.spRange(id, s.interlock);
    if (!num(v) || Number(v) <= lo || Number(v) >= hi) return 'ต้องอยู่ระหว่าง ' + lo + ' ถึง ' + hi;
    s.loops[id].sp = Number(v); return '';
  };
  s.setEnv = (k, v) => { const e = VP.ENV[k]; if (!e || !num(v)) return false; s.env[k] = clamp(Number(v), e.lo, e.hi); return true; };
  s.setGains = (id, g) => {
    const l = s.loops[id];
    if (!l || !['kp', 'ki', 'kd'].every(k => num(g[k]) && Number(g[k]) >= 0)) return false;
    l.kp = Number(g.kp); l.ki = Number(g.ki); l.kd = Number(g.kd); return true;
  };
  const err = l => l.dir * (l.sp - s.pv[l.pv]) / span(l.pv) * 100;
  s.setMode = (id, mode) => {
    const l = s.loops[id];
    if (l.mode !== mode && mode === 'AUTO') l.i = clamp(l.out - l.kp * err(l), 0, 100);
    l.mode = mode;
  };
  s.press = pb => { pulses[pb] = true; s.log(pb === 'MW' ? 'สั่ง Mud Wash' : 'กดปุ่ม ' + pb); };
  s.setEstop = pressed => { s.di.ESTOP_OK = !pressed; s.log(pressed ? 'กด E-STOP' : 'ปลด E-STOP'); };
  s.setSigLoss = (k, on) => { if (on) s.sigLoss[k] = true; else delete s.sigLoss[k]; };
  s.ack = id => {
    for (const a of s.alarms) if ((id === undefined || a.id === id) && !a.acked) { a.acked = true; a.rec.tAck = s.t; }
    prune();
  };
  /* step ที่กำลังทำงาน: ลำดับหลัก และ Mud Wash */
  s.stepOf = (b = s.bits) => ['ST1', 'ST2', 'ST3', 'ST4', 'ST_RUN', 'SD1', 'SD2', 'SD3'].filter(k => b[k]).pop() || '';
  s.mwStep = (b = s.bits) => ['MW1', 'MW2', 'MW3', 'MW4'].filter(k => b[k]).pop() || '';

  s.injectFault = id => {
    s.repair();
    if (!VP.FAULTS.some(f => f.id === id)) return false;
    s.fault = id;
    if (id === 'LT301_FROZEN') { s.frozenAt = s.sens.LT301; s.spBefore = s.loops.LIC301.sp; s.loops.LIC301.sp = 55; }
    return true;
  };
  s.diagnose = id => !!s.fault && s.fault === id;
  s.repair = () => { if (s.fault === 'LT301_FROZEN' && s.loops.LIC301.sp === 55) s.loops.LIC301.sp = s.spBefore; /* คืน Setpoint เดิม เว้นแต่ผู้ฝึกตั้งใหม่เอง */ s.fault = null; };

  /* สิ่งที่ช่างเห็นเมื่อเดินไปดูหน้างาน */
  s.fieldCheck = eq => {
    const r = s.real, f = s.fault;
    const motor = m => {
      if (!s.dout[m]) return 'อุปกรณ์ไม่ได้รับคำสั่งเดิน (ดู Ladder ว่าเงื่อนไขไหนไม่ครบ)' + (f === m + '_OL' ? ' และธง overload relay เด้งออก' : '') + (f === m + '_CONTACTOR' ? ' · หน้าสัมผัส contactor ไหม้' : '');
      return f === m + '_MECH' ? 'มอเตอร์หมุน แต่เพลาปั๊มนิ่ง ได้ยินเสียงกระแทกที่ coupling' : 'เดินปกติ เสียงและอุณหภูมิปกติ';
    };
    switch (eq) {
      case 'P-101A': return motor('P101A');
      case 'P-102A': return motor('P102A');
      case 'P-302A': return motor('P302A');
      case 'EF-301': return motor('EF301');
      case 'ตะแกรงน้ำมันดิบ': return f === 'PIPE_BLOCK' ? 'เกจหน้าและหลังตะแกรงต่างกันมาก มีเศษอัดแน่น' : 'ตะแกรงสะอาด เกจหน้าและหลังใกล้เคียงกัน';
      case 'E-101': return f === 'E101_FOUL' ? 'ความดันตกคร่อมสูงกว่าใบบันทึก น้ำมันร้อนขาออกยังร้อนจัด แปลว่าถ่ายความร้อนได้น้อย' : 'อุณหภูมิเข้าออกตรงกับใบบันทึก';
      case 'FV-201': return 'ตัวชี้ตำแหน่งบนวาล์วอ่านได้ ' + s.pos.FV201.toFixed(0) + ' % (PLC สั่ง ' + s.ao.FV201.toFixed(0) + ' %)';
      case 'TT-201': return f === 'TT201_BREAK' || s.sigLoss.TT201 ? 'หัว Thermocouple ขาด วัดความต้านทานไม่ได้' : 'เครื่องวัดแบบพกพาอ่านได้ ' + r.TT201.toFixed(0) + ' °C';
      case 'TT-301': return 'เทอร์โมมิเตอร์ข้างหออ่านได้ ' + r.TT301.toFixed(0) + ' °C';
      case 'Reflux Drum V-301': return f === 'DRUM_LEAK' ? 'เครื่องวัดก๊าซร้องเตือน มีน้ำมันหยดจากหน้าแปลนใต้ถัง' : 'หน้าแปลนแห้ง เครื่องวัดก๊าซอ่าน 0';
      case 'LT-301': return 'หลอดแก้วข้างหออ่านได้ ' + r.LT301.toFixed(0) + ' %';
      default: return 'ไม่รู้จักอุปกรณ์';
    }
  };

  /* ---------- หน้างาน ---------- */
  function field(dt) {
    const r = s.real, f = s.fault, H = VP.PROC, b = s.bits, e = s.env, pos = s.pos;
    for (const m of VP.MOTORS) {
      s.di[m + '_OL'] = f === m + '_OL';
      const was = s.di[m + '_FB'], on = !!(s.dout[m] && f !== m + '_OL' && f !== m + '_CONTACTOR');
      s.di[m + '_FB'] = on; if (on) s.hours[m] += dt / 3600; if (on && !was) s.starts[m]++;
    }
    const pumping = g => ['A', 'B'].some(x => s.di[g + x + '_FB'] && f !== g + x + '_MECH');
    const dose = k => (k === 'FV303' ? b.EN_FUEL : pumping(k)) ? s.ao[k] / 50 : 0;
    /* วาล์วมีอัตราเคลื่อนที่จำกัด */
    for (const v of VALVES) pos[v] += clamp(((v === 'FV201' && f === 'FV201_STUCK' ? 40 : s.ao[v]) - pos[v]) * Math.min(1, dt / 0.5), -H.stroke * dt, H.stroke * dt);

    /* ป้อนน้ำมันดิบ: จุดทำงาน = Pump Curve ตัดกับแรงต้านรวม · น้ำมันหนักหนืดกว่า */
    r.blk = f === 'PIPE_BLOCK' ? lag(r.blk, 1, 40, dt) : 0; /* ตะแกรงค่อย ๆ ตัน */
    const head = H.P101.A + 0.08 * (r.LT101 - 10), up = pumping('P101') && r.LT101 > 0.2, kv = H.kv * pos.FV101;
    const resist = H.P101.B + H.feed.R * (1 + 0.03 * (34 - e.api)) + 1 / (kv * kv + 1e-9) + H.feed.blocked * r.blk;
    const q = up && pos.FV101 > 0.5 ? Math.sqrt(Math.max(0, head - H.feed.static - r.PT301) / resist) : 0;
    r.FT101 = q; r.PIT101 = !running('P101') ? 0 : !up ? 0.5 : head - H.P101.B * q * q;
    r.LT101 = clamp(r.LT101 + (10 - r.LT101) * 0.02 * dt, 0, 15); /* ท่อรับน้ำมันดิบเติมถังตลอด */

    /* Desalter: เกลือละลายลงน้ำล้าง โคลนสะสมทำให้แยกได้แย่ลง */
    const ww = dose('P102'), washing = b.MW2 || b.MW3;
    if (q > 20) {
      r.LT102 = clamp(r.LT102 + 0.008 * q / 500 * dt, 0, 100);
      r.AT102 = lag(r.AT102, 30 * (1 - 0.9667 * Math.min(1.02, 0.35 + 0.65 * ww ** 0.7) * (1 - 0.0035 * Math.max(0, r.LT102 - 20))), 12, dt);
    }
    if (b.MW3) r.LT102 = lag(r.LT102, 5, 3, dt);

    /* อุ่นน้ำมันด้วยความร้อนจากผลิตภัณฑ์ แล้วเข้าเตา */
    const fuel = s.dout.XV201 ? H.fuelMax * pos.FV201 / 100 : 0, fan = pumping('K201');
    r.FT201 = fuel;
    const need = 6 / 7 * fuel * e.lhv / 2400, air = fan ? s.ao.K201 : 0, excess = need > 0.5 ? air / need - 1 : 99; /* need = % ของอากาศที่พอดีเผาไหม้ */
    r.AT201 = lag(r.AT201, need > 0.5 ? clamp(21 * excess / (1 + excess), 0, 21) : 21, 4, dt);
    const eff = excess < 0 ? Math.max(0, 1 + excess) : 1 - 0.012 * (r.AT201 - 3);
    r.duty = lag(r.duty, fuel * e.lhv * eff, 12, dt); /* ผนังเตาและท่อสะสมความร้อน */
    if (q > 20) {
      r.TT101 = lag(r.TT101, 30 + H.preheat * (f === 'E101_FOUL' ? 0.8 : 1) * (r.TT201 - 30) - 4 * (ww - 1) - (washing ? 8 : 0), 15, dt);
      r.TT201 = lag(r.TT201, Math.min(650, r.TT101 + H.heat * r.duty / Math.max(q, 60)), 12, dt);
    } else { r.TT201 = lag(r.TT201, fuel ? 650 : 30, 150, dt); r.TT101 = lag(r.TT101, 30, 150, dt); }

    /* หอกลั่น: สัดส่วนที่ระเหยขึ้นกับอุณหภูมิเตาและความเบาของน้ำมัน */
    r.colFeed = lag(r.colFeed, q, 4, dt);
    const cf = r.colFeed, steam = dose('FV303'), vap = clamp(0.61 * (r.TT201 - 150) / 210 * (1 + 0.018 * (e.api - 34)), 0, 0.85);
    r.vap = lag(r.vap, vap, 5, dt);
    const nap = r.vap * 0.36066 * clamp(1 + 0.012 * (r.TT301 - 115) + 0.02 * (e.api - 34), 0, 1.7), kero = r.vap * 0.21311, dies = r.vap - nap - kero;
    const reflux = pumping('P301') && r.LT302 > 1 ? H.reflux * pos.FV301 : 0, over = nap * cf + (r.vap > 0.02 ? Math.min(reflux, 400 * r.vap) : 0) + 12 * (steam - 1) * (r.vap > 0.1 ? 1 : 0);
    r.FT301 = reflux; r.wash = lag(r.wash, reflux, 8, dt); /* Reflux ไหลผ่านถาดในหอ */
    r.TT301 = lag(r.TT301, Math.max(30, 115 + 0.45 * (r.TT201 - 360) + 60 * (r.vap * cf / 305 - 1) - 0.45 * (r.wash - 150) + 10 * (r.PT301 - 1.5) + 0.8 * (e.amb - 32)), 14, dt);

    /* คอนเดนเซอร์: ไอมากหรือระบายความร้อนได้น้อย → ความดันสูง · เกิน 3.2 bar วาล์วนิรภัยเปิด */
    const fans = VP.FANS.filter(m => s.di[m + '_FB']).length, cool = [0.35, 0.72, 1][fans] * (1 - 0.012 * (e.amb - 32));
    r.PT301 = lag(r.PT301, 0.2 + Math.min(4, 1.3 * (Math.max(0, over) / 260 / cool) ** 1.5), 10, dt);
    r.flare = r.flare ? r.PT301 > 2.9 : r.PT301 > 3.2; if (r.flare) r.PT301 -= 0.12 * (r.PT301 - 2.6) * dt;

    /* Mass balance ของ Reflux Drum และก้นหอ */
    const draw = pumping('P301') && r.LT302 > 1 ? H.naphtha * pos.LV302 : 0, leak = f === 'DRUM_LEAK' ? 50 * Math.sqrt(Math.max(0, r.LT302) / 50) : 0;
    const cond = nap * cf + reflux * (r.vap > 0.02 ? 1 : 0);
    r.LT302 = clamp(r.LT302 + (cond - reflux - draw - leak) * H.hold * dt, 0, 100);
    const dOut = pumping('P303') ? dies * cf : 0, res = pumping('P302') && r.LT301 > 1 ? H.residue * pos.FV302 : 0;
    r.LT301 = clamp(r.LT301 + (cf * (1 - nap - kero) - dOut - res) * H.hold * dt, 0, 100);
    r.FT401 = draw; r.FT402 = lag(r.FT402, kero * cf, 2, dt); r.FT403 = lag(r.FT403, dOut, 2, dt); r.FT404 = res;

    /* คุณภาพ: ไม่มีผลิตภัณฑ์ไหลให้ค่าคงเดิม */
    if (nap * cf > 10) {
      r.AT401 = lag(r.AT401, 175 + 1.5 * (r.TT301 - 115), 12, dt);
      r.AT402 = lag(r.AT402, 62 + 14 * (Math.min(steam, 2) ** 0.7 - 1) + 0.3 * (r.TT301 - 115) + 0.1 * (r.TT201 - 360), 12, dt);
    }
  }

  function inputs(dt) {
    for (const k in VP.TAGS) {
      const target = s.real[k] + (k === 'TT301' && s.fault === 'TT301_DRIFT' ? 12 : 0);
      s.sens[k] = lag(s.sens[k], target, 1, dt);
      if (k === 'LT301' && s.fault === 'LT301_FROZEN') s.sens[k] = s.frozenAt;
      const [lo, hi] = VP.TAGS[k].range;
      let mA = clamp(4 + 16 * (s.sens[k] - lo) / (hi - lo), 3.8, 20.5);
      if (s.sigLoss[k] || (k === 'TT201' && s.fault === 'TT201_BREAK')) mA = 0;
      s.ai[k] = mA; s.bad[k] = mA < 3.6;
      const [elo, ehi] = s.scale[k];
      s.pv[k] = elo + (mA - 4) / 16 * (ehi - elo);
    }
    s.slowBal = lag(s.slowBal, s.pv.FT101 - VP.PRODUCTS.reduce((a, k) => a + s.pv[k], 0), 30, dt);
    s.slowDrum = lag(s.slowDrum, s.pv.LT302, 40, dt); s.slowBot = lag(s.slowBot, s.pv.LT301, 40, dt);
  }

  /* ---------- PLC scan ---------- */
  function logic(dt) {
    const b = s.bits, il = s.interlock, pv = s.pv, bad = s.bad;
    for (const k of ['START', 'STOP', 'RESET', 'MW']) { s.di[k + '_PB'] = !!pulses[k]; pulses[k] = false; }
    Object.assign(b, {
      START_PB: s.di.START_PB, STOP_PB: s.di.STOP_PB, RESET_PB: s.di.RESET_PB, MW_PB: s.di.MW_PB, ESTOP_OK: s.di.ESTOP_OK,
      /* สัญญาณเสีย = เงื่อนไขไม่ผ่าน (fail-safe) */
      TANK_OK: !bad.LT101 && pv.LT101 > il.tankMin,
      BOT_NOT_HH: !bad.LT301 && pv.LT301 < il.botHH, BOT_OK: !bad.LT301 && pv.LT301 > il.botMin,
      DRUM_OK: !bad.LT302 && pv.LT302 > il.drumMin,
      FEED_OK: !bad.FT101 && pv.FT101 > il.feedMin,
      COT_OK: !bad.TT201 && pv.TT201 < il.cotHH, COT_HOT: !bad.TT201 && pv.TT201 > 330, COT_COOL: !bad.TT201 && pv.TT201 < 200,
      PRES_OK: !bad.PT301 && pv.PT301 < il.presHH, AIR_OK: !!running('K201'),
      EP_OK: !bad.AT401 && pv.AT401 <= il.epMax, FLASH_OK: !bad.AT402 && pv.AT402 >= il.flashMin,
      MUD_HIGH: !bad.LT102 && pv.LT102 > il.mudMax, MW_READY: !!running('P102'), MW_AUTO: s.mwAuto,
      UNACK_ALARM: s.alarms.some(a => !a.acked)
    });
    for (const p of VP.PUMPS) b['CMD_' + p] = s.cmd[p];
    for (const g of VP.GROUPS) { b[g.id + '_DUTY_A'] = s.duty[g.id] === 'A'; b[g.id + '_DUTY_B'] = s.duty[g.id] === 'B'; }
    for (const m of VP.MOTORS) {
      b[m + '_OL'] = s.di[m + '_OL'];
      fbTimer[m] = s.dout[m] && !s.di[m + '_FB'] && !s.di[m + '_OL'] ? (fbTimer[m] || 0) + dt : 0;
      b[m + '_FB_TMO'] = fbTimer[m] >= 3;
    }
    if (b.MW_PB && !b.MW_READY) s.log('Mud Wash ยังไม่เริ่ม: ปั๊มน้ำล้าง P-102 ต้องเดินอยู่');
    for (const rung of VP.RUNGS) {
      const on = VP.evalExpr(rung.expr, b);
      if (rung.ton) { s.acc[rung.out] = on ? Math.min(rung.ton, (s.acc[rung.out] || 0) + dt) : 0; b[rung.out] = s.acc[rung.out] >= rung.ton - 1e-9; }
      else b[rung.out] = on;
    }
    for (const m of VP.MOTORS) s.dout[m] = b[m + '_DO'];
    s.dout.HORN = b.HORN_DO; s.dout.XV201 = b.XV201_DO; s.dout.XV501 = b.SLOP;
    /* จุดเตาใหม่: เริ่มจากไฟอ่อน ไม่ใช่ค่าที่ค้างไว้ */
    if (b.XV201_DO && !lit && s.loops.TIC201.mode === 'AUTO') { s.loops.TIC201.i = 15; s.loops.TIC201.out = 15; } lit = b.XV201_DO;
    if (b.HTR_TRIP && !lastTrip) s.log('Heater Trip: ' + [['FEED_OK', 'น้ำมันไหลน้อย'], ['COT_OK', 'อุณหภูมิออกจากเตา'], ['PRES_OK', 'ความดันหอ'], ['AIR_OK', 'พัดลมอากาศหยุด']].filter(x => !b[x[0]]).map(x => x[1]).join(', ')); lastTrip = b.HTR_TRIP;
    const now = s.stepOf();
    if (now !== lastStep) { lastStep = now; s.stepT = 0; s.log(now ? 'Sequence ' + now.replace('ST_', '') + ': ' + VP.STEPS[now].name : 'Sequence: หยุดครบทุกตัว'); } else s.stepT += dt;
  }
  s.loopEnabled = id => !!VP.LOOP_ON[id](s);

  function pid(id, dt) {
    const l = s.loops[id], pv = s.pv[l.pv] / span(l.pv) * 100, on = s.loopEnabled(id);
    l.d = lag(l.d, l.dir * (pv - l.lastPv / span(l.pv) * 100) / dt, 0.5, dt); l.lastPv = s.pv[l.pv];
    if (l.sp !== lastSp[id] || !on || l.mode !== 'AUTO' || !s.bits.ST_RUN) { s.steadyFor[id] = 0; lastSp[id] = l.sp; }
    else s.steadyFor[id] += dt;
    if (l.mode !== 'AUTO' || !on || s.bad[l.pv]) return;
    const e = err(l), u = l.kp * e + l.i - l.kd * l.d;
    if (!((u > 100 && e > 0) || (u < 0 && e < 0))) l.i = clamp(l.i + l.ki * e * dt, 0, 100);
    l.out = clamp(l.kp * e + l.i - l.kd * l.d, 0, 100);
  }

  function outputs() {
    /* อุปกรณ์ถูก interlock → สั่ง 0 แต่เก็บค่า integral ไว้ */
    for (const id of IDS) s.ao[s.loops[id].ao] = s.loopEnabled(id) ? s.loops[id].out : 0;
    /* Reflux Drum คุมด้วย P อย่างเดียว · sensor เสียให้ค้างกลาง */
    s.ao.LV302 = s.run('P301') ? s.bad.LT302 ? 50 : clamp(50 + 2 * (s.pv.LT302 - VP.LC302_SP), 0, 100) : 0;
    /* อากาศเดินตามเชื้อเพลิงด้วยอัตราส่วนที่ตั้ง · ช่วง Purge เปิดเต็ม */
    s.ao.K201 = !s.run('K201') ? 0 : s.dout.XV201 ? clamp(s.pos.FV201 * s.dose.K201 / 50, 8, 100) : 100;
    s.ao.P102 = s.run('P102') ? s.dose.P102 : 0; s.ao.FV303 = s.bits.EN_FUEL ? s.dose.FV303 : 0;
  }

  function prune() { s.alarms = s.alarms.filter(a => a.active || !a.acked); }
  /* First-out: alarm ที่เริ่มก่อนในเหตุการณ์ชุดเดียวกัน · ชุดใหม่เริ่มเมื่อก่อนหน้านี้ไม่มี alarm ค้าง หรือเว้นเกิน 120 วินาที */
  function record(d, on) {
    if (!episode || s.t - lastOn > 120 || !s.alarms.some(x => x.active)) episode = [];
    lastOn = s.t;
    const rec = { id: d.id, pri: d.pri, msg: d.msg, t: s.t, onset: s.t - on, tAck: null, tEnd: null, first: false };
    episode.push(rec);
    const first = episode.reduce((a, b) => b.onset < a.onset - 0.05 ? b : a);
    for (const x of episode) x.first = x === first;
    s.alarmLog.unshift(rec); s.alarmLog.length = Math.min(s.alarmLog.length, 200);
    return rec;
  }
  function alarms(dt) {
    for (const d of VP.ALARM_DEFS) {
      let a = s.alarms.find(x => x.id === d.id);
      const on = !!d.cond(s, !!(a && a.active));
      timers[d.id] = on ? (timers[d.id] || 0) + dt : 0;
      if (on && timers[d.id] >= d.delay && (!a || !a.active)) {
        const rec = record(d, timers[d.id]);
        if (a) { a.active = true; a.acked = false; a.t = s.t; a.rec = rec; }
        else s.alarms.unshift(a = { id: d.id, pri: d.pri, msg: d.msg, causes: d.causes, t: s.t, active: true, acked: false, rec });
        s.log('เกิด: ' + d.msg);
      } else if (!on && a && a.active) { a.active = false; a.rec.tEnd = s.t; s.log('หายแล้ว: ' + d.msg); }
    }
    prune();
  }

  s.step = dt => {
    s.t += dt;
    field(dt); inputs(dt); logic(dt);
    for (const id of IDS) pid(id, dt);
    outputs(); alarms(dt);
    histAcc += dt;
    if (histAcc >= 1 - 1e-9) {
      histAcc = 0;
      const h = { t: s.t, RUN_SLOP: s.dout.XV501 ? 1 : 0, RUN_MW: s.bits.MW_ACTIVE ? 1 : 0, RUN_XV201: s.dout.XV201 ? 1 : 0 };
      for (const id of IDS) h['SP_' + id] = s.loops[id].sp;
      Object.assign(h, s.pv, s.ao);
      for (const k in s.env) h['ENV_' + k] = s.env[k];
      for (const g of VP.GROUPS) h['RUN_' + g.id] = running(g.id) ? 1 : 0;
      for (const m of VP.FANS) h['RUN_' + m] = s.di[m + '_FB'] ? 1 : 0;
      s.history.push(h);
      if (s.history.length > 3600) s.history.shift();
    }
  };

  /* ---------- ค่าที่บันทึกไว้ (ตรวจทุกค่าก่อนใช้) ---------- */
  s.exportConfig = () => ({ scale: s.scale, desc: s.desc, interlock: s.interlock, gains: Object.fromEntries(IDS.map(k => { const { kp, ki, kd } = s.loops[k]; return [k, { kp, ki, kd }]; })) });
  if (saved && typeof saved === 'object') {
    const get = (o, k) => o && typeof o === 'object' ? o[k] : undefined;
    for (const k in VP.TAGS) {
      const sc = get(saved.scale, k), d = get(saved.desc, k);
      if (Array.isArray(sc)) s.setScale(k, sc[0], sc[1]);
      if (typeof d === 'string') s.desc[k] = d;
    }
    for (const k in VP.LIMITS) s.setInterlock(k, get(saved.interlock, k));
    /* ค่าที่บันทึกไว้ขัดแย้งกันเอง: คืนค่าเริ่มต้นเฉพาะตัวที่ขัดกัน ยังไม่ผ่านจึงคืนทั้งชุด */
    const clash = s.limitIssues().filter(x => x.hard).flatMap(x => x.keys);
    for (const k of clash) s.interlock[k] = VP.DEF_INTERLOCK[k];
    if (clash.length) s.log('ค่าจำกัดที่บันทึกไว้ขัดแย้งกัน จึงใช้ค่าเริ่มต้นแทน: ' + [...new Set(clash)].map(k => VP.LIMITS[k].label).join(', '));
    if (s.limitIssues().some(x => x.hard)) { s.interlock = Object.assign({}, VP.DEF_INTERLOCK); if (s.limitIssues().some(x => x.hard)) for (const k in VP.TAGS) s.scale[k] = VP.TAGS[k].range.slice(); }
    for (const k of IDS) { const g = get(saved.gains, k); if (g) s.setGains(k, g); }
  }
  return s;
};
})();
