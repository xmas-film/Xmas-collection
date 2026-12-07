/* Supabase anonymous voting. Public totals need no account; first vote uses CAPTCHA. */
(()=>{'use strict';
const cfg=window.XMAS_VOTING_CONFIG||{},lang=()=>window.XMAS_PUBLIC_UI?.language()||'uk';
const texts={uk:{setup:'Спільне голосування ще не підключено.',captchaSetup:'Голосування стане доступним після налаштування захисту CAPTCHA.',offline:'Підрахунок голосів тимчасово недоступний. Спробуйте ще раз.',verify:'Перевірка перед першим голосом',close:'Закрити',failed:'Не вдалося зберегти голос. Спробуйте ще раз.',limit:'Зачекайте: не частіше одного разу на 2 секунди та 60 змін за годину.',privacy:'Анонімний обліковий запис зберігається у цьому браузері. Очищення його даних позбавить доступу до попередніх голосів. Захист: Supabase і Cloudflare Turnstile.'},pl:{setup:'Wspólne głosowanie nie jest podłączone.',captchaSetup:'Głosowanie będzie dostępne po skonfigurowaniu CAPTCHA.',offline:'Licznik głosów jest chwilowo niedostępny. Spróbuj ponownie.',verify:'Weryfikacja przed pierwszym głosem',close:'Zamknij',failed:'Nie udało się zapisać głosu. Spróbuj ponownie.',limit:'Poczekaj: jedna zmiana co 2 sekundy, do 60 na godzinę.',privacy:'Anonimowe konto jest zapisane w tej przeglądarce. Usunięcie jej danych usuwa dostęp do poprzednich głosów. Ochrona: Supabase i Cloudflare Turnstile.'},en:{setup:'Shared voting is not connected.',captchaSetup:'Voting will be available after CAPTCHA is configured.',offline:'Vote counts are temporarily unavailable. Please retry.',verify:'Verification before your first vote',close:'Close',failed:'Could not save your vote. Please retry.',limit:'Please wait: one change per 2 seconds, up to 60 per hour.',privacy:'Your anonymous account is saved in this browser. Clearing its data removes access to previous votes. Protection: Supabase and Cloudflare Turnstile.'}};
const t=k=>texts[lang()][k];let client,counts=new Map(),mine=new Set(),authorCount=0,authorMine=false,ready=false,busy=false,refreshTask=null,scriptTasks=new Map();
const status=document.createElement('p');status.className='public-vote-status';status.setAttribute('role','status');document.querySelector('.search-panel')?.append(status);
const emit=()=>document.dispatchEvent(new Event('xmas:public-votes')),message=k=>{status.dataset.message=k;status.textContent=k?t(k):'';};
function script(src){if(!scriptTasks.has(src))scriptTasks.set(src,new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src;s.onload=resolve;s.onerror=()=>{scriptTasks.delete(src);reject(Error('script'));};document.head.append(s);}));return scriptTasks.get(src);}
function validConfig(){if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(cfg.supabaseUrl||''))return false;const key=cfg.publishableKey||'';if(key.startsWith('sb_publishable_'))return true;try{return JSON.parse(atob(key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).role==='anon';}catch{return false;}}
async function rpc(name,args){const {data,error}=await client.rpc(name,args);if(error)throw error;return data;}
function adoptOwn(own){if(!Array.isArray(own.films)||typeof own.author!=='boolean')throw Error('invalid_state');mine=new Set(own.films.map(r=>r.film_id));authorMine=own.author;}
async function refresh(){if(!client)return;if(refreshTask)return refreshTask;
 refreshTask=(async()=>{try{const all=await rpc('vote_summary');if(!Array.isArray(all.films)||!Number.isSafeInteger(Number(all.author))||Number(all.author)<0)throw Error('invalid_summary');
 const next=new Map();for(const r of all.films){const n=Number(r.votes);if(typeof r.film_id!=='string'||!Number.isSafeInteger(n)||n<0)throw Error('invalid_summary');next.set(r.film_id,n);}
 const {data:{session},error}=await client.auth.getSession();if(error)throw error;const own=session?await rpc('my_vote_state'):{films:[],author:false};adoptOwn(own);
 counts=next;authorCount=Number(all.author);ready=true;message('');
 }catch{ready=false;message('offline');}finally{emit();}})();try{await refreshTask;}finally{refreshTask=null;}}
async function captcha(){
 const d=document.createElement('dialog'),h=document.createElement('h2'),p=document.createElement('p'),box=document.createElement('div'),b=document.createElement('button');d.className='public-vote-dialog';h.textContent=t('verify');p.textContent=t('privacy');b.textContent=t('close');d.append(h,p,box,b);document.body.append(d);d.showModal();let widget;
 try{return await new Promise((resolve,reject)=>{let done=false;const finish=(error,token)=>{if(done)return;done=true;clearTimeout(timeout);error?reject(error):resolve(token);};const timeout=setTimeout(()=>finish(Error('captcha_timeout')),120000);b.onclick=()=>d.close();d.addEventListener('close',()=>finish(Error('cancelled')));
 (async()=>{try{if(!window.turnstile)await script('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit');if(done)return;widget=window.turnstile.render(box,{sitekey:cfg.turnstileSiteKey,callback:token=>finish(null,token),'error-callback':()=>finish(Error('captcha')),'expired-callback':()=>finish(Error('captcha_expired'))});}catch(e){finish(e);}})();
 });}finally{if(widget!==undefined)window.turnstile?.remove(widget);d.remove();}}
async function change(kind,id){if(busy)return;if(!client){message('setup');return;}busy=true;emit();
 try{if(refreshTask)await refreshTask;if(!ready){await refresh();if(!ready)return;}
 const {data:{session},error}=await client.auth.getSession();if(error)throw error;
 if(!session){if(!cfg.turnstileSiteKey){message('captchaSetup');return;}const captchaToken=await captcha();const result=await client.auth.signInAnonymously({options:{captchaToken}});if(result.error)throw result.error;}
 // Re-read this account's choices before toggling, including changes in other tabs.
 adoptOwn(await rpc('my_vote_state'));
 if(kind==='author'){const [r]=await rpc('set_author_like',{p_voted:!authorMine});authorCount=Number(r.votes);authorMine=r.voted;}
 else{const [r]=await rpc('set_film_vote',{p_film_id:id,p_voted:!mine.has(id)});counts.set(id,Number(r.votes));r.voted?mine.add(id):mine.delete(id);}message('');
 }catch(e){if(e.message!=='cancelled')message(String(e.message).includes('vote_rate_limit')?'limit':'failed');}finally{busy=false;emit();}}
window.XMAS_VOTES={count:id=>ready?(counts.get(id)??0):null,mine:id=>mine.has(id),authorCount:()=>ready?authorCount:null,authorMine:()=>authorMine,busy:()=>busy,toggle:id=>change('film',id),toggleAuthor:()=>change('author'),refresh};
document.addEventListener('xmas:public-language',()=>{if(status.dataset.message)message(status.dataset.message);});
if(!validConfig()){message('setup');return;}
(async()=>{try{await script('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.1/dist/umd/supabase.js');client=window.supabase.createClient(cfg.supabaseUrl,cfg.publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});await refresh();setInterval(()=>{if(!document.hidden&&!busy)refresh();},60000);window.addEventListener('focus',()=>{if(!busy)refresh();});window.addEventListener('online',()=>{if(!busy)refresh();});}catch{message('offline');}})();
})();
