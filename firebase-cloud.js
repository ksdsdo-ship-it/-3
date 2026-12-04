// Firebase integration for the Учебное облако demo.
// Firebase web config is public by design; Firestore and Storage rules enforce access.
const SDK = 'https://www.gstatic.com/firebasejs/13.4.0/';
const [appSdk, authSdk, dbSdk, storageSdk] = await Promise.all([
  import(`${SDK}firebase-app.js`), import(`${SDK}firebase-auth.js`),
  import(`${SDK}firebase-firestore.js`), import(`${SDK}firebase-storage.js`)
]);
const { initializeApp } = appSdk;
const { getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } = authSdk;
const { getFirestore, doc, getDoc, setDoc, updateDoc, deleteDoc, collection, addDoc, getDocs, query, where, orderBy, limit, serverTimestamp } = dbSdk;
const { getStorage, ref, uploadBytes, getBlob, deleteObject } = storageSdk;

const CONFIG_KEY = 'uchebnoeFirebaseConfig';
const state = { app: null, auth: null, db: null, storage: null, user: null, profile: null, active: false, items: [] };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const toast = (s) => window.toast ? window.toast(s) : alert(s);
function ensureControls() {
  const top = document.querySelector('.top-actions');
  if (!top || document.getElementById('firebaseStatus')) return;
  const status = document.createElement('span'); status.id = 'firebaseStatus'; status.className = 'tag'; status.textContent = 'Демо-режим';
  const auth = document.createElement('button'); auth.id = 'firebaseAuthButton'; auth.className = 'secondary'; auth.textContent = 'Войти';
  const settings = document.createElement('button'); settings.id = 'firebaseSettingsButton'; settings.className = 'secondary'; settings.textContent = 'Настроить Firebase';
  top.prepend(status, auth, settings);
  auth.onclick = () => state.user ? signOut(state.auth) : showAuth();
  settings.onclick = showSettings;
  document.getElementById('roleSelect')?.addEventListener('change', e => {
    if (state.active) { e.target.value = state.profile?.role || 'student'; toast('Роль назначается администратором'); }
  });
  const note = document.createElement('div'); note.className = 'notice'; note.id = 'firebaseNotice';
  note.textContent = 'Для облачной работы подключите Firebase. До настройки доступны демонстрационные материалы.';
  document.querySelector('#view-api .panel')?.append(note);
}
function showDialog(title, body) {
  document.getElementById('firebaseDialog')?.remove();
  const wrap = document.createElement('div'); wrap.id = 'firebaseDialog'; wrap.className = 'modal-back open';
  wrap.innerHTML = `<div class="modal"><h2>${title}</h2>${body}<div class="modal-actions" style="margin-top:16px"><button class="secondary" id="firebaseCancel">Закрыть</button><button class="primary" id="firebaseSubmit">Сохранить</button></div></div>`;
  document.body.append(wrap); wrap.querySelector('#firebaseCancel').onclick = () => wrap.remove();
  return wrap;
}
function showSettings() {
  const saved = JSON.parse(localStorage.getItem(CONFIG_KEY) || '{}');
  const w = showDialog('Подключение Firebase', `<p>Вставьте конфигурацию веб-приложения Firebase. Она находится в настройках проекта → Ваши приложения → Конфигурация SDK.</p>
    <label>API key<input id="fbApiKey" value="${esc(saved.apiKey)}" autocomplete="off"></label>
    <label>Auth domain<input id="fbAuthDomain" value="${esc(saved.authDomain)}" placeholder="project-id.firebaseapp.com"></label>
    <label>Project ID<input id="fbProjectId" value="${esc(saved.projectId)}"></label>
    <label>Storage bucket<input id="fbBucket" value="${esc(saved.storageBucket)}" placeholder="project-id.firebasestorage.app"></label>
    <label>App ID<input id="fbAppId" value="${esc(saved.appId)}"></label>
    <p class="notice">Поля сохраняются только в этом браузере. Правила безопасности Firebase нужно опубликовать из файлов firebase/.</p>`);
  w.querySelectorAll('label').forEach(l => { l.style.cssText='display:block;font-size:12px;margin:10px 0 4px'; l.querySelector('input').style.cssText='display:block;width:100%;padding:9px;border:1px solid #dce2ec;border-radius:8px;margin-top:3px'; });
  w.querySelector('#firebaseSubmit').textContent = 'Подключить';
  w.querySelector('#firebaseSubmit').onclick = async () => {
    const cfg = { apiKey: w.querySelector('#fbApiKey').value.trim(), authDomain: w.querySelector('#fbAuthDomain').value.trim(), projectId: w.querySelector('#fbProjectId').value.trim(), storageBucket: w.querySelector('#fbBucket').value.trim(), appId: w.querySelector('#fbAppId').value.trim() };
    if (Object.values(cfg).some(x => !x)) return toast('Заполните все поля конфигурации');
    localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg)); w.remove(); await connect(cfg);
  };
}
function showAuth() {
  const w = showDialog('Вход в учебное облако', `<p>Создайте аккаунт или войдите. Новые аккаунты получают роль студента.</p>
    <label>Email<input id="fbEmail" type="email" autocomplete="username"></label>
    <label>Пароль<input id="fbPassword" type="password" autocomplete="current-password"></label>
    <div style="display:flex;gap:8px;margin-top:12px"><button class="secondary" id="fbRegister">Создать аккаунт</button><button class="primary" id="fbLogin">Войти</button></div>`);
  w.querySelector('#firebaseSubmit').remove(); w.querySelector('.modal-actions').style.justifyContent='flex-end';
  const values = () => [w.querySelector('#fbEmail').value.trim(), w.querySelector('#fbPassword').value];
  w.querySelector('#fbRegister').onclick = async () => { try { await createUserWithEmailAndPassword(state.auth,...values()); w.remove(); } catch(e) { toast(firebaseError(e)); } };
  w.querySelector('#fbLogin').onclick = async () => { try { await signInWithEmailAndPassword(state.auth,...values()); w.remove(); } catch(e) { toast(firebaseError(e)); } };
}
function firebaseError(e) { return ({'auth/invalid-credential':'Неверный email или пароль','auth/email-already-in-use':'Этот email уже зарегистрирован','auth/weak-password':'Пароль должен содержать не менее 6 символов','auth/invalid-email':'Проверьте email','permission-denied':'Firebase запретил действие. Проверьте правила доступа.'})[e.code] || e.message || 'Ошибка Firebase'; }
async function connect(cfg) {
  try {
    state.app = initializeApp(cfg, 'edu-cloud'); state.auth=getAuth(state.app); state.db=getFirestore(state.app); state.storage=getStorage(state.app); state.active=true;
    document.getElementById('firebaseStatus').textContent='Firebase подключён';
    document.getElementById('firebaseNotice').textContent='Облачный режим включён. Войдите в аккаунт, чтобы загрузить или открыть материалы.';
    onAuthStateChanged(state.auth, async user => {
      state.user=user; state.profile=null;
      if (user) {
        const profileRef=doc(state.db,'users',user.uid), snap=await getDoc(profileRef);
        if (!snap.exists()) { state.profile={name:user.displayName||user.email.split('@')[0],email:user.email,role:'student',createdAt:serverTimestamp()}; await setDoc(profileRef,state.profile); }
        else state.profile=snap.data();
        if(state.profile.role==='admin') await seedRoles();
        document.getElementById('firebaseAuthButton').textContent='Выйти';
        document.getElementById('firebaseNotice').textContent=`Вы вошли как ${state.profile.name} · роль: ${roleName(state.profile.role)}. Файлы читаются из Firebase Storage.`;
        const select=document.getElementById('roleSelect'); select.value=state.profile.role; select.disabled=true; select.setAttribute('aria-label','Роль аккаунта Firebase');
        document.getElementById('userName').textContent=state.profile.name; document.getElementById('avatar').textContent=roleInitials(state.profile.role);
        document.getElementById('uploadBtn').style.display=['teacher','admin'].includes(state.profile.role)?'inline-block':'none';
        await loadFiles(); await loadLogs(); if(state.profile.role==='admin') await renderUsers();
      } else {
        document.getElementById('firebaseAuthButton').textContent='Войти';
        document.getElementById('userName').textContent='Гость'; document.getElementById('avatar').textContent='Г';
        document.getElementById('roleSelect').disabled=true; document.getElementById('uploadBtn').style.display='none';
        state.items=[]; window.cloudReplaceFiles?.([]); await loadLogs();
      }
    });
  } catch(e) { state.active=false; toast(firebaseError(e)); }
}
function roleName(r) { return ({admin:'Администратор',teacher:'Преподаватель',student:'Студент'})[r]||'Студент'; }
function roleInitials(r) { return ({admin:'АД',teacher:'ПР',student:'СТ'})[r]||'СТ'; }
function mapFile(d) { const ext=(d.name.split('.').pop()||'PDF').toUpperCase(), types={PDF:['PDF','pdf'],PPTX:['PPT','ppt'],DOCX:['DOC','doc'],XLSX:['XLS','xls'],MP4:['VID','video']}; const [icon,tone]=types[ext]||['FILE','doc']; return {...d,id:d.id,type:ext,icon,tone,desc:d.description||'',tags:d.tags||[],owner:roleInitials(d.ownerRole||'teacher'),ownerName:d.ownerName||'Преподаватель',date:d.createdAt?.toDate?.().toLocaleDateString('ru-RU')||'Недавно',size:`${(Number(d.sizeBytes||0)/1048576).toFixed(1)} МБ`,shared:!!d.isShared}; }
async function loadFiles() {
  if(!state.user) return;
  const uid=state.user.uid, role=state.profile.role, col=collection(state.db,'files');
  const requests= role==='admin' ? [getDocs(col)] : [getDocs(query(col,where('isShared','==',true))),getDocs(query(col,where('ownerId','==',uid)))];
  try { const snaps=await Promise.all(requests), unique=new Map(); snaps.forEach(s=>s.forEach(d=>unique.set(d.id,{...d.data(),id:d.id}))); const rows=await Promise.all([...unique.values()].map(async f=>{const m=await getDoc(doc(state.db,'file_metadata',f.id));return {...f,...(m.exists()?m.data():{})}})); state.items=rows.map(mapFile); window.cloudReplaceFiles?.(state.items); }
  catch(e) { toast(firebaseError(e)); }
}
async function writeLog(fileId, action, name) { if(!state.user)return; try { await addDoc(collection(state.db,'access_logs'),{userId:state.user.uid,userEmail:state.user.email,fileId:fileId||null,fileName:name||'',action,createdAt:serverTimestamp()}); } catch(e) { console.error('access log:',e); } }
async function loadLogs() {
  const box=document.getElementById('allActivity'); if(!box)return;
  if(!state.user){ box.innerHTML='<div class="notice">Войдите в аккаунт, чтобы увидеть журнал действий.</div>'; return; }
  try { const c=collection(state.db,'access_logs'), q=state.profile.role==='admin'?query(c,orderBy('createdAt','desc'),limit(50)):query(c,where('userId','==',state.user.uid),orderBy('createdAt','desc'),limit(50));
    const snap=await getDocs(q); box.innerHTML=snap.docs.map(d=>{const x=d.data(), t=x.createdAt?.toDate?.().toLocaleString('ru-RU')||'Сейчас'; return `<div class="activity-row"><div class="activity-icon">${x.action==='upload'?'↑':x.action==='download'?'↓':x.action==='share'?'↗':'◉'}</div><div><strong>${esc(({upload:'Загрузка',download:'Скачивание',share:'Общий доступ',view:'Просмотр'})[x.action]||x.action)}</strong><small>${esc(x.fileName)} · ${esc(x.userEmail)}</small></div><time>${esc(t)}</time></div>`}).join('')||'<div class="notice">Записей пока нет.</div>';
  } catch(e) { box.innerHTML=`<div class="notice">Не удалось загрузить журнал: ${esc(firebaseError(e))}</div>`; }
}
async function upload(file) {
  if(!state.user) return showAuth(); if(!['teacher','admin'].includes(state.profile.role)) return toast('Загружать материалы могут преподаватель и администратор.');
  if(file.size>50*1024*1024) return toast('Максимальный размер файла — 50 МБ.');
  const ext=(file.name.split('.').pop()||'').toLowerCase(); if(!['pdf','pptx','docx','xlsx','mp4'].includes(ext)) return toast('Поддерживаются PDF, DOCX, PPTX, XLSX и MP4.');
  const id=crypto.randomUUID(), subject=document.getElementById('uploadSubject').value, path=`materials/${subject}/${id}/${file.name}`;
  try { const objectRef=ref(state.storage,path); await uploadBytes(objectRef,file,{contentType:file.type||'application/octet-stream',customMetadata:{ownerId:state.user.uid,fileId:id}});
    const record={name:file.name,subject,description:'Учебный материал',tags:[],ownerId:state.user.uid,ownerName:state.profile.name,ownerRole:state.profile.role,storagePath:path,sizeBytes:file.size,mimeType:file.type||'application/octet-stream',isShared:false,createdAt:serverTimestamp()};
    try { await setDoc(doc(state.db,'files',id),record); await setDoc(doc(state.db,'file_metadata',id),{fileId:id,name:file.name,subject,description:record.description,tags:record.tags,mimeType:record.mimeType,sizeBytes:file.size,createdAt:serverTimestamp()}); } catch(e) { await deleteObject(objectRef); try { await deleteDoc(doc(state.db,'files',id)); } catch {} throw e; }
    await writeLog(id,'upload',file.name); closeUpload(); document.getElementById('fileInput').value=''; await loadFiles(); await loadLogs(); toast('Файл сохранён в Firebase Storage');
  } catch(e) { toast(firebaseError(e)); }
}
async function download(id) {
  if(!state.user) return showAuth(); const f=state.items.find(x=>x.id===id); if(!f)return;
  try { const blob=await getBlob(ref(state.storage,f.storagePath)); const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=f.name; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),1000); await writeLog(id,'download',f.name); await loadLogs(); }
  catch(e) { toast(firebaseError(e)); }
}
async function toggleShare(id) { if(!state.user||!['teacher','admin'].includes(state.profile.role))return toast('Управлять общим доступом могут преподаватель и администратор.'); const f=state.items.find(x=>x.id===id); if(!f)return; try { await updateDoc(doc(state.db,'files',id),{isShared:!f.shared}); await writeLog(id,'share',f.name); await loadFiles(); toast(f.shared?'Доступ закрыт':'Материал открыт студентам'); } catch(e){toast(firebaseError(e));} }
async function renderUsers() {
  const panel=document.querySelector('#view-roles .panel'); if(!panel||document.getElementById('firebaseUsers'))return;
  const section=document.createElement('section'); section.id='firebaseUsers'; section.innerHTML='<h2 style="margin-top:24px">Аккаунты Firebase</h2><p class="panel-sub">Назначение ролей применяется правилами безопасности Firebase.</p><div id="firebaseUserRows">Загрузка…</div>'; panel.append(section);
  try {const snap=await getDocs(collection(state.db,'users')); document.getElementById('firebaseUserRows').innerHTML=snap.docs.map(d=>{const u=d.data();return `<div style="display:flex;align-items:center;gap:10px;padding:9px;border-bottom:1px solid #eee"><span style="flex:1">${esc(u.email||d.id)}</span><select data-uid="${esc(d.id)}"><option value="student" ${u.role==='student'?'selected':''}>Студент</option><option value="teacher" ${u.role==='teacher'?'selected':''}>Преподаватель</option><option value="admin" ${u.role==='admin'?'selected':''}>Администратор</option></select></div>`}).join('')||'Нет пользователей'; document.querySelectorAll('#firebaseUserRows select').forEach(s=>s.onchange=async()=>{try{await updateDoc(doc(state.db,'users',s.dataset.uid),{role:s.value});toast('Роль обновлена');if(s.dataset.uid===state.user.uid){state.profile.role=s.value;await loadFiles()}}catch(e){toast(firebaseError(e))}});}
  catch(e){document.getElementById('firebaseUserRows').textContent=firebaseError(e);}
}
async function seedRoles(){for(const [id,permissions] of Object.entries({admin:['read','upload','edit','share','manage_users','audit'],teacher:['read','upload','edit_own','share_own'],student:['read_shared','download_shared']})){try{await setDoc(doc(state.db,'roles',id),{roleName:roleName(id),permissions},{merge:true})}catch(e){console.error('seed roles:',e)}}}
window.cloudUpload=upload; window.cloudDownload=download; window.cloudToggleShare=toggleShare; window.cloudReload=()=>{loadFiles();loadLogs()}; window.cloudConfigured=()=>state.active;
ensureControls(); const saved=localStorage.getItem(CONFIG_KEY); if(saved) connect(JSON.parse(saved));
