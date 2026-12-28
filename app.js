/* NINJA FIT — personal fitness transformation tracker. Plain script; data lives in the artifact database (private per user). */
{
/* ---------- helpers ---------- */
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pad=n=>String(n).padStart(2,"0");
const ymd=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const parseYmd=s=>{const [y,m,d]=String(s).split("-").map(Number);return new Date(y,(m||1)-1,d||1)};
const today=()=>ymd(new Date());
const DAY=864e5;
const r1=v=>Math.round(v*10)/10;
const fmt=(v,d=0)=>v==null||!isFinite(v)?"–":Number(v).toLocaleString((window.NF_LOC||"th-TH"),{minimumFractionDigits:d,maximumFractionDigits:d});
const kcalOf=(p,c,f)=>4*(+p||0)+4*(+c||0)+9*(+f||0);
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const thDate=s=>parseYmd(s).toLocaleDateString((window.NF_LOC||"th-TH"),{day:"numeric",month:"short",year:"2-digit"});
const thDay=window.NF_LANG==="en"?["Sun","Mon","Tue","Wed","Thu","Fri","Sat"]:["อา","จ","อ","พ","พฤ","ศ","ส"];
const weekStart=d=>{const x=new Date(d);x.setHours(0,0,0,0);x.setDate(x.getDate()-((x.getDay()+6)%7));return x};
const lget=(k,d)=>{try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}};
const lset=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};
function toast(msg){const t=document.createElement("div");t.className="toast";t.textContent=msg;document.body.appendChild(t);setTimeout(()=>t.remove(),2600)}
const dlg=$("#dlg");
function openDlg(title,html,mount){View3D.stop();$("#dlgT").textContent=title;$("#dlgB").onclick=null;$("#dlgB").innerHTML=html;try{dlg.showModal()}catch(e){dlg.setAttribute("open","")}mount&&mount($("#dlgB"));}
function closeDlg(){try{dlg.close()}catch(e){dlg.removeAttribute("open")}$("#dlgB").innerHTML="";View3D.stop()}
$("#dlgX").onclick=closeDlg;dlg.addEventListener("close",()=>{$("#dlgB").innerHTML="";View3D.stop()});
function confirmIn(title,text,okLabel,onOk){openDlg(title,`<p>${esc(text)}</p><div class="row"><button class="btn dan" id="cfOk" type="button">${esc(okLabel)}</button><button class="btn" id="cfNo" type="button">ยกเลิก</button></div>`,b=>{$("#cfOk",b).onclick=async()=>{closeDlg();await onOk()};$("#cfNo",b).onclick=closeDlg})}

/* ---------- store ---------- */
const COLS=["profile","goals","body","foods","plans","logs","favs","workouts","coach","settings","push","band"];
const S=Object.fromEntries(COLS.map(c=>[c,{}]));
const Store={mode:"loading",base:null,loaded:new Set(),me:null,queue:{},err:null,
  async init(){
    let db=null,user=null;
    if(window.claude&&claude.use){
      const r=await Promise.race([Promise.all([claude.use("db"),claude.use("user")]),new Promise(r=>setTimeout(()=>r(null),15000))]);
      if(r){[db,user]=r}
    }
    let id=null;if(db&&user){try{id=await user.id()}catch(e){}}
    if(!db&&window.NF_FIREBASE&&window.NF_FIREBASE.apiKey){return this.fbInit()}
    if(db&&id){
      this.mode="db";this.base=db.doc(`data/users/${id}/app`);
      try{const me=await user.me();this.me=me&&me.name||""}catch(e){}
      this.subscribe();
    }else{
      this.mode="local";COLS.forEach(c=>{S[c]=lget("nf."+c,{});this.loaded.add(c)});
    }
    render();
  },
  /* Firebase (Vercel deployment): Google sign-in, Firestore users/{uid}/{collection}/{doc} */
  async fbInit(){
    const v="10.12.2",load=u=>new Promise((res,rej)=>{const sc=document.createElement("script");sc.src=u;sc.onload=res;sc.onerror=()=>rej(new Error(u));document.head.appendChild(sc)});
    try{for(const m of ["app","auth","firestore"])await load(`https://www.gstatic.com/firebasejs/${v}/firebase-${m}-compat.js`)}catch(e){this.mode="local";this.err="โหลด Firebase ไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วรีเฟรช";COLS.forEach(c=>{S[c]=lget("nf."+c,{});this.loaded.add(c)});render();return}
    firebase.initializeApp(window.NF_FIREBASE);this.auth=firebase.auth();this.fs=firebase.firestore();
    try{await this.auth.getRedirectResult()}catch(e){this.err="เข้าสู่ระบบไม่สำเร็จ ("+(e.code||"error")+")"}
    this.auth.onAuthStateChanged(u=>{
      (this.unsubs||[]).forEach(f=>f());this.unsubs=[];this.loaded=new Set();COLS.forEach(c=>S[c]={});
      if(!u){this.mode="signin";this.user=null;render();return}
      this.mode="firebase";this.user=u;this.me=u.displayName||u.email||"";this.base=this.fs.collection("ninjafit_users").doc(u.uid);this.subscribe();render()});
  },
  async signIn(){const p=new firebase.auth.GoogleAuthProvider();try{await this.auth.signInWithPopup(p)}catch(e){if(e&&/popup|cancelled|operation-not-supported/.test(e.code||""))await this.auth.signInWithRedirect(p);else{this.err="เข้าสู่ระบบไม่สำเร็จ ("+(e&&e.code||"error")+")";render()}}},
  async signOut(){await this.auth.signOut()},
  pack(d){return this.mode==="firebase"?{json:JSON.stringify(d),at:Date.now()}:d},
  unpack(d){return this.mode==="firebase"?(()=>{try{return JSON.parse(d.json)}catch(e){return {}}})():d},
  subscribe(){
      this.unsubs=[];
      const timer=setTimeout(()=>{if(this.loaded.size<COLS.length){this.err="ยังเชื่อมฐานข้อมูลไม่ได้ ข้อมูลที่เห็นอาจไม่ใช่ล่าสุด";render()}},10000);
      COLS.forEach(c=>this.unsubs.push(this.base.collection(c).onSnapshot(snap=>{
        const m={};snap.docs.forEach(d=>m[d.id]=this.unpack(d.data()));S[c]=m;
        if(!snap.metadata.fromCache){this.loaded.add(c);if(this.loaded.size===COLS.length){clearTimeout(timer);this.err=null}}
        schedule();
      },e=>{this.err="โหลดข้อมูลไม่สำเร็จ ("+(e&&e.code||"error")+")";this.loaded.add(c);schedule()})));
  },
  ready(){return this.loaded.size===COLS.length},
  async put(c,id,data){
    S[c]={...S[c],[id]:data};
    if(this.mode==="local"){lset("nf."+c,S[c]);schedule();return}
    const k=c+"/"+id,prev=this.queue[k]||Promise.resolve();
    const p=prev.then(()=>this.base.collection(c).doc(id).set(this.pack(data))).catch(e=>{
      toast(e&&e.code==="quota_exceeded"?"พื้นที่เก็บข้อมูลเต็ม ลบข้อมูลเก่าบางส่วนก่อน":"บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง");throw e});
    this.queue[k]=p.catch(()=>{});schedule();return p;
  },
  async del(c,id){
    const m={...S[c]};delete m[id];S[c]=m;
    if(this.mode==="local"){lset("nf."+c,S[c]);schedule();return}
    const k=c+"/"+id,prev=this.queue[k]||Promise.resolve();
    const p=prev.then(()=>this.base.collection(c).doc(id).delete()).catch(e=>{toast("ลบไม่สำเร็จ");throw e});
    this.queue[k]=p.catch(()=>{});schedule();return p;
  }
};

/* ---------- photos: this device only (IndexedDB) ---------- */
const Photos={db:null,
  open(){if(this.db)return this.db;this.db=new Promise((res,rej)=>{try{const r=indexedDB.open("ninjafit-photos",1);r.onupgradeneeded=()=>r.result.createObjectStore("p");r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)}catch(e){rej(e)}});return this.db},
  async put(key,blob){const d=await this.open();return new Promise((res,rej)=>{const t=d.transaction("p","readwrite");t.objectStore("p").put(blob,key);t.oncomplete=res;t.onerror=()=>rej(t.error)})},
  async get(key){try{const d=await this.open();return await new Promise(res=>{const q=d.transaction("p").objectStore("p").get(key);q.onsuccess=()=>res(q.result||null);q.onerror=()=>res(null)})}catch(e){return null}},
  async del(key){try{const d=await this.open();d.transaction("p","readwrite").objectStore("p").delete(key)}catch(e){}},
  urls:{},async url(key){if(this.urls[key])return this.urls[key];const b=await this.get(key);if(!b)return null;return this.urls[key]=URL.createObjectURL(b)}
};
async function shrink(file){
  const img=await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=URL.createObjectURL(file)});
  const s=Math.min(1,1280/Math.max(img.width,img.height)),c=document.createElement("canvas");c.width=Math.round(img.width*s);c.height=Math.round(img.height*s);
  c.getContext("2d").drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(img.src);
  return await new Promise(r=>c.toBlob(r,"image/jpeg",.85));
}

/* ---------- profile, goals, derived numbers ---------- */
const P0={name:"NINJA",age:30,sex:"m",height:171,startWeight:78,startDate:today(),days:5,maxMin:120,targetW:[68,71],targetBF:[11,14],
  focus:"สร้างกล้ามเนื้อแบบลีน · อกชัดขึ้น · หลังชัดขึ้น · ซิกแพ็ก · รักษาขนาดไหล่และขา"};
const G0={activity:1.5,train:{kcal:2300,p:160,c:269,f:65},rest:{kcal:2100,p:160,c:208,f:70}};
const prof=()=>({...P0,...(S.profile.me||{})});
const goals=()=>({...G0,...(S.goals.main||{})});
const profileSaved=()=>!!S.profile.me;
const bodyList=()=>Object.entries(S.body).map(([id,v])=>({id,...v})).sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0);
const latest=k=>{const l=bodyList().filter(m=>m[k]!=null&&m[k]!=="");return l.length?l[l.length-1]:null};
const firstWith=k=>bodyList().find(m=>m[k]!=null&&m[k]!=="")||null;
const curWeight=()=>{const m=latest("weight");return m?+m.weight:prof().startWeight};
const bmr=(p,w)=>10*w+6.25*p.height-5*p.age+(p.sex==="f"?-161:5);
const dayType=dateStr=>{const t=NF.PROGRAM[parseYmd(dateStr).getDay()].type;return t==="train"?"train":"rest"};
const target=dateStr=>goals()[dayType(dateStr)];
const logOf=d=>S.logs[d]||{entries:[]};
const sumEntries=es=>es.reduce((a,e)=>({kcal:a.kcal+kcalOf(e.p*e.qty,e.c*e.qty,e.f*e.qty),p:a.p+e.p*e.qty,c:a.c+e.c*e.qty,f:a.f+e.f*e.qty}),{kcal:0,p:0,c:0,f:0});
const eaten=d=>sumEntries(logOf(d).entries||[]);
const foodsAll=()=>{const m={};NF.FOODS.forEach(f=>m[f.id]={...f,builtin:true});Object.entries(S.foods).forEach(([id,f])=>m[id]={...m[id],...f,id,edited:!!m[id]});return Object.values(m).filter(f=>!f.deleted)};
const workoutList=()=>Object.entries(S.workouts).map(([id,w])=>({id,...w})).sort((a,b)=>a.date<b.date?1:a.date>b.date?-1:(b.start||0)-(a.start||0));
const e1rm=(w,r)=>w>0&&r>0?w*(1+r/30):0;
const SLOTS=[["breakfast","มื้อเช้า"],["lunch","มื้อกลางวัน"],["dinner","มื้อเย็น"],["snacks","ของว่าง"]];

/* ---------- charts (one measure per chart) ---------- */
const charts=new Map();
const ro=new ResizeObserver(es=>es.forEach(e=>{const f=charts.get(e.target);f&&f()}));
function lineChart(el,pts,o={}){
  const xl=o.xf||(x=>new Date(x).toLocaleDateString((window.NF_LOC||"th-TH"),{day:"numeric",month:"short"}));
  const draw=()=>{
    const W=Math.max(240,el.clientWidth),H=o.h||150,ml=40,mr=10,mt=10,mb=22;
    if(pts.length<1){el.innerHTML=`<div class="empty sm">${esc(o.empty||"ยังไม่มีข้อมูล")}</div>`;return}
    const xs=pts.map(p=>p.x),ys=pts.map(p=>p.y).concat(o.band||[]);
    let x0=Math.min(...xs),x1=Math.max(...xs);if(x1===x0){x0-=3*DAY;x1+=3*DAY}
    let y0=Math.min(...ys),y1=Math.max(...ys);const pd=(y1-y0)*.15||1;y0-=pd;y1+=pd;
    const sx=x=>ml+(W-ml-mr)*(x-x0)/(x1-x0),sy=y=>H-mb-(H-mt-mb)*(y-y0)/(y1-y0);
    let g="";const st=(y1-y0)/3;for(let i=0;i<=3;i++){const v=y0+st*i,y=sy(v);g+=`<line class="gl" x1="${ml}" x2="${W-mr}" y1="${y}" y2="${y}"/><text class="tx" x="${ml-6}" y="${y+4}" text-anchor="end">${esc((o.fmt||(v=>fmt(v,1)))(v))}</text>`}
    const nt=Math.min(4,pts.length);for(let i=0;i<nt;i++){const x=x0+(x1-x0)*(nt===1?.5:i/(nt-1));g+=`<text class="tx" x="${sx(x)}" y="${H-5}" text-anchor="${i===0&&nt>1?"start":i===nt-1&&nt>1?"end":"middle"}">${xl(x)}</text>`}
    if(o.band){const a=sy(o.band[1]),b=sy(o.band[0]);g+=`<rect x="${ml}" y="${a}" width="${W-ml-mr}" height="${b-a}" fill="rgba(108,203,69,.1)"/><text class="tx" x="${W-mr-4}" y="${a+12}" text-anchor="end" style="fill:#3B8F1C">เป้าหมาย</text>`}
    const c=o.color||"#4FAE2E",d=pts.map((p,i)=>(i&&!(o.gap&&p.x-pts[i-1].x>o.gap)?"L":"M")+sx(p.x).toFixed(1)+","+sy(p.y).toFixed(1)).join("");
    const area=`M${sx(pts[0].x)},${H-mb}`+d.replace(/^M/,"L")+`L${sx(pts[pts.length-1].x)},${H-mb}Z`;
    const last=pts[pts.length-1];
    el.innerHTML=`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${g}${o.gap?"":`<path d="${area}" fill="${c}" opacity=".12"/>`}<path d="${d}" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round"/>${pts.map(p=>`<circle cx="${sx(p.x)}" cy="${sy(p.y)}" r="${pts.length>40?0:3}" fill="${c}"/>`).join("")}<circle cx="${sx(last.x)}" cy="${sy(last.y)}" r="4.5" fill="${c}" stroke="#171A22" stroke-width="2"/><line class="xh" x1="0" x2="0" y1="${mt}" y2="${H-mb}" stroke="#ECEFF5" stroke-opacity=".4" visibility="hidden"/></svg><div class="tip" hidden></div>`;
    const svg=$("svg",el),tip=$(".tip",el),xh=$(".xh",el);
    const mv=e=>{const r=svg.getBoundingClientRect(),x=e.clientX-r.left;let best=0,bd=1e9;pts.forEach((p,i)=>{const dd=Math.abs(sx(p.x)-x);if(dd<bd){bd=dd;best=i}});const p=pts[best];
      xh.setAttribute("x1",sx(p.x));xh.setAttribute("x2",sx(p.x));xh.setAttribute("visibility","visible");tip.hidden=false;tip.style.left=Math.min(W-60,Math.max(60,sx(p.x)))+"px";tip.style.top=sy(p.y)+"px";
      tip.textContent=`${xl(p.x)} · ${(o.fmt||(v=>fmt(v,1)))(p.y)}${o.unit?" "+o.unit:""}`};
    svg.onpointermove=mv;svg.onpointerdown=mv;svg.onpointerleave=()=>{tip.hidden=true;xh.setAttribute("visibility","hidden")};
  };
  charts.set(el,draw);ro.observe(el);draw();
}
function barChart(el,bars,o={}){
  const draw=()=>{
    const W=Math.max(240,el.clientWidth),H=o.h||150,ml=40,mr=10,mt=10,mb=22;
    if(!bars.some(b=>b.v>0)&&!o.showEmpty){el.innerHTML=`<div class="empty sm">${esc(o.empty||"ยังไม่มีข้อมูล")}</div>`;return}
    const mx=Math.max(o.min||0,o.target||0,...bars.map(b=>b.v))*1.1||1,bw=(W-ml-mr)/bars.length,sy=v=>H-mb-(H-mt-mb)*v/mx;
    let g="";for(let i=0;i<=3;i++){const v=mx*i/3,y=sy(v);g+=`<line class="gl" x1="${ml}" x2="${W-mr}" y1="${y}" y2="${y}"/><text class="tx" x="${ml-6}" y="${y+4}" text-anchor="end">${esc((o.fmt||(v=>fmt(v)))(v))}</text>`}
    bars.forEach((b,i)=>{const x=ml+i*bw+bw*.18,w=bw*.64,y=sy(b.v);const col=o.colorOf?o.colorOf(b):"#6CCB45";
      g+=`<rect x="${x}" y="${y}" width="${w}" height="${Math.max(0,H-mb-y)}" rx="${Math.min(6,w/2)}" fill="${col}"><title>${esc(b.label)}: ${esc((o.fmt||(v=>fmt(v)))(b.v))}${o.unit?" "+o.unit:""}</title></rect>`;
      const every=Math.max(1,Math.ceil(bars.length/Math.max(1,(W-ml-mr)/34)));if(i%every===0)g+=`<text class="tx" x="${x+w/2}" y="${H-5}" text-anchor="middle">${esc(b.label)}</text>`});
    if(o.target){const y=sy(o.target);g+=`<line x1="${ml}" x2="${W-mr}" y1="${y}" y2="${y}" stroke="#F5A524" stroke-dasharray="4 4"/><text class="tx" x="${W-mr}" y="${y-4}" text-anchor="end" style="fill:#F5A524">เป้า ${esc((o.fmt||(v=>fmt(v)))(o.target))}</text>`}
    el.innerHTML=`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${g}</svg>`;
  };
  charts.set(el,draw);ro.observe(el);draw();
}
const series=k=>bodyList().filter(m=>m[k]!=null&&m[k]!=="").map(m=>({x:parseYmd(m.date).getTime(),y:+m[k]}));

/* ---------- 3D exercise viewer (talktofit-3d-exercises, MIT) ---------- */
const View3D={player:null,canvas:null,state:null,
  html(id){const c=NF.CAT[id];return `<div class="stage3"><canvas aria-label="หุ่น 3 มิติ ลากเพื่อหมุน"></canvas><div class="ld">กำลังโหลดหุ่น 3 มิติ…</div></div>
   <div class="row"><div class="row" role="group"><button class="btn sm" data-sx="male" type="button">ชาย</button><button class="btn sm" data-sx="female" type="button">หญิง</button></div><button class="btn sm" data-sp type="button">ช้า 0.5×</button><span class="xs mut">ลากเพื่อหมุน · ถ่างนิ้วเพื่อซูม</span></div>
   <div class="row" role="group" aria-label="ท่าถูก/ท่าผิด"><button class="btn sm pri" data-m="" type="button">✓ ท่าที่ถูก</button>${c.x.map(x=>`<button class="btn sm" data-m="${esc(x[0])}" data-r="${esc(x[1])}" type="button">✕ ${esc(NF.ERR[x[2]]||x[2])}</button>`).join("")}</div>
   <p class="xs mut">หุ่นจาก talktofit-3d-exercises (MIT) · เครื่องเล่นยิมจาก gym3d (MIT) · <a href="licenses.txt" target="_blank" rel="noopener">สัญญาอนุญาต</a> · สีกล้ามเนื้อเป็นภาพประกอบคร่าว ๆ</p>`},
  async mount(box,id){
    const c=NF.CAT[id],canvas=$("canvas",box),ld=$(".ld",box);
    if(!window.TF3D){ld.textContent="แสดงหุ่น 3 มิติไม่ได้ในเครื่องนี้";return}
    const sex=lget("nf.3dsex",prof().sex==="f"?"female":"male");this.state={id,sex,speed:1};
    const mark=()=>{$$("[data-sx]",box).forEach(b=>b.classList.toggle("pri",b.dataset.sx===this.state.sex))};mark();
    try{this.player=new TF3D.ExercisePlayer(canvas,{data:"data",background:null,accent:0x5DBB3A})}catch(e){ld.textContent="เบราว์เซอร์นี้ไม่รองรับ WebGL จึงแสดงหุ่น 3 มิติไม่ได้";return}
    const mo=(NF.MALE_ONLY||[]).includes(id);if(mo){$$("[data-sx=female]",box).forEach(b=>{b.disabled=true;b.title="ท่านี้มีเฉพาะหุ่นชาย"});$$("[data-sx]",box).forEach(b=>b.classList.toggle("pri",b.dataset.sx==="male"))}
    const load=async()=>{ld.hidden=false;ld.textContent="กำลังโหลดหุ่น 3 มิติ…";try{await this.player.load(id,mo?"male":this.state.sex,c.m.map(m=>m[1]));ld.hidden=true;this.player.speed=this.state.speed}catch(e){ld.textContent="โหลดหุ่นไม่สำเร็จ ลองเปิดใหม่"}};
    await load();
    box.onclick=e=>{const b=e.target.closest("button");if(!b||!this.player)return;
      if(b.dataset.sx){this.state.sex=b.dataset.sx;lset("nf.3dsex",b.dataset.sx);mark();load()}
      if("sp" in b.dataset){this.state.speed=this.state.speed===1?.5:1;this.player.speed=this.state.speed;b.textContent=this.state.speed===1?"ช้า 0.5×":"ปกติ 1×"}
      if("m" in b.dataset){$$("[data-m]",box).forEach(x=>{x.classList.toggle("pri",x===b&&!b.dataset.m);x.classList.toggle("dan",x===b&&!!b.dataset.m)});this.player.compare(b.dataset.m?{id:b.dataset.m,region:b.dataset.r}:null,true)}};
  },
  open(id){const e=NF.EX[id];openDlg(e.th,this.html(id)+exDetail(id,true),b=>this.mount(b,id))},
  stop(){if(this.player){try{this.player.dispose()}catch(e){}this.player=null}}
};
function exDetail(id,inDlg){const e=NF.EX[id],c=NF.CAT[id];return `<div class="stack">
  ${inDlg?"":`<h3>${esc(e.th)}</h3>`}<p class="sm mut">${esc(c.name)} · ${esc(NF.CATS[e.cat])}</p>
  <div class="row">${c.m.map(m=>`<span class="chip ${m[1]>=.8?"acc":""}">${esc(NF.MUS[m[0]]||m[0])}</span>`).join("")}</div>
  <ol style="margin:0;padding-left:1.2em" class="sm">${e.steps.map(s=>`<li>${esc(s)}</li>`).join("")}</ol>
  <div class="sm"><b>ผิดบ่อย:</b> ${c.x.map(x=>esc(NF.ERR[x[2]]||x[2])).join(" · ")}</div></div>`}

/* ---------- routing ---------- */
const IC={back:"M19 12H5M11 6l-6 6 6 6",find:"M11 4a7 7 0 110 14 7 7 0 010-14zM16 16l5 5",spark:"M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z",band:"M8 7h8a2 2 0 012 2v6a2 2 0 01-2 2H8a2 2 0 01-2-2V9a2 2 0 012-2zM9 7l.5-4h5L15 7M9 17l.5 4h5l.5-4M10 12h1l1-2 1 3 .5-1h.5",sync:"M20 11a8 8 0 00-14-4L4 9M4 4v5h5M4 13a8 8 0 0014 4l2-2M20 20v-5h-5",save:"M12 4v11M7 11l5 5 5-5M4 20h16",globe:"M12 3a9 9 0 110 18 9 9 0 010-18zM3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18",info:"M12 3a9 9 0 110 18 9 9 0 010-18zM12 11v5M12 8v.01",caret:"M9 6l6 6-6 6",prog:"M4 19h16M7 15l3-4 3 2 5-7",home:"M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z",dumb:"M2 12h2M20 12h2M6 7v10M18 7v10M4 9v6M20 9v6M6 12h12",plus:"M12 5v14M5 12h14",apple:"M12 7c-1-2-3-3-5-2-3 1-4 5-2 9 1 3 3 5 5 5 1 0 1-.5 2-.5s1 .5 2 .5c2 0 4-2 5-5 2-4 1-8-2-9-2-1-4 0-5 2zM12 7c0-2 1-4 3-4",user:"M12 4a4 4 0 110 8 4 4 0 010-8zM4 21c0-4 4-6 8-6s8 2 8 6",run:"M13 4a2 2 0 110 4 2 2 0 010-4zM7 21l3-6 3 2v4M10 15l1-5 4 2 3 1M8 11l3-1",chart:"M4 20V10M10 20V4M16 20v-7M22 20H2",fire:"M12 2c1 4 6 6 6 12a6 6 0 01-12 0c0-3 2-5 3-6 0 2 1 3 2 3 0-4-1-6 1-9z",bell:"M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4",clock:"M12 3a9 9 0 110 18 9 9 0 010-18zM12 7v5l3 2",check:"M5 12l5 5 9-10",playT:"M8 5l11 7-11 7z",bed:"M3 18V7M3 13h18v5M21 13a3 3 0 00-3-3h-7v3M7 10.5a1.5 1.5 0 110 .01",scale:"M5 4h14a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V5a1 1 0 011-1zM8 9a4 4 0 018 0z"};
const svgI=(k,w=2)=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${IC[k]}"/></svg>`;
const NAV=[["dashboard","หน้าหลัก","home"],["workout","ฝึก","dumb"],["analytics","ความคืบหน้า","prog"],["nutrition","อาหาร","apple"],["more","โปรไฟล์","user"]];
const SUBS={nutrition:[["nutrition","โภชนาการวันนี้"],["meals","แผนอาหาร 7 วัน"],["foods","ฐานข้อมูลอาหาร"]],workout:[["workout","ตารางฝึก"],["library","คลังท่า"],["history","ประวัติการฝึก"]],more:[["profile"],["body"],["coach"],["band"],["settings"],["reminders"],["data"]]};
const SIDE=[["dashboard","Dashboard"],["body","Body Tracker"],["nutrition","Nutrition"],["meals","Meal Planner"],["foods","Food Database"],["workout","Workout"],["library","Exercise Library"],["history","Workout History"],["analytics","Analytics"],["band","Band"],["coach","AI Coach"],["profile","Profile"]];
const parentOf=r=>Object.keys(SUBS).find(k=>SUBS[k].some(s=>s[0]===r))||r;
const ROUTES=new Set([...SIDE.map(s=>s[0]),"settings","reminders","data"]);
let route="dashboard";
function drawNav(){
  const lb=$("#langBtn");if(lb){lb.textContent=window.NF_LANG==="en"?"ไทย":"EN";lb.setAttribute("aria-label",window.NF_LANG==="en"?"เปลี่ยนเป็นภาษาไทย":"Switch to English");lb.onclick=()=>window.setLang&&setLang(window.NF_LANG==="en"?"th":"en")}
  $("#bnav").innerHTML=NAV.map(([k,l,i])=>k==="+"?`<button class="plus" id="qAdd" type="button" aria-label="บันทึกด่วน">${svgI("plus",2.6)}</button>`:`<a href="#${k==="more"?"profile":k}" ${parentOf(route)===k?'aria-current="page"':""}>${svgI(i)}${l}</a>`).join("");
  $("#side").innerHTML=`<div class="brand"><i>NF</i>NINJA FIT</div>`+SIDE.map(([k,l])=>`<a href="#${k}" ${route===k||(k==="profile"&&["settings","reminders","data"].includes(route))?'aria-current="page"':""}>${l}</a>`).join("");
}
function subnav(){const p=parentOf(route),s=SUBS[p];if(p==="more")return route==="profile"?"":`<a class="pback" href="#profile"><i>${svgI("back")}</i>โปรไฟล์</a>`;return s?`<nav class="sub">${s.map(([k,l])=>`<a href="#${k}" ${route===k?'aria-current="page"':""}>${l}</a>`).join("")}</nav>`:""}
window.addEventListener("hashchange",()=>{if(dlg.open)closeDlg();const h=location.hash.slice(1);route=ROUTES.has(h)?h:"dashboard";render();window.scrollTo(0,0)});

let pending=false,tmr=0;
function schedule(){clearTimeout(tmr);tmr=setTimeout(render,60)}
document.addEventListener("focusout",()=>{if(pending){pending=false;setTimeout(()=>{const a=document.activeElement;if(!(a&&$("#view").contains(a)&&a.matches("input,select,textarea")))render()},0)}});
function render(){
  const a=document.activeElement;
  if(a&&$("#view").contains(a)&&a.matches("input,select,textarea")&&a.type!=="file"){pending=true;return}
  drawNav();
  if(Store.mode==="signin"){$("#who").innerHTML="";$("#bnav").innerHTML="";$("#banner").innerHTML=Store.err?`<div class="alert" style="margin-bottom:12px">${esc(Store.err)}</div>`:"";$("#view").innerHTML=`<div class="streak" style="align-items:center;text-align:center;margin-top:24px"><span class="fl">${svgI("fire",1.8)}</span><h1>NINJA FIT</h1><p style="color:#B8BDB2">เข้าสู่ระบบเพื่อเก็บข้อมูลร่างกาย อาหาร และการฝึกไว้ในบัญชีของคุณ ใช้ได้ทุกเครื่อง</p><button class="btn pri" id="gIn" type="button" style="min-width:240px">เข้าสู่ระบบด้วย Google</button><p class="xs" style="color:#9CA197">รูปถ่ายร่างกายเก็บในเครื่องนี้เท่านั้น ไม่อัปโหลด</p></div>`;$("#gIn").onclick=()=>Store.signIn();return}
  $("#who").innerHTML=Store.mode==="firebase"?`<span class="dot"></span>${esc(Store.me)} · บันทึกในบัญชีแล้ว`:Store.mode==="loading"?`<span class="ring" style="width:14px;height:14px;border-width:2px"></span> กำลังเชื่อมต่อ…`:Store.mode==="db"?`<span class="dot"></span>${esc(Store.me||prof().name)} · บันทึกในบัญชีแล้ว`:`<span class="dot off"></span>เก็บในเบราว์เซอร์นี้`;
  $("#banner").innerHTML=(Store.mode==="local"?`<div class="note" style="margin-bottom:12px">ยังไม่ได้เชื่อมฐานข้อมูลบัญชี ข้อมูลจะเก็บในเบราว์เซอร์นี้เท่านั้น เปิดแอปใน claude.ai ขณะเข้าสู่ระบบเพื่อบันทึกถาวรและใช้ได้หลายเครื่อง</div>`:"")+(Store.err?`<div class="alert" style="margin-bottom:12px">${esc(Store.err)}</div>`:"");
  if(Store.mode==="loading"||!Store.ready()){$("#view").innerHTML=`<div class="empty"><span class="ring"></span>กำลังโหลดข้อมูลของคุณ…</div>`;return}
  charts.clear();ro.disconnect();Hero3D.stop();
  const fn=VIEWS[route]||VIEWS.dashboard;
  const keepY=window.scrollY;
  $("#view").innerHTML=subnav()+fn.html();
  if(route==="profile"&&Store.mode==="firebase"){$("#view").insertAdjacentHTML("beforeend",`<div class="card" style="border-radius:26px"><div class="row between"><div><h3>บัญชี</h3><p class="sm mut">${esc(Store.user.email||"")}</p></div><button class="btn sm" id="fbOut" type="button">ออกจากระบบ</button></div></div>`);$("#fbOut").onclick=()=>confirmIn("ออกจากระบบ?","ข้อมูลยังอยู่ในบัญชี เข้าสู่ระบบอีกครั้งเพื่อใช้ต่อ","ออกจากระบบ",()=>Store.signOut())}
  fn.mount&&fn.mount($("#view"));
  window.scrollTo(0,keepY);
}


/* ---------- equipment choice ---------- */
const eqMap=()=>S.settings.equip||{};
const exOf=id=>{const c=eqMap()[id];return c&&NF.EX[c]&&(NF.ALT[id]||[]).includes(c)?c:id};
const optsOf=id=>[id,...(NF.ALT[id]||[])];
const EQS=["บาร์เบล","ดัมเบล","เครื่อง","เคเบิล","สมิธแมชชีน","เคตเทิลเบล","ยางยืด","น้ำหนักตัว"];
async function setEq(orig,pick){const m={...eqMap()};if(pick===orig)delete m[orig];else m[orig]=pick;await Store.put("settings","equip",m)}
function eqPicker(orig){const cur=exOf(orig);
  openDlg("เลือกเครื่องเล่น",`<p class="sm mut">ท่าทดแทนฝึกกล้ามเนื้อกลุ่มเดียวกัน จำนวนเซตและครั้งเท่าเดิม</p><div class="exl">${optsOf(orig).map(id=>{const e=NF.EX[id],on=id===cur;return `<div class="exr" style="cursor:default"><span class="th" style="font-size:.7rem;text-align:center;line-height:1.1;padding:2px">${esc(NF.EQ(id))}</span><span class="g"><b>${esc(e.th)}</b><span class="s">${esc(NF.CAT[id].name)}${id===orig?" · ท่าในแผนเดิม":""}</span></span><button class="btn sm" data-v3="${esc(id)}" type="button">ดู 3D</button><button class="btn sm ${on?"pri":""}" data-pick="${esc(id)}" type="button" aria-pressed="${on}">${on?"✓ ใช้อยู่":"เลือก"}</button></div>`}).join("")}</div>`,
  d=>{$$("[data-pick]",d).forEach(b=>b.onclick=async()=>{closeDlg();await setEq(orig,b.dataset.pick);toast("เปลี่ยนเป็น "+NF.EX[b.dataset.pick].th)});
     $$("[data-v3]",d).forEach(b=>b.onclick=()=>{const id=b.dataset.v3;openDlg(NF.EX[id].th,View3D.html(id)+exDetail(id,true)+`<button class="btn" id="bk" type="button">‹ กลับไปเลือกเครื่อง</button>`,x=>{View3D.mount(x,id);$("#bk",x).onclick=()=>eqPicker(orig)})})})}
/* ---------- mockup helpers ---------- */
const Hero3D={player:null,
  async mount(box,id){const cv=$("canvas",box),ld=$(".ld",box);if(!window.TF3D){ld.textContent="แสดงหุ่น 3 มิติไม่ได้ในเครื่องนี้";return}
    try{this.player=new TF3D.ExercisePlayer(cv,{data:"data",background:null,accent:0x5DBB3A})}catch(e){ld.textContent="เบราว์เซอร์นี้ไม่รองรับ WebGL";return}
    const p=this.player;try{await p.load(id,(NF.MALE_ONLY||[]).includes(id)?"male":lget("nf.3dsex",prof().sex==="f"?"female":"male"),NF.CAT[id].m.map(m=>m[1]));if(this.player===p)ld.hidden=true}catch(e){ld.textContent="โหลดหุ่นไม่สำเร็จ"}},
  stop(){if(this.player){try{this.player.dispose()}catch(e){}this.player=null}}};
const trainedDates=()=>new Set(workoutList().filter(w=>w.completed).map(w=>w.date));
function streakInfo(){
  const T=trainedDates(),start=parseYmd(prof().startDate),d=new Date();d.setHours(0,0,0,0);
  if(NF.PROGRAM[d.getDay()].type==="train"&&!T.has(ymd(d)))d.setDate(d.getDate()-1);
  let n=0;for(let i=0;i<400&&d>=start;i++){const k=ymd(d);if(T.has(k))n++;else if(NF.PROGRAM[d.getDay()].type==="train")break;d.setDate(d.getDate()-1)}
  const ws=weekStart(new Date()),td=today();
  const week=[...Array(7)].map((_,i)=>{const x=new Date(ws);x.setDate(x.getDate()+i);const k=ymd(x);return {l:thDay[x.getDay()],now:k===td,on:T.has(k),rest:NF.PROGRAM[x.getDay()].type!=="train"}});
  return {n,week};
}
const kcalEst=(sec,kg)=>Math.round(5*kg*(sec/3600));
const progMuscles=pr=>[...new Set(pr.ex.map(([id])=>NF.CAT[exOf(id)].m[0][0]))].slice(0,3).map(m=>NF.MUS[m]||m);
const MG={Chest:"อก",Lats:"หลัง","Upper Back":"หลัง","Lower Back":"หลัง",Traps:"หลัง","Rear Delts":"ไหล่",Quads:"ขา",Glutes:"ขา",Hamstrings:"ขา",Calves:"ขา",Adductors:"ขา","Hip Flexors":"ขา","Front Delts":"ไหล่","Side Delts":"ไหล่",Biceps:"แขน",Triceps:"แขน",Forearms:"แขน",Core:"แกนกลาง",Obliques:"แกนกลาง"};
function donutSVG(parts){const C=2*Math.PI*40;let off=0;const tot=parts.reduce((a,p)=>a+p.v,0)||1;
  return `<svg viewBox="0 0 100 100" role="img" aria-label="สัดส่วนกล้ามเนื้อที่ฝึก"><circle cx="50" cy="50" r="40" fill="none" stroke="#E6E8E2" stroke-width="16"/>${parts.map(p=>{const L=p.v/tot*C,g=parts.length>1?1.2:0,c=`<circle cx="50" cy="50" r="40" fill="none" stroke="${p.c}" stroke-width="16" stroke-dasharray="${Math.max(0,L-g)} ${C}" stroke-dashoffset="${-off}" transform="rotate(-90 50 50)"/>`;off+=L;return c}).join("")}</svg>`}
/* ---------- views ---------- */
const VIEWS={};
const pctBar=(v,t,cls="")=>`<div class="bar ${cls}"><i style="width:${Math.max(0,Math.min(100,t?v/t*100:0))}%"></i></div>`;
function progressInfo(){
  const p=prof(),w=curWeight(),tHi=p.targetW[1],tLo=p.targetW[0];
  const wp=p.startWeight>tHi?Math.max(0,Math.min(1,(p.startWeight-w)/(p.startWeight-tHi))):1;
  const bf0=firstWith("bf"),bf=latest("bf");
  let bp=null;if(bf0&&bf&&+bf0.bf>p.targetBF[1])bp=Math.max(0,Math.min(1,(+bf0.bf-+bf.bf)/(+bf0.bf-p.targetBF[1])));
  const parts=[wp].concat(bp==null?[]:[bp]);
  return {w,wp,bp,overall:parts.reduce((a,b)=>a+b,0)/parts.length,inRange:w>=tLo&&w<=tHi};
}
function weekSessions(ref=new Date()){const s=weekStart(ref).getTime(),e=s+7*DAY;return workoutList().filter(w=>w.completed&&w.type!=="recovery"&&parseYmd(w.date).getTime()>=s&&parseYmd(w.date).getTime()<e)}
VIEWS.dashboard={html(){
  const p=prof(),g=goals(),d=today(),t=target(d),e=eaten(d),pi=progressInfo(),bf=latest("bf"),wa=latest("waist"),ws=weekSessions();
  const kp=(l,v,u,dd="")=>`<div class="kpi"><span class="l">${l}</span><span class="v">${v}<small>${u}</small></span>${dd?`<span class="d">${dd}</span>`:""}</div>`;
  const prog=NF.PROGRAM[new Date().getDay()];
  return `${profileSaved()?"":`<div class="note" style="margin-bottom:12px">ยังไม่ได้บันทึกโปรไฟล์ ค่าที่เห็นเป็นข้อมูลเริ่มต้นจากแผนของคุณ <a href="#settings">ตรวจและบันทึกโปรไฟล์</a></div>`}
  <div class="hello"><div class="ava" aria-hidden="true">${esc((p.name||"N").trim().charAt(0).toUpperCase())}</div><div class="t"><h1>${(h=>h<12?"สวัสดีตอนเช้า":h<17?"สวัสดีตอนบ่าย":"สวัสดีตอนเย็น")(new Date().getHours())}, ${esc(p.name)} 👋</h1><p class="mut sm">${new Date().toLocaleDateString((window.NF_LOC||"th-TH"),{weekday:"long",day:"numeric",month:"long"})} · พร้อมลุยเป้าหมายวันนี้ไหม</p></div><button class="bell" id="qAdd" type="button" aria-label="บันทึกด่วน">${svgI("plus",2.4)}</button><a class="bell" href="#reminders" aria-label="ตั้งค่าการแจ้งเตือน">${svgI("bell")}</a></div>
  ${(()=>{const trainDays=[0,1,2,3,4,5,6].filter(x=>NF.PROGRAM[x].type==="train"),plan=trainDays.length||p.days,
     done=ws.length,secs=ws.reduce((s0,w)=>s0+(w.duration||0),0),planMin=trainDays.reduce((s0,x)=>s0+estMin(NF.PROGRAM[x]),0)||1,
     r1=Math.min(1,done/plan),r2=Math.min(1,e.kcal/(t.kcal||1)),r3=Math.min(1,secs/60/planMin),pct=Math.round((r1+r2+r3)/3*100),
     C=2*Math.PI*52,sk=streakInfo(),hm=x=>`${Math.floor(x/3600)}:${String(Math.round(x%3600/60)).padStart(2,"0")}`;
   return `<div class="dk ov"><div class="row between" style="margin-bottom:14px"><h2>ภาพรวมกิจกรรม</h2><span class="pill">สัปดาห์นี้</span></div>
   <div class="ovb"><div class="ovring" role="img" aria-label="สำเร็จ ${pct}% ของเป้า"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" fill="none" stroke="rgba(255,255,255,.1)" stroke-width="11"/><circle cx="60" cy="60" r="52" fill="none" stroke="var(--acc)" stroke-width="11" stroke-linecap="round" stroke-dasharray="${(C*pct/100).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 60 60)"/></svg><div><b class="num">${pct}%</b><span>สำเร็จตามเป้า</span></div></div>
   <div class="ovr"><a href="#history"><span class="ic">${svgI("dumb")}</span><span><small>ครั้งที่ฝึก</small><b class="num">${done} / ${plan}</b></span>${svgI("caret")}</a>
    <a href="#nutrition"><span class="ic">${svgI("fire")}</span><span><small>แคลอรี</small><b class="num">${fmt(e.kcal)} / ${fmt(t.kcal)}</b></span>${svgI("caret")}</a>
    <a href="#analytics"><span class="ic">${svgI("clock")}</span><span><small>เวลาฝึก</small><b class="num">${hm(secs)} / ${Math.round(planMin/60)}ชม.</b></span>${svgI("caret")}</a></div></div>
   <div class="wkd">${sk.week.map(x=>`<div><span class="${x.now?"now":""}">${x.l}</span><i class="${x.on?"on":x.rest?"rest":""}" aria-label="${x.l} ${x.on?"ฝึกแล้ว":x.rest?"วันพัก":"ยังไม่ฝึก"}">${x.on?svgI("check",3):""}</i></div>`).join("")}</div>
   <p class="xs" style="margin:10px 0 0;color:#9AA096">ฝึกต่อเนื่อง ${sk.n} วัน</p></div>`})()}
  ${bandHome.html()}
  <div class="sec"><h2>แนะนำสำหรับคุณ</h2><a href="#workout">ดูทั้งหมด</a></div>
  <div class="rec">${(()=>{const out=[];for(let i=0;i<7&&out.length<4;i++){const x=(new Date().getDay()+i)%7,pr=NF.PROGRAM[x];if(pr.type!=="train")continue;out.push([x,pr,i])}
    return out.map(([x,pr,i])=>`<button class="rc" type="button" data-wd="${x}"><span class="art">${svgI("dumb",1.3)}</span><span class="pill">${i===0?"วันนี้":i===1?"พรุ่งนี้":thDay[x]}</span><b>${esc(pr.th)}</b><small>${estMin(pr)} นาที · ${pr.ex.length} ท่า</small><span class="pb">${svgI("playT")}</span></button>`).join("")})()}</div>
  <div class="sec"><h2>เป้าหมายวันนี้</h2><a href="#goals">แก้ไขเป้าหมาย</a></div>
  <div class="card goals" style="margin-bottom:22px">${[["fire","แคลอรี",e.kcal,t.kcal,"kcal"],["apple","โปรตีน",e.p,t.p,"ก."],["chart","คาร์บ",e.c,t.c,"ก."],["dumb","ฝึกวันนี้",workoutList().some(w=>w.date===d&&w.completed)?1:0,prog.type==="train"?1:0,"ครั้ง"]].filter(r=>r[3]>0).map(([ic,l,v,tg,u])=>`<div class="gl"><span class="ic">${svgI(ic)}</span><div class="g1"><div class="row between"><b>${l}</b><span class="sm"><b class="num">${fmt(v)}</b> <span class="mut">/ ${fmt(tg)} ${u}</span></span></div><div class="gb"><i style="width:${Math.min(100,v/tg*100).toFixed(0)}%"></i></div></div></div>`).join("")}</div>
  <div class="sec"><h2>ภาพรวม</h2></div>
  <div class="card" style="margin-bottom:12px"><div class="row between"><h2>ความคืบหน้าการเปลี่ยนแปลง</h2><span class="chip ${pi.inRange?"ok":"acc"}">${pi.inRange?"ถึงช่วงน้ำหนักเป้าหมาย":Math.round(pi.overall*100)+"%"}</span></div>
   ${pctBar(pi.overall*100,100,pi.inRange?"ok":"")}
   <div class="grid gm2">
    <div class="sm"><div class="row between"><span>น้ำหนัก ${fmt(p.startWeight,1)} → ${fmt(pi.w,1)} กก.</span><span class="mut">เป้า ${p.targetW[0]}–${p.targetW[1]}</span></div>${pctBar(pi.wp*100,100)}</div>
    <div class="sm"><div class="row between"><span>ไขมัน ${bf?fmt(bf.bf,1)+"%":"ยังไม่บันทึก"}</span><span class="mut">เป้า ${p.targetBF[0]}–${p.targetBF[1]}%</span></div>${pctBar((pi.bp??0)*100,100)}</div>
   </div></div>
  <div class="grid g2 g4" style="margin-bottom:12px">
   ${kp("น้ำหนักปัจจุบัน",fmt(pi.w,1),"กก.",latest("weight")?"บันทึก "+thDate(latest("weight").date):"น้ำหนักเริ่มต้น")}
   ${kp("น้ำหนักเป้าหมาย",`${p.targetW[0]}–${p.targetW[1]}`,"กก.",pi.inRange?"อยู่ในช่วงแล้ว":`เหลือ ${fmt(Math.max(0,pi.w-p.targetW[1]),1)} กก.`)}
   ${kp("ไขมันปัจจุบัน",bf?fmt(bf.bf,1):"–","%",bf?thDate(bf.date):"บันทึกในหน้าร่างกาย")}
   ${kp("ไขมันเป้าหมาย",`${p.targetBF[0]}–${p.targetBF[1]}`,"%")}
   ${kp("รอบเอวปัจจุบัน",wa?fmt(wa.waist,1):"–","ซม.",wa?thDate(wa.date):"ยังไม่บันทึก")}
   ${kp("แคลอรีวันนี้",fmt(e.kcal),`/ ${fmt(t.kcal)} kcal`,`เหลือ ${fmt(t.kcal-e.kcal)}`)}
   ${kp("โปรตีน",fmt(e.p),`/ ${t.p} ก.`,`เหลือ ${fmt(t.p-e.p)} ก.`)}
   ${kp("คาร์โบไฮเดรต",fmt(e.c),`/ ${t.c} ก.`,`เหลือ ${fmt(t.c-e.c)} ก.`)}
   ${kp("ไขมันจากอาหาร",fmt(e.f),`/ ${t.f} ก.`,`เหลือ ${fmt(t.f-e.f)} ก.`)}
   ${kp("ฝึกสัปดาห์นี้",ws.length,`/ ${p.days} วัน`,`${Math.round(Math.min(1,ws.length/p.days)*100)}% ของเป้า`)}
  </div>
  <div class="grid gm2">
   <div class="card"><h3>น้ำหนัก (กก.)</h3><div class="chart" id="cW"></div></div>
   <div class="card"><h3>เปอร์เซ็นต์ไขมัน</h3><div class="chart" id="cB"></div></div>
   <div class="card"><h3>รอบเอว (ซม.)</h3><div class="chart" id="cWa"></div></div>
   <div class="card"><h3>แคลอรีที่กิน 14 วัน (kcal)</h3><div class="chart" id="cK"></div></div>
   <div class="card"><h3>โปรตีนที่กิน 14 วัน (ก.)</h3><div class="chart" id="cP"></div></div>
   <div class="card"><h3>ปริมาณการฝึกต่อครั้ง (กก. × ครั้ง)</h3><div class="chart" id="cV"></div></div>
  </div>`},
 mount(){
  bandHome.mount();
  const qa=$("#qAdd");if(qa)qa.onclick=()=>openDlg("บันทึกด่วน",`<div class="qadd"><a href="#nutrition">${svgI("apple")}บันทึกอาหาร</a><a href="#body">${svgI("scale")}บันทึกน้ำหนักและสัดส่วน</a><a href="#workout">${svgI("dumb")}เริ่มฝึกวันนี้</a></div>`,d=>{$$("a",d).forEach(x=>x.addEventListener("click",()=>closeDlg()))});
  $$("[data-wd]").forEach(b=>b.onclick=()=>{wDay=+b.dataset.wd;location.hash="#workout"});
  const p=prof(),ws=series("weight");
  lineChart($("#cW"),ws,{band:p.targetW,unit:"กก.",empty:"บันทึกน้ำหนักครั้งแรกในหน้าร่างกาย"});
  lineChart($("#cB"),series("bf"),{band:p.targetBF,unit:"%",empty:"ยังไม่มีข้อมูลไขมัน"});
  lineChart($("#cWa"),series("waist"),{unit:"ซม.",empty:"ยังไม่มีข้อมูลรอบเอว"});
  const days=[...Array(14)].map((_,i)=>{const d=new Date();d.setDate(d.getDate()-13+i);return ymd(d)});
  const g=goals();
  barChart($("#cK"),days.map(d=>({label:String(parseYmd(d).getDate()),v:Math.round(eaten(d).kcal)})),{target:g.train.kcal,unit:"kcal",empty:"ยังไม่มีบันทึกการกิน"});
  barChart($("#cP"),days.map(d=>({label:String(parseYmd(d).getDate()),v:Math.round(eaten(d).p)})),{target:g.train.p,unit:"ก.",colorOf:b=>b.v>=g.train.p*.95?"#5DBB3A":"#C9D4C0",empty:"ยังไม่มีบันทึกการกิน"});
  const wl=workoutList().filter(w=>w.volume>0).reverse().slice(-12);
  barChart($("#cV"),wl.map(w=>({label:`${parseYmd(w.date).getDate()}/${parseYmd(w.date).getMonth()+1}`,v:Math.round(w.volume)})),{unit:"กก.",empty:"ยังไม่มีการฝึกที่บันทึกเซต"});
 }};

/* body */
const BF=[["weight","น้ำหนัก","กก."],["waist","รอบเอว","ซม."],["chest","รอบอก","ซม."],["arm","รอบแขน","ซม."],["hip","รอบสะโพก","ซม."],["thigh","รอบต้นขา","ซม."],["bf","ไขมัน","%"]];
const VIEWSIDE=[["front","ด้านหน้า"],["side","ด้านข้าง"],["back","ด้านหลัง"]];
let bodyEdit=null;
VIEWS.body={html(){
  const L=bodyList(),p=prof(),e=bodyEdit?S.body[bodyEdit]:null;
  const start=parseYmd(p.startDate).getTime();
  const four=[];L.forEach(m=>{const wk=Math.floor((parseYmd(m.date).getTime()-start)/DAY/7);const b=Math.floor(wk/4);four[b]=m});
  const fourRows=four.map((m,b)=>m&&{b,m}).filter(Boolean);
  return `<div class="row between" style="margin-bottom:12px"><h1>Body Tracker</h1></div>
  <form class="card" id="bForm" novalidate><h2>${e?"แก้ไขบันทึก "+thDate(e.date):"บันทึกร่างกาย"}</h2>
   <div class="fgrid"><div class="field"><label for="b_date">วันที่</label><input id="b_date" type="date" required value="${esc(e?e.date:today())}"></div>
   ${BF.map(([k,l,u])=>`<div class="field"><label for="b_${k}">${l} (${u})</label><input id="b_${k}" type="number" inputmode="decimal" step="0.1" min="0" value="${e&&e[k]!=null?esc(e[k]):""}"></div>`).join("")}</div>
   <div class="fgrid">${VIEWSIDE.map(([k,l])=>`<div class="field"><label for="b_ph_${k}">รูป${l}</label><input id="b_ph_${k}" type="file" accept="image/*"></div>`).join("")}</div>
   <p class="xs mut">รูปเก็บเฉพาะในเครื่องนี้ ไม่ถูกส่งขึ้นบัญชี · ต้องกรอกอย่างน้อยน้ำหนักหรือรอบเอว</p>
   <p class="alert" id="bErr" hidden></p>
   <div class="row"><button class="btn pri" type="submit">${e?"บันทึกการแก้ไข":"บันทึก"}</button>${e?`<button class="btn" type="button" id="bCancel">ยกเลิก</button>`:""}</div></form>
  <div class="card" style="margin-top:12px"><h2>เปรียบเทียบรูป Before & After</h2><div id="cmp"></div></div>
  <div class="card" style="margin-top:12px"><h2>สรุปทุก 4 สัปดาห์</h2>${fourRows.length?`<div class="tbl"><table><thead><tr><th>ช่วง</th><th>วันที่</th>${BF.map(b=>`<th class="n">${b[1]}</th>`).join("")}</tr></thead><tbody>${fourRows.map(({b,m},i)=>{const prev=fourRows[i-1]&&fourRows[i-1].m;return `<tr><td>สัปดาห์ ${b*4+1}–${b*4+4}</td><td>${thDate(m.date)}</td>${BF.map(([k])=>{const v=m[k],pv=prev&&prev[k];const d=v!=null&&v!==""&&pv!=null&&pv!==""?r1(v-pv):null;return `<td class="n">${v!=null&&v!==""?fmt(v,1):"–"}${d!=null&&d!==0?`<div class="xs ${d<0?"ok":"warn"}">${d>0?"+":""}${fmt(d,1)}</div>`:""}</td>`}).join("")}</tr>`}).join("")}</tbody></table></div>`:`<div class="empty">ยังไม่มีบันทึก เริ่มบันทึกครั้งแรกด้านบน</div>`}</div>
  <div class="card" style="margin-top:12px"><h2>ประวัติทั้งหมด</h2>${L.length?`<div class="list">${L.slice().reverse().map(m=>`<div class="li"><div class="grow"><b>${thDate(m.date)}</b><div class="sm mut">${BF.filter(([k])=>m[k]!=null&&m[k]!=="").map(([k,l,u])=>`${l} ${fmt(m[k],1)} ${u}`).join(" · ")||"–"}</div><div class="thumbs" data-ph="${esc(m.id)}"></div></div><button class="btn sm" data-edit="${esc(m.id)}" type="button">แก้ไข</button><button class="btn sm dan" data-del="${esc(m.id)}" type="button">ลบ</button></div>`).join("")}</div>`:`<div class="empty">ยังไม่มีบันทึก</div>`}</div>`},
 mount(v){
  const f=$("#bForm",v);
  f.onsubmit=async ev=>{ev.preventDefault();const err=$("#bErr",v);err.hidden=true;
    const d=$("#b_date",v).value;if(!d){err.textContent="กรุณาเลือกวันที่";err.hidden=false;return}
    if(d>today()){err.textContent="วันที่ต้องไม่เกินวันนี้";err.hidden=false;return}
    const rec={date:d};const lim={weight:[30,250],waist:[40,200],chest:[50,200],arm:[15,70],hip:[50,200],thigh:[25,110],bf:[3,60]};
    for(const [k,l] of BF){const s=$("#b_"+k,v).value;if(s==="")continue;const n=+s;if(!(n>=lim[k][0]&&n<=lim[k][1])){err.textContent=`${l} ควรอยู่ระหว่าง ${lim[k][0]}–${lim[k][1]}`;err.hidden=false;return}rec[k]=r1(n)}
    if(rec.weight==null&&rec.waist==null){err.textContent="กรอกอย่างน้อยน้ำหนักหรือรอบเอว";err.hidden=false;return}
    const id=bodyEdit||("m"+d.replace(/-/g,"")+"_"+uid());
    const old=bodyEdit?S.body[bodyEdit]:null;rec.photos={...(old&&old.photos||{})};rec.created=old?old.created:Date.now();if(old)rec.edited=Date.now();
    for(const [k] of VIEWSIDE){const file=$("#b_ph_"+k,v).files[0];if(file){try{const blob=await shrink(file);await Photos.put(id+":"+k,blob);delete Photos.urls[id+":"+k];rec.photos[k]=true}catch(e){toast("บันทึกรูปไม่สำเร็จ")}}}
    try{await Store.put("body",id,rec);toast(bodyEdit?"บันทึกการแก้ไขแล้ว":"บันทึกแล้ว");bodyEdit=null;render()}catch(e){}
  };
  const c=$("#bCancel",v);if(c)c.onclick=()=>{bodyEdit=null;render()};
  $$("[data-edit]",v).forEach(b=>b.onclick=()=>{bodyEdit=b.dataset.edit;render();window.scrollTo(0,0)});
  $$("[data-del]",v).forEach(b=>b.onclick=()=>confirmIn("ลบบันทึกนี้?","ข้อมูลและรูปของวันนั้นจะถูกลบถาวร","ลบ",async()=>{const id=b.dataset.del;VIEWSIDE.forEach(([k])=>Photos.del(id+":"+k));await Store.del("body",id);toast("ลบแล้ว")}));
  $$("[data-ph]",v).forEach(async el=>{const m=S.body[el.dataset.ph];if(!m||!m.photos)return;for(const [k,l] of VIEWSIDE){if(m.photos[k]){const u=await Photos.url(el.dataset.ph+":"+k);if(u)el.insertAdjacentHTML("beforeend",`<img src="${u}" alt="รูป${l}">`)}}});
  /* before / after */
  const withPh=bodyList().filter(m=>m.photos&&Object.keys(m.photos).length);
  const box=$("#cmp",v);
  if(withPh.length<2){box.innerHTML=`<div class="empty sm">ต้องมีบันทึกที่มีรูปอย่างน้อย 2 ครั้ง (รูปอยู่ในเครื่องนี้เท่านั้น)</div>`;return}
  const opt=sel=>withPh.map((m,i)=>`<option value="${esc(m.id)}" ${i===sel?"selected":""}>${thDate(m.date)}</option>`).join("");
  box.innerHTML=`<div class="fgrid"><div class="field"><label for="cA">ก่อน</label><select id="cA">${opt(0)}</select></div><div class="field"><label for="cB2">หลัง</label><select id="cB2">${opt(withPh.length-1)}</select></div><div class="field"><label for="cV2">มุม</label><select id="cV2">${VIEWSIDE.map(([k,l])=>`<option value="${k}">${l}</option>`).join("")}</select></div></div><div class="slider" id="sl"><img class="before" alt="ก่อน"><img class="after" alt="หลัง"><div class="hand"></div><span class="tagL">ก่อน</span><span class="tagR">หลัง</span><input type="range" min="0" max="100" value="50" aria-label="เลื่อนเปรียบเทียบ"></div><p class="sm mut" id="slMsg"></p>`;
  const upd=async()=>{const k=$("#cV2",box).value,a=$("#cA",box).value,b=$("#cB2",box).value;const ua=await Photos.url(a+":"+k),ub=await Photos.url(b+":"+k);
    $(".before",box).src=ua||"";$(".after",box).src=ub||"";$("#slMsg",box).textContent=ua&&ub?"":"บันทึกที่เลือกไม่มีรูปมุมนี้ในเครื่องนี้"};
  ["cA","cB2","cV2"].forEach(i=>$("#"+i,box).onchange=upd);upd();
  $("#sl input",box).oninput=e=>{const x=e.target.value;$(".after",box).style.clipPath=`inset(0 0 0 ${x}%)`;$(".hand",box).style.left=x+"%"};
 }};

/* food picker */
function foodPicker(onPick){
  const favs=Object.entries(S.favs);
  openDlg("เพิ่มอาหาร",`<input id="fq" placeholder="ค้นหาอาหาร" type="search"><div class="field"><label for="fqty">จำนวน (หน่วยบริโภค)</label><input id="fqty" type="number" inputmode="decimal" step="0.5" min="0.25" value="1"></div>
   <div class="list" id="fl"></div>${favs.length?`<h3>เมนูโปรด</h3><div class="list">${favs.map(([id,f])=>`<div class="li"><div class="grow"><b>${esc(f.name)}</b><div class="xs mut">${f.items.length} รายการ · ${fmt(sumEntries(f.items).kcal)} kcal</div></div><button class="btn sm pri" data-fav="${esc(id)}" type="button">เพิ่ม</button></div>`).join("")}</div>`:""}`,b=>{
    const draw=()=>{const q=$("#fq",b).value.trim().toLowerCase();$("#fl",b).innerHTML=foodsAll().filter(f=>!q||f.name.toLowerCase().includes(q)).map(f=>`<div class="li"><div class="grow"><b>${esc(f.name)}</b><div class="xs mut">${esc(f.unit)} · ${fmt(kcalOf(f.p,f.c,f.f))} kcal · P${fmt(f.p,1)} C${fmt(f.c,1)} F${fmt(f.f,1)}</div></div><button class="btn sm pri" data-f="${esc(f.id)}" type="button">เพิ่ม</button></div>`).join("")||`<div class="empty sm">ไม่พบอาหาร เพิ่มเองได้ในฐานข้อมูลอาหาร</div>`};
    draw();$("#fq",b).oninput=draw;
    b.onclick=e=>{const x=e.target.closest("button");if(!x)return;const qty=+$("#fqty",b).value;
      if(x.dataset.f){if(!(qty>0)){toast("จำนวนต้องมากกว่า 0");return}const f=foodsAll().find(z=>z.id===x.dataset.f);onPick([{id:uid(),foodId:f.id,name:f.name,unit:f.unit,qty,p:+f.p,c:+f.c,f:+f.f}]);closeDlg()}
      if(x.dataset.fav){const f=S.favs[x.dataset.fav];onPick(f.items.map(i=>({...i,id:uid()})));closeDlg()}};
  });
}
function entryRows(es,prefix){return es.length?es.map(e=>`<div class="li"><div class="grow"><b>${esc(e.name)}</b><div class="xs mut">${esc(e.unit)} · ${fmt(kcalOf(e.p*e.qty,e.c*e.qty,e.f*e.qty))} kcal · P${fmt(e.p*e.qty,1)} C${fmt(e.c*e.qty,1)} F${fmt(e.f*e.qty,1)}</div></div><input style="width:76px" type="number" inputmode="decimal" step="0.5" min="0.25" value="${e.qty}" id="${prefix}q_${esc(e.id)}" data-q="${esc(e.id)}" aria-label="จำนวน"><button class="btn sm icon dan" data-rm="${esc(e.id)}" aria-label="ลบ" type="button">✕</button></div>`).join(""):`<p class="sm mut">ยังไม่มีรายการ</p>`}
const remainRow=(l,e,t,u)=>{const left=t-e;return `<div class="field"><div class="row between sm"><span>${l}</span><span class="num">${fmt(e)} / ${fmt(t)} ${u} · <b class="${left<0?"bad":""}">${left<0?"เกิน "+fmt(-left):"เหลือ "+fmt(left)}</b></span></div>${pctBar(e,t,e>t*1.05?"over":e>=t*.95?"ok":"")}</div>`};

/* nutrition */
let nDate=today();
VIEWS.nutrition={html(){
  const p=prof(),g=goals(),w=curWeight(),B=bmr(p,w),T=B*g.activity,t=target(nDate),e=eaten(nDate),log=logOf(nDate);
  const macroBox=(k,l)=>{const x=g[k],mk=kcalOf(x.p,x.c,x.f);return `<div class="card" data-gk="${k}"><h3>${l}</h3><div class="fgrid">${[["kcal","พลังงาน (kcal)"],["p","โปรตีน (ก.)"],["c","คาร์บ (ก.)"],["f","ไขมัน (ก.)"]].map(([f,fl])=>`<div class="field"><label for="g_${k}_${f}">${fl}</label><input id="g_${k}_${f}" type="number" inputmode="decimal" min="0" value="${x[f]}"></div>`).join("")}</div><p class="sm" data-chk="${k}">พลังงานจากมาโคร ${fmt(mk)} kcal</p></div>`};
  return `<h1 style="margin-bottom:12px">Nutrition</h1>
  <div class="card"><div class="row between"><h2>บันทึกการกิน</h2><input id="nDate" type="date" value="${esc(nDate)}" style="width:auto"></div>
   <p class="sm mut">${dayType(nDate)==="train"?"วันฝึก":"วันพัก"} · เป้าหมาย ${fmt(t.kcal)} kcal</p>
   ${remainRow("แคลอรี",e.kcal,t.kcal,"kcal")}${remainRow("โปรตีน",e.p,t.p,"ก.")}${remainRow("คาร์โบไฮเดรต",e.c,t.c,"ก.")}${remainRow("ไขมัน",e.f,t.f,"ก.")}
   ${SLOTS.map(([k,l])=>{const es=(log.entries||[]).filter(x=>x.slot===k);return `<div><div class="row between"><h3>${l} <span class="xs mut">${fmt(sumEntries(es).kcal)} kcal</span></h3><button class="btn sm" data-add="${k}" type="button">+ เพิ่ม</button></div><div class="list">${entryRows(es,"l")}</div></div>`}).join("")}
   <div class="row"><button class="btn sm" id="fromPlan" type="button">คัดลอกจากแผนอาหารของวันนี้</button></div></div>
  <div class="card" style="margin-top:12px"><h2>คำนวณพลังงาน (Mifflin-St Jeor)</h2>
   <div class="grid g2 g4">
    <div class="kpi"><span class="l">BMR</span><span class="v">${fmt(B)}<small>kcal</small></span><span class="d">น้ำหนัก ${fmt(w,1)} · สูง ${p.height} · อายุ ${p.age}</span></div>
    <div class="kpi"><span class="l">TDEE</span><span class="v">${fmt(T)}<small>kcal</small></span><span class="d">× ${g.activity}</span></div>
    <div class="kpi"><span class="l">วันฝึก</span><span class="v">${fmt(g.train.kcal)}<small>kcal</small></span><span class="d">${fmt(g.train.kcal-T)} จาก TDEE</span></div>
    <div class="kpi"><span class="l">วันพัก</span><span class="v">${fmt(g.rest.kcal)}<small>kcal</small></span><span class="d">${fmt(g.rest.kcal-T)} จาก TDEE</span></div>
   </div>
   <div class="field" style="max-width:340px"><label for="g_act">ระดับกิจกรรม (Activity Factor)</label><select id="g_act">${[[1.2,"นั่งเป็นหลัก"],[1.375,"ออกกำลังเบา 1–3 วัน"],[1.5,"ฝึก 4–5 วัน (ค่าเริ่มต้นแผน)"],[1.55,"ฝึกปานกลาง 3–5 วัน + ขยับมาก"],[1.725,"ฝึกหนัก 6–7 วัน"]].map(([v,l])=>`<option value="${v}" ${+g.activity===v?"selected":""}>${v} · ${l}</option>`).join("")}</select></div>
   <div class="grid gm2">${macroBox("train","เป้าหมายวันฝึก")}${macroBox("rest","เป้าหมายวันพัก")}</div>
   <p class="alert" id="gErr" hidden></p>
   <div class="row"><button class="btn pri" id="gSave" type="button">บันทึกเป้าหมาย</button><button class="btn" id="gFix" type="button">ปรับคาร์บให้พลังงานตรง</button><button class="btn" id="gSuggest" type="button">คำนวณแนะนำจาก TDEE</button></div>
   <p class="xs mut">แคลอรีคำนวณจากมาโคร: โปรตีน 4 · คาร์บ 4 · ไขมัน 9 kcal/ก. ระบบไม่ยอมให้บันทึกถ้าพลังงานเป้าหมายต่างจากมาโครเกิน 20 kcal</p></div>`},
 mount(v){
  $("#nDate",v).onchange=e=>{nDate=e.target.value||today();render()};
  const setLog=async es=>{await Store.put("logs",nDate,{date:nDate,entries:es,updated:Date.now()})};
  $$("[data-add]",v).forEach(b=>b.onclick=()=>foodPicker(items=>setLog([...(logOf(nDate).entries||[]),...items.map(i=>({...i,slot:b.dataset.add}))])));
  $$("[data-rm]",v).forEach(b=>b.onclick=()=>setLog((logOf(nDate).entries||[]).filter(e=>e.id!==b.dataset.rm)));
  $$("[data-q]",v).forEach(i=>i.onchange=()=>{const q=+i.value;if(!(q>0)){toast("จำนวนต้องมากกว่า 0");render();return}setLog((logOf(nDate).entries||[]).map(e=>e.id===i.dataset.q?{...e,qty:q}:e))});
  $("#fromPlan",v).onclick=()=>{const k=dowKey(parseYmd(nDate).getDay()),pl=S.plans[k];if(!pl||!SLOTS.some(([s])=>(pl.slots[s]||[]).length)){toast("แผนอาหารของวันนี้ยังว่าง");return}
    const add=[];SLOTS.forEach(([s])=>(pl.slots[s]||[]).forEach(i=>add.push({...i,id:uid(),slot:s})));setLog([...(logOf(nDate).entries||[]),...add]).then(()=>toast("เพิ่มจากแผนแล้ว"))};
  const read=()=>{const g={activity:+$("#g_act",v).value};for(const k of ["train","rest"]){g[k]={};for(const f of ["kcal","p","c","f"])g[k][f]=+$(`#g_${k}_${f}`,v).value}return g};
  const check=()=>{const g=read();let ok=true;for(const k of ["train","rest"]){const x=g[k],mk=kcalOf(x.p,x.c,x.f),d=mk-x.kcal,el=$(`[data-chk="${k}"]`,v);const bad=Math.abs(d)>20||[x.kcal,x.p,x.c,x.f].some(n=>!(n>=0));if(bad)ok=false;
      el.innerHTML=`พลังงานจากมาโคร ${fmt(mk)} kcal ${Math.abs(d)>20?`<b class="bad">· ต่างจากเป้า ${d>0?"+":""}${fmt(d)} kcal</b>`:`<b class="ok">· ตรงกัน</b>`}`}
    $("#gSave",v).disabled=!ok;$("#gErr",v).hidden=ok;if(!ok)$("#gErr",v).textContent="พลังงานรวมไม่ตรงกับมาโคร แก้ตัวเลขหรือกด “ปรับคาร์บให้พลังงานตรง” ก่อนบันทึก";return ok};
  $$("input[id^=g_]",v).forEach(i=>i.addEventListener("input",check));check();
  $("#gFix",v).onclick=()=>{for(const k of ["train","rest"]){const kc=+$(`#g_${k}_kcal`,v).value,p=+$(`#g_${k}_p`,v).value,f=+$(`#g_${k}_f`,v).value;$(`#g_${k}_c`,v).value=Math.max(0,Math.round((kc-4*p-9*f)/4))}check()};
  $("#gSuggest",v).onclick=()=>{const p=prof(),w=curWeight(),T=bmr(p,w)*+$("#g_act",v).value;const pr=Math.round(w*2.05/5)*5;
    [["train",T-250,.85],["rest",T-450,.9]].forEach(([k,kc,ff])=>{kc=Math.round(kc/50)*50;const f=Math.round(w*ff);$(`#g_${k}_kcal`,v).value=kc;$(`#g_${k}_p`,v).value=pr;$(`#g_${k}_f`,v).value=f;$(`#g_${k}_c`,v).value=Math.max(0,Math.round((kc-4*pr-9*f)/4))});check();toast("คำนวณแล้ว ตรวจและกดบันทึก")};
  $("#gSave",v).onclick=async()=>{if(!check())return;await Store.put("goals","main",{...read(),updated:Date.now()});toast("บันทึกเป้าหมายแล้ว")};
 }};

/* meal planner */
const DOWK=["sun","mon","tue","wed","thu","fri","sat"];const dowKey=i=>DOWK[i];
let mDay=new Date().getDay();
/* ---------- automatic meal plan ---------- */
const MT={breakfast:[[["oats",1,.5,0,3],["whey",1],["banana",1]],[["egg_boiled",2,1,1,4],["wholebread",2,1,0,4],["milk",1]],[["yogurt",1],["oats",1,.5,0,3],["banana",1]],[["egg_boiled",2,1,1,4],["sweetpotato",1.5,.5,0,4],["milk",1]]],
 lunch:[[["rice",1.5,.5,0,4],["chicken",1.5,.5,1,3],["broccoli",1]],[["krapao",1],["rice",1.5,.5,0,4],["egg_boiled",1]],[["brownrice",1.5,.5,0,4],["porkloin",1.5,.5,1,3],["mixedveg",1]],[["suki",1],["egg_boiled",1,1,0,2]],[["rice",1.5,.5,0,4],["shrimp",1.5,.5,1,3],["mixedveg",1]]],
 dinner:[[["brownrice",1,.5,0,4],["seabass",1.5,.5,1,3],["broccoli",1]],[["sweetpotato",1.5,.5,0,4],["chicken",1.5,.5,1,3],["mixedveg",1]],[["rice",1,.5,0,4],["beef",1.5,.5,1,3],["broccoli",1]],[["brownrice",1,.5,0,4],["tuna",1,.5,1,2],["mixedveg",1]]],
 snacks:[[["whey",1,1,0,2],["banana",1,1,0,2],["almond",1,.5,0,2]],[["yogurt",1,1,0,2],["almond",1,.5,0,2]],[["proteinmilk",1,1,0,2],["banana",1,1,0,2]]]};
function autoDay(dow){
  const F=Object.fromEntries(foodsAll().map(f=>[f.id,f])),tg=goals()[NF.PROGRAM[dow].type==="train"?"train":"rest"],items=[];
  for(const [slot] of SLOTS){const opts=MT[slot].filter(t=>t.every(([id])=>F[id]));if(!opts.length)continue;
    opts[(dow*(slot.length+1))%opts.length].forEach(([id,q,step,mn,mx])=>items.push({slot,id,qty:q,step:step||0,mn:mn??q,mx:mx??q}))}
  if(F.oil)items.push({slot:"lunch",id:"oil",qty:0,step:.5,mn:0,mx:1});
  const tot=()=>items.reduce((a,i)=>{const f=F[i.id];a.p+=f.p*i.qty;a.c+=f.c*i.qty;a.f+=f.f*i.qty;return a},{p:0,c:0,f:0});
  const err=()=>{const t=tot(),k=kcalOf(t.p,t.c,t.f);return 2*((t.p-tg.p)/tg.p)**2+((t.c-tg.c)/tg.c)**2+((t.f-tg.f)/tg.f)**2+2*((k-tg.kcal)/tg.kcal)**2};
  for(let it=0;it<200;it++){let best=null,be=err();
    items.forEach(i=>{if(!i.step)return;for(const d of [i.step,-i.step]){const q=+(i.qty+d).toFixed(2);if(q<i.mn||q>i.mx)continue;const o=i.qty;i.qty=q;const e=err();i.qty=o;if(e<be-1e-6){be=e;best=[i,q]}}});
    if(!best)break;best[0].qty=best[1]}
  const slots={};items.filter(i=>i.qty>0).forEach(i=>{const f=F[i.id];(slots[i.slot]=slots[i.slot]||[]).push({id:uid(),foodId:f.id,name:f.name,unit:f.unit,qty:i.qty,p:+f.p,c:+f.c,f:+f.f})});
  return slots;
}
async function autoPlan(days){for(const d of days)await Store.put("plans",dowKey(d),{slots:autoDay(d),auto:true,updated:Date.now()});toast(days.length>1?"จัดแผนอาหาร 7 วันแล้ว":"จัดแผนอาหารแล้ว")}
VIEWS.meals={html(){
  const k=dowKey(mDay),pl=S.plans[k]||{slots:{}},all=SLOTS.flatMap(([s])=>pl.slots[s]||[]),tot=sumEntries(all),tg=goals()[NF.PROGRAM[mDay].type==="train"?"train":"rest"];
  const order=[1,2,3,4,5,6,0];
  return `<h1 style="margin-bottom:12px">แผนอาหาร 7 วัน</h1>
  <div class="card" style="margin-bottom:12px"><div class="row between"><div><h2>จัดแผนให้อัตโนมัติ</h2><p class="sm mut">เลือกอาหารจากฐานข้อมูลอาหารไทย ปรับปริมาณให้ใกล้เป้าแคลอรีและมาโครของวันฝึก/วันพัก แก้ไขต่อได้ทุกรายการ</p></div></div>
   <div class="row"><button class="btn pri" id="autoOne" type="button">จัดเฉพาะวันนี้ในแผน (${thDay[mDay]})</button><button class="btn" id="autoAll" type="button">จัดทั้ง 7 วัน</button></div></div>
  <div class="day7" style="margin-bottom:12px">${order.map(i=>`<button type="button" data-d="${i}" class="${i===mDay?"on":""}"><b>${thDay[i]}</b><span class="xs mut">${NF.PROGRAM[i].type==="train"?"ฝึก":"พัก"}</span></button>`).join("")}</div>
  <div class="card"><div class="row between"><h2>วัน${["อาทิตย์","จันทร์","อังคาร","พุธ","พฤหัสบดี","ศุกร์","เสาร์"][mDay]} · ${esc(NF.PROGRAM[mDay].th)}</h2><span class="chip ${Math.abs(tot.kcal-tg.kcal)<=100?"ok":"warn"}">${fmt(tot.kcal)} / ${fmt(tg.kcal)} kcal</span></div>
   ${remainRow("โปรตีน",tot.p,tg.p,"ก.")}${remainRow("คาร์บ",tot.c,tg.c,"ก.")}${remainRow("ไขมัน",tot.f,tg.f,"ก.")}
   ${SLOTS.map(([s,l])=>{const es=pl.slots[s]||[];return `<div><div class="row between"><h3>${l} <span class="xs mut">${fmt(sumEntries(es).kcal)} kcal</span></h3><div class="row"><button class="btn sm" data-fav="${s}" type="button" ${es.length?"":"disabled"}>☆ บันทึกเป็นเมนูโปรด</button><button class="btn sm" data-add="${s}" type="button">+ เพิ่ม</button></div></div><div class="list">${entryRows(es,"p")}</div></div>`}).join("")}
   <div class="row"><button class="btn pri" id="toLog" type="button" ${all.length?"":"disabled"}>เพิ่มแผนนี้ลงบันทึกการกินวันนี้</button><button class="btn" id="copyDay" type="button" ${all.length?"":"disabled"}>คัดลอกไปวันอื่น</button></div></div>
  <div class="card" style="margin-top:12px"><div class="row between"><h2>เมนูโปรด</h2><button class="btn sm" id="newFav" type="button">+ สร้างเมนูเอง</button></div>${Object.keys(S.favs).length?`<div class="list">${Object.entries(S.favs).map(([id,f])=>{const t=sumEntries(f.items);return `<div class="li"><div class="grow"><b>${esc(f.name)}</b><div class="xs mut">${f.items.map(i=>esc(i.name)+" ×"+i.qty).join(", ")}</div><div class="xs">${fmt(t.kcal)} kcal · P${fmt(t.p)} C${fmt(t.c)} F${fmt(t.f)}</div></div><button class="btn sm" data-ren="${esc(id)}" type="button">เปลี่ยนชื่อ</button><button class="btn sm dan" data-fdel="${esc(id)}" type="button">ลบ</button></div>`}).join("")}</div>`:`<div class="empty sm">ยังไม่มีเมนูโปรด กด “บันทึกเป็นเมนูโปรด” ที่มื้อใดก็ได้ หรือสร้างเมนูเอง</div>`}</div>`},
 mount(v){
  const k=dowKey(mDay),cur=()=>S.plans[k]||{slots:{}};
  const save=async slots=>Store.put("plans",k,{slots,updated:Date.now()});
  $$("[data-d]",v).forEach(b=>b.onclick=()=>{mDay=+b.dataset.d;render()});
  const has=d=>SLOTS.some(([x])=>((S.plans[dowKey(d)]||{slots:{}}).slots[x]||[]).length);
  $("#autoOne",v).onclick=()=>has(mDay)?confirmIn("แทนที่แผนของวันนี้?","รายการอาหารที่วางไว้ในวันนี้จะถูกแทนด้วยแผนอัตโนมัติ บันทึกการกินจริงไม่ถูกแตะ","แทนที่",()=>autoPlan([mDay])):autoPlan([mDay]);
  $("#autoAll",v).onclick=()=>{const n=[0,1,2,3,4,5,6].filter(has).length;n?confirmIn("แทนที่แผนทั้ง 7 วัน?",`มี ${n} วันที่วางแผนไว้แล้ว จะถูกแทนด้วยแผนอัตโนมัติ บันทึกการกินจริงไม่ถูกแตะ`,"แทนที่ทั้งหมด",()=>autoPlan([1,2,3,4,5,6,0])):autoPlan([1,2,3,4,5,6,0])};
  $$("[data-add]",v).forEach(b=>b.onclick=()=>foodPicker(items=>{const s={...cur().slots};s[b.dataset.add]=[...(s[b.dataset.add]||[]),...items];save(s)}));
  $$("[data-rm]",v).forEach(b=>b.onclick=()=>{const s={...cur().slots};for(const x in s)s[x]=(s[x]||[]).filter(e=>e.id!==b.dataset.rm);save(s)});
  $$("[data-q]",v).forEach(i=>i.onchange=()=>{const q=+i.value;if(!(q>0)){toast("จำนวนต้องมากกว่า 0");render();return}const s={...cur().slots};for(const x in s)s[x]=(s[x]||[]).map(e=>e.id===i.dataset.q?{...e,qty:q}:e);save(s)});
  $$("[data-fav]",v).forEach(b=>b.onclick=()=>{const items=cur().slots[b.dataset.fav]||[];openDlg("บันทึกเป็นเมนูโปรด",`<div class="field"><label for="fvn">ชื่อเมนู</label><input id="fvn" maxlength="60" value="${esc(SLOTS.find(s=>s[0]===b.dataset.fav)[1])}"></div><button class="btn pri" id="fvs" type="button">บันทึก</button>`,d=>{$("#fvs",d).onclick=async()=>{const n=$("#fvn",d).value.trim();if(!n){toast("กรุณาตั้งชื่อ");return}await Store.put("favs",uid(),{name:n,items:items.map(i=>({...i,id:uid()})),created:Date.now()});closeDlg();toast("บันทึกเมนูโปรดแล้ว")}})});
  $("#toLog",v).onclick=async()=>{const d=today(),add=[];SLOTS.forEach(([s])=>(cur().slots[s]||[]).forEach(i=>add.push({...i,id:uid(),slot:s})));await Store.put("logs",d,{date:d,entries:[...(logOf(d).entries||[]),...add],updated:Date.now()});toast("เพิ่มลงบันทึกวันนี้แล้ว")};
  $("#copyDay",v).onclick=()=>openDlg("คัดลอกแผนไปวันอื่น",`<div class="field"><label for="cpd">ไปที่วัน</label><select id="cpd">${[1,2,3,4,5,6,0].filter(i=>i!==mDay).map(i=>`<option value="${i}">${["อาทิตย์","จันทร์","อังคาร","พุธ","พฤหัสบดี","ศุกร์","เสาร์"][i]}</option>`).join("")}</select></div><p class="sm mut">แผนเดิมของวันปลายทางจะถูกแทนที่</p><button class="btn pri" id="cpo" type="button">คัดลอก</button>`,d=>{$("#cpo",d).onclick=async()=>{const to=dowKey(+$("#cpd",d).value),s={};SLOTS.forEach(([x])=>s[x]=(cur().slots[x]||[]).map(i=>({...i,id:uid()})));await Store.put("plans",to,{slots:s,updated:Date.now()});closeDlg();toast("คัดลอกแล้ว")}});
  $("#newFav",v).onclick=()=>{let items=[];const F=foodsAll();
    openDlg("สร้างเมนูเอง",`<div class="field"><label for="fvn2">ชื่อเมนู</label><input id="fvn2" maxlength="60" placeholder="เช่น อาหารเช้าวันฝึก"></div><div class="fgrid"><div class="field" style="grid-column:span 2"><label for="fvf">อาหาร</label><select id="fvf">${F.map(f=>`<option value="${esc(f.id)}">${esc(f.name)} · ${esc(f.unit)}</option>`).join("")}</select></div><div class="field"><label for="fvq">จำนวน</label><input id="fvq" type="number" inputmode="decimal" step="0.5" min="0.25" value="1"></div><div class="field"><label>&nbsp;</label><button class="btn" id="fva" type="button">+ เพิ่ม</button></div></div><div class="list" id="fvl"></div><button class="btn pri" id="fvs2" type="button">บันทึกเมนู</button>`,d=>{
      const draw=()=>{$("#fvl",d).innerHTML=items.length?items.map((i,n)=>`<div class="li"><div class="grow">${esc(i.name)} ×${i.qty}</div><button class="btn sm icon dan" data-x="${n}" type="button" aria-label="ลบ">✕</button></div>`).join("")+`<p class="sm">${fmt(sumEntries(items).kcal)} kcal · P${fmt(sumEntries(items).p)} C${fmt(sumEntries(items).c)} F${fmt(sumEntries(items).f)}</p>`:`<p class="sm mut">ยังไม่มีรายการ</p>`;$$("[data-x]",d).forEach(x=>x.onclick=()=>{items.splice(+x.dataset.x,1);draw()})};draw();
      $("#fva",d).onclick=()=>{const q=+$("#fvq",d).value,f=F.find(z=>z.id===$("#fvf",d).value);if(!(q>0)||!f){toast("เลือกอาหารและจำนวน");return}items.push({id:uid(),foodId:f.id,name:f.name,unit:f.unit,qty:q,p:+f.p,c:+f.c,f:+f.f});draw()};
      $("#fvs2",d).onclick=async()=>{const n=$("#fvn2",d).value.trim();if(!n||!items.length){toast("ตั้งชื่อและเพิ่มอาหารอย่างน้อย 1 รายการ");return}await Store.put("favs",uid(),{name:n,items,created:Date.now()});closeDlg();toast("สร้างเมนูแล้ว")}})};
  $$("[data-ren]",v).forEach(b=>b.onclick=()=>{const f=S.favs[b.dataset.ren];openDlg("เปลี่ยนชื่อเมนู",`<div class="field"><label for="rnn">ชื่อเมนู</label><input id="rnn" maxlength="60" value="${esc(f.name)}"></div><button class="btn pri" id="rns" type="button">บันทึก</button>`,d=>{$("#rns",d).onclick=async()=>{const n=$("#rnn",d).value.trim();if(!n)return;await Store.put("favs",b.dataset.ren,{...f,name:n});closeDlg()}})});
  $$("[data-fdel]",v).forEach(b=>b.onclick=()=>confirmIn("ลบเมนูโปรด?","เมนูนี้จะถูกลบ บันทึกการกินที่เคยใช้เมนูนี้ยังอยู่ครบ","ลบ",()=>Store.del("favs",b.dataset.fdel)));
 }};

/* food database */
VIEWS.foods={html(){
  const F=foodsAll();
  return `<h1 style="margin-bottom:12px">Food Database</h1>
  <div class="card"><div class="row between"><h2>อาหารทั้งหมด (${F.length})</h2><button class="btn sm pri" id="fNew" type="button">+ เพิ่มอาหาร</button></div><input id="fs" type="search" placeholder="ค้นหา">
  <div class="tbl"><table><thead><tr><th>อาหาร</th><th>หน่วย</th><th class="n">kcal</th><th class="n">P</th><th class="n">C</th><th class="n">F</th><th></th></tr></thead><tbody id="ftb">${F.map(f=>`<tr data-n="${esc(f.name.toLowerCase())}"><td>${esc(f.name)}${f.builtin?(f.edited?' <span class="chip acc">แก้แล้ว</span>':""):' <span class="chip">ของฉัน</span>'}</td><td class="sm">${esc(f.unit)}</td><td class="n">${fmt(kcalOf(f.p,f.c,f.f))}</td><td class="n">${fmt(f.p,1)}</td><td class="n">${fmt(f.c,1)}</td><td class="n">${fmt(f.f,1)}</td><td><div class="row"><button class="btn sm" data-fe="${esc(f.id)}" type="button">แก้ไข</button>${f.builtin&&f.edited?`<button class="btn sm" data-fr="${esc(f.id)}" type="button">คืนค่าเดิม</button>`:""}<button class="btn sm dan" data-fd="${esc(f.id)}" type="button">ลบ</button></div></td></tr>`).join("")}</tbody></table></div>
  <p class="xs mut">ค่าโภชนาการของอาหารในระบบเป็นค่าประมาณต่อหน่วยบริโภค ควรปรับตามฉลากหรือขนาดจริง · การแก้ไขอาหารไม่เปลี่ยนบันทึกการกินย้อนหลัง</p></div>`},
 mount(v){
  $("#fs",v).oninput=e=>{const q=e.target.value.toLowerCase();$$("#ftb tr",v).forEach(r=>r.hidden=q&&!r.dataset.n.includes(q))};
  const form=f=>openDlg(f?"แก้ไขอาหาร":"เพิ่มอาหาร",`<div class="field"><label for="fn">ชื่ออาหาร</label><input id="fn" maxlength="60" value="${esc(f?f.name:"")}"></div><div class="field"><label for="fu">หน่วยบริโภค</label><input id="fu" maxlength="40" value="${esc(f?f.unit:"1 ที่")}"></div><div class="fgrid">${[["p","โปรตีน (ก.)"],["c","คาร์บ (ก.)"],["f","ไขมัน (ก.)"]].map(([k,l])=>`<div class="field"><label for="f_${k}">${l}</label><input id="f_${k}" type="number" inputmode="decimal" step="0.1" min="0" value="${f?f[k]:0}"></div>`).join("")}</div><p class="sm" id="fk"></p><p class="alert" id="fe" hidden></p><button class="btn pri" id="fsv" type="button">บันทึก</button>`,d=>{
    const k=()=>{$("#fk",d).textContent="พลังงาน "+fmt(kcalOf($("#f_p",d).value,$("#f_c",d).value,$("#f_f",d).value))+" kcal (คำนวณจากมาโคร)"};$$("input",d).forEach(i=>i.oninput=k);k();
    $("#fsv",d).onclick=async()=>{const n=$("#fn",d).value.trim(),u=$("#fu",d).value.trim(),p=+$("#f_p",d).value,c=+$("#f_c",d).value,ff=+$("#f_f",d).value;
      if(!n||!u||![p,c,ff].every(x=>x>=0&&x<=500)){$("#fe",d).textContent="กรอกชื่อ หน่วย และมาโคร 0–500 กรัม";$("#fe",d).hidden=false;return}
      await Store.put("foods",f?f.id:"u_"+uid(),{name:n,unit:u,p,c,f:ff,updated:Date.now()});closeDlg();toast("บันทึกแล้ว")}});
  $("#fNew",v).onclick=()=>form(null);
  $$("[data-fe]",v).forEach(b=>b.onclick=()=>form(foodsAll().find(f=>f.id===b.dataset.fe)));
  $$("[data-fr]",v).forEach(b=>b.onclick=()=>Store.del("foods",b.dataset.fr));
  $$("[data-fd]",v).forEach(b=>b.onclick=()=>confirmIn("ลบอาหารนี้?","อาหารจะหายจากฐานข้อมูล บันทึกการกินเดิมยังอยู่ครบ","ลบ",async()=>{const f=foodsAll().find(x=>x.id===b.dataset.fd);if(f.builtin)await Store.put("foods",f.id,{deleted:true});else await Store.del("foods",f.id)}));
 }};

/* workout */
let wDay=new Date().getDay();
const SESS="nf.session";
let session=lget(SESS,null),restEnd=0,restFor=0,tick=0,actx=null;
const saveSess=()=>lset(SESS,session);
function beep(){try{actx=actx||new AudioContext();const o=actx.createOscillator(),g=actx.createGain();o.frequency.value=880;g.gain.value=.15;o.connect(g).connect(actx.destination);o.start();o.stop(actx.currentTime+.35)}catch(e){}}
function lastSets(exId){for(const w of workoutList()){const e=(w.exercises||[]).find(x=>x.id===exId);if(e&&e.sets&&e.sets.some(s=>s.done))return e.sets}return null}
function startSession(dow){
  const pr=NF.PROGRAM[dow];
  session={id:"w"+Date.now(),date:today(),dow,title:pr.th,en:pr.en,type:pr.type,start:Date.now(),
    exercises:pr.ex.map(([o,sets,reps,rest])=>{const id=exOf(o),prev=lastSets(id);return {id,reps,rest,sets:[...Array(sets)].map((_,i)=>({w:prev&&prev[i]?prev[i].w:"",r:prev&&prev[i]?prev[i].r:"",done:false}))}})};
  saveSess();route="workout";render();
}
const clock=ms=>{const s=Math.max(0,Math.round(ms/1000));return `${Math.floor(s/3600)?Math.floor(s/3600)+":":""}${pad(Math.floor(s%3600/60))}:${pad(s%60)}`};
function tickLoop(){clearInterval(tick);tick=setInterval(()=>{const el=$("#wClock");if(el&&session)el.textContent=clock(Date.now()-session.start);
  const rb=$("#restBox");if(rb){const left=restEnd-Date.now();if(restEnd&&left>0){rb.hidden=false;$("#restT").textContent=clock(left);$("#restBar").style.width=(100-left/restFor/10)+"%"}else{if(restEnd&&left<=0){restEnd=0;beep();toast("หมดเวลาพัก เริ่มเซตถัดไป")}rb.hidden=true}}},250)}
VIEWS.workout={html(){
  if(session)return sessionHTML();
  const pr=NF.PROGRAM[wDay],ws=weekSessions(),doneDow=new Set(ws.map(w=>w.dow)),order=[1,2,3,4,5,6,0],isToday=wDay===new Date().getDay();
  const todayDone=workoutList().some(w=>w.date===today()&&w.dow===wDay&&w.completed);
  const doneIds=new Set(workoutList().filter(w=>w.date===today()&&w.dow===wDay&&w.completed).flatMap(w=>(w.exercises||[]).map(e=>e.id)));
  return `<h1 style="margin-bottom:12px">ตารางฝึก</h1>
  <div class="day7" style="margin-bottom:14px">${order.map(i=>`<button type="button" data-d="${i}" class="${i===wDay?"on":""} ${doneDow.has(i)?"done":""}"><b>${thDay[i]}</b><span class="xs mut">${esc(NF.PROGRAM[i].en.split(" ")[0])}</span>${doneDow.has(i)?'<span class="xs ok">✓</span>':""}</button>`).join("")}</div>
  ${pr.ex.length?`<div class="dk wk"><div class="whero"><div class="cv" id="h3d"><canvas aria-label="หุ่น 3 มิติ ${esc(NF.EX[exOf(pr.ex[0][0])].th)}"></canvas><div class="ld">กำลังโหลดหุ่น 3 มิติ…</div></div>
   <div class="info"><h2>${esc(pr.en)}</h2><p class="sm mut">${esc(pr.th)} · ${progMuscles(pr).map(esc).join(" · ")}</p>
   <div class="hmeta"><span>${svgI("clock")} ${estMin(pr)} นาที</span><span>${svgI("fire")} ≈ ${fmt(kcalEst(estMin(pr)*60,curWeight()))} kcal</span></div>
   ${todayDone&&isToday?'<span class="chip ok" style="margin-top:8px">ทำแล้ววันนี้</span>':""}
   <button class="play" id="wPlay" type="button" aria-label="เริ่มฝึก">${svgI("playT")}</button></div></div>
   ${pr.note?`<p class="note" style="margin-bottom:12px">${esc(pr.note)}</p>`:""}
   <div class="sec"><h2>ท่าฝึก</h2><span class="sm mut">${pr.ex.length} ท่า</span></div>
   <div class="eqbar"><span class="xs mut">ใช้เครื่องเดียวกันทั้งวัน</span><div class="sub" style="margin:4px 0 0">${EQS.filter(q=>pr.ex.some(([o])=>optsOf(o).some(x=>NF.EQ(x)===q))).map(q=>`<a href="#workout" data-alleq="${q}">${q}</a>`).join("")}<a href="#workout" data-alleq="">ตามแผนเดิม</a></div></div>
   <div class="exl">${pr.ex.map(([o,st,r,rest],i)=>{const id=exOf(o),e=NF.EX[id],alt=(NF.ALT[o]||[]).length;return `<div class="exr"><button class="g exb" type="button" data-3d="${esc(id)}"><span class="th">${i+1}</span><span><b>${esc(e.th)}</b><span class="s">${st} เซต · ${esc(r)} ครั้ง${rest?` · พัก ${rest} วิ`:""} · ดูท่า 3D</span></span></button>${alt?`<button class="eqb" type="button" data-eq="${esc(o)}" aria-label="เปลี่ยนเครื่องเล่น ${esc(e.th)}">${esc(NF.EQ(id))} ▾</button>`:`<span class="eqb off">${esc(NF.EQ(id))}</span>`}<span class="ckc ${doneIds.has(id)?"on":""}" aria-label="${doneIds.has(id)?"ทำแล้ววันนี้":"ยังไม่ทำ"}">${doneIds.has(id)?svgI("check",3):""}</span></div>`}).join("")}</div>
   <button class="btn sm" id="wMark" type="button" style="margin-bottom:12px">ทำเครื่องหมายว่าเสร็จ (ไม่บันทึกเซต)</button>
   <button class="cta" id="wStart" type="button">เริ่มฝึก ${svgI("playT")}</button></div>`
  :`<div class="plan" style="min-height:160px"><span class="art">${svgI("bed",1.4)}</span><h3>${esc(pr.th)}</h3><span class="mut sm" style="position:relative">${esc(pr.note||"วันพัก นอนให้พอ 7–9 ชั่วโมง เดินเบา ๆ ได้")}</span></div>`}`},
 mount(v){
  if(session)return sessionMount(v);
  $$("[data-d]",v).forEach(b=>b.onclick=()=>{wDay=+b.dataset.d;render()});
  $$("[data-3d]",v).forEach(b=>b.onclick=()=>View3D.open(b.dataset["3d"]));
  const h=$("#h3d",v);if(h)Hero3D.mount(h,exOf(NF.PROGRAM[wDay].ex[0][0]));
  $$("[data-eq]",v).forEach(b=>b.onclick=()=>eqPicker(b.dataset.eq));
  $$("[data-alleq]",v).forEach(a=>a.onclick=async e=>{e.preventDefault();const q=a.dataset.alleq,m={...eqMap()};let n=0;NF.PROGRAM[wDay].ex.forEach(([o])=>{if(!q){delete m[o];return}const pick=optsOf(o).find(x=>NF.EQ(x)===q);if(pick){if(pick===o)delete m[o];else m[o]=pick;n++}});await Store.put("settings","equip",m);toast(q?`เปลี่ยนเป็น${q} ${n} ท่า`:"กลับไปใช้ท่าตามแผนเดิม")});
  const pl=$("#wPlay",v);if(pl)pl.onclick=()=>$("#wStart",v).click();
  const s=$("#wStart",v);if(s)s.onclick=()=>{if(wDay!==new Date().getDay())confirmIn("เริ่มฝึกโปรแกรมของวันอื่น?","การฝึกจะบันทึกเป็นวันนี้ โดยใช้ท่าของวันที่เลือก","เริ่ม",()=>startSession(wDay));else startSession(wDay)};
  const m=$("#wMark",v);if(m)m.onclick=()=>openDlg("ทำเครื่องหมายว่าเสร็จ",`<div class="field"><label for="mkd">วันที่ฝึก</label><input id="mkd" type="date" value="${today()}" max="${today()}"></div><div class="field"><label for="mkm">ระยะเวลา (นาที)</label><input id="mkm" type="number" inputmode="numeric" min="1" max="300" value="60"></div><button class="btn pri" id="mks" type="button">บันทึก</button>`,d=>{$("#mks",d).onclick=async()=>{const dt=$("#mkd",d).value,mn=+$("#mkm",d).value;if(!dt||dt>today()||!(mn>0&&mn<=300)){toast("ตรวจวันที่และระยะเวลา");return}const pr=NF.PROGRAM[wDay];await Store.put("workouts","w"+Date.now(),{date:dt,dow:wDay,title:pr.th,en:pr.en,type:pr.type,duration:mn*60,completed:true,volume:0,exercises:[],quick:true,saved:Date.now()});closeDlg();toast("บันทึกแล้ว")}});
 }};
const estMin=pr=>Math.round(pr.ex.reduce((a,[,s,r,rest])=>a+(rest?s*(45+rest)/60:35),0)+10);
function sessionHTML(){
  const s=session,done=s.exercises.reduce((a,e)=>a+e.sets.filter(x=>x.done).length,0),all=s.exercises.reduce((a,e)=>a+e.sets.length,0);
  return `<div class="card" style="position:sticky;top:8px;z-index:5;margin-bottom:12px"><div class="row between"><div><span class="xs mut">กำลังฝึก · ${esc(s.title)}</span><div class="timer" id="wClock">${clock(Date.now()-s.start)}</div></div><div class="stack" style="gap:6px;align-items:flex-end"><span class="chip acc">${done}/${all} เซต</span><button class="btn okb sm" id="wFin" type="button">จบการฝึก</button></div></div>
   <div id="restBox" hidden><div class="row between sm"><span>พักระหว่างเซต</span><b class="num" id="restT"></b></div><div class="bar ok"><i id="restBar" style="width:0"></i></div><div class="row" style="margin-top:6px"><button class="btn sm" id="r15" type="button">+15 วิ</button><button class="btn sm" id="rSkip" type="button">ข้ามการพัก</button></div></div></div>
  ${s.exercises.map((e,ei)=>{const x=NF.EX[e.id];return `<div class="card" style="margin-bottom:10px"><div class="row between"><div><h3>${esc(x.th)}</h3><p class="xs mut">เป้า ${esc(e.reps)}${e.rest?` · พัก ${e.rest} วิ`:""}</p></div><button class="btn sm" data-3d="${esc(e.id)}" type="button">ดูท่า</button></div>
   <div class="setrow xs mut"><span>เซต</span><span>น้ำหนัก (กก.)</span><span>ครั้ง</span><span></span></div>
   ${e.sets.map((st,si)=>`<div class="setrow"><b class="num">${si+1}</b><input id="sw_${ei}_${si}" type="number" inputmode="decimal" step="0.5" min="0" value="${esc(st.w)}" data-w="${ei}:${si}" aria-label="น้ำหนักเซต ${si+1}"><input id="sr_${ei}_${si}" type="number" inputmode="numeric" min="0" value="${esc(st.r)}" data-r="${ei}:${si}" aria-label="ครั้งเซต ${si+1}"><button class="ck" type="button" data-ck="${ei}:${si}" aria-pressed="${st.done}" aria-label="เซตเสร็จ">✓</button></div>`).join("")}
   <div class="row"><button class="btn sm" data-as="${ei}" type="button">+ เพิ่มเซต</button>${e.sets.length>1?`<button class="btn sm" data-rs="${ei}" type="button">− ลบเซตสุดท้าย</button>`:""}</div></div>`}).join("")}
  <button class="btn dan" id="wCancel" type="button">ยกเลิกการฝึกนี้</button>`}
function sessionMount(v){
  tickLoop();
  $$("[data-3d]",v).forEach(b=>b.onclick=()=>View3D.open(b.dataset["3d"]));
  const at=k=>{const [a,b]=k.split(":").map(Number);return session.exercises[a].sets[b]};
  $$("[data-w]",v).forEach(i=>i.oninput=()=>{at(i.dataset.w).w=i.value;saveSess()});
  $$("[data-r]",v).forEach(i=>i.oninput=()=>{at(i.dataset.r).r=i.value;saveSess()});
  $$("[data-ck]",v).forEach(b=>b.onclick=()=>{const st=at(b.dataset.ck),ex=session.exercises[+b.dataset.ck.split(":")[0]];
    if(!st.done&&!(+st.r>0)&&ex.rest){toast("กรอกจำนวนครั้งก่อน");return}
    st.done=!st.done;saveSess();b.setAttribute("aria-pressed",st.done);if(st.done&&ex.rest){restFor=ex.rest;restEnd=Date.now()+ex.rest*1000;try{actx=actx||new AudioContext()}catch(e){}}
    const c=v.querySelector(".chip.acc");const done=session.exercises.reduce((a,e)=>a+e.sets.filter(x=>x.done).length,0),all=session.exercises.reduce((a,e)=>a+e.sets.length,0);if(c)c.textContent=`${done}/${all} เซต`});
  $$("[data-as]",v).forEach(b=>b.onclick=()=>{const e=session.exercises[+b.dataset.as],l=e.sets[e.sets.length-1];e.sets.push({w:l?l.w:"",r:l?l.r:"",done:false});saveSess();render()});
  $$("[data-rs]",v).forEach(b=>b.onclick=()=>{session.exercises[+b.dataset.rs].sets.pop();saveSess();render()});
  $("#r15",v).onclick=()=>{if(restEnd){restEnd+=15000;restFor+=15}};$("#rSkip",v).onclick=()=>{restEnd=0};
  $("#wCancel",v).onclick=()=>confirmIn("ยกเลิกการฝึกนี้?","เซตที่กรอกไว้ในครั้งนี้จะไม่ถูกบันทึก","ยกเลิกการฝึก",()=>{session=null;saveSess();restEnd=0;clearInterval(tick);render()});
  $("#wFin",v).onclick=async()=>{
    for(const e of session.exercises)for(const s of e.sets){if(s.done&&(!(+s.r>=0)||+s.w<0)){toast("ตรวจตัวเลขน้ำหนักและครั้งที่ติ๊กแล้ว");return}}
    const ex=session.exercises.map(e=>({id:e.id,reps:e.reps,sets:e.sets.filter(s=>s.done).map(s=>({w:+s.w||0,r:+s.r||0,done:true}))})).filter(e=>e.sets.length);
    const vol=ex.reduce((a,e)=>a+e.sets.reduce((b,s)=>b+s.w*s.r,0),0),setsDone=ex.reduce((a,e)=>a+e.sets.length,0);
    if(!setsDone&&session.type!=="recovery"){toast("ยังไม่มีเซตที่ติ๊กเสร็จ");return}
    const dur=Math.round((Date.now()-session.start)/1000);
    await Store.put("workouts",session.id,{date:session.date,dow:session.dow,title:session.title,en:session.en,type:session.type,start:session.start,duration:dur,completed:true,volume:Math.round(vol),exercises:ex,saved:Date.now()});
    session=null;saveSess();restEnd=0;clearInterval(tick);toast(`บันทึกการฝึกแล้ว · ${clock(dur*1000)}`);location.hash="#history"};
}

/* history */
VIEWS.history={html(){
  const L=workoutList();
  return `<h1 style="margin-bottom:12px">Workout History</h1>${L.length?`<div class="stack">${L.map(w=>`<details class="card"><summary class="row between" style="cursor:pointer;list-style:none"><div><b>${thDate(w.date)} · ${esc(w.title)}</b><div class="sm mut">${clock((w.duration||0)*1000)} · ${w.exercises?w.exercises.reduce((a,e)=>a+e.sets.length,0):0} เซต · ปริมาณ ${fmt(w.volume)} กก.${w.quick?" · ทำเครื่องหมายเร็ว":""}</div></div><span class="chip ok">เสร็จ</span></summary>
   ${(w.exercises||[]).map(e=>`<div class="sm"><b>${esc(NF.EX[e.id]?NF.EX[e.id].th:e.id)}</b> — ${e.sets.map(s=>`${fmt(s.w,1)}×${s.r}`).join(", ")}</div>`).join("")||'<p class="sm mut">ไม่ได้บันทึกรายละเอียดเซต</p>'}
   <div class="row"><button class="btn sm dan" data-wd="${esc(w.id)}" type="button">ลบรายการนี้</button></div></details>`).join("")}</div>`:`<div class="empty">ยังไม่มีประวัติการฝึก<a class="btn pri" href="#workout">ไปที่ตารางฝึก</a></div>`}`},
 mount(v){$$("[data-wd]",v).forEach(b=>b.onclick=()=>confirmIn("ลบประวัติการฝึกนี้?","ข้อมูลเซตของครั้งนี้จะถูกลบถาวร","ลบ",()=>Store.del("workouts",b.dataset.wd)))}};

/* library */
let libCat="chest",libEq="";
VIEWS.library={html(){
  const uses=id=>Object.entries(NF.PROGRAM).filter(([,d])=>d.ex.some(e=>exOf(e[0])===id)).map(([k,d])=>{const e=d.ex.find(x=>exOf(x[0])===id);return `${thDay[k]} ${e[1]}×${e[2]}`});
  const inCat=Object.keys(NF.EX).filter(i=>NF.EX[i].cat===libCat),ids=inCat.filter(i=>!libEq||NF.EQ(i)===libEq);
  return `<h1 style="margin-bottom:12px">Exercise Library</h1>
  <div class="sub">${Object.entries(NF.CATS).map(([k,l])=>`<a href="#library" data-cat="${k}" ${k===libCat?'aria-current="page"':""}>${l}</a>`).join("")}</div>
  <div class="sub"><a href="#library" data-leq="" ${libEq?"":'aria-current="page"'}>ทุกเครื่อง</a>${EQS.filter(q=>inCat.some(i=>NF.EQ(i)===q)).map(q=>`<a href="#library" data-leq="${q}" ${q===libEq?'aria-current="page"':""}>${q} (${inCat.filter(i=>NF.EQ(i)===q).length})</a>`).join("")}</div>
  <p class="sm mut" style="margin-bottom:10px">ทุกท่าดูได้เป็นหุ่น 3 มิติ หมุนดู เลือกเพศ ปรับความเร็ว และดูท่าที่ผิดบ่อยเทียบกันได้</p>
  <div class="grid gm2">${ids.map(id=>`<div class="card"><span class="chip" style="align-self:flex-start">${esc(NF.EQ(id))}</span>${exDetail(id,false)}<div class="row"><button class="btn sm pri" data-3d="${esc(id)}" type="button">ดูท่า 3D</button>${uses(id).length?`<span class="xs mut">ในตาราง: ${uses(id).map(esc).join(" · ")}</span>`:""}</div></div>`).join("")}</div>`},
 mount(v){$$("[data-cat]",v).forEach(a=>a.onclick=e=>{e.preventDefault();libCat=a.dataset.cat;libEq="";render()});$$("[data-leq]",v).forEach(a=>a.onclick=e=>{e.preventDefault();libEq=a.dataset.leq;render()});$$("[data-3d]",v).forEach(b=>b.onclick=()=>View3D.open(b.dataset["3d"]))}};

/* analytics */
function regress(pts){if(pts.length<2)return null;const n=pts.length,mx=pts.reduce((a,p)=>a+p.x,0)/n,my=pts.reduce((a,p)=>a+p.y,0)/n;let num=0,den=0;pts.forEach(p=>{num+=(p.x-mx)*(p.y-my);den+=(p.x-mx)**2});return den?num/den:null}
function statusCheck(){
  const L=bodyList().filter(m=>m.weight!=null&&m.weight!=="");const out=[];
  if(L.length<2||(parseYmd(L[L.length-1].date)-parseYmd(L[0].date))/DAY<10)return {enough:false,out};
  const end=parseYmd(L[L.length-1].date).getTime(),win=L.filter(m=>end-parseYmd(m.date).getTime()<=28*DAY);
  const use=win.length>=2?win:L.slice(-2);
  const pts=use.map(m=>({x:parseYmd(m.date).getTime()/(7*DAY),y:+m.weight})),rate=regress(pts),w=+L[L.length-1].weight,pct=rate/w*100;
  const B=L.filter(m=>m.bf!=null&&m.bf!=="");let dFat=null,dLean=null;
  if(B.length>=2){const a=B[0],b=B[B.length-1];dFat=b.weight*b.bf/100-a.weight*a.bf/100;dLean=b.weight*(1-b.bf/100)-a.weight*(1-a.bf/100)}
  const Wa=L.filter(m=>m.waist!=null&&m.waist!=="");const dWaist=Wa.length>=2?Wa[Wa.length-1].waist-Wa[0].waist:null;
  out.push({k:"Losing Weight Too Fast",th:"น้ำหนักลงเร็วเกินไป",on:pct<-1,why:`น้ำหนักเปลี่ยน ${fmt(rate,2)} กก./สัปดาห์ (${fmt(pct,2)}% ของน้ำหนักตัว) เกณฑ์คือลงเร็วกว่า 1% ต่อสัปดาห์ เสี่ยงเสียกล้ามเนื้อ`});
  out.push({k:"Maintaining Weight",th:"น้ำหนักคงที่",on:Math.abs(pct)<.25,why:`น้ำหนักเปลี่ยน ${fmt(pct,2)}% ต่อสัปดาห์ (เกณฑ์ ±0.25%)`});
  out.push({k:"Losing Fat",th:"กำลังลดไขมัน",on:dFat!=null?dFat<-.3&&dLean>-.5:(rate<-.1&&dWaist!=null&&dWaist<0),why:dFat!=null?`มวลไขมันเปลี่ยน ${fmt(dFat,1)} กก. มวลไร้ไขมันเปลี่ยน ${fmt(dLean,1)} กก. จากบันทึกไขมันแรกถึงล่าสุด`:`ไม่มีค่าไขมันอย่างน้อย 2 ครั้ง จึงดูจากน้ำหนักลง ${fmt(rate,2)} กก./สัปดาห์ และรอบเอวเปลี่ยน ${dWaist!=null?fmt(dWaist,1)+" ซม.":"(ไม่มีข้อมูล)"}`});
  out.push({k:"Building Muscle",th:"กำลังเพิ่มกล้ามเนื้อ",on:dLean!=null&&dLean>.3&&dFat<=.3,why:dLean!=null?`มวลไร้ไขมันเปลี่ยน ${fmt(dLean,1)} กก. (เกณฑ์ เพิ่มเกิน 0.3 กก. โดยไขมันไม่เพิ่ม)`:"ต้องบันทึกเปอร์เซ็นต์ไขมันอย่างน้อย 2 ครั้งจึงประเมินข้อนี้ได้"});
  return {enough:true,out,rate,pct,dFat,dLean,dWaist};
}
const MAIN_LIFTS=["barbell-bench-press","dumbbell-bench-press","lat-pulldown","barbell-bent-over-row","machine-seated-cable-row","dumbbell-seated-overhead-press"];
let anLift=null,anPer="week";
function perData(){const now=new Date(),W=workoutList().filter(w=>w.completed),kg=curWeight();let bars=[],from,to;
  if(anPer==="week"){const ws=weekStart(now);from=ws;to=new Date(ws);to.setDate(to.getDate()+7);bars=[...Array(7)].map((_,i)=>{const x=new Date(ws);x.setDate(x.getDate()+i);const k=ymd(x);return {label:thDay[x.getDay()],k0:k,k1:k}})}
  else if(anPer==="month"){from=new Date(now.getFullYear(),now.getMonth(),1);to=new Date(now.getFullYear(),now.getMonth()+1,1);const n=new Date(now.getFullYear(),now.getMonth()+1,0).getDate();bars=[...Array(n)].map((_,i)=>{const k=ymd(new Date(now.getFullYear(),now.getMonth(),i+1));return {label:String(i+1),k0:k,k1:k}})}
  else{from=new Date(now.getFullYear(),0,1);to=new Date(now.getFullYear()+1,0,1);bars=[...Array(12)].map((_,i)=>({label:new Date(2000,i,1).toLocaleDateString((window.NF_LOC||"th-TH"),{month:"short"}),k0:ymd(new Date(now.getFullYear(),i,1)),k1:ymd(new Date(now.getFullYear(),i+1,0))}))}
  const inP=W.filter(w=>w.date>=ymd(from)&&w.date<ymd(to)),sec=inP.reduce((a,w)=>a+(w.duration||0),0);
  bars.forEach(b=>b.v=kcalEst(inP.filter(w=>w.date>=b.k0&&w.date<=b.k1).reduce((a,w)=>a+(w.duration||0),0),kg));
  const mg={};inP.forEach(w=>(w.exercises||[]).forEach(e=>{const c=NF.CAT[e.id];if(!c)return;const g=MG[c.m[0][0]]||"อื่น ๆ";mg[g]=(mg[g]||0)+e.sets.length}));
  const COL=["#4FAE2E","#7DD35A","#B5E89A","#2E6E1B","#8F9297","#C4C8C0","#5B5E63"];const parts=Object.entries(mg).sort((a,b)=>b[1]-a[1]).map(([l,v],i)=>({l,v,c:COL[i%COL.length]}));
  return {n:inP.length,sec,kcal:kcalEst(sec,kg),bars,parts}}
VIEWS.analytics={html(){
  const p=prof(),start=parseYmd(p.startDate).getTime(),L=bodyList(),W=workoutList(),st=statusCheck();
  const wk=m=>Math.floor((parseYmd(m.date).getTime()-start)/DAY/7)+1;
  const cols=[1,4,8,12,16,20,24].map(n=>{let best=null,bd=9;L.forEach(m=>{const d=Math.abs(wk(m)-n);if(d<=1&&d<bd){bd=d;best=m}});
    const ses=W.filter(w=>w.completed&&w.type!=="recovery"&&Math.floor((parseYmd(w.date).getTime()-start)/DAY/7)+1===n);
    let s1=0;W.filter(w=>Math.abs(Math.floor((parseYmd(w.date).getTime()-start)/DAY/7)+1-n)<=1).forEach(w=>(w.exercises||[]).filter(e=>e.id==="barbell-bench-press"||e.id==="dumbbell-bench-press").forEach(e=>e.sets.forEach(s=>s1=Math.max(s1,e1rm(s.w,s.r)))));
    return {n,m:best,ses:ses.length,s1}});
  const logged=[...new Set(W.flatMap(w=>(w.exercises||[]).filter(e=>e.sets.some(s=>s.w>0)).map(e=>e.id)))];
  if(!anLift||!logged.includes(anLift))anLift=logged.find(i=>MAIN_LIFTS.includes(i))||logged[0]||null;
  const pd=perData(),tot=pd.parts.reduce((a,p)=>a+p.v,0);
  return `<h1 style="margin-bottom:12px">ความคืบหน้า</h1>
  <div class="seg" role="group" aria-label="ช่วงเวลา">${[["week","สัปดาห์"],["month","เดือน"],["year","ปี"]].map(([k,l])=>`<button type="button" data-per="${k}" aria-pressed="${anPer===k}">${l}</button>`).join("")}</div>
  ${(()=>{const ws=series("weight"),last=ws[ws.length-1],first=ws[0],bf=latest("bf"),w=last?last.y:p.startWeight,ch=last&&first&&ws.length>1?last.y-first.y:null,lean=bf&&last?w*(1-bf.bf/100):null,bmi=p.height?w/((p.height/100)**2):null;
   return `<div class="card" style="margin-bottom:12px"><div class="row between"><span class="sm mut">น้ำหนัก</span><a class="sm" href="#body">บันทึก</a></div><div style="display:flex;align-items:baseline;gap:10px;margin:2px 0 6px"><b class="num" style="font-size:2rem">${fmt(w,1)}</b><span class="mut">กก.</span>${ch!=null?`<span class="sm" style="color:${ch<=0?"var(--acc2)":"var(--warn)"};font-weight:700">${ch<=0?"↓":"↑"} ${fmt(Math.abs(ch),1)} กก.</span>`:""}</div><div class="chart" id="aW0"></div></div>
   <div class="grid g3" style="grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:12px">
    <div class="card" style="padding:14px"><span class="xs mut">ไขมัน</span><b class="num" style="display:block;font-size:1.25rem;color:var(--acc2)">${bf?fmt(bf.bf,1)+"%":"–"}</b><span class="xs mut">${bf?thDate(bf.date):"ยังไม่บันทึก"}</span></div>
    <div class="card" style="padding:14px"><span class="xs mut">มวลไร้ไขมัน</span><b class="num" style="display:block;font-size:1.25rem">${lean?fmt(lean,1):"–"}</b><span class="xs mut">กก.</span></div>
    <div class="card" style="padding:14px"><span class="xs mut">BMI</span><b class="num" style="display:block;font-size:1.25rem">${bmi?fmt(bmi,1):"–"}</b><span class="xs mut">${bmi?(bmi<18.5?"ต่ำกว่าเกณฑ์":bmi<23?"ปกติ":bmi<25?"เกินเล็กน้อย":"สูง"):""}</span></div></div>`})()}
  <div class="card" style="margin-bottom:12px"><h3>${svgI("chart")} สรุปการฝึก</h3><div class="sum3"><div><div class="l">ครั้งที่ฝึก</div><div class="v">${pd.n}</div></div><div><div class="l">เวลารวม</div><div class="v">${Math.floor(pd.sec/3600)}ชม. ${Math.round(pd.sec%3600/60)}น.</div></div><div><div class="l">แคลอรี ≈</div><div class="v a">${fmt(pd.kcal)}</div></div></div><p class="xs mut">แคลอรีประมาณจากเวลาฝึกจริง × น้ำหนักตัว (MET 5) ไม่ใช่ค่าที่วัดได้</p></div>
  <div class="card" style="margin-bottom:12px"><div class="row between"><h3>แคลอรีที่เผาผลาญ (ประมาณ)</h3><b class="num">${fmt(pd.kcal)} kcal</b></div><div class="chart" id="aK"></div></div>
  <div class="card" style="margin-bottom:12px"><h3>กล้ามเนื้อที่เน้น</h3>${tot?`<div class="donut">${donutSVG(pd.parts)}<ul>${pd.parts.map(p=>`<li><i style="background:${p.c}"></i>${esc(p.l)}<b>${Math.round(p.v/tot*100)}%</b></li>`).join("")}</ul></div><p class="xs mut">นับจากจำนวนเซตที่บันทึก ${tot} เซต ตามกล้ามเนื้อหลักของแต่ละท่า</p>`:`<div class="empty sm">ยังไม่มีเซตที่บันทึกในช่วงนี้ เริ่มฝึกแล้วติ๊กเซตเพื่อดูสัดส่วน</div>`}</div>
  <div class="card"><h2>สถานะตอนนี้</h2>${st.enough?`<div class="list">${st.out.map(o=>`<div class="li"><span class="chip ${o.on?(o.k==="Losing Weight Too Fast"?"bad":"ok"):""}">${o.on?"ใช่":"ไม่ใช่"}</span><div class="grow"><b>${o.th}</b> <span class="xs mut">${o.k}</span><div class="sm mut">${esc(o.why)}</div></div></div>`).join("")}</div>`:`<div class="empty sm">ต้องบันทึกน้ำหนักอย่างน้อย 2 ครั้ง ห่างกัน 10 วันขึ้นไป จึงประเมินแนวโน้มได้</div>`}</div>
  <div class="card" style="margin-top:12px"><h2>เทียบรายสัปดาห์ (นับจากวันเริ่ม ${thDate(p.startDate)})</h2><div class="tbl"><table class="wk"><thead><tr><th></th>${cols.map(c=>`<th class="n">W${c.n}</th>`).join("")}</tr></thead><tbody>
   ${[["weight","น้ำหนัก (กก.)"],["waist","รอบเอว (ซม.)"],["bf","ไขมัน (%)"]].map(([k,l])=>`<tr><td>${l}</td>${cols.map(c=>`<td class="n">${c.m&&c.m[k]!=null&&c.m[k]!==""?fmt(c.m[k],1):"–"}</td>`).join("")}</tr>`).join("")}
   <tr><td>มวลไร้ไขมัน (กก.)</td>${cols.map(c=>`<td class="n">${c.m&&c.m.bf&&c.m.weight?fmt(c.m.weight*(1-c.m.bf/100),1):"–"}</td>`).join("")}</tr>
   <tr><td>เบนช์ 1RM ประมาณ (กก.)</td>${cols.map(c=>`<td class="n">${c.s1?fmt(c.s1,1):"–"}</td>`).join("")}</tr>
   <tr><td>วันฝึกในสัปดาห์</td>${cols.map(c=>`<td class="n">${c.ses||"–"}</td>`).join("")}</tr></tbody></table></div><p class="xs mut">ใช้บันทึกที่ใกล้สัปดาห์นั้นที่สุด (±1 สัปดาห์) · 1RM ประมาณด้วยสูตร Epley</p></div>
  <div class="grid gm2" style="margin-top:12px">
   <div class="card"><h3>แนวโน้มน้ำหนัก</h3><div class="chart" id="aW"></div></div>
   <div class="card"><h3>แนวโน้มรอบเอว</h3><div class="chart" id="aWa"></div></div>
   <div class="card"><h3>แนวโน้มไขมัน</h3><div class="chart" id="aB"></div></div>
   <div class="card"><div class="row between"><h3>ความแข็งแรง (1RM ประมาณ)</h3>${logged.length?`<select id="aLift" style="width:auto">${logged.map(i=>`<option value="${esc(i)}" ${i===anLift?"selected":""}>${esc(NF.EX[i]?NF.EX[i].th:i)}</option>`).join("")}</select>`:""}</div><div class="chart" id="aS"></div></div>
   <div class="card"><h3>ความสม่ำเสมอ: วันฝึกต่อสัปดาห์ (12 สัปดาห์)</h3><div class="chart" id="aC"></div></div>
  </div>`},
 mount(v){
  const p=prof();
  $$("[data-per]",v).forEach(b=>b.onclick=()=>{anPer=b.dataset.per;render()});
  lineChart($("#aW0",v),series("weight"),{band:p.targetW,unit:"กก.",empty:"บันทึกน้ำหนักครั้งแรกในหน้าร่างกาย"});
  const pd=perData();barChart($("#aK",v),pd.bars,{unit:"kcal",showEmpty:true,min:100,colorOf:b=>b.v===Math.max(...pd.bars.map(x=>x.v))&&b.v>0?"#4FAE2E":"#B5E89A"});
  lineChart($("#aW",v),series("weight"),{band:p.targetW,unit:"กก."});lineChart($("#aWa",v),series("waist"),{unit:"ซม."});lineChart($("#aB",v),series("bf"),{band:p.targetBF,unit:"%"});
  const s=$("#aLift",v);if(s)s.onchange=()=>{anLift=s.value;render()};
  const pts=anLift?workoutList().slice().reverse().map(w=>{const e=(w.exercises||[]).find(x=>x.id===anLift);if(!e)return null;const b=Math.max(...e.sets.map(z=>e1rm(z.w,z.r)));return b>0?{x:parseYmd(w.date).getTime(),y:b}:null}).filter(Boolean):[];
  lineChart($("#aS",v),pts,{unit:"กก.",empty:"บันทึกเซตพร้อมน้ำหนักในการฝึกเพื่อดูกราฟนี้"});
  const ws=[...Array(12)].map((_,i)=>{const d=new Date();d.setDate(d.getDate()-(11-i)*7);return weekStart(d)});
  barChart($("#aC",v),ws.map(w=>({label:`${w.getDate()}/${w.getMonth()+1}`,v:weekSessions(w).length})),{target:p.days,fmt:v=>fmt(v),showEmpty:true,colorOf:b=>b.v>=p.days?"#5DBB3A":"#C9D4C0"});
 }};

/* AI coach */
function coachData(){
  const p=prof(),g=goals(),L=bodyList(),st=statusCheck();
  const days=[...Array(14)].map((_,i)=>{const d=new Date();d.setDate(d.getDate()-i);return ymd(d)}).filter(d=>(logOf(d).entries||[]).length);
  const avg=k=>days.length?days.reduce((a,d)=>a+eaten(d)[k],0)/days.length:null;
  const W=workoutList().slice(0,20).map(w=>({date:w.date,day:w.en,minutes:Math.round((w.duration||0)/60),sets:(w.exercises||[]).reduce((a,e)=>a+e.sets.length,0),volume:w.volume,best:(w.exercises||[]).map(e=>({ex:NF.CAT[e.id]?NF.CAT[e.id].name:e.id,top:e.sets.reduce((m,s)=>s.w>m.w?s:m,{w:0,r:0})}))}));
  return {profile:{age:p.age,sex:p.sex,height_cm:p.height,start_weight:p.startWeight,start_date:p.startDate,target_weight:p.targetW,target_bodyfat:p.targetBF,training_days:p.days,max_minutes:p.maxMin,goals:p.focus},
    nutrition_targets:g,body_measurements:L.map(({id,photos,created,edited,...m})=>m),
    food_log_last14:{days_logged:days.length,avg_kcal:avg("kcal"),avg_protein:avg("p"),avg_carbs:avg("c"),avg_fat:avg("f"),daily:days.map(d=>({date:d,...eaten(d),target_kcal:target(d).kcal}))},
    workouts_recent:W,workouts_this_week:weekSessions().length,trend:st.enough?{weekly_change_kg:st.rate,weekly_change_pct:st.pct,fat_mass_change_kg:st.dFat,lean_mass_change_kg:st.dLean,waist_change_cm:st.dWaist}:"not enough body data",today:today()};
}
let coachBusy=false;
VIEWS.coach={html(){
  const H=Object.entries(S.coach).map(([id,c])=>({id,...c})).sort((a,b)=>b.at-a.at),d=coachData();
  return `<h1 style="margin-bottom:12px">AI Fitness Coach</h1>
  <div class="card"><p class="sm">โค้ชวิเคราะห์จากข้อมูลที่คุณบันทึกจริงเท่านั้น: น้ำหนัก ${d.body_measurements.length} ครั้ง · บันทึกอาหาร ${d.food_log_last14.days_logged} วันใน 14 วัน · การฝึก ${workoutList().length} ครั้ง ถ้าข้อมูลน้อย คำแนะนำจะระบุว่ายังสรุปไม่ได้</p>
   <div class="field"><label for="cq">คำถามเพิ่มเติม (ไม่บังคับ)</label><textarea id="cq" rows="2" maxlength="400" placeholder="เช่น ควรปรับคาร์บวันพักไหม"></textarea></div>
   <div class="row"><button class="btn pri" id="cGo" type="button" ${coachBusy?"disabled":""}>${coachBusy?"กำลังวิเคราะห์…":"วิเคราะห์ด้วย AI"}</button><span class="xs mut" id="cMsg"></span></div>
   <p class="xs mut">ครั้งแรกระบบจะขออนุญาตให้หน้านี้ส่งข้อมูลสรุปให้ Claude วิเคราะห์ · คำแนะนำไม่ใช่คำแนะนำทางการแพทย์</p></div>
  <div id="cNow"></div>
  <h2 style="margin:16px 0 8px">ประวัติคำแนะนำ</h2>${H.length?H.map(c=>coachCard(c)).join(""):`<div class="empty sm">ยังไม่มีคำแนะนำ</div>`}`},
 mount(v){
  $$("[data-cd]",v).forEach(b=>b.onclick=()=>confirmIn("ลบคำแนะนำนี้?","","ลบ",()=>Store.del("coach",b.dataset.cd)));
  $("#cGo",v).onclick=async()=>{
    let sample=window.claude&&claude.use?await claude.use("sample"):null;
    if(!sample&&Store.mode==="firebase")sample={json:async prompt=>{const t=await Store.user.getIdToken();const r=await fetch("/api/coach",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+t},body:JSON.stringify({prompt})});const j=await r.json().catch(()=>null);if(!r.ok)throw {message:(j&&j.error)||("HTTP "+r.status)};return j}};
    if(!sample){$("#cMsg",v).textContent="ใช้ AI ได้เมื่อเข้าสู่ระบบ หรือเปิดแอปใน claude.ai";return}
    coachBusy=true;render();
    const q=($("#cq")||{}).value||"";const data=coachData();
    const prompt=`You are a careful sports nutritionist and strength coach. Analyse ONLY the JSON data below, which the user recorded. Never invent measurements, results or foods that are not in the data. If something cannot be judged because data is missing, say so in data_gaps and in that section. Every recommendation must include its reason, citing the numbers from the data. Write all text in ${window.NF_LANG==="en"?"English":"Thai"}, plainly and concisely. Output JSON only with this shape:
{"summary":string,"sections":[{"topic":string,"finding":string,"reason":string,"action":string}],"eta":{"text":string,"reason":string},"data_gaps":[string]}
Cover these topics in order (one section each): 1 น้ำหนักและไขมัน, 2 ความก้าวหน้าร่างกาย, 3 พฤติกรรมการกิน, 4 โปรตีนและแคลอรี, 5 ปรับโปรแกรมฝึก, 6 อาหารที่เหมาะสม (use Thai foods; only foods generally known, no brand claims), 7 แนวโน้มการลดไขมัน, 8 ระยะเวลาถึงเป้าหมาย (only from the measured trend; if no trend, say it cannot be estimated yet).
${q?"User question: "+q+"\n":""}DATA:
${JSON.stringify(data)}`;
    try{const r=await sample.json(prompt,{modelTier:"default"});
      if(!r||!Array.isArray(r.sections))throw {message:"bad"};
      const id="c"+Date.now();await Store.put("coach",id,{at:Date.now(),q,result:r});coachBusy=false;render();toast("วิเคราะห์เสร็จแล้ว")}
    catch(e){coachBusy=false;render();const m=$("#cMsg");if(m)m.textContent=e&&e.code==="rate_limited"?"ใช้งานถี่เกินไป รอสักครู่แล้วลองใหม่":e&&e.code==="not_granted"?"ยังไม่ได้อนุญาตให้ใช้ AI":"วิเคราะห์ไม่สำเร็จ ลองใหม่อีกครั้ง"}
  };
 }};
function coachCard(c){const r=c.result||{};return `<div class="card coach" style="margin-bottom:10px"><div class="row between"><b>${new Date(c.at).toLocaleString((window.NF_LOC||"th-TH"),{dateStyle:"medium",timeStyle:"short"})}</b><button class="btn sm dan" data-cd="${esc(c.id)}" type="button">ลบ</button></div>${c.q?`<p class="sm mut">คำถาม: ${esc(c.q)}</p>`:""}<p>${esc(r.summary)}</p>
  ${(r.sections||[]).map(s=>`<div style="border-top:1px solid var(--line);padding-top:10px"><h3>${esc(s.topic)}</h3><p class="sm">${esc(s.finding)}</p><p class="sm mut"><b>เหตุผล:</b> ${esc(s.reason)}</p><p class="sm"><b class="ok">แนะนำ:</b> ${esc(s.action)}</p></div>`).join("")}
  ${r.eta?`<div class="note"><b>ระยะเวลาถึงเป้าหมาย:</b> ${esc(r.eta.text)}<div class="xs mut">${esc(r.eta.reason)}</div></div>`:""}
  ${(r.data_gaps||[]).length?`<p class="xs mut">ข้อมูลที่ยังขาด: ${r.data_gaps.map(esc).join(" · ")}</p>`:""}</div>`}

/* settings */
const R0={weigh:{on:true,t:"07:00",l:"บันทึกน้ำหนักตอนเช้า"},meal1:{on:true,t:"08:00",l:"มื้อเช้า"},meal2:{on:true,t:"12:30",l:"มื้อกลางวัน"},meal3:{on:true,t:"19:00",l:"มื้อเย็น"},water:{on:true,t:"10:00",l:"ดื่มน้ำ (ทุก 2 ชม. ถึง 20:00)"},train:{on:true,t:"18:00",l:"ออกกำลังกาย (วันฝึก)"},sleep:{on:true,t:"22:30",l:"เตรียมพักผ่อน"},prog:{on:true,t:"08:00",l:"บันทึก Progress ทุก 4 สัปดาห์"}};
const rem=()=>{const s=S.settings.reminders||{};const o={};for(const k in R0)o[k]={...R0[k],...(s[k]||{})};return o};
/* ---------- phone notifications (Web Push, Vercel deployment) ---------- */
const Push={
  supported(){return "serviceWorker" in navigator&&"PushManager" in window&&"Notification" in window},
  ios(){return /iphone|ipad|ipod/i.test(navigator.userAgent)},
  standalone(){return matchMedia("(display-mode: standalone)").matches||navigator.standalone===true},
  devId(){let d=lget("nf.devid",null);if(!d){d="d"+uid();lset("nf.devid",d)}return d},
  mine(){return S.push&&S.push[this.devId()]},
  payload(sub){const p=prof();return {sub,tz:Intl.DateTimeFormat().resolvedOptions().timeZone||"Asia/Bangkok",reminders:rem(),startDate:p.startDate,train:[0,1,2,3,4,5,6].filter(d=>NF.PROGRAM[d].type==="train"),ua:navigator.userAgent.slice(0,120),updated:Date.now()}},
  async reg(){return navigator.serviceWorker.register("/sw.js")},
  async enable(){
    if(Store.mode!=="firebase")throw new Error("เข้าสู่ระบบก่อนจึงจะเปิดแจ้งเตือนได้");
    if(!this.supported())throw new Error(this.ios()?"บน iPhone ให้กดแชร์ › เพิ่มไปยังหน้าจอโฮม แล้วเปิดแอปจากไอคอนก่อน (iOS 16.4 ขึ้นไป)":"เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือน");
    const perm=await Notification.requestPermission();if(perm!=="granted")throw new Error("ยังไม่ได้อนุญาตการแจ้งเตือน เปิดได้ในการตั้งค่าของเบราว์เซอร์");
    const r=await this.reg();await navigator.serviceWorker.ready;
    const k=await (await fetch("/api/vapid")).json();if(!k.publicKey)throw new Error(k.error||"เซิร์ฟเวอร์ยังไม่พร้อม");
    const key=Uint8Array.from(atob(k.publicKey.replace(/-/g,"+").replace(/_/g,"/")+"===".slice((k.publicKey.length+3)%4)),c=>c.charCodeAt(0));
    let sub=await r.pushManager.getSubscription();if(!sub)sub=await r.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
    await Store.put("push",this.devId(),this.payload(sub.toJSON()));
  },
  async disable(){try{const r=await navigator.serviceWorker.getRegistration();const s=r&&await r.pushManager.getSubscription();if(s)await s.unsubscribe()}catch(e){}await Store.del("push",this.devId())},
  async sync(){const m=this.mine();if(m&&m.sub)await Store.put("push",this.devId(),this.payload(m.sub))},
  async test(){const t=await Store.user.getIdToken();const r=await fetch("/api/push-test",{method:"POST",headers:{Authorization:"Bearer "+t}});const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||("HTTP "+r.status));return j}
};
if("serviceWorker" in navigator&&location.protocol==="https:"&&!window.claude)navigator.serviceWorker.register("/sw.js").catch(()=>{});
VIEWS.settings={html(){
  const p=prof(),R=rem();
  return `<h1 style="margin-bottom:12px">${{settings:"ข้อมูลส่วนตัว",reminders:"การแจ้งเตือน",data:"ข้อมูลและสำรองข้อมูล"}[route]}</h1>
  <form class="card" id="pf" novalidate ${route==="settings"?"":"hidden"}>
   <div class="fgrid">
    <div class="field"><label for="p_name">ชื่อ</label><input id="p_name" maxlength="40" value="${esc(p.name)}"></div>
    <div class="field"><label for="p_age">อายุ (ปี)</label><input id="p_age" type="number" inputmode="numeric" min="14" max="90" value="${p.age}"></div>
    <div class="field"><label for="p_sex">เพศ</label><select id="p_sex"><option value="m" ${p.sex==="m"?"selected":""}>ชาย</option><option value="f" ${p.sex==="f"?"selected":""}>หญิง</option></select></div>
    <div class="field"><label for="p_h">ส่วนสูง (ซม.)</label><input id="p_h" type="number" inputmode="decimal" min="120" max="230" value="${p.height}"></div>
    <div class="field"><label for="p_sw">น้ำหนักเริ่มต้น (กก.)</label><input id="p_sw" type="number" inputmode="decimal" step="0.1" min="30" max="250" value="${p.startWeight}"></div>
    <div class="field"><label for="p_sd">วันเริ่มโปรแกรม</label><input id="p_sd" type="date" value="${esc(p.startDate)}"></div>
    <div class="field"><label for="p_days">ฝึก (วัน/สัปดาห์)</label><input id="p_days" type="number" min="1" max="7" value="${p.days}"></div>
    <div class="field"><label for="p_max">ฝึกได้สูงสุด (นาที/วัน)</label><input id="p_max" type="number" min="20" max="240" value="${p.maxMin}"></div>
    <div class="field"><label for="p_tw0">น้ำหนักเป้า ต่ำสุด</label><input id="p_tw0" type="number" step="0.1" value="${p.targetW[0]}"></div>
    <div class="field"><label for="p_tw1">น้ำหนักเป้า สูงสุด</label><input id="p_tw1" type="number" step="0.1" value="${p.targetW[1]}"></div>
    <div class="field"><label for="p_tb0">ไขมันเป้า ต่ำสุด (%)</label><input id="p_tb0" type="number" step="0.1" value="${p.targetBF[0]}"></div>
    <div class="field"><label for="p_tb1">ไขมันเป้า สูงสุด (%)</label><input id="p_tb1" type="number" step="0.1" value="${p.targetBF[1]}"></div>
   </div>
   <div class="field"><label for="p_focus">เป้าหมายรูปร่าง</label><textarea id="p_focus" rows="2" maxlength="300">${esc(p.focus)}</textarea></div>
   <p class="alert" id="pErr" hidden></p><div class="row"><button class="btn pri" type="submit">บันทึกโปรไฟล์</button>${profileSaved()?"":'<span class="chip warn">ยังไม่บันทึก</span>'}</div></form>
  <div class="card" ${route==="reminders"?"":"hidden"}><p class="sm mut">แอปเตือนบนหน้าจอได้เมื่อเปิดหน้านี้อยู่ ถ้าต้องการเตือนบนมือถือแม้ปิดแอป ให้ดาวน์โหลดไฟล์ปฏิทิน (.ics) ไปเปิดในแอปปฏิทิน</p>
   <div class="list">${Object.entries(R).map(([k,r])=>`<div class="li"><label class="grow row" style="gap:10px;cursor:pointer"><input type="checkbox" id="rm_${k}" data-ron="${k}" ${r.on?"checked":""} style="width:22px;min-height:22px"> ${esc(r.l)}</label><input type="time" id="rt_${k}" data-rt="${k}" value="${esc(r.t)}" style="width:120px"></div>`).join("")}</div>
   ${Store.mode==="firebase"?`<div class="note"><b>แจ้งเตือนบนมือถือ</b> ${Push.mine()?`<span class="chip ok">เปิดอยู่บนเครื่องนี้</span>`:`<span class="chip">ยังไม่เปิดบนเครื่องนี้</span>`}<p class="sm" style="margin:6px 0">เตือนตามเวลาด้านบนแม้ปิดแอป (คลาดได้ไม่เกินราว 30 นาที) ${Push.ios()&&!Push.standalone()?"· บน iPhone ต้องกด แชร์ › เพิ่มไปยังหน้าจอโฮม แล้วเปิดจากไอคอนก่อน":""}</p><div class="row">${Push.mine()?`<button class="btn sm" id="pTest" type="button">ส่งทดสอบ</button><button class="btn sm dan" id="pOff" type="button">ปิดบนเครื่องนี้</button>`:`<button class="btn pri sm" id="pOn" type="button">เปิดแจ้งเตือนบนมือถือ</button>`}</div></div>`:""}
   <div class="row"><button class="btn" id="ics" type="button">ดาวน์โหลดไฟล์ปฏิทิน (.ics)</button></div></div>
  <div class="card" ${route==="data"?"":"hidden"}>
   <p class="sm mut">${Store.mode==="db"?"เข้าสู่ระบบด้วยบัญชี Claude · ข้อมูลเก็บในพื้นที่ส่วนตัวของบัญชีคุณ ผู้อื่นรวมถึงคนที่คุณแชร์หน้านี้ให้ อ่านข้อมูลนี้ไม่ได้ · รูป progress อยู่ในเครื่องนี้เท่านั้น":"ข้อมูลอยู่ในเบราว์เซอร์นี้เท่านั้น"}</p>
   <div class="row"><button class="btn" data-csv="body" type="button">CSV ร่างกาย</button><button class="btn" data-csv="meals" type="button">CSV การกิน</button><button class="btn" data-csv="workouts" type="button">CSV การฝึก</button><button class="btn" id="bk" type="button">สำรองข้อมูล (.json)</button></div>
   <div class="field"><label for="rs">กู้คืนจากไฟล์สำรอง (.json) · เพิ่มเฉพาะรายการที่ยังไม่มี ไม่เขียนทับข้อมูลเดิม</label><input id="rs" type="file" accept=".json,application/json"></div>
   <p class="xs mut">ข้อมูลแยกเป็นชุด: Users (โปรไฟล์), BodyMeasurements, ProgressPhotos (ในเครื่อง), NutritionGoals, FoodDatabase, MealLogs, MealPlans, WorkoutPlans (ตารางในแอป), Exercises, WorkoutLogs + WorkoutSets, ProgressHistory, CoachRecommendations ทั้งหมดผูกกับบัญชีของคุณ</p></div>
  <p class="xs mut" style="margin-top:12px" ${route==="data"?"":"hidden"}>หุ่น 3 มิติ: talktofit-3d-exercises (MIT) · gym3d (MIT) · three.js (MIT) · <a href="licenses.txt" target="_blank" rel="noopener">สัญญาอนุญาต</a></p>`},
 mount(v){
  $("#pf",v).onsubmit=async e=>{e.preventDefault();const g=i=>$("#"+i,v).value,n=i=>+g(i),err=$("#pErr",v);
    const rec={name:g("p_name").trim()||"NINJA",age:n("p_age"),sex:g("p_sex"),height:n("p_h"),startWeight:n("p_sw"),startDate:g("p_sd")||today(),days:n("p_days"),maxMin:n("p_max"),targetW:[n("p_tw0"),n("p_tw1")],targetBF:[n("p_tb0"),n("p_tb1")],focus:g("p_focus").trim(),updated:Date.now()};
    const bad=!(rec.age>=14&&rec.age<=90)?"อายุ 14–90 ปี":!(rec.height>=120&&rec.height<=230)?"ส่วนสูง 120–230 ซม.":!(rec.startWeight>=30&&rec.startWeight<=250)?"น้ำหนัก 30–250 กก.":!(rec.days>=1&&rec.days<=7)?"วันฝึก 1–7":!(rec.targetW[0]>0&&rec.targetW[0]<=rec.targetW[1])?"ช่วงน้ำหนักเป้าไม่ถูกต้อง":!(rec.targetBF[0]>0&&rec.targetBF[0]<=rec.targetBF[1]&&rec.targetBF[1]<60)?"ช่วงไขมันเป้าไม่ถูกต้อง":null;
    if(bad){err.textContent="ตรวจข้อมูล: "+bad;err.hidden=false;return}err.hidden=true;await Store.put("profile","me",rec);toast("บันทึกโปรไฟล์แล้ว")};
  const pOn=$("#pOn",v);if(pOn)pOn.onclick=async()=>{pOn.disabled=true;try{await Push.enable();toast("เปิดแจ้งเตือนแล้ว")}catch(e){toast(e.message||"เปิดแจ้งเตือนไม่สำเร็จ");pOn.disabled=false}};
  const pT=$("#pTest",v);if(pT)pT.onclick=async()=>{try{const r=await Push.test();toast(`ส่งแล้ว ${r.sent||0} เครื่อง`)}catch(e){toast(e.message)}};
  const pOff=$("#pOff",v);if(pOff)pOff.onclick=async()=>{await Push.disable();toast("ปิดแจ้งเตือนบนเครื่องนี้แล้ว")};
  const saveR=()=>{const o={};for(const k in R0)o[k]={on:$("#rm_"+k,v).checked,t:$("#rt_"+k,v).value||R0[k].t};Promise.resolve(Store.put("settings","reminders",o)).then(()=>Push.sync()).catch(()=>{})};
  $$("[data-ron]",v).forEach(i=>i.onchange=saveR);$$("[data-rt]",v).forEach(i=>i.onchange=saveR);
  $("#ics",v).onclick=()=>download("ninjafit-reminders.ics",icsText(),"ปฏิทินแจ้งเตือน");
  $$("[data-csv]",v).forEach(b=>b.onclick=()=>{const k=b.dataset.csv;download(`ninjafit-${k}-${today()}.csv`,"\ufeff"+csv(k),"CSV")});
  $("#bk",v).onclick=()=>{const o={app:"NINJA FIT",version:1,exported:new Date().toISOString()};COLS.forEach(c=>o[c]=S[c]);download(`ninjafit-backup-${today()}.json`,JSON.stringify(o,null,1),"ไฟล์สำรอง")};
  $("#rs",v).onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const o=JSON.parse(await f.text());if(o.app!=="NINJA FIT")throw 0;let n=0;for(const c of COLS){for(const [id,d] of Object.entries(o[c]||{})){if(!S[c][id]&&d&&typeof d==="object"){await Store.put(c,id,d);n++}}}toast(`กู้คืนแล้ว ${n} รายการ (ข้อมูลเดิมไม่ถูกเขียนทับ)`)}catch(x){toast("ไฟล์นี้ไม่ใช่ไฟล์สำรองของ NINJA FIT")}e.target.value=""};
 }};
VIEWS.reminders=VIEWS.data=VIEWS.settings;
const csvRow=a=>a.map(x=>{const s=String(x??"");return /[",\n]/.test(s)?`"${s.replace(/"/g,'""')}"`:s}).join(",");
function csv(k){
  if(k==="body")return [csvRow(["date","weight_kg","waist_cm","chest_cm","arm_cm","hip_cm","thigh_cm","bodyfat_pct"]),...bodyList().map(m=>csvRow([m.date,m.weight,m.waist,m.chest,m.arm,m.hip,m.thigh,m.bf]))].join("\n");
  if(k==="meals")return [csvRow(["date","meal","food","unit","qty","kcal","protein_g","carbs_g","fat_g"]),...Object.values(S.logs).sort((a,b)=>a.date<b.date?-1:1).flatMap(l=>(l.entries||[]).map(e=>csvRow([l.date,e.slot,e.name,e.unit,e.qty,Math.round(kcalOf(e.p*e.qty,e.c*e.qty,e.f*e.qty)),r1(e.p*e.qty),r1(e.c*e.qty),r1(e.f*e.qty)])))].join("\n");
  return [csvRow(["date","workout","duration_min","exercise","set","weight_kg","reps"]),...workoutList().slice().reverse().flatMap(w=>(w.exercises||[]).length?(w.exercises).flatMap(e=>e.sets.map((s,i)=>csvRow([w.date,w.en,Math.round((w.duration||0)/60),NF.CAT[e.id]?NF.CAT[e.id].name:e.id,i+1,s.w,s.r]))):[csvRow([w.date,w.en,Math.round((w.duration||0)/60),"","","",""])])].join("\n");
}
function icsText(){
  const R=rem(),p=prof(),st=parseYmd(p.startDate),d0=`${st.getFullYear()}${pad(st.getMonth()+1)}${pad(st.getDate())}`,L=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//NINJA FIT//TH"];
  const ev=(key,title,t,rule,day=d0)=>{const [h,m]=t.split(":");L.push("BEGIN:VEVENT",`UID:${key}-ninjafit`,`DTSTAMP:${d0}T000000`,`DTSTART:${day}T${h}${m}00`,`DURATION:PT10M`,`RRULE:${rule}`,`SUMMARY:NINJA FIT · ${title}`,"BEGIN:VALARM","ACTION:DISPLAY",`DESCRIPTION:${title}`,"TRIGGER:PT0M","END:VALARM","END:VEVENT")};
  for(const [k,r] of Object.entries(R)){if(!r.on)continue;
    if(k==="water"){const h0=+r.t.split(":")[0];for(let h=h0;h<=20;h+=2)ev("water"+h,r.l,`${pad(h)}:${r.t.split(":")[1]}`,"FREQ=DAILY")}
    else if(k==="train")ev(k,r.l,r.t,"FREQ=WEEKLY;BYDAY=MO,TU,WE,FR,SA");
    else if(k==="prog"){const s4=new Date(st);s4.setDate(s4.getDate()+28);ev(k,r.l,r.t,"FREQ=WEEKLY;INTERVAL=4",`${s4.getFullYear()}${pad(s4.getMonth()+1)}${pad(s4.getDate())}`)}
    else ev(k,r.l,r.t,"FREQ=DAILY")}
  L.push("END:VCALENDAR");return L.join("\r\n");
}
async function download(name,text,label){
  const dl=window.claude&&claude.use?await claude.use("downloads"):null;
  if(dl){try{await dl.save({filename:name,data:text});toast("บันทึก"+label+"แล้ว")}catch(e){if(e&&e.code!=="declined")showCopy(name,text)}return}
  if(!window.claude){try{const u=URL.createObjectURL(new Blob([text],{type:/\.csv$/.test(name)?"text/csv;charset=utf-8":/\.ics$/.test(name)?"text/calendar":"application/json"}));const a=document.createElement("a");a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),4000);toast("ดาวน์โหลด"+label+"แล้ว");return}catch(e){}}
  showCopy(name,text);
}
function showCopy(name,text){openDlg(name,`<p class="sm mut">ดาวน์โหลดไฟล์ไม่ได้ในมุมมองนี้ คัดลอกข้อความด้านล่างไปบันทึกเป็นไฟล์แทน</p><textarea rows="10" readonly id="cpt">${esc(text.replace(/^\ufeff/,""))}</textarea><button class="btn pri" id="cpb" type="button">คัดลอก</button>`,d=>{$("#cpb",d).onclick=()=>{const t=$("#cpt",d);navigator.clipboard.writeText(t.value).then(()=>toast("คัดลอกแล้ว"),()=>{t.select();toast("เลือกข้อความแล้ว กดคัดลอกเอง")})}})}

/* ---------- band: steps and heart rate pasted from the HK50 app ---------- */
const BAND_APP="http://localhost:8350/app/";
let bDay=today(),bPicked=false;
const bandDays=()=>Object.values(S.band).filter(d=>d&&d.date);
const bandInfo=()=>S.settings.band||{};
const bandGoal=()=>bandInfo().goal||10000;
const hhmm=m=>`${pad(Math.floor(m/60))}:${pad(m%60)}`;
/* Checks pasted text and keeps only known fields with sane values. Throws an Error with a message for the user. */
function readBand(text){
  let o;try{o=JSON.parse(String(text).trim())}catch(e){throw new Error("ข้อความนี้ไม่ใช่ข้อมูลจากแอพ HK50 หรือคัดลอกมาไม่ครบ")}
  if(!o||o.app!=="HK50"||o.v!==1||!o.days||typeof o.days!=="object")throw new Error("ข้อความนี้ไม่ใช่ข้อมูลจากแอพ HK50 หรือคัดลอกมาไม่ครบ");
  const num=(v,max)=>typeof v==="number"&&isFinite(v)&&v>=0&&v<=max?Math.round(v):null,days=[];
  for(const [date,d] of Object.entries(o.days)){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||ymd(parseYmd(date))!==date||date>today()||!d||typeof d!=="object")continue;
    const steps=num(d.steps,2e5);if(steps==null)continue;
    const hours=Array.isArray(d.hours)&&d.hours.length===24&&d.hours.every(h=>num(h,5e4)!=null)?d.hours.map(Math.round):null;
    const hr=(Array.isArray(d.hr)?d.hr:[]).filter(p=>p&&num(p.minute,1439)!=null&&p.bpm>=25&&p.bpm<=250).map(p=>({minute:Math.round(p.minute),bpm:Math.round(p.bpm)})).sort((a,b)=>a.minute-b.minute).slice(0,288);
    if(!steps&&!hr.length)continue;
    days.push({date,steps,metres:num(d.metres,3e5),kcal:num(d.kcal,2e4),minutes:num(d.minutes,1440),hours,hr});
  }
  if(!days.length)throw new Error("ไม่มีวันที่มีก้าวหรือชีพจรในข้อมูลนี้ เชื่อมต่อสายรัดในแอพ HK50 แล้วส่งใหม่");
  const at=num(o.at,Date.now()+DAY)||Date.now(),battery=num(o.battery,100),goal=num(o.goal,5e4);
  return {at,battery,goal:goal>=1000?goal:null,days};
}
/* An older copy never lowers a day that is already saved. */
function mergeBand(old,d){
  if(!old)return d;
  const base=old.steps>d.steps?old:d;
  return {date:d.date,steps:base.steps,metres:base.metres??null,kcal:base.kcal??null,hours:base.hours??null,minutes:base.minutes??old.minutes??d.minutes??null,hr:(old.hr||[]).length>d.hr.length?old.hr:d.hr};
}
async function importBand(text){
  const o=readBand(text);let n=0;
  for(const d of o.days){const old=S.band[d.date],m=mergeBand(old,d);if(old&&JSON.stringify(mergeBand(old,old))===JSON.stringify(m))continue;await Store.put("band",d.date,m);n++}
  const was=bandInfo();
  if(!(was.at>o.at))await Store.put("settings","band",{at:o.at,battery:o.battery??was.battery??null,goal:o.goal??was.goal??null});
  if(!bPicked)bDay=today() in S.band?today():o.days.map(d=>d.date).sort().pop();
  return n;
}
/* Home page: what the band recorded. Connecting and pasting live under Profile (#band). */
const bandHome={html(){
  const i=bandInfo(),head=`<div class="sec"><h2>ก้าวและชีพจร</h2><a href="#band">${bandDays().length?"อัปเดตข้อมูล":"เชื่อมสายรัด"}</a></div>`;
  if(!bandDays().length)return `${head}<div class="card" style="margin-bottom:22px"><p class="sm mut">ยังไม่มีข้อมูลจากสายรัด เชื่อมได้ที่ โปรไฟล์ › สายรัด</p></div>`;
  const d=S.band[bDay],g=bandGoal(),v=(d&&d.hr||[]).map(p=>p.bpm),pct=d?Math.round(d.steps/g*100):0;
  const kp=(l,x,u)=>`<div class="kpi"><span class="l">${l}</span><span class="v">${x}<small>${u}</small></span></div>`;
  return `${head}<div style="margin-bottom:22px">
  <div class="day7" style="margin-bottom:12px">${[...Array(7)].map((_,k)=>{const x=new Date();x.setDate(x.getDate()-6+k);const id=ymd(x),r=S.band[id];return `<button type="button" data-bd="${id}" class="${id===bDay?"on":""}" aria-pressed="${id===bDay}"><span class="mut">${thDay[x.getDay()]}</span><b>${x.getDate()}</b><span class="xs num">${r?fmt(r.steps/1000,1)+"k":"–"}</span></button>`}).join("")}</div>
  <div class="card" style="margin-bottom:12px"><div class="row between"><h2>ก้าว · ${thDate(bDay)}</h2><span class="chip ${pct>=100?"ok":""}">${d?pct+"%":"ยังไม่มีข้อมูล"}</span></div>
   <div class="kpi" style="border:0;padding:0"><span class="v" style="font-size:2.2rem">${d?fmt(d.steps):"–"}<small>/ ${fmt(g)} ก้าว</small></span></div>${pctBar(d?d.steps:0,g,pct>=100?"ok":"")}</div>
  <div class="grid g2 g4" style="margin-bottom:12px">
   ${kp("ระยะทาง",d&&d.metres!=null?fmt(d.metres/1000,2):"–","กม.")}
   ${kp("แคลอรีที่ใช้ (ประมาณ)",d&&d.kcal!=null?fmt(d.kcal):"–","kcal")}
   ${kp("ชีพจรเฉลี่ย",v.length?fmt(v.reduce((a,b)=>a+b,0)/v.length):"–","bpm")}
   ${kp("ชีพจรต่ำสุด–สูงสุด",v.length?`${Math.min(...v)}–${Math.max(...v)}`:"–","bpm")}
  </div>
  <div class="grid gm2">
   <div class="card"><h3>ก้าวรายชั่วโมง</h3><div class="chart" id="bdH"></div></div>
   <div class="card"><h3>ชีพจรทั้งวัน (bpm)</h3><div class="chart" id="bdR"></div></div>
  </div>
  ${i.at?`<p class="xs mut" style="margin-top:8px">ข้อมูลจากสายรัดเมื่อ ${bandAt(i.at)}</p>`:""}</div>`},
 mount(){
  $$("[data-bd]").forEach(b=>b.onclick=()=>{bDay=b.dataset.bd;bPicked=bDay!==today();render()});
  if(!$("#bdH"))return;
  const d=S.band[bDay],t0=parseYmd(bDay).getTime();
  barChart($("#bdH"),(d&&d.hours||[]).map((x,h)=>({label:String(h),v:x})),{unit:"ก้าว",empty:"ไม่มีก้าวรายชั่วโมงของวันนี้"});
  lineChart($("#bdR"),(d&&d.hr||[]).map(p=>({x:t0+p.minute*6e4,y:p.bpm})),{unit:"bpm",color:"#C92A2A",gap:45*6e4,fmt:x=>fmt(x),xf:x=>{const c=new Date(x);return hhmm(c.getHours()*60+c.getMinutes())},empty:"ไม่มีชีพจรที่บันทึกของวันนี้"});
 }};
const bandAt=t=>new Date(t).toLocaleString((window.NF_LOC||"th-TH"),{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"});
/* Band sync, two ways. On the web: Web Bluetooth (ble/read.js), Chrome on Mac, Windows or Android; Chrome asks which
   band once per visit, then the page reads it again by itself while open. As the Claude artifact installed as a Mac app:
   it starts HK50 Reader, which writes one JSON file. Both give the same JSON, checked and merged by importBand. */
const READER='open -g -W ~/"BA/hk50-band/HK50 Reader.app"',READER_OUT="~/Library/Application Support/HK50 Reader/latest.json";
const BSERR={"not-found":"หาสายรัดไม่เจอ วางสายรัดใกล้เครื่องนี้ ถ้า QWatch Pro บนมือถือต่ออยู่ ให้ปิดบลูทูธมือถือก่อน","bluetooth-off":"บลูทูธของ Mac ปิดอยู่ เปิดแล้วซิงก์ใหม่",denied:"HK50 Reader ยังไม่ได้สิทธิ์บลูทูธ เปิดได้ที่ การตั้งค่าระบบ › ความเป็นส่วนตัว › บลูทูธ",noreader:"เปิด HK50 Reader ไม่ได้ ตรวจว่าโฟลเดอร์ BA/hk50-band ยังอยู่ที่เดิม",perm:"ยังไม่ได้อนุญาตให้แอพนี้เรียกโปรแกรมบน Mac",cancelled:"ยังไม่ได้เลือกสายรัด ถ้าไม่เห็น HK50 ในรายการ ให้ปิดบลูทูธมือถือแล้วลองใหม่"};
const BandSync={api:null,ble:null,dev:null,install:null,inst:"unavailable",perm:"unavailable",busy:false,err:"",tried:0,
  auto:()=>lget("nf.bandauto",true),
  async init(){
    if(!window.claude){
      if(!navigator.bluetooth)return;
      try{this.ble=await import("./ble/read.js")}catch(e){return}
      this.dev=await this.ble.known();this.tick();setInterval(()=>this.tick(),3000);return schedule();
    }
    let d=null;try{d=window.claude&&claude.use?await claude.use("desktop"):null}catch(e){}
    if(!d)return;
    if(!d.fs){this.install=d.install;try{this.inst=await d.install.state()}catch(e){}schedule();return}
    this.api=d;d.app.dock.setIcon(nfIcon()).catch(()=>{});
    this.tick();setInterval(()=>this.tick(),3000);
  },
  async tick(){
    let p="unavailable";if(this.ble)p=this.dev?"granted":"prompt";else try{p=await this.api.permissions.state("full-access")}catch(e){}
    if(p!==this.perm){this.perm=p;schedule()}
    if(p==="granted"&&this.auto()&&!this.busy&&Store.ready()&&Date.now()-this.tried>(this.err?10:30)*6e4)this.run();
  },
  async run(){
    if(this.busy||!(this.api||this.ble)||!Store.ready())return;
    this.busy=true;this.err="";this.tried=Date.now();schedule();
    try{
      if(this.ble){const r=await this.ble.read(this.dev);this.dev=r.device;await importBand(r.text)}else{
      const r=await this.api.childProcess.exec(READER,{timeout:100000});
      const t=await this.api.fs.readFile(READER_OUT,"utf8").catch(()=>""),o=t?JSON.parse(t):{};
      if(!(o.at>=this.tried))throw new Error(r.code?"noreader":"none");
      if(o.error)throw new Error(o.error);
      await importBand(t)}
    }catch(e){const m=String(e&&e.message||"");this.err=BSERR[m]||(m.startsWith("EPERM")?BSERR.perm:"อ่านสายรัดไม่สำเร็จ ลองซิงก์ใหม่อีกครั้ง")}
    this.busy=false;if(this.ble)this.perm=this.dev?"granted":"prompt";else try{this.perm=await this.api.permissions.state("full-access")}catch(e){}
    schedule();
  },
  async press(){
    if(this.ble)return this.run();
    if(this.api){if(this.perm==="denied"){try{await this.api.permissions.manage()}catch(e){}return this.tick()}return this.run()}
    if(this.inst==="installed"&&this.install.open)return this.install.open().catch(()=>{});
    if(this.inst==="available"){try{const r=await this.install.request();if(r==="installed")this.inst=r}catch(e){toast("ติดตั้งไม่สำเร็จ ลองอีกครั้ง")}return schedule()}
    location.hash="band";
  },
  label(){return this.ble?(this.busy?"กำลังซิงก์…":this.dev?"ซิงก์เลย":"เชื่อมสายรัด"):this.api?(this.busy?"กำลังซิงก์…":this.perm==="denied"?"เปิดสิทธิ์":this.perm==="granted"?"ซิงก์เลย":"เริ่มซิงก์"):this.inst==="installed"&&this.install.open?"เปิดแอพ":this.inst==="available"?"ติดตั้งแอพ":"ดูวิธีเชื่อม"},
  note(){return this.err||(this.ble?(this.dev?(this.auto()?"ซิงก์เองทุก 30 นาทีขณะเปิดหน้านี้":"ปิดการซิงก์อัตโนมัติอยู่"):"กดเชื่อมแล้วเลือก HK50 ในรายการที่เบราว์เซอร์แสดง"):!window.claude?"เบราว์เซอร์นี้ต่อสายรัดไม่ได้ ซิงก์จาก Chrome บน Mac หรือ Android แล้วข้อมูลจะมาแสดงที่นี่":this.api?(this.perm==="granted"?(this.auto()?"ซิงก์เองทุก 30 นาทีขณะเปิดแอพนี้":"ปิดการซิงก์อัตโนมัติอยู่"):"กดเริ่มซิงก์แล้วอนุญาตหนึ่งครั้ง จากนั้นแอพอ่านสายรัดให้เอง"):this.inst==="unavailable"?"ข้อมูลอัปเดตเมื่อแอพ NINJA FIT บน Mac อ่านสายรัด":"ใช้แอพ NINJA FIT บน Mac แล้วข้อมูลจะเข้ามาเอง ไม่ต้องคัดลอกวาง")}
};
function nfIcon(){const c=document.createElement("canvas");c.width=c.height=256;const x=c.getContext("2d");x.fillStyle="#8EDB5E";x.beginPath();x.roundRect(16,16,224,224,52);x.fill();x.fillStyle="#0D1A05";x.font="800 112px Manrope,system-ui,sans-serif";x.textAlign="center";x.textBaseline="middle";x.fillText("NF",128,136);return c.toDataURL("image/png")}
/* Dark card shared by the Profile page and the band page. */
const bandCard=()=>{const i=bandInfo();return `<div class="pro"><span class="st">${svgI("band",1.7)}</span><div class="g"><b>สายรัด HK50</b><p class="${BandSync.err?"er":""}" role="status">${BandSync.note()}</p>${i.at?`<p><span>ซิงก์ล่าสุด</span> ${bandAt(i.at)}${i.battery!=null?` · <span>แบตเตอรี่</span> ${fmt(i.battery)}%`:""}</p>`:""}</div><button type="button" id="bsGo" ${BandSync.busy?"disabled":""}>${BandSync.label()}${svgI("caret")}</button></div>`};
const mountBandCard=v=>{$("#bsGo",v).onclick=()=>BandSync.press()};

/* Profile: the menu page */
VIEWS.profile={html(){
  const p=prof(),en=window.NF_LANG==="en",
    row=(h,ic,l,x="")=>`<a class="prow" href="${h}">${svgI(ic,1.7)}<span class="g">${l}</span>${x?`<span class="mut sm">${x}</span>`:""}${svgI("caret")}</a>`;
  return `<div class="phead"><a class="rb" href="#dashboard" aria-label="กลับหน้าหลัก">${svgI("back")}</a><h1>โปรไฟล์</h1><button class="rb" id="pFind" type="button" aria-label="ค้นหาเมนู" aria-expanded="false">${svgI("find")}</button></div>
  <input id="pQ" type="search" placeholder="ค้นหาเมนู" aria-label="ค้นหาเมนู" autocomplete="off" hidden>
  <a class="pcard" href="#settings"><span class="ava" aria-hidden="true">${esc((p.name||"N").trim().charAt(0).toUpperCase())}</span><span class="g"><b>${esc(p.name)}</b><span class="mut sm">${Store.mode==="firebase"?esc(Store.user.email||""):`${fmt(p.height)} ซม. · ${fmt(curWeight(),1)} กก.`}</span></span>${svgI("caret")}</a>
  ${bandCard()}
  <div class="plist">${row("#settings","user","ข้อมูลส่วนตัว")}${row("#body","scale","ร่างกาย")}${row("#coach","spark","โค้ช AI")}${row("#band","band","สายรัด")}
   ${BandSync.api||BandSync.ble?`<label class="prow">${svgI("sync",1.7)}<span class="g">ซิงก์สายรัดอัตโนมัติ</span><input type="checkbox" role="switch" class="sw" id="bsAuto" ${BandSync.auto()?"checked":""}></label>`:""}</div>
  <div class="plist">${row("#reminders","bell","การแจ้งเตือน")}${row("#history","clock","ประวัติการฝึก")}${row("#data","save","ข้อมูลและสำรองข้อมูล")}</div>
  <div class="plist"><button class="prow" id="pLang" type="button">${svgI("globe",1.7)}<span class="g">ภาษา</span><span class="mut sm">${en?"English":"ไทย"}</span>${svgI("caret")}</button><a class="prow" href="licenses.txt" target="_blank" rel="noopener">${svgI("info",1.7)}<span class="g">สัญญาอนุญาต</span>${svgI("caret")}</a></div>
  <p class="empty" id="pNone" hidden>ไม่พบเมนูนี้</p>`},
 mount(v){
  mountBandCard(v);
  $("#pLang",v).onclick=()=>window.setLang&&setLang(window.NF_LANG==="en"?"th":"en");
  const a=$("#bsAuto",v);if(a)a.onchange=()=>{lset("nf.bandauto",a.checked);a.blur();if(a.checked&&(BandSync.api||BandSync.dev))BandSync.run();render()};
  const q=$("#pQ",v),f=$("#pFind",v),go=()=>{const t=q.value.trim().toLowerCase();let n=0;$$(".prow",v).forEach(r=>{r.hidden=!!t&&!r.textContent.toLowerCase().includes(t);if(!r.hidden)n++});$$(".plist",v).forEach(l=>l.hidden=!$$(".prow",l).some(r=>!r.hidden));$(".pro",v).hidden=$(".pcard",v).hidden=!!t;$("#pNone",v).hidden=n>0};
  f.onclick=()=>{q.hidden=!q.hidden;f.setAttribute("aria-expanded",String(!q.hidden));if(q.hidden){q.value="";go()}else q.focus()};
  q.oninput=go;
 }};
VIEWS.band={html(){
  const n=bandDays().length;
  return `<h1 style="margin-bottom:12px">สายรัด</h1>
  ${bandCard()}
  <div class="card" style="margin-bottom:12px"><div class="row between"><h2>${n?"มีข้อมูลจากสายรัดแล้ว":"ยังไม่มีข้อมูลจากสายรัด"}</h2>${n?`<span class="chip"><span>เก็บไว้</span> ${n} <span>วัน</span></span>`:""}</div>
   ${n?`<div class="row"><a class="btn sm" href="#dashboard">ดูที่หน้าหลัก</a><button class="btn sm dan" id="bdDel" type="button">ลบข้อมูลสายรัดทั้งหมด</button></div>`:""}
   <p class="sm mut">สายรัดต่อได้ทีละเครื่อง และเก็บข้อมูลให้อ่านย้อนหลัง 7 วัน ซิงก์อย่างน้อยสัปดาห์ละครั้ง</p></div>
  <details class="card"><summary>วางข้อมูลเอง</summary>
   <p class="sm">1. เปิด<a href="${BAND_APP}" target="_blank" rel="noopener">แอพ HK50</a> ใน Chrome บน Mac แล้วเชื่อมต่อสายรัด<br>2. กด "ส่งเข้า NINJA FIT" เพื่อคัดลอกข้อมูล<br>3. กลับมาวางในช่องนี้ ระบบบันทึกให้ทันที</p>
   <div class="field"><label for="bdIn">วางข้อมูลที่นี่ (⌘V)</label><textarea id="bdIn" rows="2" autocomplete="off" spellcheck="false"></textarea></div>
   <p class="alert" id="bdErr" role="alert" hidden></p></details>
  <p class="xs mut" style="margin-top:12px">ชีพจรเป็นค่าที่สายรัดวัดเป็นระยะ ใช้ดูแนวโน้ม ไม่ใช่วินิจฉัยโรค แคลอรีจากสายรัดไม่ถูกนำไปรวมกับเป้าอาหาร</p>`},
 mount(v){
  mountBandCard(v);
  const box=$("#bdIn",v),err=$("#bdErr",v);
  box.oninput=async()=>{const t=box.value;if(!t.trim())return;err.hidden=true;
    try{readBand(t)}catch(e){err.textContent=e.message;err.hidden=false;return}
    box.value="";box.blur();
    try{const n=await importBand(t);toast(n?`บันทึกจากสายรัดแล้ว ${n} วัน`:"ข้อมูลล่าสุดอยู่แล้ว ไม่มีอะไรเปลี่ยน");render()}catch(e){/* Store.put already told the user */}};
  const del=$("#bdDel",v);if(del)del.onclick=()=>confirmIn("ลบข้อมูลสายรัดทั้งหมด?","ก้าวและชีพจรใน NINJA FIT จะถูกลบถาวร ข้อมูลในสายรัดและแอพ HK50 ไม่ถูกลบ","ลบ",async()=>{for(const k of Object.keys(S.band))await Store.del("band",k);await Store.del("settings","band")});
 }};

/* in-app reminders while open */
setInterval(()=>{if(!Store.ready())return;const n=new Date(),hm=`${pad(n.getHours())}:${pad(n.getMinutes())}`,R=rem(),shown=lget("nf.remshown",{}),dkey=today();
  for(const [k,r] of Object.entries(R)){if(!r.on)continue;let due=r.t===hm;
    if(k==="water"){const [h0,m0]=r.t.split(":").map(Number);due=n.getMinutes()===m0&&n.getHours()>=h0&&n.getHours()<=20&&(n.getHours()-h0)%2===0}
    if(k==="train")due=due&&NF.PROGRAM[n.getDay()].type==="train";
    if(k==="prog"){const d=Math.round((parseYmd(dkey)-parseYmd(prof().startDate))/DAY);due=due&&d>0&&d%28===0}
    const sk=k+dkey+hm;if(due&&!shown[sk]){shown[sk]=1;lset("nf.remshown",shown);toast("⏰ "+r.l)}}},30000);

/* boot */
route=ROUTES.has(location.hash.slice(1))?location.hash.slice(1):"dashboard";
if(session)tickLoop();
render();
Store.init();
BandSync.init();
}
