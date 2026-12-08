/* WILD LIFE 5.5.0 — account UI. Native bridge exposes only display state, never tokens. */
(() => {
  'use strict';
  if (!window.WildAccount || window.wildAccountChanged) return;
  const bridge = window.WildAccount;
  const style = document.createElement('style');
  style.textContent = `
#app.new54 .wlAccountStart { display:flex;align-items:center;justify-content:center;gap:6px;margin:2px auto 0;max-width:100%; }
#app.new54 .wlAccountStart .g54 { min-height:26px;padding:3px 10px;font-size:11px;width:auto; }
#app.new54 .wlAccountStart small {font-size:9px;color:#e4cfad;line-height:1.15;}
#app.new54 .wlCompactAccount551 {width:100%;min-height:32px;text-align:left;}\n#app.new54 .wlCompactAccount551.wlConnected551 {color:#a7e7a1;}\n#app.new54 .wlAccountPanel {display:grid;gap:4px;}
#app.new54 .wlAccountPanel .wlAccountRow {display:flex;justify-content:space-between;align-items:center;gap:6px;min-width:0;}
#app.new54 .wlAccountPanel small {overflow-wrap:anywhere;color:#d9c5a7;}
#wlAccountDialog {box-sizing:border-box;width:min(91vw,390px);max-height:85dvh;overflow:auto;padding:17px;border:1px solid #bf9558;border-radius:15px;color:#ffe6b8;background:radial-gradient(ellipse at top right,#4a2b20,#140e15 70%);box-shadow:0 15px 50px #000b;}
#wlAccountDialog::backdrop {background:#000b;}
#wlAccountDialog h2 {font:700 23px Georgia,serif;margin:0 0 12px;color:#f4d18a;}
#wlAccountDialog p {font-size:13px;line-height:1.4;margin:8px 0;overflow-wrap:anywhere;}
#wlAccountDialog .wlAccountActions {display:grid;gap:8px;margin-top:14px;}
#wlAccountDialog button {min-height:39px;padding:8px 12px;border:1px solid #a97b40;border-radius:8px;color:#fff1d1;background:linear-gradient(#503926,#21160f);font-weight:700;box-shadow:inset 0 1px 1px #e6bd6750;}
#wlAccountDialog button:disabled {opacity:.55;}
#wlAccountDialog [hidden] {display:none!important;}
#wlAccountDialog .wlPrimary {background:linear-gradient(#af7c30,#634018);}
\n#wlGoogleReward550{box-sizing:border-box;width:min(88vw,340px);text-align:center;color:#ffe6ad;background:radial-gradient(ellipse at top,#53351a,#171017 70%);border:2px solid #cda351;border-radius:18px;padding:26px 18px;box-shadow:0 0 35px #d59a493d;}\n#wlGoogleReward550::backdrop{background:#000b;}\n#wlGoogleReward550 h2{font:700 24px Georgia,serif;color:#f5d68c;margin:16px 0 6px;}\n#wlGoogleReward550 strong{display:block;font-size:32px;color:#ffdb75;text-shadow:0 2px 12px #c48a45;}\n#wlGoogleReward550 .wlRewardBalance550{font-size:18px;color:#ffdb75;font-weight:700;}\n#wlGoogleReward550 p{font-size:14px;margin:12px 0 20px;}\n#wlGoogleReward550 button{width:100%;min-height:44px;border:1px solid #edc16a;border-radius:9px;background:linear-gradient(#a87b35,#5b361a);color:#fff1c9;font-weight:700;}\n.wlRewardCoin550{display:grid;place-items:center;width:84px;height:84px;margin:auto;border:5px double #ffe3a0;border-radius:50%;background:radial-gradient(#f6d57e,#ae691c);color:#744615;font:700 45px Georgia,serif;box-shadow:0 0 25px #d8a04888;animation:wlRewardPop550 .65s ease-out both;}\n@keyframes wlRewardPop550{from{opacity:0;transform:scale(.4) rotate(-20deg)}to{opacity:1;transform:scale(1) rotate(0)}}\n@media(prefers-reduced-motion:reduce){.wlRewardCoin550{animation:none;}}\n`;
  document.head.append(style);
  // Reward presentation is only called after validated local balance application.
  window.wildShowGoogleReward=function(amount,balance){
    if(amount!==100||!Number.isSafeInteger(balance)||balance<100||document.getElementById('wlGoogleReward550'))return;
    const dialog=document.createElement('dialog');
    dialog.id='wlGoogleReward550';
    dialog.setAttribute('aria-labelledby','wlGoogleRewardTitle550');
    dialog.innerHTML='<div class="wlRewardCoin550" aria-hidden="true">W</div><h2 id="wlGoogleRewardTitle550">ВІТАЄМО!</h2><strong>+100 МОНЕТ</strong><p>Нагорода за прив’язку Google-акаунта</p><p class="wlRewardBalance550">Баланс: <span data-wl-reward-balance></span></p><button type="button">Чудово!</button>';
    const counter=dialog.querySelector('[data-wl-reward-balance]');
    const format=n=>n.toLocaleString('uk-UA');
    const reduced=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
    counter.textContent=format(reduced?balance:balance-amount);
    let animation=0,start=null;
    const tick=now=>{
      if(!dialog.isConnected)return;
      if(start===null)start=now;
      const progress=Math.min(1,Math.max(0,(now-start)/900));
      counter.textContent=format(balance-amount+Math.round(amount*(1-Math.pow(1-progress,3))));
      if(progress<1)animation=requestAnimationFrame(tick);
    };
    dialog.addEventListener('close',()=>{if(animation)cancelAnimationFrame(animation);},{once:true});
    dialog.querySelector('button').onclick=()=>dialog.close();
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    document.body.append(dialog);
    try{dialog.showModal();if(!reduced&&typeof requestAnimationFrame==='function')animation=requestAnimationFrame(tick);else counter.textContent=format(balance);}catch(_){dialog.remove();}
  };

  function state() {
    try { return JSON.parse(bridge.getState()); } catch (_) { return {connected:false,busy:false}; }
  }
  function rewardTransferReady(a) {
    try {
      return typeof bridge.rewardTransferAvailable==='function' && bridge.rewardTransferAvailable()===true &&
        typeof bridge.transferGoogleReward==='function' && a.connected && !a.busy &&
        a.walletAvailable && Number(a.walletBalance)>=100 && a.cloudAvailable &&
        Number.isSafeInteger(a.cloudRevision) && a.cloudRevision>0 &&
        a.cloudPreviewRevision===a.cloudRevision && Number(a.cloudPreviewLevel)>0;
    } catch (_) { return false; }
  }
  const SAVE_KEY='wildlife1', RECOVERY_KEY='wildlife1.pre-cloud-restore';
  const UNDO_KEY='wildlife1.pre-local-rollback';
  let restoreRequest=null;
  function readInsurance(){
    try{
      const raw=localStorage.getItem(RECOVERY_KEY);
      const copy=JSON.parse(raw||'null');
      if(!copy||copy.schema!==1||!Object.hasOwn(copy,'previous'))return null;
      if(copy.previous!==null){
        if(typeof copy.previous!=='string'||new TextEncoder().encode(copy.previous).length>262144)return null;
        const data=JSON.parse(copy.previous);
        if(!data||typeof data!=='object'||Array.isArray(data)||!Number.isSafeInteger(data.level)||data.level<1||
          !(data.hero===null||(Number.isInteger(data.hero)&&data.hero>=0&&data.hero<=5)))return null;
        // Reject dangerous object keys from a damaged local backup.
        const inspect=(v,d=0)=>{
          if(d>24)throw new Error('depth');
          if(v&&typeof v==='object')for(const k of Object.keys(v)){
            if(['__proto__','constructor','prototype'].includes(k))throw new Error('key');
            inspect(v[k],d+1);
          }
        };
        inspect(data);
      }
      return {raw,previous:copy.previous};
    }catch(_){return null;}
  }
  function rollbackLocal(p,dialog){
    if(rewardPending()||paidXpBlocked()||adRewardBlocked()){restoreMessage(dialog,'Спочатку завершіть отримання незавершеної нагороди.');return;}
    let wrote=false;
    const previousSave=save;
    try{
      const copy=readInsurance();
      if(!copy||copy.raw!==p.insurance||localStorage.getItem(SAVE_KEY)!==p.raw||JSON.stringify(s)!==p.live)throw new Error('changed');
      if(copy.previous===p.raw||!paidXpCanRestore(copy.previous,state().accountId,true)||!adRewardCanRestore(copy.previous,state().accountId,true))throw new Error('Unsafe rollback');
      const before=JSON.stringify({schema:1,savedAt:new Date().toISOString(),previous:p.raw});
      localStorage.setItem(UNDO_KEY,before);
      if(localStorage.getItem(UNDO_KEY)!==before)throw new Error('backup');
      if(copy.previous===null)localStorage.removeItem(SAVE_KEY);
      else localStorage.setItem(SAVE_KEY,copy.previous);
      wrote=true;
      if(localStorage.getItem(SAVE_KEY)!==copy.previous)throw new Error('write');
      save=function(){};
      window.location.reload();
    }catch(_){
      save=previousSave;
      if(wrote){
        try{
          if(p.raw===null)localStorage.removeItem(SAVE_KEY);
          else localStorage.setItem(SAVE_KEY,p.raw);
          if(localStorage.getItem(SAVE_KEY)!==p.raw)throw new Error();
        }catch(_){
          restoreMessage(dialog,'Не вдалося повернути поточний стан. Обидві страхові копії збережено; не перезапускайте гру.');
          return;
        }
      }
      restoreMessage(dialog,'Повернення скасовано: локальні дані змінилися або сховище недоступне.');
    }
  }
  function validRestore(raw,level){
    if(typeof raw!=='string'||new TextEncoder().encode(raw).length>262144) throw new Error('size');
    const data=JSON.parse(raw);
    const integer=n=>Number.isSafeInteger(n)&&n>=0;
    if(!data||typeof data!=='object'||Array.isArray(data)||!integer(data.hero)||data.hero>5||
       !integer(data.level)||data.level<1||data.level!==level) throw new Error('core');
    const schema=data.xpSchema550;
    if(schema!==undefined&&schema!==null&&schema!==0&&schema!==1) throw new Error('XP schema');
    const xpTracks=schema===1?5:3;
    if(data.v2!==true||!Array.isArray(data.catXP)||data.catXP.length!==xpTracks||!data.catXP.every(integer)||!['counts','specialAt'].every(k=>Array.isArray(data[k])&&data[k].length===3&&data[k].every(integer))) throw new Error('progress');
    if(!integer(data.coins)||!integer(data.xp)||!integer(data.correct)) throw new Error('numbers');
    // Knowledge statistics retain their separate two-discipline structure.
    if(data.knowledge550!==undefined){
      const k=data.knowledge550;
      if(!k||typeof k!=='object'||Array.isArray(k))throw new Error('knowledge');
      for(const key of ['xp','correct','wrong','total','frac']){
        if(!Array.isArray(k[key])||k[key].length!==2||!k[key].every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0))throw new Error('knowledge '+key);
      }
      if(!Array.isArray(k.stock)||k.stock.length!==8||!k.stock.every(integer))throw new Error('knowledge stock');
    }
    // The historical game renderer interpolates save fields into HTML. Reject
    // markup and executable attribute delimiters instead of trusting cloud JSON.
    function check(value,depth=0){
      if(depth>24) throw new Error('depth');
      if(value===null||typeof value==='boolean') return;
      if(typeof value==='number'){if(!Number.isFinite(value)||Math.abs(value)>Number.MAX_SAFE_INTEGER) throw new Error('number');return;}
      if(typeof value==='string'){if(/[<>"'`\\\u0000-\u001f]/.test(value)) throw new Error('text');return;}
      if(typeof value!=='object') throw new Error('type');
      for(const key of Object.keys(value)){
        if(!Array.isArray(value)&&(!/^[a-zA-Z0-9_-]+$/.test(key)||['__proto__','prototype','constructor'].includes(key))) throw new Error('key');
        check(value[key],depth+1);
      }
    }
    check(data);
    return data;
  }
  function restoreMessage(dialog,message){
    const el=dialog.querySelector('[data-wl-message]');el.textContent=message;el.hidden=false;
  }
  window.wildReceiveCloudRestore=function(revision,raw){
    const request=restoreRequest;restoreRequest=null;
    const dialog=document.getElementById('wlAccountDialog'), a=state();
    if(!request||!dialog||!dialog.open||a.busy||!a.connected||a.email!==request.email||
       revision!==request.revision||a.cloudRevision!==revision) return;
    const recovery=paidXpRecovery(a),adRecovery=adRewardRecovery(a);
    if(rewardPending()||(paidXpBlocked()&&!recovery)||(adRewardBlocked(a)&&!adRecovery)){restoreMessage(dialog,'Спочатку завершіть отримання незавершеної нагороди.');return;}
    let wrote=false;
    const previousSave=save;
    try {
      validRestore(raw,request.level);
      if(!paidXpCanRestore(raw,a.accountId)||!adRewardCanRestore(raw,a.accountId))throw new Error('Unsafe reward restore');
      if(localStorage.getItem(SAVE_KEY)!==request.previous||JSON.stringify(s)!==request.live) throw new Error('local changed');
      const insurance=JSON.stringify({schema:1,savedAt:new Date().toISOString(),previous:request.previous});
      localStorage.setItem(RECOVERY_KEY,insurance);
      if(localStorage.getItem(RECOVERY_KEY)!==insurance) throw new Error('insurance');
      localStorage.setItem(SAVE_KEY,raw);wrote=true;
      if(localStorage.getItem(SAVE_KEY)!==raw) throw new Error('write');
      if(recovery){
        localStorage.removeItem(paidXpKey(recovery.owner));
        if(localStorage.getItem(paidXpKey(recovery.owner))!==null)throw new Error('XP recovery journal');
      }
      if(adRecovery){localStorage.removeItem(adKey(adRecovery.owner));if(localStorage.getItem(adKey(adRecovery.owner))!==null)throw new Error('Ad recovery journal');}
      // Stop pending game callbacks from writing the old in-memory state before reload.
      save=function(){};
      window.location.reload();
    } catch (_) {
      save=previousSave;
      if(wrote){
        try {
          if(recovery)paidXpJournal(recovery);
          if(adRecovery)adJournal(adRecovery);
          if(request.previous===null)localStorage.removeItem(SAVE_KEY);
          else localStorage.setItem(SAVE_KEY,request.previous);
          if(localStorage.getItem(SAVE_KEY)!==request.previous)throw new Error();
        }catch(_){
          restoreMessage(dialog,'Не вдалося повернути локальні дані. Страхова копія збережена; не перезапускайте гру.');
          return;
        }
      }
      restoreMessage(dialog,'Відновлення скасовано: дані несумісні, прогрес змінився або сховище недоступне.');
    }
  };
  function open() {
    let dialog = document.getElementById('wlAccountDialog');
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.id = 'wlAccountDialog';
      dialog.innerHTML = '<h2>Акаунт WILD LIFE</h2><p data-wl-status></p><p data-wl-email></p><p data-wl-wallet hidden></p><p data-wl-cloud hidden></p><p data-wl-message role="status"></p><p>Ігровий прогрес зберігається на цьому пристрої. Хмарна копія створюється вручну. Відновлення замінює локальний прогрес після підтвердження та створення страхової копії. Серверні монети поки відображаються окремо від ігрових. Вхід не є обов’язковим.</p><div class="wlAccountActions"><button type="button" class="wlPrimary" data-wl-action></button><button type="button" data-wl-backup hidden>Зберегти прогрес у хмару</button><button type="button" data-wl-preview hidden>Перевірити хмарну копію</button><p data-wl-preview-info hidden></p><button type="button" data-wl-reward-transfer hidden>Перенести бонус Google +100</button><button type="button" data-wl-prepare hidden>Підготувати копію до відновлення</button><button type="button" data-wl-restore hidden>Відновити прогрес</button><button type="button" data-wl-undo hidden>Повернути попередній локальний прогрес</button><p data-wl-confirm-note hidden></p><button type="button" data-wl-confirm hidden>Підтвердити збереження</button><button type="button" data-wl-cancel hidden>Скасувати збереження</button><button type="button" data-wl-delete style="color:#ffb5b5">Запит на видалення акаунта</button><button type="button" data-wl-close>Продовжити гру</button></div>';
      dialog.querySelector('[data-wl-action]').onclick = () => {cancelBackup();const a=state(); if(!a.busy) a.connected?bridge.signOut():bridge.signIn();};
      let pendingBackup=null;
      function cancelBackup(){
        pendingBackup=null;restoreRequest=null;
        for(const key of ['confirm-note','confirm','cancel']) dialog.querySelector('[data-wl-'+key+']').hidden=true;
      }
      dialog.addEventListener('close',cancelBackup);
      dialog.querySelector('[data-wl-cancel]').onclick=cancelBackup;
      dialog.querySelector('[data-wl-confirm]').onclick=()=>{
        const p=pendingBackup,a=state();
        cancelBackup();
        if(!p||a.busy)return;
        if(rewardPending()||(paidXpBlocked()&&!(p.restore&&paidXpRecovery(a)))||(adRewardBlocked(a)&&!(p.restore&&adRewardRecovery(a)))){restoreMessage(dialog,'Спочатку завершіть отримання незавершеної нагороди.');return;}
        if(p.undo){rollbackLocal(p,dialog);return;}
        if(p.reward){
          try {
            if(!rewardTransferReady(a)||a.email!==p.email||a.cloudRevision!==p.revision||
               localStorage.getItem(SAVE_KEY)!==p.raw||JSON.stringify(s)!==p.live) throw new Error('changed');
            bridge.transferGoogleReward(p.revision,p.raw);
          } catch (_) {restoreMessage(dialog,'Перенесення скасовано: стан гри або акаунта змінився.');}
          return;
        }
        if(!a.connected || !a.cloudAvailable || a.email!==p.email || Number(a.cloudRevision)!==p.revision) return;
        try {
          if(localStorage.getItem('wildlife1')!==p.raw) throw new Error();
        } catch (_) {
          const msg=dialog.querySelector('[data-wl-message]');
          msg.hidden=false; msg.textContent='Прогрес змінився. Повторіть збереження.';
          return;
        }
        if(p.restore){
          if(!a.cloudRestoreReady||typeof bridge.deliverPreparedRestore!=='function'||JSON.stringify(s)!==p.live) return;
          restoreRequest={previous:p.raw,live:p.live,revision:p.revision,level:p.level,email:p.email};
          bridge.deliverPreparedRestore(p.revision);
        } else bridge.backupLocalGame(p.raw,p.revision);
      };
      dialog.querySelector('[data-wl-undo]').onclick=()=>{
        cancelBackup();if(state().busy)return;
        try{
          const copy=readInsurance(),raw=localStorage.getItem(SAVE_KEY);
          if(!copy||copy.previous===raw)return;
          pendingBackup={undo:true,insurance:copy.raw,raw,live:JSON.stringify(s)};
          const note=dialog.querySelector('[data-wl-confirm-note]');
          note.textContent='Повернути локальний стан до останнього хмарного відновлення? Поточний стан буде замінено, але окрему копію буде збережено на телефоні. Серверні дані не зміняться.';
          note.hidden=false;
          const yes=dialog.querySelector('[data-wl-confirm]'),no=dialog.querySelector('[data-wl-cancel]');
          yes.textContent='Підтвердити повернення';no.textContent='Скасувати';yes.hidden=false;no.hidden=false;
        }catch(_){restoreMessage(dialog,'Не вдалося прочитати страхову копію.');}
      };
      dialog.querySelector('[data-wl-restore]').onclick = () => {
        cancelBackup();const a=state();
        if(!a.connected||a.busy||!a.cloudRestoreReady||!a.cloudAvailable||a.cloudPreviewRevision!==a.cloudRevision||typeof bridge.deliverPreparedRestore!=='function')return;
        try{
          pendingBackup={restore:true,raw:localStorage.getItem(SAVE_KEY),live:JSON.stringify(s),revision:a.cloudRevision,level:a.cloudPreviewLevel,email:a.email};
          const note=dialog.querySelector('[data-wl-confirm-note]');
          note.textContent='Відновити рівень '+a.cloudPreviewLevel+'? Поточний прогрес буде замінено; перед цим створимо локальну страхову копію. Серверний гаманець не зміниться.';
          note.hidden=false;
          const yes=dialog.querySelector('[data-wl-confirm]'),no=dialog.querySelector('[data-wl-cancel]');
          yes.textContent='Підтвердити відновлення';no.textContent='Скасувати';yes.hidden=false;no.hidden=false;
        }catch(_){restoreMessage(dialog,'Не вдалося прочитати локальний прогрес.');}
      };
      dialog.querySelector('[data-wl-prepare]').onclick = () => {
        cancelBackup();const a=state();
        if(a.connected&&!a.busy&&a.cloudAvailable&&Number.isSafeInteger(a.cloudRevision)&&a.cloudRevision>0&&a.cloudPreviewRevision===a.cloudRevision&&typeof bridge.prepareCloudRestore==='function') bridge.prepareCloudRestore(a.cloudRevision);
      };
      dialog.querySelector('[data-wl-reward-transfer]').onclick=()=>{
        cancelBackup();const a=state();
        if(!rewardTransferReady(a))return;
        try{
          const raw=localStorage.getItem(SAVE_KEY);
          validRestore(raw,a.cloudPreviewLevel);
          pendingBackup={reward:true,raw,live:JSON.stringify(s),revision:a.cloudRevision,email:a.email};
          const note=dialog.querySelector('[data-wl-confirm-note]');
          note.textContent='Перенести одноразовий бонус +100 монет у перевірену хмарну копію? Спочатку переконайтеся, що вона містить актуальний прогрес. Після перенесення перевірте та відновіть копію вручну. Локальний баланс автоматично не зміниться.';
          note.hidden=false;
          const yes=dialog.querySelector('[data-wl-confirm]'),no=dialog.querySelector('[data-wl-cancel]');
          yes.textContent='Підтвердити перенесення';no.textContent='Скасувати';yes.hidden=false;no.hidden=false;
        }catch(_){restoreMessage(dialog,'Спочатку збережіть актуальний прогрес та перевірте хмарну копію.');}
      };
      dialog.querySelector('[data-wl-preview]').onclick = () => {
        cancelBackup();const a=state();
        if(a.connected&&!a.busy&&typeof bridge.previewCloudSave==='function') bridge.previewCloudSave();
      };
      dialog.querySelector('[data-wl-backup]').onclick = () => {
        cancelBackup();
        const a=state();
        if(!a.connected || a.busy || !a.cloudAvailable || typeof bridge.backupLocalGame!=='function') return;
        const revision=Number(a.cloudRevision);
        if(!Number.isSafeInteger(revision)||revision<0) return;
        let raw;
        try {
          raw=localStorage.getItem('wildlife1');
          const data=JSON.parse(raw||'null');
          if(!data || typeof data!=='object' || data.hero==null) throw new Error('no hero');
          // A backup must pass the same validation as a later restore.
          validRestore(raw,data.level);
        } catch (_) {
          const msg=dialog.querySelector('[data-wl-message]');
          msg.hidden=false; msg.textContent='Не вдалося створити копію: спочатку створіть персонажа або перевірте сумісність локальних даних. Наявну хмарну копію не змінено.';
          return;
        }
        const question=revision>0?'Замінити хмарну копію (версія '+revision+') поточним прогресом цього телефону? Попередню копію буде втрачено.':'Створити хмарну копію поточного прогресу?';
        pendingBackup={raw,revision,email:a.email};
        dialog.querySelector('[data-wl-confirm]').textContent='Підтвердити збереження';
        dialog.querySelector('[data-wl-cancel]').textContent='Скасувати збереження';
        const note=dialog.querySelector('[data-wl-confirm-note]');
        note.textContent=question;note.hidden=false;
        dialog.querySelector('[data-wl-confirm]').hidden=false;
        dialog.querySelector('[data-wl-cancel]').hidden=false;
      };
      const deletionButton=dialog.querySelector('[data-wl-delete]');
      deletionButton.hidden=typeof bridge.openAccountDeletion!=='function';
      deletionButton.onclick=()=>{
        if(typeof bridge.openAccountDeletion!=='function')return;
        cancelBackup();
        bridge.openAccountDeletion();
      };
      dialog.querySelector('[data-wl-close]').onclick = () => dialog.close();
      document.body.append(dialog);
    }
    refresh();
    if (!dialog.open) dialog.showModal();
  }
  // Automatic free reward candidate. Gate stays disabled until rollout.
  let autoInFlight=null,autoAttempted='',autoRetryAt=0,autoRetryCount=0,autoRewardMessage='';
  function scheduleAutomaticRetry(){
    autoInFlight=null;
    if(autoRetryCount>=3)return;
    autoRetryAt=Date.now()+Math.min(30000,2000*Math.pow(2,autoRetryCount++));
    autoAttempted='';
    setTimeout(()=>{try{tryAutomaticReward(state());}catch(_){}},Math.max(0,autoRetryAt-Date.now()));
  }
  function autoEnabled(){
    return typeof bridge.automaticRewardAvailable==='function'&&bridge.automaticRewardAvailable()===true&&
      typeof bridge.requestAutomaticReward==='function'&&!!window.WildRewardJournal;
  }
  function rewardPending(){
    if(!autoEnabled())return false;
    try{return !!window.WildRewardJournal.read(localStorage);}catch(_){return true;}
  }
  function tryAutomaticReward(a){
    if(!autoEnabled()||!a.connected||a.busy||!a.accountId||autoInFlight||Date.now()<autoRetryAt||paidXpBlocked()||adRewardBlocked(a))return;
    try{
      const journal=window.WildRewardJournal;
      let p=journal.read(localStorage);
      if(p&&p.account!==a.accountId)return;
      if(!p){
        if(!a.walletAvailable||Number(a.walletBalance)<100||!a.cloudAvailable||!Number.isSafeInteger(a.cloudRevision)||a.cloudRevision<0)return;
        const raw=localStorage.getItem(SAVE_KEY);
        if(!raw||!s||s.hero==null||JSON.stringify(s)!==raw)return;
        validRestore(raw,s.level);
        if(s.googleRewardDelivery&&s.googleRewardDelivery.account===a.accountId)return;
        const attempt=a.accountId+':'+a.cloudRevision;
        if(autoAttempted===attempt)return;
        p=journal.begin(localStorage,a.accountId,crypto.randomUUID(),a.cloudRevision);
      }
      // Resume an interrupted journal creation before sending the first request.
      if(!p.lineage||!s.googleRewardPending){
        if(JSON.stringify(s)!==localStorage.getItem(SAVE_KEY))return;
        const local=journal.attachLineage(localStorage,a.accountId);
        s.googleRewardPending=local.googleRewardPending;
        p=journal.read(localStorage);
      }
      const key=p.account+':'+p.delivery;
      if(autoAttempted===key)return;
      autoAttempted=key;autoInFlight=p;
      bridge.requestAutomaticReward(p.account,p.delivery,p.revision,p.raw);
    }catch(_){autoInFlight=null;}
  }
  window.wildReceiveAutomaticReward=function(raw){
    const p=autoInFlight;autoInFlight=null;
    if(!p||!autoEnabled())return;
    try{
      const a=state(),response=JSON.parse(raw);
      if(!a.connected||a.accountId!==p.account||response.accountId!==p.account||response.deliveryId!==p.delivery)return;
      if(response.status!=='delivered'){
        const messages={already_received:'Бонус Google вже був отриманий цим акаунтом.',save_conflict:'Бонус очікує: хмарна копія відрізняється від локального прогресу. Дані не змінено.',recovery_required:'Бонус очікує безпечного відновлення. Локальний прогрес не змінено.'};
        autoRewardMessage=messages[response.status]||'Не вдалося підтвердити бонус Google.';
        if(response.status==='save_conflict'){
          // Server confirmed no transfer; permit a fresh operation only after cloud revision changes.
          window.WildRewardJournal.releaseConflict(localStorage,p.account,p.delivery,response);
          delete s.googleRewardPending;
          autoAttempted=p.account+':'+a.cloudRevision;
        }
        if(response.status==='already_received'){
          // A different operation has consumed the one-time server reward.
          window.WildRewardJournal.releaseConflict(localStorage,p.account,p.delivery,response);
          delete s.googleRewardPending;
          autoAttempted=p.account+':'+a.cloudRevision;
        }
        return;
      }
      const current=localStorage.getItem(SAVE_KEY);
      if(JSON.stringify(s)!==current){autoRewardMessage='Бонус очікує: локальний прогрес змінився. Дані не перезаписано.';return;}
      const recovery=window.WildRewardJournal.recoveryState(localStorage,p.account,response);
      if(recovery==='unverified'){
        autoRewardMessage='Бонус очікує: потрібне безпечне відновлення. Поточний прогрес збережено.';
        return;
      }
      validRestore(JSON.stringify(response.payload),JSON.parse(p.raw).level);
      const result=recovery==='conflict'?window.WildRewardJournal.recoverProgress(localStorage,p.account,response):window.WildRewardJournal.apply(localStorage,p.account,response);
      // Update the live object before any subsequent game save/render.
      s.coins=result.save.coins;
      s.googleRewardDelivery=result.save.googleRewardDelivery;
      if(!result.save.googleRewardPending)delete s.googleRewardPending;
      autoRetryAt=0;autoRetryCount=0;autoRewardMessage='';
      render();
      if(result.applied&&typeof window.wildShowGoogleReward==='function')window.wildShowGoogleReward(100,result.save.coins);
    }catch(_){/* retain pending journal; never overwrite changed gameplay */}
  };
  // Read-only, account-scoped projection. Never merge these values into s,
  // the local inventory, or a restorable cloud save.
  let paidSnapshot=null, paidNotice=null, paidAutoOwner=null, paidAutoAt=0, paidAutoReceiptRevision=-1;
  const paidInt=n=>Number.isSafeInteger(n)&&n>=0;
  function paidAvailable(a){
    try{return !!a.connected && !!a.accountId && bridge.paidCaseAvailable()===true &&
      typeof bridge.requestPaidCaseState==='function';}catch(_){return false;}
  }
  // Persist the intent before dispatch; ambiguous failures reuse the same ID.
  const paidPendingKey=owner=>'wild.paid.pending.v1.'+owner;
  const paidUuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
  function paidPending(owner){
    const raw=localStorage.getItem(paidPendingKey(owner));
    if(raw===null)return null;
    const v=JSON.parse(raw);
    if(!v||v.owner!==owner||!paidUuid(v.operation)||!['buy','open','claim','sell','equip','unequip'].includes(v.action))throw new Error('Invalid pending action');
    if(v.action==='buy'&&(!['premium','equipment'].includes(v.target)||![1,5,10].includes(v.quantity)))throw new Error('Invalid purchase');
    if(['open','equip','unequip'].includes(v.action)&&!paidUuid(v.target))throw new Error('Invalid batch');
    return v;
  }
  function paidNewId(){
    const b=new Uint8Array(16);crypto.getRandomValues(b);b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;
    const h=Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
    return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);
  }
  function dispatchPaid(action,target,quantity){
    const a=state();
    if(!paidAvailable(a)||a.busy||paidXpBlocked()||typeof bridge.requestPaidCaseAction!=='function')return;
    try{
      let p=paidPending(a.accountId);
      if(!p){
        if(!action)return;
        p={owner:a.accountId,action,target:['claim','sell'].includes(action)?'':target,quantity:quantity||0,operation:['claim','sell'].includes(action)?target:paidNewId()};
        if(!paidUuid(p.operation))throw new Error('Invalid id');
        const raw=JSON.stringify(p);localStorage.setItem(paidPendingKey(a.accountId),raw);
        if(localStorage.getItem(paidPendingKey(a.accountId))!==raw)throw new Error('Journal unavailable');
      } else if(action)return;
      bridge.requestPaidCaseAction(p.owner,p.action,p.operation,p.target,p.quantity);
    }catch(_){paidSnapshot=null;projectPaid(a);}
  }
  window.wildReceivePaidCaseAction=function(raw){
    const a=state();
    if(!paidAvailable(a))return;
    try{
      const v=JSON.parse(raw),p=paidPending(a.accountId);
      if(!p||v.accountId!==a.accountId||v.operationId!==p.operation||v.action!==p.action)return;
      const terminal=v.ok===true||v.rejected===true;
      if(terminal){
        localStorage.removeItem(paidPendingKey(a.accountId));
        paidSnapshot=null;
      }
      const messages={'Insufficient paid balance':'Недостатньо придбаних монет.','Invalid case selection':'Неприпустимий вибір кейса.','Operation conflict':'Операція конфліктує із записом сервера.','Case unavailable':'Кейс недоступний.','Opening conflict':'Відкриття конфліктує із записом сервера.','Opening unavailable':'Нагорода недоступна.','Item unavailable':'Предмет недоступний.','Item equipped':'Спочатку зніміть спорядження.'};
      paidNotice={owner:a.accountId,text:v.ok===true?'Операцію виконано.':v.rejected===true?(messages[v.reason]||'Операцію відхилено сервером.'):'Результат невідомий. Повторіть ту саму операцію.'};
      projectPaid(a);
      if(terminal&&!a.busy)bridge.requestPaidCaseState(a.accountId);
    }catch(_){paidSnapshot=null;projectPaid(a);}
  };
  // Durable request with exact local payload; never increment a mutable save
  // on a repeated server response. Restore only if the original save is intact.
  const paidXpKey=owner=>'wild.paid.xp.pending.v1.'+owner;
  const paidXpFields=['paidXpRevision550','paidXpOwner550','paidXpLast550'];
  function paidXpPending(owner){
    if(!owner)return null;
    const raw=localStorage.getItem(paidXpKey(owner));
    if(raw===null)return null;
    const p=JSON.parse(raw);
    if(!p||p.owner!==owner||!paidUuid(p.opening)||!paidInt(p.revision)||p.revision<1||
       !paidInt(p.amount)||p.amount<1||p.amount>150||typeof p.raw!=='string')throw new Error('Invalid XP journal');
    return p;
  }
  function paidXpInProgress(a=state()){
    try{
      if(typeof s!=='undefined'&&s?.paidXpPending550)return true;
      return !!(a.accountId&&paidXpPending(a.accountId));
    }catch(_){return true;}
  }
  function paidXpBlocked(){return paidXpInProgress();}
  function paidXpRecovery(a=state()){
    try{
      const p=paidXpPending(a.accountId);
      return p?.recovery===true?p:null;
    }catch(_){return null;}
  }
  // Reject older paid XP lineage even for local insurance/undo restores.
  // A server-confirmed recovery may restore the current cloud copy only.
  function paidXpCanRestore(raw,owner,localRollback=false){
    try{
      const next=JSON.parse(raw||'null');
      const current=typeof s==='undefined'?null:s;
      if(next?.paidXpPending550)return false;
      const recovery=localRollback?null:paidXpRecovery({accountId:owner});
      const floor=recovery?paidXpExpected(recovery):current;
      if(!floor?.paidXpRevision550)return !recovery;
      if(!localRollback&&!recovery&&floor.paidXpOwner550!==owner){
        return !next?.paidXpRevision550||next.paidXpOwner550===owner;
      }
      return !!next&&next.paidXpOwner550===floor.paidXpOwner550&&paidInt(next.paidXpRevision550)&&
        next.paidXpRevision550>=floor.paidXpRevision550&&paidUuid(next.paidXpLast550)&&
        (next.paidXpRevision550!==floor.paidXpRevision550||next.paidXpLast550===floor.paidXpLast550);
    }catch(_){return false;}
  }
  function samePaidSave(a,b){
    if(a===b)return true;
    if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
    const keys=Object.keys(a);
    return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&samePaidSave(a[k],b[k]));
  }
  function paidXpExpected(p){
    const before=JSON.parse(p.raw);
    const has=paidXpFields.some(k=>Object.hasOwn(before,k));
    const sequence=has?before.paidXpRevision550:0;
    if(!paidInt(sequence)||has&&(sequence===0||before.paidXpOwner550!==p.owner||!paidUuid(before.paidXpLast550))||
       before.paidXpPending550||!paidInt(before.caseXP)||!paidInt(before.caseXP+p.amount)||!paidInt(sequence+1))throw new Error('Invalid XP lineage');
    return {...before,caseXP:before.caseXP+p.amount,paidXpRevision550:sequence+1,paidXpOwner550:p.owner,paidXpLast550:p.opening};
  }
  function paidXpMarker(p){return {owner:p.owner,opening:p.opening,revision:p.revision};}
  function paidXpLive(){
    const raw=localStorage.getItem(SAVE_KEY);
    if(!raw||JSON.stringify(s)!==raw)throw new Error('Local progress changed');
    return JSON.parse(raw);
  }
  function paidXpWrite(next){
    const raw=JSON.stringify(next);
    localStorage.setItem(SAVE_KEY,raw);
    if(localStorage.getItem(SAVE_KEY)!==raw)throw new Error('XP save failed');
    // Only update the fields belonging to XP delivery, never replace game state.
    s.caseXP=next.caseXP;
    for(const k of [...paidXpFields,'paidXpPending550']){
      if(Object.hasOwn(next,k))s[k]=next[k];else delete s[k];
    }
  }
  function paidXpJournal(p){
    const raw=JSON.stringify(p);localStorage.setItem(paidXpKey(p.owner),raw);
    if(localStorage.getItem(paidXpKey(p.owner))!==raw)throw new Error('XP journal unavailable');
  }
  function paidXpClear(p){
    const current=paidXpLive();
    if(current.paidXpPending550){
      if(!samePaidSave(current.paidXpPending550,paidXpMarker(p)))throw new Error('Different XP pending');
      delete current.paidXpPending550;paidXpWrite(current);
    }
    localStorage.removeItem(paidXpKey(p.owner));
  }
  function requestPaidXp(opening){
    const a=state();
    if(!paidAvailable(a)||a.busy||typeof bridge.requestPaidXpDelivery!=='function')return;
    try{
      let p=paidXpPending(a.accountId);
      if(!p){
        if(!opening||paidPending(a.accountId)||rewardPending()||paidXpInProgress(a)||adRewardBlocked(a)||!a.cloudAvailable||!paidInt(a.cloudRevision)||a.cloudRevision<1)return;
        const reward=paidSnapshot?.accountId===a.accountId&&paidSnapshot.xpRewards.find(x=>x.id===opening);
        const raw=localStorage.getItem(SAVE_KEY);
        if(!reward||!raw||JSON.stringify(s)!==raw||s.hero==null)return;
        validRestore(raw,s.level);
        p={owner:a.accountId,opening,revision:a.cloudRevision,amount:reward.amount,raw};
        paidXpExpected(p);
        // The request intent must survive a crash before the local marker is saved.
        paidXpJournal(p);
      }else if(opening)return;
      const current=paidXpLive();
      if(!current.paidXpPending550&&samePaidSave(current,JSON.parse(p.raw))){
        paidXpWrite({...current,paidXpPending550:paidXpMarker(p)});
      }else if(current.paidXpPending550&&!samePaidSave(current.paidXpPending550,paidXpMarker(p))){
        throw new Error('Different XP pending');
      }
      bridge.requestPaidXpDelivery(p.owner,p.opening,p.revision,p.raw);
    }catch(_){paidNotice={owner:a.accountId,text:'Не вдалося підготувати отримання XP. Журнал збережено.'};}
    projectPaid(a);
  }
  window.wildReceivePaidXpDelivery=function(raw){
    const a=state();
    if(!paidAvailable(a))return;
    try{
      const v=JSON.parse(raw),p=paidXpPending(a.accountId);
      if(!p||v.accountId!==p.owner||v.openingId!==p.opening)return;
      const result=v.result;
      if(result?.status==='save_conflict'||(v.rejected===true&&v.reason!=='XP requires reconciliation')){
        paidXpClear(p);
        paidNotice={owner:p.owner,text:'XP не перенесено. Перевірте та збережіть актуальний прогрес у хмару.'};
      }else if(result?.status==='delivered'){
        if(result.opening_id!==p.opening||result.revision!==p.revision+1)throw new Error('XP identity');
        const expected=paidXpExpected(p),after=result.payload;
        validRestore(JSON.stringify(after),expected.level);
        if(!samePaidSave(expected,after))throw new Error('Unexpected XP effect');
        const current=paidXpLive();
        // A durable receipt survives a crash between the save write and journal removal.
        if(!current.paidXpPending550&&paidXpFields.every(k=>current[k]===expected[k])){
          localStorage.removeItem(paidXpKey(p.owner));
        }else{
          const before=JSON.parse(p.raw);
          if(!samePaidSave(current.paidXpPending550,paidXpMarker(p))&&!samePaidSave(current,before))throw new Error('Missing XP lineage');
          if(!paidXpFields.every(k=>current[k]===before[k])||!paidInt(current.caseXP)||!paidInt(current.caseXP+p.amount))throw new Error('Local lineage changed');
          // Preserve gameplay completed during the request; add XP once to its current reserve.
          const next={...current,caseXP:current.caseXP+p.amount};
          for(const k of paidXpFields)next[k]=expected[k];
          delete next.paidXpPending550;
          paidXpWrite(next);
          localStorage.removeItem(paidXpKey(p.owner));
        }
        paidNotice={owner:p.owner,text:'XP додано до резерву персонажа.'};
        paidSnapshot=null;
        if(typeof render==='function')render();
      }else if(result?.status==='recovery_required'){
        paidXpJournal({...p,recovery:true});
        paidNotice={owner:p.owner,text:'XP зараховано сервером. Потрібно відновити актуальну хмарну копію, щоб не повторити нагороду.'};
      }else paidNotice={owner:p.owner,text:'XP очікує відновлення. Повторіть той самий запит.'};
    }catch(_){paidNotice={owner:a.accountId,text:'XP очікує безпечного відновлення; поточний прогрес не перезаписано.'};}
    projectPaid(a);
  };
  function projectPaid(a){
    if(!paidAvailable(a)||paidSnapshot?.accountId!==a.accountId)paidSnapshot=null;
    if(!paidAvailable(a)||paidNotice?.owner!==a.accountId)paidNotice=null;
    const dialog=document.getElementById('wlAccountDialog');
    if(!dialog)return;
    let panel=dialog.querySelector('[data-wl-paid-panel]');
    if(!panel){
      panel=document.createElement('section');
      panel.dataset.wlPaidPanel='';
      const heading=document.createElement('p');heading.textContent='Придбані монети та серверні нагороди';
      const info=document.createElement('p');info.dataset.wlPaidInfo='';info.setAttribute('role','status');
      const button=document.createElement('button');button.type='button';button.textContent='Оновити серверні нагороди';
      button.onclick=()=>{const current=state();if(paidAvailable(current)&&!current.busy)bridge.requestPaidCaseState(current.accountId);};
      const actions=document.createElement('div');actions.dataset.wlPaidActions='';actions.className='wlAccountActions';
      panel.append(heading,info,button,actions);
      dialog.querySelector('.wlAccountActions')?.before(panel);
    }
    panel.hidden=!paidAvailable(a);
    panel.querySelector('button').disabled=!!a.busy;
    const info=panel.querySelector('[data-wl-paid-info]');
    const actions=panel.querySelector('[data-wl-paid-actions]');
    actions.replaceChildren();
    const add=(label,fn,disabled=false)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.disabled=!!a.busy||disabled;b.onclick=fn;actions.append(b);};
    try{
      if(!paidAvailable(a))return;
      if(paidXpPending(a.accountId)){
        add('Повторити отримання XP',()=>requestPaidXp());
        if(paidXpRecovery(a))add('Перевірити хмарну копію для відновлення',()=>bridge.previewCloudSave(),typeof bridge.previewCloudSave!=='function');
      }else if(paidPending(a.accountId)){
        add('Повторити незавершену операцію',()=>dispatchPaid());
      }else if(paidSnapshot){
        const odds=document.createElement('button');odds.type='button';odds.textContent='Шанси випадіння нагород';
        odds.onclick=()=>{
          const d=document.createElement('dialog');
          const h=document.createElement('h3');h.textContent='Шанси серверних кейсів';
          const details=document.createElement('p');details.style.whiteSpace='pre-line';
          details.textContent='Золотий (100 монет): XP 1–10: 50%; 11–20: 30%; 21–35: 15%; 36–50: 5%.\\nНезалежний шанс предмета: немає 65%; звичайний 20%; рідкісний 10%; золотий 4,5%; легендарний 0,5%.\\nФіолетовий (500 монет): XP 35%; 50–75 монет 20%; звичайний предмет 15%; 100–200 монет 10%; рідкісний предмет 10%; 700 монет 4%; золотий предмет 5%; 1500 монет 0,5%; легендарний предмет 0,5%.\\nТип предмета в межах рідкості рівноймовірний (6 або 7 типів відповідно).';
          const close=document.createElement('button');close.type='button';close.textContent='Закрити';close.onclick=()=>d.close();d.addEventListener('close',()=>d.remove(),{once:true});d.append(h,details,close);document.body.append(d);d.showModal();
        };actions.append(odds);
        for(const [kind,price,label] of [['premium',100,'Золотий'],['equipment',500,'Фіолетовий']]){
          for(const q of [1,5,10])add(label+' ×'+q+' · '+price*q+' монет',()=>dispatchPaid('buy',kind,q),paidSnapshot.debt>0||paidSnapshot.balance<price*q);
        }
        for(const b of paidSnapshot.batches.filter(b=>b.remaining>0))add('Відкрити кейс · '+(b.kind==='premium'?'золотий':'фіолетовий')+' ('+b.remaining+')',()=>dispatchPaid('open',b.operation_id,0));
        for(const item of paidSnapshot.sellable){
          add((item.equipped?'Зняти':'Одягти')+' · слот '+(item.slot+1)+' · бонус '+[1,3,5,8][item.rarity]+'%',()=>dispatchPaid(item.equipped?'unequip':'equip',item.id,0));
          add('Продати спорядження · слот '+(item.slot+1)+' · '+item.price+' монет',()=>{
            if(window.confirm('Продати цей предмет за '+item.price+' монет? Повернути його після продажу не можна.'))dispatchPaid('sell',item.id,0);
          },item.equipped);
        }
        for(const x of paidSnapshot.xpRewards)add('Перенести '+x.amount+' XP у резерв',()=>requestPaidXp(x.id),!a.cloudAvailable||!a.cloudRevision||typeof bridge.requestPaidXpDelivery!=='function');
        for(const p of paidSnapshot.premium){
          const names={shoes:'Кросівки',textbook:'Підручник',calculator:'Калькулятор',notebook:'Зошит',headphones:'Навушники',watch:'Годинник'};
          const label=document.createElement('p');label.textContent=names[p.item]+' · клас '+p.tier+' · серверний інвентар';actions.append(label);
        }
        for(const o of paidSnapshot.unclaimed){
          const r=o.outcome.reward;
          const names={shoes:'Кросівки',textbook:'Підручник',calculator:'Калькулятор',notebook:'Зошит',headphones:'Навушники',watch:'Годинник'};
          const preview=o.outcome.kind==='premium'?r.xp+' XP'+(r.tier?' + '+names[r.item]+' (клас '+r.tier+')':''):
            r.type==='xp'?r.amount+' XP':r.type==='coins'?r.amount+' монет':'Спорядження (слот '+(r.slot+1)+', рідкість '+(r.rarity+1)+')';
          add('Отримати · '+preview,()=>dispatchPaid('claim',o.opening_id,0));
        }
      }
    }catch(_){info.textContent='Потрібне відновлення журналу операцій.';return;}
    if(!paidSnapshot){info.textContent=(paidNotice?.text?paidNotice.text+' ':'')+'Серверний баланс ще не завантажено.';return;}
    const v=paidSnapshot;
    info.textContent='Монети: '+v.balance.toLocaleString('uk-UA')+
      ' · Кейси: '+v.cases+' · Нагороди XP: '+v.xp+
      ' · Предмети: '+v.items+(v.debt?' · Борг: '+v.debt:'')+
      '. Бонуси спорядження враховуються; XP можна перенести у резерв. Преміальні предмети доступні у випробуваннях.'+(paidNotice?.text?' '+paidNotice.text:'');
  }
  window.wildReceivePaidCaseState=function(raw){
    const a=state();
    if(!paidAvailable(a))return;
    try{
      const v=JSON.parse(raw);
      if(v.accountId!==a.accountId||!paidInt(v.wallet?.available)||!paidInt(v.wallet?.debt)||
         !Array.isArray(v.batches)||!Array.isArray(v.openings)||!Array.isArray(v.claims)||
         !paidInt(v.limit)||v.limit===0||[v.batches,v.openings,v.claims].some(rows=>rows.length>=v.limit))throw new Error('Incomplete state');
      let cases=0,xp=0,items=0;const sellable=[],premium=[],xpRewards=[];
      const ids=new Set();
      for(const row of v.batches){
        if(!paidUuid(row.operation_id)||!['premium','equipment'].includes(row.kind)||!paidInt(row.remaining)||![1,5,10].includes(row.quantity)||row.remaining>row.quantity)throw new Error('Invalid case');
        cases+=row.remaining;
      }
      for(const row of v.claims){
        const e=row.effect;
        if(!paidUuid(row.opening_id)||ids.has(row.opening_id)||!e||e.opening_id!==row.opening_id||!paidInt(e.xp_credited))throw new Error('Invalid claim');
        if(typeof row.equipped!=='boolean'||(row.equipped&&(row.sold_for!==null||e.item?.kind!=='equipment')))throw new Error('Invalid equipped state');
        if(row.sold_for!==null&&(!paidInt(row.sold_for)||row.sold_for===0||e.item?.kind!=='equipment'))throw new Error('Invalid sale');
        ids.add(row.opening_id);xp+=e.xp_credited;
        if(typeof row.xp_delivered!=='boolean'||(row.xp_delivered&&e.xp_credited===0))throw new Error('Invalid XP delivery state');
        if(e.xp_credited>0){if(e.xp_credited>150)throw new Error('Invalid XP reward');if(!row.xp_delivered)xpRewards.push({id:row.opening_id,amount:e.xp_credited});}
        if(row.sold_for===null&&e.item!==null&&typeof e.item==='object'){
          items++;
          if(e.item.kind==='equipment'){
            const {rarity,slot}=e.item;
            if(!paidUuid(row.opening_id)||![0,1,2,3].includes(rarity)||!paidInt(slot)||slot>6)throw new Error('Invalid equipment');
            const price=rarity===0?Math.min(200,Math.floor([350,250,150,800,600,450,450][slot]*35/100)):[0,350,600,1400][rarity];
            if(row.equipped&&sellable.some(x=>x.slot===slot&&x.equipped))throw new Error('Duplicate equipped slot');
            sellable.push({id:row.opening_id,rarity,slot,price,equipped:row.equipped});
          }else if(e.item.kind==='premium'){
            const {tier,item}=e.item;
            if(![1,2,3,4].includes(tier)||!['shoes','textbook','calculator','notebook','headphones','watch'].includes(item))throw new Error('Invalid premium item');
            premium.push({id:row.opening_id,tier,item});
          }else throw new Error('Unknown item kind');
        }
      }
      if(![cases,xp,items].every(paidInt))throw new Error('Invalid totals');
      const unclaimed=v.openings.filter(o=>!ids.has(o.opening_id));
      const validReward=o=>{
        const r=o.outcome?.reward;
        if(!paidUuid(o.opening_id)||!r)return false;
        if(o.outcome.kind==='premium')return paidInt(r.xp)&&r.xp>=1&&r.xp<=50&&[0,1,2,3,4].includes(r.tier)&&(r.tier===0?r.item===null:['shoes','textbook','calculator','notebook','headphones','watch'].includes(r.item));
        if(o.outcome.kind!=='equipment'||![0,1,2,3].includes(r.rarity))return false;
        if(r.type==='item')return paidInt(r.slot)&&r.slot<7;
        if(r.type==='xp')return r.rarity===0&&paidInt(r.amount)&&r.amount>=25&&r.amount<=150;
        return r.type==='coins'&&paidInt(r.amount)&&((r.rarity===0&&r.amount>=50&&r.amount<=75)||(r.rarity===1&&r.amount>=100&&r.amount<=200)||(r.rarity===2&&r.amount===700)||(r.rarity===3&&r.amount===1500));
      };
      if(unclaimed.some(o=>!validReward(o)))throw new Error('Invalid opening');
      paidSnapshot={accountId:a.accountId,balance:v.wallet.available,debt:v.wallet.debt,cases,xp,items,batches:v.batches,unclaimed,sellable,premium,xpRewards};
    }catch(_){paidSnapshot=null;}
    projectPaid(a);
  };
  // Match the existing rarity order: ordinary, rare, gold, legendary.
  // Only expose the strongest owned tier to quiz logic, never to resale.
  window.wildPaidPremiumTier550=function(index,local){
    const types=['shoes','textbook','calculator','notebook','headphones','watch'];
    const rank=[0,1,3,4,2];
    const a=state();
    if(!Number.isInteger(index)||index<0||index>=types.length||!paidAvailable(a)||paidSnapshot?.accountId!==a.accountId)return local;
    try{if(paidPending(a.accountId)||paidXpPending(a.accountId))return local;}catch(_){return local;}
    let tier=local;
    for(const p of paidSnapshot.premium)if(p.item===types[index]&&rank[p.tier]>(rank[tier]||0))tier=p.tier;
    return tier;
  };
  // Paid items stay out of mutable local inventory. One effective bonus per slot:
  // use the stronger of local and server gear, never add them together.
  if(typeof eqBonus510==='function'){
  const localEqBonus=eqBonus510;
  eqBonus510=function(slot){
    const local=localEqBonus(slot);
    const a=state();
    if(!paidAvailable(a)||paidSnapshot?.accountId!==a.accountId)return local;
    // Native busy state alone must not remove a verified equipment bonus.
    // A pending mutation may change equipment, so fail closed until refreshed.
    try{if(paidPending(a.accountId))return local;}catch(_){return local;}
    const item=paidSnapshot.sellable.find(x=>x.equipped&&x.slot===slot);
    return item?Math.max(local,[1,3,5,8][item.rarity]):local;
  };
  }
  // An attempt may commit a credit even when its response is lost. A changed
  // native receipt counter invalidates the cached wallet immediately.
  function refreshPaidSnapshot(a){
    if(!paidAvailable(a)){
      paidAutoOwner=null;paidAutoAt=0;paidAutoReceiptRevision=-1;return;
    }
    const revision=paidInt(a.paidReceiptRevision)?a.paidReceiptRevision:0;
    if(paidAutoOwner!==a.accountId||revision!==paidAutoReceiptRevision)paidSnapshot=null;
    if(a.busy)return;
    if(paidAutoOwner===a.accountId&&revision===paidAutoReceiptRevision&&Date.now()-paidAutoAt<60000)return;
    const owner=a.accountId;
    paidAutoOwner=owner;paidAutoAt=Date.now();paidAutoReceiptRevision=revision;
    setTimeout(()=>{
      const current=state();
      if(!paidAvailable(current)||current.accountId!==owner)return;
      if(current.busy){paidAutoAt=0;paidAutoReceiptRevision=-1;return;}
      bridge.requestPaidCaseState(owner);
    },0);
  }
  // Rewarded ads: server owns attempts and grants; the native earned callback
  // never credits local coins or inventory. A durable journal survives retries.
  const adItems=['shoes','textbook','calculator','notebook','headphones','watch'];
  const adNames=['Кросівки','Підручник','Калькулятор','Блокнот','Навушники','Годинник'];
  const adFields=['adRewardRevision550','adRewardOwner550','adRewardLast550'];
  const adKey=owner=>'wild.ad.pending.v1.'+owner;
  let adSnapshot=null,adMessage='',adWatching=false,adWatchOwner=null,adAutoAttempted='';
  function adAvailable(a){try{return !!a.connected&&!!a.accountId&&bridge.rewardedAdsAvailable()===true&&typeof bridge.requestAdState==='function';}catch(_){return false;}}
  function adValidEffect(e){
    return !!e&&((e.kind==='free_coins'&&e.coins===10)||(e.kind==='golden_case'&&e.quantity===1)||(e.kind==='temporary_item'&&adItems.includes(e.item)&&e.tier===1&&e.quantity===1));
  }
  function adPending(owner){
    if(!owner)return null;
    const raw=localStorage.getItem(adKey(owner));if(raw===null)return null;
    const p=JSON.parse(raw);
    if(!p||p.owner!==owner||!paidUuid(p.id)||!paidInt(p.revision)||p.revision<1||typeof p.raw!=='string'||!adValidEffect(p.effect))throw new Error('Invalid ad journal');
    return p;
  }
  function adRewardBlocked(a=state()){
    try{
      if(typeof s!=='undefined'&&s?.adRewardPending550)return true;
      return adAvailable(a)&&!!adPending(a.accountId);
    }catch(_){return true;}
  }
  function adRewardRecovery(a=state()){
    try{const p=adPending(a.accountId);return p?.recovery===true?p:null;}catch(_){return null;}
  }
  function adSequence(data,owner){
    const present=adFields.some(k=>Object.hasOwn(data,k));
    if(!present)return 0;
    if(!paidInt(data.adRewardRevision550)||data.adRewardRevision550<1||data.adRewardOwner550!==owner||!paidUuid(data.adRewardLast550))throw new Error('Invalid ad lineage');
    return data.adRewardRevision550;
  }
  function adApply(data,e){
    const next=JSON.parse(JSON.stringify(data));
    if(!adValidEffect(e))throw new Error('Invalid reward');
    if(e.kind==='free_coins'){
      if(!paidInt(next.coins)||!paidInt(next.coins+10))throw new Error('Invalid coins');
      next.coins+=10;
    }else if(e.kind==='golden_case'){
      if(!paidInt(next.cases)||!paidInt(next.cases+1))throw new Error('Invalid cases');
      next.cases++;
    }else{
      const i=adItems.indexOf(e.item);
      if(!Array.isArray(next.temp510)||next.temp510.length!==6||!Array.isArray(next.temp510[i])||!paidInt(next.temp510[i][1])||!paidInt(next.temp510[i][1]+1))throw new Error('Invalid inventory');
      next.temp510[i][1]++;
    }
    return next;
  }
  function adExpected(p){
    const before=JSON.parse(p.raw);if(before.adRewardPending550)throw new Error('Pending reward');
    return {...adApply(before,p.effect),adRewardRevision550:adSequence(before,p.owner)+1,adRewardOwner550:p.owner,adRewardLast550:p.id};
  }
  function adRewardCanRestore(raw,owner,localRollback=false){
    try{
      const next=JSON.parse(raw||'null');if(next?.adRewardPending550)return false;
      const p=localRollback?null:adRewardRecovery({accountId:owner});
      const floor=p?adExpected(p):(typeof s==='undefined'?null:s);
      if(!floor?.adRewardRevision550)return !p&&(!next?.adRewardRevision550||adSequence(next,owner)>0);
      if(!localRollback&&!p&&floor.adRewardOwner550!==owner)return !next?.adRewardRevision550||adSequence(next,owner)>0;
      return !!next&&adSequence(next,floor.adRewardOwner550)>=floor.adRewardRevision550&&
        (next.adRewardRevision550!==floor.adRewardRevision550||next.adRewardLast550===floor.adRewardLast550);
    }catch(_){return false;}
  }
  function adMarker(p){return {owner:p.owner,id:p.id,revision:p.revision};}
  function adLive(){const raw=localStorage.getItem(SAVE_KEY);if(!raw||JSON.stringify(s)!==raw)throw new Error('Local save changed');return JSON.parse(raw);}
  function adWrite(next){
    const raw=JSON.stringify(next);localStorage.setItem(SAVE_KEY,raw);
    if(localStorage.getItem(SAVE_KEY)!==raw)throw new Error('Save failed');
    for(const k of ['coins','cases','temp510',...adFields,'adRewardPending550']){
      if(Object.hasOwn(next,k))s[k]=next[k];else delete s[k];
    }
  }
  function adJournal(p){const raw=JSON.stringify(p);localStorage.setItem(adKey(p.owner),raw);if(localStorage.getItem(adKey(p.owner))!==raw)throw new Error('Journal failed');}
  function adRequestDelivery(id){
    const a=state();if(!adAvailable(a)||a.busy||typeof bridge.requestAdDelivery!=='function')return;
    try{
      let p=adPending(a.accountId);
      if(!p){
        if(!id||adRewardBlocked(a)||paidXpBlocked()||rewardPending()||!a.cloudAvailable||!paidInt(a.cloudRevision)||a.cloudRevision<1)return;
        const reward=adSnapshot?.accountId===a.accountId&&adSnapshot.rewards.find(x=>x.id===id);
        const raw=localStorage.getItem(SAVE_KEY);
        if(!reward||!raw||JSON.stringify(s)!==raw||s.hero==null)return;
        validRestore(raw,s.level);p={owner:a.accountId,id,revision:a.cloudRevision,effect:reward.effect,raw};
        adExpected(p);adJournal(p);
      }else if(id||p.recovery)return;
      const live=adLive(),before=JSON.parse(p.raw);
      if(!live.adRewardPending550&&samePaidSave(live,before))adWrite({...live,adRewardPending550:adMarker(p)});
      else if(live.adRewardPending550&&!samePaidSave(live.adRewardPending550,adMarker(p)))throw new Error('Different reward pending');
      bridge.requestAdDelivery(p.owner,p.id,p.revision,p.raw);
    }catch(_){adMessage='Нагорода очікує безпечного отримання.';}
    projectAds();
  }
  window.wildReceiveAdDelivery550=function(raw){
    const a=state();if(!adAvailable(a))return;
    try{
      const v=JSON.parse(raw),p=adPending(a.accountId),r=v.result;
      if(!p||v.accountId!==p.owner||r?.attempt_id!==p.id)return;
      const current=adLive(),before=JSON.parse(p.raw);
      if(r.status==='save_conflict'){
        if(current.adRewardPending550&&!samePaidSave(current.adRewardPending550,adMarker(p)))throw new Error('Wrong pending reward');
        delete current.adRewardPending550;adWrite(current);localStorage.removeItem(adKey(p.owner));
        adMessage='Збережіть актуальний прогрес у хмару та повторіть отримання.';
      }else if(r.status==='delivered'){
        const expected=adExpected(p);
        if(r.revision!==p.revision+1||!samePaidSave(expected,r.payload))throw new Error('Unexpected reward');
        validRestore(JSON.stringify(r.payload),expected.level);
        if(!current.adRewardPending550&&adFields.every(k=>current[k]===expected[k])){
          localStorage.removeItem(adKey(p.owner));
        }else{
          if(!samePaidSave(current.adRewardPending550,adMarker(p))&&!samePaidSave(current,before))throw new Error('Missing ad lineage');
          if(!adFields.every(k=>current[k]===before[k]))throw new Error('Ad lineage changed');
          const next=adApply(current,p.effect);for(const k of adFields)next[k]=expected[k];delete next.adRewardPending550;
          adWrite(next);localStorage.removeItem(adKey(p.owner));
        }
        adMessage='Нагороду отримано!';adSnapshot=null;
        if(typeof render==='function')render();
        setTimeout(adRefresh,800);
      }else if(r.status==='recovery_required'){
        adJournal({...p,recovery:true});adMessage='Нагороду зараховано у хмарі. Відновіть актуальну копію через Акаунт.';
      }else adMessage='Нагорода очікує підтвердження.';
    }catch(_){adMessage='Нагорода очікує безпечного відновлення; прогрес не перезаписано.';}
    projectAds();
  };
  function adRefresh(){
    const a=state();if(adAvailable(a)&&!a.busy)bridge.requestAdState(a.accountId);
  }
  window.wildReceiveAdState550=function(raw){
    const a=state();
    try{
      const v=JSON.parse(raw);
      if(!adAvailable(a)||v.accountId!==a.accountId||typeof v.day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v.day)||!v.counts||typeof v.counts!=='object'||Array.isArray(v.counts)||!Array.isArray(v.rewards)||v.rewards.length>100)throw new Error('Invalid state');
      for(const [key,n] of Object.entries(v.counts))if(!['coins','golden',...adItems].includes(key)||!paidInt(n)||n>(key==='golden'?3:5))throw new Error('Invalid counter');
      const ids=new Set();
      for(const x of v.rewards){if(!x||!paidUuid(x.id)||ids.has(x.id)||!adValidEffect(x.effect))throw new Error('Invalid entitlement');ids.add(x.id);}
      adSnapshot={accountId:a.accountId,day:v.day,counts:v.counts,rewards:v.rewards,pending:v.pending};
    }catch(_){adSnapshot=null;}
    projectAds();
    // Automatically claim a verified entitlement if the existing cloud save
    // matches. Never silently overwrite cloud progress to make a claim work.
    if(adSnapshot?.rewards.length&&a.cloudAvailable&&paidInt(a.cloudRevision)&&a.cloudRevision>0){
      const id=adSnapshot.rewards[0].id,owner=a.accountId,revision=a.cloudRevision;
      const key=owner+':'+revision+':'+id;
      if(adAutoAttempted!==key){
        setTimeout(()=>{
          const current=state();
          if(!adAvailable(current)||current.accountId!==owner||current.cloudRevision!==revision||current.busy||
             adRewardBlocked(current)||paidXpBlocked()||rewardPending()||adSnapshot?.accountId!==owner||!adSnapshot.rewards.some(x=>x.id===id))return;
          adAutoAttempted=key;adRequestDelivery(id);
        },0);
      }
    }
  };
  window.wildAdEvent550=function(owner,status){
    const a=state();if(owner!=='privacy'&&owner!==a.accountId)return;
    if(status==='loading'){adWatching=true;adWatchOwner=owner;}
    else if(status!=='awaiting_verification'){adWatching=false;adWatchOwner=null;}
    adMessage=({loading:'Завантаження реклами…',awaiting_verification:'Перегляд завершено. Очікуємо підтвердження Google.',dismissed:'Перевіряємо нагороду. Якщо її ще немає — оновіть статус.',no_fill:'Реклама зараз недоступна.',unavailable:'Не вдалося показати рекламу.',privacy_updated:'Налаштування приватності оновлено.'})[status]||'';
    if(status==='dismissed'||status==='awaiting_verification')setTimeout(adRefresh,1200);
    projectAds();
  };
  function projectAds(){
    if(typeof document==='undefined')return;
    const a=state(),dialog=document.getElementById('wlAdsDialog');
    if(adWatchOwner&&adWatchOwner!==a.accountId){adWatching=false;adWatchOwner=null;adMessage='';}
    if(!adAvailable(a)||adSnapshot?.accountId!==a.accountId)adSnapshot=null;
    if(!dialog)return;
    const panel=dialog.querySelector('[data-wl-ad-content]');if(!panel)return;
    panel.replaceChildren();
    const line=t=>{const p=document.createElement('p');p.textContent=t;panel.append(p);};
    const button=(t,fn,disabled=false)=>{const b=document.createElement('button');b.type='button';b.textContent=t;b.disabled=!!disabled;b.onclick=fn;panel.append(b);};
    line(adMessage||'Реклама добровільна. Нагороду видає сервер після підтвердження Google.');
    if(!adAvailable(a)){line('Увійдіть через Google або продовжуйте гру без реклами.');return;}
    button('Оновити статус',adRefresh,a.busy||adWatching);
    let p;try{p=adPending(a.accountId);}catch(_){line('Журнал нагород потребує відновлення.');return;}
    if(p){
      if(p.recovery)button('Відкрити акаунт для відновлення',()=>{dialog.close();open();});
      else button('Повторити отримання нагороди',()=>adRequestDelivery(),a.busy);
      return;
    }
    if(!adSnapshot){line('Очікуємо серверні ліміти.');return;}
    const counts=adSnapshot.counts,blocked=a.busy||adWatching||!!adSnapshot.pending||adRewardBlocked(a)||paidXpBlocked()||rewardPending();
    const watch=(placement,item)=>{const current=state();if(!adAvailable(current)||current.busy||adWatching)return;adWatching=true;adWatchOwner=current.accountId;projectAds();bridge.watchAd(current.accountId,placement,item);};
    const reset=new Date(adSnapshot.day+'T00:00:00Z');reset.setUTCDate(reset.getUTCDate()+1);
    line('Оновлення лімітів: '+reset.toLocaleString('uk-UA')+' (місцевий час).');
    line('Золотий кейс: три добровільні перегляди, випадкова нагорода зі звичайного золотого кейса.');
    if(adSnapshot.pending)line('Попередній перегляд очікує підтвердження.');
    button('🪙 +10 монет · '+(counts.coins||0)+'/5',()=>watch('coins',''),blocked||(counts.coins||0)>=5);
    button('🎁 Золотий кейс · '+(counts.golden||0)+'/3 переглядів',()=>watch('golden',''),blocked||(counts.golden||0)>=3);
    for(let i=0;i<adItems.length;i++)button(adNames[i]+' · '+(counts[adItems[i]]||0)+'/5',()=>watch('temporary',adItems[i]),blocked||(counts[adItems[i]]||0)>=5);
    for(const x of adSnapshot.rewards){
      const label=x.effect.kind==='free_coins'?'10 монет':x.effect.kind==='golden_case'?'золотий кейс':adNames[adItems.indexOf(x.effect.item)];
      button('Отримати: '+label,()=>adRequestDelivery(x.id),a.busy||paidXpBlocked()||rewardPending()||!a.cloudAvailable||!a.cloudRevision);
    }
    if(adSnapshot.rewards.length&&!a.cloudRevision)line('Для перенесення нагороди створіть хмарну копію в меню Акаунт.');
  }
  function openAds(){
    let d=document.getElementById('wlAdsDialog');
    if(!d){d=document.createElement('dialog');d.id='wlAdsDialog';d.innerHTML='<h2>Безкоштовні нагороди</h2><div data-wl-ad-content></div><button type="button" data-wl-ad-close>Закрити</button>';d.querySelector('[data-wl-ad-close]').onclick=()=>d.close();document.body.append(d);}
    if(!d.open)d.showModal();projectAds();adRefresh();
  }
  function projectAdEntry(){
    try{
      if(bridge.rewardedAdsAvailable()!==true)return;
      const account=document.getElementById('wlAccountDialog');
      const target=account?.querySelector('.wlAccountActions');
      const a=state();
      if(target&&!target.querySelector('[data-wl-ad-open]')){
        const b=document.createElement('button');b.type='button';b.dataset.wlAdOpen='';b.textContent='🎁 Безкоштовні нагороди';b.onclick=()=>{account.close();openAds();};target.append(b);
      }
      if(target&&bridge.adPrivacyRequired()&&!target.querySelector('[data-wl-ad-privacy]')){
        const b=document.createElement('button');b.type='button';b.dataset.wlAdPrivacy='';b.textContent='Приватність реклами';b.onclick=()=>bridge.openAdPrivacy();target.append(b);
      }
      const app=document.getElementById('app');
      if(app&&typeof page!=='undefined'&&['shop','cases','inventory'].includes(page)&&!app.querySelector('[data-wl-ad-open]')){
        const b=document.createElement('button');b.type='button';b.dataset.wlAdOpen='';b.className='g54';b.textContent='🎁 Нагороди за рекламу';b.onclick=openAds;app.querySelector('section')?.append(b);
      }
    }catch(_){}
  }
  function refresh() {
    const a=state();
    refreshPaidSnapshot(a);
    projectPaid(a);
    projectAdEntry();projectAds();
    if(autoInFlight&&!a.busy&&a.message)scheduleAutomaticRetry();
    const status=a.busy?'З’єднання…':a.connected?'Google підключено':'Гостьовий режим';
    document.querySelectorAll('[data-wl-status]').forEach(el=>el.textContent=status);
    document.querySelectorAll('[data-wl-email]').forEach(el=>{el.textContent=a.connected?(a.email||''):'';el.hidden=!el.textContent;});
    document.querySelectorAll('[data-wl-wallet]').forEach(el=>{el.hidden=!a.connected||a.busy;el.textContent=a.walletAvailable?'Серверний гаманець: '+Number(a.walletBalance).toLocaleString('uk-UA')+' монет':'Серверний гаманець недоступний';});
    document.querySelectorAll('[data-wl-cloud]').forEach(el=>{el.hidden=!a.connected||a.busy;el.textContent=!a.cloudAvailable?'Хмарна копія недоступна':a.cloudRevision>0?'Хмарна копія існує · версія '+a.cloudRevision:'Хмарної копії ще немає';});
    document.querySelectorAll('[data-wl-message]').forEach(el=>{el.textContent=a.message||autoRewardMessage||'';el.hidden=!el.textContent;});
    document.querySelectorAll('[data-wl-reward-transfer]').forEach(el=>{const ready=rewardTransferReady(a);el.hidden=!ready;el.disabled=!ready;});
    document.querySelectorAll('[data-wl-preview]').forEach(el=>{el.hidden=!a.connected||typeof bridge.previewCloudSave!=='function';el.disabled=!!a.busy;});
    document.querySelectorAll('[data-wl-undo]').forEach(el=>{let ok=false;try{const copy=readInsurance();ok=!!copy&&copy.previous!==localStorage.getItem(SAVE_KEY);}catch(_){}el.hidden=!ok;el.disabled=!!a.busy;});
    document.querySelectorAll('[data-wl-restore]').forEach(el=>{const ok=a.connected&&a.cloudAvailable&&a.cloudRestoreReady&&a.cloudPreviewRevision===a.cloudRevision&&typeof bridge.deliverPreparedRestore==='function';el.hidden=!ok;el.disabled=!!a.busy;});
    document.querySelectorAll('[data-wl-prepare]').forEach(el=>{const ok=a.connected&&a.cloudAvailable&&Number(a.cloudRevision)>0&&a.cloudPreviewRevision===a.cloudRevision&&typeof bridge.prepareCloudRestore==='function';el.hidden=!ok;el.disabled=!!a.busy||!!a.cloudRestoreReady;el.textContent=a.cloudRestoreReady?'Копію підготовлено':'Підготувати копію до відновлення';});
    document.querySelectorAll('[data-wl-preview-info]').forEach(el=>{const ok=a.connected&&!a.busy&&a.cloudAvailable&&Number(a.cloudPreviewRevision)>0&&a.cloudPreviewRevision===a.cloudRevision&&Number(a.cloudPreviewLevel)>0;el.hidden=!ok;el.textContent=ok?'Копія: рівень '+a.cloudPreviewLevel+' · версія '+a.cloudPreviewRevision:'';});
    document.querySelectorAll('[data-wl-backup]').forEach(el=>{el.hidden=!a.connected||typeof bridge.backupLocalGame!=='function';el.disabled=!!a.busy||!a.cloudAvailable;});
    document.querySelectorAll('[data-wl-action]').forEach(el=>{el.textContent=a.busy?'Зачекайте…':a.connected?'Вийти з акаунта':'Увійти через Google';el.disabled=!!a.busy;});
    document.querySelectorAll('[data-wl-open]').forEach(el=>{el.textContent=el.dataset.wlOpen==='start'?(a.connected?'Акаунт ✓':'G · Увійти через Google'):(a.connected?'● Акаунт ›':'Акаунт ›');el.classList.toggle('wlConnected551',!!a.connected);el.onclick=open;});
    if(rewardPending()||paidXpBlocked()||adRewardBlocked(a)){
      const recovery=!rewardPending()&&(paidXpRecovery(a)||adRewardRecovery(a));
      const selector=recovery?'[data-wl-undo],[data-wl-backup],[data-wl-reward-transfer]':'[data-wl-undo],[data-wl-restore],[data-wl-backup],[data-wl-prepare],[data-wl-confirm],[data-wl-reward-transfer]';
      document.querySelectorAll(selector).forEach(el=>el.disabled=true);
    }
    tryAutomaticReward(a);
  }
  window.wildOpenAccount550=open;
  window.wildAccountChanged=refresh;
  const settings = views54.settings520;
  views54.settings520 = function() {
    const account = panel54('<button class="g54 wlCompactAccount551" type="button" data-wl-open="settings">Акаунт ›</button>');
    const html=settings();
    const banner=/<(?:div|section)\b[^>]*class="[^"]*\bbanner54\b[^"]*"[^>]*>[\s\S]*?<\/(?:div|section)>/.exec(html);
    const end=banner?banner.index+banner[0].length:html.length;
    return html.slice(0,end)+account+html.slice(end);
  };
  const base=render;
  render=function(){
    base();
    const header=document.querySelector('#app.new54.select54 .selectBrand54');
    if(header&&!header.querySelector('.wlAccountStart')){
      const row=document.createElement('div');
      row.className='wlAccountStart';
      row.innerHTML='<button type="button" class="g54" data-wl-open="start">G · Увійти через Google</button><small>або грай<br>як гість</small>';
      header.append(row);
    }
    refresh();
  };
  // Do not render the whole game again at startup: preserve input and guide state.
  const initial=document.querySelector('#app.new54.select54 .selectBrand54');
  if(initial&&!initial.querySelector('.wlAccountStart')){
    const row=document.createElement('div');
    row.className='wlAccountStart';
    row.innerHTML='<button type="button" class="g54" data-wl-open="start">G · Увійти через Google</button><small>або грай<br>як гість</small>';
    initial.append(row);
  }
  refresh();
})();
