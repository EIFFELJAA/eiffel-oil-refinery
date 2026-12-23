# EIFFEL Oil Refinery

โรงกลั่นน้ำมันจำลองสำหรับฝึก PLC, SCADA และ PID จำลองหน่วยกลั่นน้ำมันดิบ (Crude Distillation Unit) 10 ขั้นตอน ตั้งแต่ถังน้ำมันดิบจนถึงถังผลิตภัณฑ์

เปิด `index.html` ในเบราว์เซอร์ได้เลย ไม่ต้องติดตั้งและไม่ต้องใช้อินเทอร์เน็ต

## หน้าจอ

| หน้า | ใช้ทำอะไร |
|---|---|
| Overview | ผัง P&ID คลิกอุปกรณ์เพื่อเปิด Faceplate |
| Control | Setpoint, โหมด, อัตราจ่าย, ปัจจัยภายนอก, ปั๊ม |
| Sequence | Startup, Shutdown และ Mud Wash |
| PID Tuning | ทดสอบ Step และ Disturbance เทียบ P / PI / PID |
| PLC | Digital I/O, Analog I/O และ Ladder |
| Alarms | Alarm ปัจจุบัน ประวัติ และ First-out |
| Historian | กราฟย้อนหลังและส่งออก CSV |
| Engineering | Tag, Scaling และ Interlock |
| Network | จำลองสายขาด ความหน่วง และข้อมูลหาย |
| Training | สุ่มเหตุเสีย 12 แบบให้วิเคราะห์และแก้ |

## ข้อควรรู้

แบบจำลองย่อเวลาและลดรูปสมการเพื่อการเรียน ค่าคงที่ไม่ได้มาจากโรงกลั่นจริง ห้ามใช้ออกแบบหรือเดินเครื่องจริง

เปิด `tests.html` ผ่าน web server เพื่อรันชุดทดสอบแบบจำลอง