/* PMSync: keeps the dashboard's personal data (tasks, follow-ups) in Firebase per signed-in user,
   so it is the same on every device. Without a Firebase config the pages fall back to this browser's storage. */
(function(){
  const V='10.12.2';
  const SDK=['firebase-app-compat','firebase-auth-compat','firebase-firestore-compat'].map(n=>'https://www.gstatic.com/firebasejs/'+V+'/'+n+'.js');
  let auth=null,db=null,user=null,started=null,firstState=null;
  const subs=[];
  const load=src=>new Promise((res,rej)=>{const s=document.createElement('script');s.src=src;s.onload=res;s.onerror=()=>rej(new Error('sdk'));document.head.appendChild(s)});
  function ready(){return !!(window.PM_FIREBASE_CONFIG&&window.PM_FIREBASE_CONFIG.apiKey)}
  function start(){
    if(started)return started;
    started=(async()=>{
      if(!ready())return false;
      for(const s of SDK)await load(s);
      firebase.initializeApp(window.PM_FIREBASE_CONFIG);
      auth=firebase.auth();db=firebase.firestore();
      try{db.enablePersistence({synchronizeTabs:true}).catch(()=>{})}catch(e){}
      firstState=new Promise(res=>{let done=false;auth.onAuthStateChanged(u=>{user=u;subs.forEach(f=>{try{f(u)}catch(e){}});if(!done){done=true;res(u)}})});
      try{await auth.getRedirectResult()}catch(e){}
      return true;
    })().catch(()=>false);
    return started;
  }
  async function currentUser(){if(!(await start()))return null;return firstState}
  function onUser(f){subs.push(f);if(firstState)firstState.then(()=>f(user))}
  async function signIn(){await start();const p=new firebase.auth.GoogleAuthProvider();try{await auth.signInWithPopup(p)}catch(e){if(e&&/popup/.test(e.code||''))return auth.signInWithRedirect(p);throw e}}
  async function signOut(){if(auth)await auth.signOut()}
  function col(name){if(!user)throw new Error('signed-out');return db.collection('users').doc(user.uid).collection(name)}
  /* A small account strip any page can place: shows sign-in, or who is signed in. */
  function mountBar(el,what){
    if(!el)return;
    if(!ready()){el.hidden=true;return}
    el.hidden=false;
    const paint=u=>{
      el.innerHTML='';
      const p=document.createElement('span');
      const b=document.createElement('button');b.type='button';b.className='sync-btn';
      if(u){p.textContent='متزامن بين أجهزتك بحساب '+(u.email||u.displayName||'');b.textContent='تسجيل الخروج';b.onclick=()=>signOut()}
      else{p.textContent='سجّل دخولك عشان '+what+' تتزامن بين الكمبيوتر والجوال.';b.textContent='تسجيل الدخول بحساب Google';b.onclick=()=>signIn().catch(err=>{p.textContent='تعذّر تسجيل الدخول ('+((err&&err.code)||'خطأ')+').'})}
      el.append(p,b);
    };
    paint(null);onUser(paint);start();
  }
  window.PMSync={ready,start,currentUser,onUser,signIn,signOut,col,mountBar,get user(){return user}};
})();
