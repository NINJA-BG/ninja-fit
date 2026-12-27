# NINJA FIT

แอปติดตามการเปลี่ยนแปลงรูปร่าง: ร่างกาย อาหาร แผนอาหาร 7 วัน ตารางฝึกพร้อมหุ่น 3 มิติ เลือกเครื่องเล่นได้ และโค้ช AI

- หน้าเว็บ: ไฟล์ static ในโฟลเดอร์นี้ (ไม่ต้อง build)
- เก็บข้อมูล: Firebase Authentication (Google) + Cloud Firestore ที่ `users/{uid}/{collection}/{doc}`
- รูปถ่ายร่างกาย: เก็บใน IndexedDB ของเครื่องนั้นเท่านั้น ไม่อัปโหลด
- โค้ช AI: Vercel Function `api/coach.js` เรียก Anthropic API ด้วย key ที่เก็บใน Vercel

## ตั้งค่าครั้งแรก

### 1. Firebase
1. สร้างโปรเจกต์ที่ https://console.firebase.google.com
2. **Authentication › Sign-in method** › เปิด **Google**
3. **Firestore Database** › Create database (production mode)
4. **Firestore › Rules** › วางเนื้อหาจาก `firestore.rules` แล้ว Publish
5. **Project settings › Your apps** › เพิ่ม Web app › คัดลอก `firebaseConfig` ไปใส่ใน `firebase-config.js` แทน `null`
6. หลัง deploy: **Authentication › Settings › Authorized domains** › เพิ่มโดเมน Vercel ของคุณ (เช่น `ninja-fit.vercel.app`)

### 2. Vercel
1. https://vercel.com/new › Import Git Repository › เลือก `NINJA-BG/ninja-fit`
2. Framework Preset: **Other** · ไม่ต้องตั้ง Build Command · Output Directory เว้นว่าง
3. **Settings › Environment Variables**
   - `ANTHROPIC_API_KEY` = API key จาก https://console.anthropic.com
   - `FIREBASE_PROJECT_ID` = projectId ของ Firebase
   - (ไม่บังคับ) `ANTHROPIC_MODEL` = ค่าเริ่มต้น `claude-sonnet-5-5`
4. Deploy ทุกครั้งที่ push เข้า branch `main` Vercel จะ deploy ให้อัตโนมัติ

## ความปลอดภัย
- `firebaseConfig` เป็นค่าสาธารณะของเว็บแอป ไม่ใช่รหัสลับ ข้อมูลถูกป้องกันด้วย `firestore.rules` (อ่าน/เขียนได้เฉพาะเจ้าของ)
- ห้ามใส่ `ANTHROPIC_API_KEY` ในโค้ดหรือ commit ลง repo ให้ใส่ใน Vercel เท่านั้น
- `api/coach.js` รับเฉพาะผู้ที่เข้าสู่ระบบในโปรเจกต์ Firebase นี้ (ตรวจ Firebase ID token)

## สัญญาอนุญาต
หุ่นและท่า 3 มิติจาก talktofit-3d-exercises (MIT) และเครื่องเล่นยิมจาก gym3d (MIT) ดู `licenses.txt`
