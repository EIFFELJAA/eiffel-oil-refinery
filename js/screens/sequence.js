/* Sequence (Startup / Shutdown / Mud Wash) และ Network (จำลองปัญหาการสื่อสาร) */
(function () {
'use strict';
const { $, $$, text, fmt, val, esc } = VP;
const CHAINS = [['Startup', ['ST1', 'ST2', 'ST3', 'ST4', 'ST_RUN'], 'กด START'], ['Shutdown', ['SD1', 'SD2', 'SD3'], 'กด STOP'], ['Mud Wash V-102', ['MW1', 'MW2', 'MW3', 'MW4'], 'สั่งล้าง หรือโคลนสูงเมื่อเปิด Auto']];

VP.screens.sequence = {
  title: 'Sequence', heading: 'ลำดับการทำงานอัตโนมัติ',
  mount(el, sim) {
    el.innerHTML = `<div class="stackv"><section class="panel"><h2>สั่งงาน</h2><div class="body row"><button data-pb2="START" data-tip="start">START</button><button data-pb2="STOP" data-tip="stop">STOP</button><button data-pb2="MW" data-tip="mw">เริ่ม Mud Wash</button>
      <label class="row" data-tip="mwauto"><input type="checkbox" id="mwAuto"><span class="q">Auto Mud Wash เมื่อโคลนสูง</span></label><span id="seqNow" class="dim" role="status"></span></div></section>
      <div class="cols c3">${CHAINS.map(([n, steps, how]) => `<section class="panel"><h2>${n} <small>เริ่มเมื่อ ${how}</small></h2><ol class="fsm">${steps.map(k => { const s = VP.STEPS[k]; return `<li data-stp="${k}"><b>${k.replace('ST_', '')}</b><div>${s.name}${s.wait ? `<div class="dim">ไปต่อเมื่อ ${s.wait} ${s.sec} วินาที</div><div class="gauge"><i class="fill"></i></div>` : ''}</div><span data-tm="${k}"></span></li>`; }).join('')}</ol></section>`).join('')}</div>
      <section class="panel"><h2>เงื่อนไขที่ใช้ตอนนี้</h2><div class="scroll"><table id="seqCond"></table></div></section>
      <p class="dim">เวลาแต่ละ step ย่อให้สั้นกว่าโรงงานจริงเพื่อการฝึก ดู Ladder ของลำดับนี้ได้ที่หน้า <a class="lnk" href="#plc">PLC</a> กลุ่ม Sequence และ Mud Wash</p></div>`;
    $$('[data-pb2]', el).forEach(b => b.onclick = () => { VP.send(() => { VP.wake(); sim.press(b.dataset.pb2); }); this.update(); });
    $('#mwAuto').onchange = e => { const v = e.target.checked; VP.send(() => { sim.mwAuto = v; }); this.update(); };
  },
  update(sim) {
    const now = sim.stepOf(), bw = sim.mwStep();
    for (const li of $$('[data-stp]')) {
      const k = li.dataset.stp, on = k === now || k === bw, sec = VP.STEPS[k].sec, acc = on ? sim.acc[k + '_DN'] || 0 : 0;
      li.classList.toggle('on', on); if (on) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
      const f = $('.fill', li); if (f) f.style.width = acc / sec * 100 + '%';
      text($(`[data-tm="${k}"]`), on && sec ? fmt(acc, 0) + '/' + sec + ' s' : on ? 'กำลังเดิน' : '');
    }
    $('#mwAuto').checked = sim.mwAuto; $('[data-pb2=MW]').disabled = now !== 'ST_RUN' || !!bw;
    text($('#seqNow'), bw ? 'กำลัง Mud Wash: ' + VP.STEPS[bw].name : now ? VP.STEPS[now].name + (now !== 'ST_RUN' ? ' (' + fmt(sim.stepT, 0) + ' s)' : '') : 'โรงงานหยุดอยู่');
    const b = sim.bits, C = [['น้ำมันดิบไหลเกิน ' + sim.interlock.feedMin + ' m³/h', b.FEED_OK, val(sim, 'FT101')], ['เตาไม่ค้าง Trip', !b.HTR_TRIP, b.HTR_TRIP ? 'รอ RESET' : 'ปกติ'], ['พัดลมอากาศเตาเดิน', b.AIR_OK, b.AIR_OK ? 'เดิน' : 'หยุด'], ['อุณหภูมิออกจากเตาไม่เกิน ' + sim.interlock.cotHH + ' °C', b.COT_OK, val(sim, 'TT201')],
      ['ความดันหอไม่เกิน ' + sim.interlock.presHH + ' bar', b.PRES_OK, val(sim, 'PT301')], ['Reflux Drum มีของเหลวพอให้ P-301 เดิน', b.DRUM_OK, val(sim, 'LT302')], ['End Point ของ Naphtha ผ่านเกณฑ์', b.EP_OK, val(sim, 'AT401')], ['Flash Point ของ Diesel ผ่านเกณฑ์', b.FLASH_OK, val(sim, 'AT402')], ['โคลนใน Desalter ยังไม่เกิน ' + sim.interlock.mudMax + ' %', !b.MUD_HIGH, val(sim, 'LT102')]];
    VP.html($('#seqCond'), C.map(([n, ok, v]) => `<tr><td><span class="lamp ${ok ? 'on' : 'warn'}"></span>${n}</td><td>${ok ? 'ผ่าน' : 'ไม่ผ่าน'}</td><td class="n">${v}</td></tr>`).join(''));
  }
};

const STATE = { OK: ['on', 'เชื่อมต่อปกติ'], SLOW: ['warn', 'เชื่อมต่อได้ แต่ข้อมูลล่าช้าหรือหายบางส่วน'], WAIT: ['warn', 'ไม่มีข้อมูลเข้า ยังไม่ครบ Timeout'], LOST: ['bad', 'ขาดการติดต่อ ค่าบนจอเป็นค่าเก่า'] };
VP.screens.network = {
  title: 'Network', heading: 'จำลองการสื่อสาร',
  mount(el, sim) {
    const c = VP.comm, slide = (k, n, max, st, u) => `<label class="field" data-tip="net_${k}"><span class="cap"><span class="q">${n}</span><b data-nv="${k}" data-u="${u}"></b></span><input type="range" min="${k === 'timeout' ? 2 : 0}" max="${max}" step="${st}" value="${c[k]}" data-net="${k}"></label>`;
    el.innerHTML = `<div class="stackv"><section class="panel"><h2>เส้นทางข้อมูล</h2><div class="body netmap"><div>Sensor และอุปกรณ์<small>4–20 mA</small></div><i id="lkIo"></i><div>PLC<small id="plcSt"></small></div><i id="lkNet"></i><div>SCADA<small>หน้าจอนี้</small></div></div></section>
      <div class="cols c3"><section class="panel"><h2>เครือข่าย SCADA–PLC</h2><div class="body"><div class="row"><button id="cut" data-tip="net_cut"></button><button id="netFix">คืนค่าปกติทั้งหมด</button></div>${slide('latency', 'Network Latency', 5000, 100, 'ms')}${slide('loss', 'Packet Loss', 100, 5, '%')}${slide('timeout', 'Communication Timeout', 20, 1, 's')}</div></section>
      <section class="panel"><h2>Signal Loss</h2><div class="body"><p class="dim">เลือก Sensor ที่จะให้สายขาด (0 mA) PLC จะถือว่าเงื่อนไขไม่ผ่านเพื่อความปลอดภัย</p><div class="sig">${Object.entries(VP.TAGS).map(([k, t]) => `<label title="${esc(t.desc)}"><input type="checkbox" data-sig="${k}">${t.name}</label>`).join('')}</div></div></section>
      <section class="panel"><h2>สถานะ</h2><table id="netStat"></table></section></div>
      <section class="panel"><h2>บันทึกการสื่อสาร</h2><div class="scroll" style="max-height:220px"><table id="netLog"></table></div></section></div>`;
    const go = o => { VP.setComm(o); this.update(); };
    $('#cut').onclick = () => go({ down: !c.down });
    $('#netFix').onclick = () => { VP.resetComm(); for (const k in VP.TAGS) sim.setSigLoss(k, false); $$('[data-net]', el).forEach(i => { i.value = c[i.dataset.net]; }); this.update(); };
    $$('[data-net]', el).forEach(i => i.oninput = () => go({ [i.dataset.net]: Number(i.value) }));
    $$('[data-sig]', el).forEach(i => i.onchange = () => { sim.setSigLoss(i.dataset.sig, i.checked); this.update(); });
  },
  update() {
    const c = VP.comm, real = VP.sim, [lamp, msg] = STATE[c.state], cut = Object.keys(real.sigLoss);
    text($('#cut'), c.down ? 'ต่อสาย PLC กลับ' : 'PLC Disconnect'); $('#cut').classList.toggle('sure', c.down);
    for (const b of $$('[data-nv]')) text(b, c[b.dataset.nv] + ' ' + b.dataset.u);
    for (const i of $$('[data-sig]')) i.checked = !!real.sigLoss[i.dataset.sig];
    $('#lkIo').className = cut.length ? 'warn' : ''; $('#lkNet').className = c.down || c.state === 'LOST' ? 'bad' : c.state === 'OK' ? '' : 'warn';
    text($('#lkIo'), cut.length ? 'สายขาด ' + cut.length + ' เส้น' : 'ปกติ'); text($('#lkNet'), c.down ? 'ขาด' : c.latency ? c.latency + ' ms' : 'ปกติ');
    text($('#plcSt'), real.bits.SYS_RUN ? 'ยังคุมโรงงานอยู่' : 'โรงงานหยุด');
    VP.html($('#netStat'), `<tr><td>สถานะ</td><td><span class="lamp ${lamp}"></span>${msg}</td></tr><tr><td>อายุข้อมูลบนจอ</td><td>${fmt(c.age, 1)} s</td></tr><tr><td>ข้อมูลที่ส่ง</td><td>${c.sent} ชุด</td></tr><tr><td>ข้อมูลที่หาย</td><td>${c.lost} ชุด</td></tr><tr><td>คำสั่งที่ส่งไม่ถึง</td><td>${c.rejected} ครั้ง</td></tr>`);
    VP.html($('#netLog'), c.log.map(l => `<tr><td class="dim" width="80">${l.at}</td><td>${esc(l.msg)}</td></tr>`).join('') || '<tr><td class="empty">ยังไม่มีเหตุการณ์</td></tr>');
  }
};
})();
