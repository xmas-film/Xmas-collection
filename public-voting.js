/* Shared voting: no visitor registration form, no service credentials. */
(()=>{'use strict';
const cfg=window.XMAS_VOTING_CONFIG||{}, lang=()=>window.XMAS_PUBLIC_UI?.language()||'uk';
const texts={uk:{setup:'Спільне голосування ще не підключено.',offline:'Не вдалося завантажити голоси. Спробуйте ще раз.',verify:'Перевірка перед першим голосом',close:'Закрити',failed:'Не вдалося зберегти голос. Спробуйте ще раз.',limit:'Зачекайте: не частіше одного разу на 2 секунди та 60 змін за годину.',privacy:'Анонімний обліковий запис зберігається у цьому браузері. Очищення даних браузера позбавить доступу до попередніх голосів. Для захисту використовуються Supabase і Cloudflare Turnstile.'},pl:{setup:'Wspólne głosowanie nie jest jeszcze podłączone.',offline:'Nie udało się pobrać głosów. Spróbuj ponownie.',verify:'Weryfikacja przed pierwszym głosem',close:'Zamknij',failed:'Nie udało się zapisać głosu. Spróbuj ponownie.',limit:'Poczekaj: jedna zmiana co 2 sekundy, do 60 na godzinę.',privacy:'Anonimowe konto jest zapisane w tej przeglądarce. Usunięcie danych przeglądarki usuwa dostęp do poprzednich głosów. Ochrona: Supabase i Cloudflare Turnstile.'},en:{setup:'Shared voting is not connected yet.',offline:'Could not load votes. Please retry.',verify:'Verification before your first vote',close:'Close',failed:'Could not save your vote. Please retry.',limit:'Please wait: one change per 2 seconds, up to 60 per hour.',privacy:'Your anonymous account is saved in this browser. Clearing browser data removes access to previous votes. Protection uses Supabase and Cloudflare Turnstile.'}};
const t=k=>texts[lang()][k];let client,counts=new Map(),mine=new Set(),ready=false,busy=false,refreshing=false;
const status=document.createElement('p');status.className='public-vote-status';status.setAttribute('role','status');document.querySelector('.search-panel')?.append(status);
const emit=()=>document.dispatchEvent(new Event('xmas:public-votes'));
const message=k=>{status.dataset.message=k;status.textContent=k?t(k):'';};
function script(src){return new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src;s.onload=resolve;s.onerror=reject;document.head.append(s);});}
function validate(){if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(cfg.supabaseUrl||''))return false;
 const key=cfg.publishableKey||'';if(key.startsWith('sb_publishable_'))return !!cfg.turnstileSiteKey;
 try{return JSON.parse(atob(key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).role==='anon'&&!!cfg.turnstileSiteKey;}catch{return false;}}
async function rpc(name,args){const {data,error}=await client.rpc(name,args);if(error)throw error;return data;}
async function refresh(){if(!client||refreshing)return;refreshing=true;try{
 const all=await rpc('film_vote_counts');const {data:{session},error}=await client.auth.getSession();if(error)throw error;
 const own=session?await rpc('my_film_votes'):[];
 counts=new Map(all.map(r=>[r.film_id,Number(r.votes)]));mine=new Set(own.map(r=>r.film_id));ready=true;message('');emit();
 }catch{ready=false;message('offline');emit();}finally{refreshing=false;}}
async function captcha(){
 const d=document.createElement('dialog'),h=document.createElement('h2'),p=document.createElement('p'),box=document.createElement('div'),b=document.createElement('button');
 h.textContent=t('verify');p.textContent=t('privacy');b.textContent=t('close');d.append(h,p,box,b);document.body.append(d);d.showModal();
 let widget;try{return await new Promise((resolve,reject)=>{
  let done=false;const finish=(error,token)=>{if(done)return;done=true;error?reject(error):resolve(token);};
  b.onclick=()=>d.close();d.addEventListener('close',()=>finish(new Error('cancelled')));
  (async()=>{try{if(!window.turnstile)await script('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit');
   if(done)return;widget=window.turnstile.render(box,{sitekey:cfg.turnstileSiteKey,callback:token=>finish(null,token),'error-callback':()=>finish(new Error('captcha')),'expired-callback':()=>finish(new Error('captcha'))});
  }catch(e){finish(e);}})();
 });}finally{if(widget!==undefined)window.turnstile?.remove(widget);d.remove();}
}
async function toggle(id){if(busy)return;if(!client){message('setup');return;}busy=true;emit();
 try{
  if(!ready){await refresh();if(!ready)return;}
  const {data:{session},error}=await client.auth.getSession();if(error)throw error;
  if(!session){const captchaToken=await captcha();const result=await client.auth.signInAnonymously({options:{captchaToken}});if(result.error)throw result.error;
   // Read server state before choosing the desired action.
   mine=new Set((await rpc('my_film_votes')).map(r=>r.film_id));}
  const rows=await rpc('set_film_vote',{p_film_id:id,p_voted:!mine.has(id)}),r=rows[0];
  counts.set(id,Number(r.votes));r.voted?mine.add(id):mine.delete(id);message('');
 }catch(e){if(e.message!=='cancelled')message(String(e.message).includes('vote_rate_limit')?'limit':'failed');}
 finally{busy=false;emit();}}
window.XMAS_VOTES={count:id=>ready?(counts.get(id)??0):null,mine:id=>mine.has(id),busy:()=>busy,toggle,refresh};
document.addEventListener('xmas:public-language',()=>{if(status.dataset.message)message(status.dataset.message);});
if(!validate()){message('setup');return;}
(async()=>{try{await script('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.1/dist/umd/supabase.js');
 client=window.supabase.createClient(cfg.supabaseUrl,cfg.publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
 await refresh();setInterval(()=>{if(!document.hidden&&!busy)refresh();},60000);
 window.addEventListener('focus',()=>{if(!busy)refresh();});
 }catch{message('offline');}})();
})();
