
// TimeLog 3.3.13 — offline PWA; model parameters are imported locally.

const VERSION = '3.3.13';
const MIN = 60000;
function emptyState() { return {schema:1, revision:0, active:null, entries:[], credits:[], openings:{}}; }
function assert(ok, message) { if (!ok) throw new Error(message); }
function isTime(n) { return Number.isSafeInteger(n) && n > 0 && n < 8640000000000000; }
function cleanNote(s) { return String(s == null ? '' : s).trim().slice(0, 1000); }
function validEntry(e) {
  return e && typeof e.id === 'string' && e.id.length > 0 && isTime(e.start) && isTime(e.end) && e.end > e.start && Number.isSafeInteger(e.pauseMs) && e.pauseMs >= 0 && e.pauseMs <= e.end-e.start && typeof e.note === 'string' && (e.autoPauseMs===undefined || (Number.isSafeInteger(e.autoPauseMs) && e.autoPauseMs>=0 && e.autoPauseMs<=e.pauseMs)) && (e.autoPause===undefined || typeof e.autoPause==='boolean');
}
// Independent CKM ledger. Money is stored as integer cents; shift duration uses local clock minutes.
function ckmEmpty(){return {rateCents:null,shifts:{early:null,late:null},entries:[]};}
function ckmData(s){return s.ckm||ckmEmpty();}
function ckmTime(t){return typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t);}
function ckmMinute(t){assert(ckmTime(t),'Bitte gültige Uhrzeiten eingeben.');return Number(t.slice(0,2))*60+Number(t.slice(3));}
function ckmDuration(start,end){const a=ckmMinute(start),b=ckmMinute(end),gross=b<a?b+1440-a:b-a;assert(gross>0,'Beginn und Ende dürfen nicht gleich sein.');return gross;}
function ckmMoney(c,positive=false){return Number.isSafeInteger(c)&&c>=(positive?1:0)&&c<=99999999;}
function ckmParseMoney(v,positive=false){const m=String(v).trim().match(/^(\d{1,6})(?:[,.](\d{1,2}))?$/);assert(m,'Bitte einen Eurobetrag mit höchstens zwei Nachkommastellen eingeben.');const c=Number(m[1])*100+Number((m[2]||'').padEnd(2,'0'));assert(ckmMoney(c,positive),'Ungültiger Eurobetrag.');return c;}
function ckmAmounts(e){const minutes=ckmDuration(e.start,e.end),wage=Math.round(minutes*e.rateCents/60);return {minutes,wage,tip:e.totalCents-wage,total:e.totalCents};}
function ckmSeasons(s){return (ckmData(s).seasons||[]).slice().sort((a,b)=>b.from.localeCompare(a.from));}
function ckmSeasonForDay(s,day){return ckmSeasons(s).find(x=>x.from<=day&&day<=x.to)||null;}
function ckmCurrentSeason(s,day=localDay(Date.now())){return ckmSeasons(s).find(x=>x.from<=day)||null;}
function ckmSeasonLabel(x){return x?'Saison '+x.from.slice(0,4):'Keine Saison definiert';}
function ckmSeasonEntries(s,key){const all=ckmMonthData(s).entries;return all.filter(e=>(ckmSeasonForDay(s,e.day)?.from.slice(0,4)||'unassigned')===key);}
function ckmSeasonTotals(s,key){const entries=ckmSeasonEntries(s,key);return entries.reduce((r,e)=>{const a=ckmAmounts(e);for(const k of ['minutes','wage','tip','total'])r[k]+=a[k];r.count++;r[e.shift]++;return r;},{entries,minutes:0,wage:0,tip:0,total:0,count:0,days:new Set(entries.map(e=>e.day)).size,early:0,late:0});}
function ckmSeasonSubtitle(s){return ckmSeasonLabel(ckmCurrentSeason(s));}
function validCkmSeasons(seasons){
 assert(Array.isArray(seasons),'Ungültige CKM-Saisonen.');const years=new Set();
 for(const x of seasons){assert(x&&validDay(x.from)&&validDay(x.to)&&x.from<=x.to,'Ungültiger Saisonzeitraum.');const y=x.from.slice(0,4);assert(!years.has(y),'Pro Beginnjahr ist nur eine Saison zulässig.');years.add(y);}
 const sorted=seasons.slice().sort((a,b)=>a.from.localeCompare(b.from));for(let i=1;i<sorted.length;i++)assert(sorted[i-1].to<sorted[i].from,'Saisonzeiträume dürfen sich nicht überschneiden.');
}
function validCkm(c){
 assert(c&&typeof c==='object'&&(c.rateCents===null||ckmMoney(c.rateCents,true))&&c.shifts&&Array.isArray(c.entries),'Ungültige CKM-Daten.');
 for(const key of ['early','late']){const p=c.shifts[key];assert(p===null||p&&ckmTime(p.start)&&ckmTime(p.end),'Ungültige CKM-Schichtvorgabe.');if(p)ckmDuration(p.start,p.end);}
 for(const e of c.entries){assert(e&&typeof e.id==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(e.id)&&validDay(e.day)&&['early','late'].includes(e.shift)&&ckmMoney(e.rateCents,true)&&ckmMoney(e.totalCents),'Ungültiger CKM-Eintrag.');ckmAmounts(e);}
 assert(new Set(c.entries.map(e=>e.id)).size===c.entries.length,'Doppelte CKM-ID.');if(c.seasons!==undefined)validCkmSeasons(c.seasons);return c;
}
function ckmChange(s,a,now){const c=ckmData(s);s.ckm=c;
 if(a.type==='ckmConfig'){
  assert(ckmMoney(a.rateCents,true),'Ungültiger CKM-Stundenlohn.');
  c.rateCents=a.rateCents;c.shifts=JSON.parse(JSON.stringify(a.shifts));
  // Historic rates change only through an explicitly selected bulk correction.
  assert(a.applyAll===undefined||typeof a.applyAll==='boolean','Ungültige CKM-Korrekturauswahl.');
  if(a.applyAll===true)for(const e of c.entries)e.rateCents=a.rateCents;
 }
 else if(a.type==='ckmSeasonSave'){
  const seasons=(c.seasons||[]).slice();const old=a.year?seasons.find(x=>x.from.slice(0,4)===a.year):null;assert(!a.year||old,'Saison nicht gefunden.');
  assert(validDay(a.from)&&validDay(a.to),'Bitte gültige Saisontermine eingeben.');
  c.seasons=seasons.filter(x=>x!==old).concat({from:a.from,to:a.to});validCkmSeasons(c.seasons);
 }
 else if(a.type==='ckmSave'){
  const old=a.id?c.entries.find(e=>e.id===a.id):null;assert(!a.id||old,'CKM-Eintrag nicht gefunden.');
  assert(validDay(a.day)&&a.day<=localDay(now),'Bitte ein gültiges, nicht zukünftiges Datum wählen.');
  const e={id:old?old.id:newId(now),day:a.day,shift:a.shift,start:a.start,end:a.end,totalCents:a.totalCents,rateCents:a.rateCents===undefined?(old?old.rateCents:c.rateCents):a.rateCents};
  c.entries=c.entries.filter(x=>x.id!==e.id).concat(e);
 }else if(a.type==='ckmDelete'){assert(c.entries.some(e=>e.id===a.id),'CKM-Eintrag nicht gefunden.');c.entries=c.entries.filter(e=>e.id!==a.id);}
 else throw new Error('Unbekannte CKM-Aktion.');
 validCkm(c);s.revision++;return validateState(s);
}
function ckmMonthData(s,m){const entries=ckmData(s).entries.slice().sort((a,b)=>b.day.localeCompare(a.day)||b.start.localeCompare(a.start)||b.id.localeCompare(a.id));const sum=entries.reduce((r,e)=>{const a=ckmAmounts(e);for(const k of ['minutes','wage','tip','total'])r[k]+=a[k];return r;},{minutes:0,wage:0,tip:0,total:0});return {entries,...sum};}
function ckmEuro(c){return (c/100).toLocaleString('de-AT',{minimumFractionDigits:2,maximumFractionDigits:2});}
function ckmCsv(s,m){const r=ckmMonthData(s,m),fmt=c=>(c/100).toFixed(2).replace('.',','),q=v=>'\"'+String(v).replace(/\"/g,'\"\"')+'\"';const rows=[['Datum','Schicht','Beginn','Ende','Ende Folgetag','Arbeitsminuten','Stundenlohn EUR','Gesamt EUR','Lohn EUR','Trinkgeld / Differenz EUR']];for(const e of r.entries){const a=ckmAmounts(e);rows.push([e.day,e.shift==='early'?'Früh':'Spät',e.start,e.end,e.end<e.start?'Ja':'Nein',a.minutes,fmt(e.rateCents),fmt(a.total),fmt(a.wage),fmt(a.tip)]);}rows.push(['Summe','','','','',r.minutes,'',fmt(r.total),fmt(r.wage),fmt(r.tip)]);return '\uFEFF'+rows.map(row=>row.map(q).join(';')).join('\r\n')+'\r\n';}

function validateState(s) {
  assert(s && s.schema === 1 && Number.isSafeInteger(s.revision) && s.revision >= 0 && Array.isArray(s.entries), 'Unbekanntes oder beschädigtes Datenformat.');
  if(s.credits===undefined)s.credits=[];
  if(s.openings===undefined)s.openings={};
  assert(Array.isArray(s.credits) && s.credits.every(c=>c && typeof c.id==='string' && validDay(c.day) && Object.keys(CREDIT_TYPES).includes(c.type) && Number.isInteger(c.minutes) && c.minutes>=0 && c.minutes<=1440 && typeof c.note==='string' && validCreditInterval(c)), 'Ungültige Abwesenheitsbuchung.');
  assert(new Set(s.credits.map(c=>c.id)).size===s.credits.length,'Doppelte Abwesenheits-ID.');
  assert(s.credits.every(c=>c.vacationRange===undefined||(c.vacationRange===true&&c.type==='URL'&&!hasCreditInterval(c))), 'Ungültige Urlaubsbuchung.');
  assert(s.openings && typeof s.openings==='object' && !Array.isArray(s.openings) && Object.entries(s.openings).every(([k,v])=>/^\d{4}-(0[1-9]|1[0-2])$/.test(k)&&Number.isSafeInteger(v)), 'Ungültiger Anfangssaldo.');
  assert(s.entries.every(validEntry), 'Ungültiger Zeiteintrag.');
  assert(new Set(s.entries.map(e=>e.id)).size === s.entries.length, 'Doppelte Eintrags-ID.');
  const sorted = s.entries.slice().sort((a,b)=>a.start-b.start);
  for (let i=1; i<sorted.length; i++) assert(sorted[i-1].end <= sorted[i].start, 'Überlappende Arbeitszeiten.');
  if (s.active !== null) {
    const a=s.active;
    assert(a && typeof a.id==='string' && a.id.length && isTime(a.start) && Number.isSafeInteger(a.pauseMs) && a.pauseMs>=0 && typeof a.note==='string' && (a.pauseStart===null || (isTime(a.pauseStart) && a.pauseStart>=a.start && a.pauseMs<=a.pauseStart-a.start)), 'Ungültige laufende Arbeitszeit.');
    assert(a.lastPauseEnd===undefined||(isTime(a.lastPauseEnd)&&a.lastPauseEnd>=a.start+a.pauseMs&&(a.pauseStart===null||a.lastPauseEnd<=a.pauseStart)),'Ungültige letzte Pausenendzeit.');
    assert(!s.entries.some(e=>e.id===a.id || e.end>a.start), 'Laufende Arbeitszeit überschneidet sich mit einem Eintrag.');
  }
  assert(s.entries.every(e=>/^[A-Za-z0-9_-]{1,160}$/.test(e.id))&&s.credits.every(c=>/^[A-Za-z0-9_-]{1,160}$/.test(c.id)), 'Ungültige Buchungs-ID.');
  if(s.octoberReference!==undefined){const o=s.octoberReference;assert(o&&Number.isSafeInteger(o.entries)&&o.entries>=0&&Number.isSafeInteger(o.credits)&&o.credits>=0&&Array.isArray(o.skipped)&&o.skipped.every(validDay),'Ungültige Referenz-Metadaten.');}
  if(s.model!==undefined)validateModel(s.model);
  if(s.pauseDaysHistory!==undefined){assert(s.model&&Array.isArray(s.pauseDaysHistory)&&s.pauseDaysHistory.every((p,i,all)=>p&&validDay(p.from)&&Array.isArray(p.days)&&p.days.length===7&&p.days.every(v=>typeof v==='boolean')&&(!i||all[i-1].from<p.from)&&(p.minimums===undefined||validPauseMinimums(p.minimums,s.model))),'Ungültige Pausentag-Einstellungen.');}
  if(s.fixedPauseConfig!==undefined){const p=s.fixedPauseConfig;assert(s.model&&p&&Array.isArray(p.days)&&p.days.length===7&&p.days.every(v=>typeof v==='boolean')&&validWindow(p.window),'Ungültige feste Pausenregel.');}
  if(s.fixedPauseDays!==undefined){assert(s.model&&s.fixedPauseDays&&typeof s.fixedPauseDays==='object'&&!Array.isArray(s.fixedPauseDays)&&Object.entries(s.fixedPauseDays).every(([d,w])=>validDay(d)&&(w===null||validWindow(w))),'Ungültige Pausenfenster pro Tag.');}
  for(const c of s.credits){const w=fixedWindow(c.day,s);if(c.pauseExcludedMinutes!==undefined||(w&&hasCreditInterval(c)))assert(w&&c.pauseExcludedMinutes===windowOverlap(c.absenceStart,c.absenceEnd,w,c.day)/MIN,'Ungültige Pausenverrechnung der Arztzeit.');}
  if(s.reference!==undefined){const r=s.reference;assert(r&&/^\d{4}-(0[1-9]|1[0-2])$/.test(r.month)&&Array.isArray(r.rows)&&r.rows.length<=30&&r.rows.every(t=>typeof t==='string'&&t.length<=1000),'Ungültige Referenzwerte.');const c=r.carry;assert(c&&validDay(c.start)&&weekStart(c.start)===c.start&&Number.isInteger(c.days)&&c.days>=1&&c.days<=6&&Number.isSafeInteger(c.actual)&&c.actual>=0&&c.actual<=10080&&Number.isSafeInteger(c.plus)&&(!s.model||c.plus===c.actual-Array.from({length:c.days},(_,i)=>dayTarget(addDay(c.start,i),s)).reduce((a,b)=>a+b,0)),'Ungültiger Wochenübertrag.');}
  if(s.monthlyReferences!==undefined){assert(s.monthlyReferences&&typeof s.monthlyReferences==='object'&&!Array.isArray(s.monthlyReferences)&&Object.entries(s.monthlyReferences).every(([m,r])=>validImportMonth(m)&&validMonthlyRows(r)),'Ungültige Monatsreferenzen.');}
  if(s.vacationBalances!==undefined){assert(s.vacationBalances&&typeof s.vacationBalances==='object'&&!Array.isArray(s.vacationBalances)&&Object.entries(s.vacationBalances).every(([m,r])=>validImportMonth(m)&&validVacationBalance(r)),'Ungültige Urlaubsreferenzsalden.');}
  assert(s.credits.every(c=>c.zaDebitMinutes===undefined||(c.type==='ZA'&&c.minutes>0&&c.zaDebitMinutes===c.minutes)),'Ungültige separate ZA-Belastung.');
  if(s.fiscalEndMonth!==undefined)assert(Number.isInteger(s.fiscalEndMonth)&&s.fiscalEndMonth>=1&&s.fiscalEndMonth<=12,'Ungültiger Geschäftsjahresmonat.');
  if(s.fiscalClosings!==undefined)assert(s.fiscalEndMonth!==undefined&&s.fiscalClosings&&typeof s.fiscalClosings==='object'&&!Array.isArray(s.fiscalClosings)&&Object.entries(s.fiscalClosings).every(([m,v])=>validFiscalMonth(s,m)&&validFiscalClosing(v)),'Ungültiger Geschäftsjahresabschluss.');
  if(s.ckm!==undefined)validCkm(s.ckm);
  if(s.monthChecks!==undefined)assert(s.monthChecks&&typeof s.monthChecks==='object'&&!Array.isArray(s.monthChecks)&&Object.entries(s.monthChecks).every(([m,v])=>validImportMonth(m)&&validMonthCheck(v)),'Ungültige Monatsprüfungen.');
  if(s.closingChecks!==undefined)assert(s.closingChecks&&typeof s.closingChecks==='object'&&!Array.isArray(s.closingChecks)&&Object.entries(s.closingChecks).every(([m,v])=>validImportMonth(m)&&m>=CLOSING_TEST_MONTH&&validClosingCheck(v,m)),'Ungültige Abschlussprüfungen.');
  return s;
}
function newId(now) { return now.toString(36)+'-'+Math.random().toString(36).slice(2,12); }
function localDay(t) { const d=new Date(t); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
function localInput(t) { const d=new Date(t); return localDay(t)+'T'+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'); }
function parseLocal(s, old) {
  if (old && s===localInput(old)) return old;
  assert(typeof s==='string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(s),'Bitte Datum und Uhrzeit vollständig eingeben.');
  const [y,m,d,h,min]=s.match(/\d+/g).map(Number);
  const value=new Date(y,m-1,d,h,min,0,0).getTime();
  assert(isTime(value) && localInput(value)===s,'Diese lokale Uhrzeit existiert nicht oder ist ungültig.');
  return value;
}
// Optional timed AB metadata; legacy minute-only credits remain valid.
function hasCreditInterval(c){return c.absenceStart!==undefined||c.absenceEnd!==undefined;}
function validCreditInterval(c){const excluded=c.pauseExcludedMinutes;return !hasCreditInterval(c)?excluded===undefined:(c.type==='AB'&&isTime(c.absenceStart)&&isTime(c.absenceEnd)&&c.absenceEnd>c.absenceStart&&(excluded===undefined||(Number.isInteger(excluded)&&excluded>=0&&excluded<=1440))&&(c.absenceEnd-c.absenceStart)===(c.minutes+(excluded||0))*MIN);}
function timedCreditConflict(s,start,end){return s.credits.some(c=>hasCreditInterval(c)&&start<c.absenceEnd&&c.absenceStart<end);}
function creditInterval(day,from,to){
  assert(validDay(day),'Bitte ein gültiges Datum wählen.');
  assert(/^([01]\d|2[0-3]):[0-5]\d$/.test(from)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(to),'Bitte Aus- und Einstempelzeit vollständig eingeben.');
  const start=parseLocal(day+'T'+from),end=parseLocal(day+'T'+to);
  assert(end>start,'Die Einstempelzeit muss nach der Ausstempelzeit liegen.');
  return {start,end,minutes:(end-start)/MIN};
}
// A retrospective AB credit may replace part of one completed same-day work entry, only with explicit consent.
function creditSplitCandidate(s,interval,day){
 const hits=s.entries.filter(e=>interval.start<e.end&&e.start<interval.end);
 if(!hits.length)return null;
 assert(hits.length===1,'Mehrere Arbeitsbuchungen betroffen. Bitte die Arbeitszeiten im Kalender zuerst manuell korrigieren.');
 const e=hits[0];
 assert(localDay(e.start)===day&&localDay(e.end)===day&&e.start<=interval.start&&interval.end<=e.end&&(e.start<interval.start||interval.end<e.end),'Bitte die betroffene Arbeitsbuchung im Kalender zuerst manuell korrigieren.');
 assert(e.pauseMs===(e.autoPauseMs||0),'Die Arbeitsbuchung enthält eine erfasste Pause ohne genaue Zeitlage. Bitte die Arbeitszeit und Pause zuerst im Kalender manuell aufteilen.');
 return e;
}
function splitWorkForCredit(s,e,interval,now){
 const pieces=[];
 if(e.start<interval.start)pieces.push({...e,end:interval.start,pauseMs:0,autoPauseMs:0});
 if(interval.end<e.end)pieces.push({...e,id:pieces.length?newId(now):e.id,start:interval.end,pauseMs:0,autoPauseMs:0});
 s.entries=s.entries.filter(x=>x.id!==e.id).concat(pieces);
 redistributePause(s,localDay(e.start));
}
// Retrospective AB during an active session: finish only the pre-absence portion,
// retain the post-absence session and commit both together with the credit.
function activeCreditSplitCandidate(s,interval,day){
 const a=s.active;
 if(!a||interval.end<=a.start)return null;
 assert(localDay(a.start)===day&&a.start<=interval.start,'Bitte die laufende Buchung zuerst im Kalender korrigieren; Arztzeit liegt nicht vollständig im laufenden Buchungstag.');
 assert(!a.pauseMs||(a.lastPauseEnd!==undefined&&a.lastPauseEnd<=interval.start&&a.pauseMs<=interval.start-a.start),'Bereits erfasste Pausen lassen sich nicht eindeutig zuordnen. Bitte die Buchung zuerst abschließen und im Kalender korrigieren.');
 assert(a.pauseStart===null||a.pauseStart>=interval.end,'Laufende Pause überschneidet sich mit der Arztzeit. Bitte die Pause und Buchung zuerst korrigieren.');
 return a;
}
function splitActiveForCredit(s,a,interval,now){
 adoptActiveWindow(s);
 if(a.start<interval.start){
  const e={id:newId(now),start:a.start,end:interval.start,pauseMs:a.pauseMs,note:a.note,autoPause:effectiveAutoDay(localDay(a.start),s),autoPauseMs:0};
  assert(validEntry(e),'Ungültige Arbeitszeit vor der Arztzeit.');
  // The old active start would otherwise trigger checkOverlap's active guard.
  s.active={...a,id:newId(now),start:interval.end,pauseMs:0};delete s.active.lastPauseEnd;
  checkOverlap(s,e);s.entries.push(e);
 }else{
  s.active={...a,id:newId(now),start:interval.end,pauseMs:0};delete s.active.lastPauseEnd;
 }
}
function checkOverlap(s,e) {
  assert(!vacationConflict(s,e.start,e.end),'Für diesen Zeitraum ist Urlaub eingetragen. Bitte zuerst im Kalender korrigieren.');
  assert(!s.entries.some(x=>x.id!==e.id && e.start<x.end && x.start<e.end),'Der Eintrag überschneidet sich mit einer vorhandenen Arbeitszeit.');
  assert(!s.active || e.end<=s.active.start,'Der Eintrag überschneidet sich mit der laufenden Arbeitszeit.');
  assert(!timedCreditConflict(s,e.start,e.end),'Der Eintrag überschneidet sich mit einer Arzt-/Behörden-Gutschrift.');
}
function pauseDaysOn(day,s=state){const base=modelOf(s).autoDays;const p=(s.pauseDaysHistory||[]).filter(p=>p.from<=day).slice(-1)[0];return p?p.days:base;}
function validPauseMinimums(values,model){return Array.isArray(values)&&values.length===7&&values.every(v=>Number.isInteger(v)&&v>=0&&v<=model.pauseThreshold);}
function pauseMinimumsOn(day,s=state){const m=modelOf(s);const p=(s.pauseDaysHistory||[]).filter(p=>p.from<=day&&p.minimums!==undefined).slice(-1)[0];return p?p.minimums:Array(7).fill(m.pauseMinimum);}
function pauseMinimumOn(day,s=state){return pauseMinimumsOn(day,s)[dayDate(day).getDay()];}
function autoDay(day,s=state) {return pauseDaysOn(day,s)[dayDate(day).getDay()];}
function defaultTimes(day,s=state){return modelOf(s).times[dayDate(day).getDay()];}
// A local, per-day snapshot keeps historic days and future configuration changes independent.
function validWindow(w){return Array.isArray(w)&&w.length===2&&w.every(v=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v))&&w[0]<w[1];}
function configuredWindow(day,s=state){const p=s.fixedPauseConfig;return p&&p.days[dayDate(day).getDay()]?p.window:null;}
function fixedWindow(day,s=state){return (s.fixedPauseDays||{})[day]||null;}
function dayHasData(day,s){return s.entries.some(e=>localDay(e.start)===day)||s.credits.some(c=>c.day===day)||(s.active&&localDay(s.active.start)===day);}
function prospectiveWindow(day,s=state){return Object.prototype.hasOwnProperty.call(s.fixedPauseDays||{},day)?fixedWindow(day,s):dayHasData(day,s)?null:configuredWindow(day,s);}
function ensureFixedDay(s,day){const w=prospectiveWindow(day,s);if(w){s.fixedPauseDays=s.fixedPauseDays||{};s.fixedPauseDays[day]=w.slice();}}
// An unsaved legacy session can use the configured window if no booked day needs conversion.
function activeNeedsWindow(s){const a=s.active;if(!a)return false;const day=localDay(a.start);return !Object.prototype.hasOwnProperty.call(s.fixedPauseDays||{},day)&&!!configuredWindow(day,s);}
function activeCanAdoptWindow(s){if(!activeNeedsWindow(s))return false;const day=localDay(s.active.start);return !s.entries.some(e=>localDay(e.start)===day)&&!s.credits.some(c=>c.day===day);}
function activeFixedWindow(s){return s.active?(fixedWindow(localDay(s.active.start),s)||(activeCanAdoptWindow(s)?configuredWindow(localDay(s.active.start),s):null)):null;}
function adoptActiveWindow(s){if(activeCanAdoptWindow(s)){const day=localDay(s.active.start);s.fixedPauseDays={...(s.fixedPauseDays||{}),[day]:configuredWindow(day,s).slice()};}}
function effectiveAutoDay(day,s=state){return !!prospectiveWindow(day,s)||autoDay(day,s);}
function windowBounds(w,day){return [parseLocal(day+'T'+w[0]),parseLocal(day+'T'+w[1])];}
function windowOverlap(start,end,w,day){const [a,b]=windowBounds(w,day);return Math.max(0,Math.min(end,b)-Math.max(start,a));}
function updateTimedCredits(s,day,w){for(const c of s.credits.filter(c=>c.day===day&&hasCreditInterval(c))){const excluded=w?windowOverlap(c.absenceStart,c.absenceEnd,w,day)/MIN:0; c.minutes=(c.absenceEnd-c.absenceStart)/MIN-excluded;if(w)c.pauseExcludedMinutes=excluded;else delete c.pauseExcludedMinutes;}}
function redistributePause(s,day){
 const es=s.entries.filter(e=>localDay(e.start)===day).sort((a,b)=>a.start-b.start);
 const eligible=es.filter(e=>e.autoPause===true);
 for(const e of eligible){e.pauseMs-=e.autoPauseMs||0;e.autoPauseMs=0;}
 const w=fixedWindow(day,s);
 if(w){
  // Manual pause durations have no known time location. Offset them against the work portion only.
  let manual=es.reduce((n,e)=>n+e.pauseMs,0);
  for(const e of eligible){const overlap=windowOverlap(e.start,e.end,w,day),covered=Math.min(manual,overlap);manual-=covered;const add=Math.min(overlap-covered,e.end-e.start-e.pauseMs);e.pauseMs+=add;e.autoPauseMs=add;}
  updateTimedCredits(s,day,w);return;
 }
 const gross=es.reduce((n,e)=>n+e.end-e.start,0);
 const model=modelOf(s);if(!autoDay(day,s)||gross<model.pauseThreshold*MIN)return;
 let remaining=Math.max(0,pauseMinimumOn(day,s)*MIN-es.reduce((n,e)=>n+e.pauseMs,0));
 for(const e of eligible){const add=Math.min(remaining,e.end-e.start-e.pauseMs);e.pauseMs+=add;e.autoPauseMs=add;remaining-=add;}
}
// Explicit day conversion; never migrate stored days on app startup or configuration alone.
function applyFixedDay(s,day,useFixed,now){
 assert(validDay(day)&&day<=localDay(now)&&dayHasData(day,s),'Bitte einen bereits gebuchten Tag auswählen.');
 assert(!s.active||localDay(s.active.start)!==day,'Bitte die laufende Buchung zuerst abschließen.');
 const w=useFixed?(configuredWindow(day,s)||fixedWindow(day,s)):null;
 assert(!useFixed||w,'Für diesen Wochentag ist kein festes Pausenfenster konfiguriert.');
 s.fixedPauseDays=s.fixedPauseDays||{};s.fixedPauseDays[day]=w?w.slice():null;
 updateTimedCredits(s,day,w);redistributePause(s,day);
}
function monthAB(s,m){return s.credits.filter(c=>c.type==='AB'&&c.day.slice(0,7)===m).reduce((n,c)=>n+c.minutes,0);}
function legacyABDays(s,m,today){return [...new Set(s.credits.filter(c=>c.type==='AB'&&hasCreditInterval(c)&&c.day.slice(0,7)===m&&c.day<=today&&!Object.prototype.hasOwnProperty.call(s.fixedPauseDays||{},c.day)&&(!s.active||localDay(s.active.start)!==c.day)).map(c=>c.day))].sort();}
function convertibleABDays(s,m,today){return legacyABDays(s,m,today).filter(d=>configuredWindow(d,s));}
function dayAB(d){return d.cs.filter(c=>c.type==='AB').reduce((n,c)=>n+c.minutes,0);}
function vacationConflict(s,start,end){return s.credits.some(c=>c.vacationRange===true&&c.type==='URL'&&c.day>=localDay(start)&&c.day<=localDay(Math.max(start,end-1)));}
function vacationPlan(s,from,to,now,id){
 assert(validDay(from)&&validDay(to)&&from<=to,'Bitte einen gültigen Zeitraum (Von/Bis) wählen.');
 const old=id?s.credits.find(c=>c.id===id&&c.vacationRange===true&&c.type==='URL'):null;
 assert(!id||old,'Urlaubsbuchung nicht gefunden.');
 const days=[],skipped=[],conflicts=[];let count=0;
 for(let day=from;day<=to;day=addDay(day,1)){
  assert(++count<=366,'Bitte höchstens 366 Kalendertage auf einmal erfassen.');
  if(!dayTarget(day,s)||holidayName(day,s)){skipped.push(day);continue;}
  const start=parseLocal(day+'T00:00'),end=parseLocal(addDay(day,1)+'T00:00');
  if(s.entries.some(e=>e.start<end&&start<e.end)||s.credits.some(c=>c.id!==id&&c.day===day)||(s.active&&s.active.start<end&&now>=start)){conflicts.push(day);continue;}
  days.push({day,minutes:dayTarget(day,s)});
 }
 return {days,skipped,conflicts,minutes:days.reduce((n,d)=>n+d.minutes,0)};
}
function change(state, action, now=Date.now()) {
  if(['closingCommit','closingUndo'].includes(action.type)){const next=action.type==='closingCommit'?closingCommit(state,action,now):closingUndo(state,action,now);next.revision=state.revision+1;return validateState(next);}
  const s=JSON.parse(JSON.stringify(state));
  if(['ckmConfig','ckmSave','ckmDelete','ckmSeasonSave'].includes(action.type))return ckmChange(s,action,now);
  modelOf(s);const a=s.active;
  if(!['activeFixedApply','fiscalClosing','discard','monthCheck','holidayBatch'].includes(action.type))adoptActiveWindow(s);
  switch(action.type) {
    case 'monthCheck': {
      assert(validImportMonth(action.month)&&monthEnd(action.month)<localDay(now),'Nur vergangene Monate prüfen.');
      s.monthChecks=s.monthChecks||{};if(action.value===null)delete s.monthChecks[action.month];else{assert(validMonthCheck(action.value)&&action.value.signature===monthCheckSignature(s,action.month,localDay(now)),'Monatsdaten haben sich geändert.');s.monthChecks[action.month]=action.value;}break;
    }
    case 'holidayBatch': {
      const days=missingBookingDays(s,localDay(now)).filter(d=>!d.active&&holidayName(d.day,s)).map(d=>d.day);
      assert(Array.isArray(action.days)&&days.length&&JSON.stringify(days)===JSON.stringify(action.days)&&action.confirmed===true,'Feiertagsliste hat sich geändert. Bitte erneut prüfen.');
      for(const day of days){ensureFixedDay(s,day);s.credits.push({id:newId(now),day,type:'FT',minutes:dayTarget(day,s),note:''});}break;
    }
    case 'vacationRange': {
      const plan=vacationPlan(s,action.from,action.to,now,action.id);
      assert(!plan.conflicts.length,'Bereits gebuchte Tage: '+plan.conflicts.join(', ')+'. Bitte zuerst korrigieren.');
      assert(plan.days.length,'Keine Soll-Arbeitstage im gewählten Zeitraum.');
      s.credits=s.credits.filter(c=>c.id!==action.id);
      for(const d of plan.days)s.credits.push({id:action.id&&plan.days.length===1?action.id:newId(now),day:d.day,type:'URL',minutes:d.minutes,note:cleanNote(action.note),vacationRange:true});
      break;
    }
    case 'start': {
      assert(!a,'Es läuft bereits ein Arbeitstag.');
      const start=action.start===undefined?now:parseLocal(action.start);
      assert(localDay(start)===localDay(now),'Bitte eine Beginnzeit für heute wählen.');
      assert(start<=now,'Der Arbeitsbeginn darf nicht in der Zukunft liegen.');
      assert(!vacationConflict(s,start,now+1),'Für diesen Tag ist Urlaub eingetragen. Bitte zuerst im Kalender korrigieren.');
      assert(!s.entries.some(e=>e.end>start),'Der Arbeitsbeginn überschneidet sich mit einer gespeicherten Arbeitszeit.');
      assert(!s.credits.some(c=>hasCreditInterval(c)&&c.absenceEnd>start),'Der Arbeitsbeginn überschneidet sich mit einer Arzt-/Behörden-Gutschrift.');
      ensureFixedDay(s,localDay(start));s.active={id:newId(now),start,pauseMs:0,pauseStart:null,note:cleanNote(action.note)}; break;
    }
    case 'pause':
      assert(a && a.pauseStart===null,'Keine laufende Arbeitsphase.');
      assert(now>=a.start+a.pauseMs,'Die Systemzeit ist zurückgesprungen.');
      a.pauseStart=now; a.note=cleanNote(action.note); break;
    case 'resume':
      assert(a && a.pauseStart!==null,'Es läuft keine Pause.');
      assert(now>=a.pauseStart,'Die Systemzeit ist zurückgesprungen.');
      a.pauseMs+=now-a.pauseStart; a.lastPauseEnd=now; a.pauseStart=null; a.note=cleanNote(action.note); break;
    case 'stop': {
      assert(a,'Keine laufende Arbeitszeit.');
      const reviewed=action.reviewEnd!==undefined;
      if(reviewed){
        assert(action.id===a.id&&isTime(action.reviewEnd)&&action.reviewEnd<=now,'Die laufende Buchung oder Uhrzeit hat sich geändert. Bitte erneut prüfen.');
        const start=parseLocal(action.start,a.start);
        assert(localDay(start)===localDay(a.start),'Der Beginn muss am ursprünglichen Buchungstag liegen.');
        assert(start<=a.start||!a.pauseMs,'Beginn nach bereits erfasster Pause nicht eindeutig prüfbar. Bitte zuerst unverändert abschließen und danach im Kalender korrigieren.');
        assert(a.pauseStart===null||start<=a.pauseStart,'Der Beginn darf nicht nach Beginn der laufenden Pause liegen.');
        a.start=start;
      }
      const end=action.end===undefined?now:parseLocal(action.end,reviewed?action.reviewEnd:undefined);
      assert(end<=now,'Das Arbeitsende darf nicht in der Zukunft liegen.');
      assert(end>a.start,'Das Arbeitsende muss nach dem Arbeitsbeginn liegen.');
      assert(a.pauseStart===null||end>=a.pauseStart,'Das Arbeitsende darf nicht vor Beginn der laufenden Pause liegen.');
      assert(a.lastPauseEnd===undefined||end>=a.lastPauseEnd,'Das Arbeitsende darf nicht vor einer bereits beendeten Pause liegen.');
      assert(action.end===undefined||(reviewed&&end===action.reviewEnd)||!a.pauseMs||a.lastPauseEnd!==undefined,'Die Pausenzeiten dieser älteren laufenden Buchung sind nicht vollständig datiert. Bitte regulär beenden und anschließend die Buchung bearbeiten.');
      adoptActiveWindow(s);
      const e={id:a.id,start:a.start,end,pauseMs:a.pauseMs+(a.pauseStart===null?0:end-a.pauseStart),note:cleanNote(action.note),autoPause:effectiveAutoDay(localDay(a.start),s),autoPauseMs:0};
      assert(validEntry(e),'Die Arbeitsdauer ist ungültig.');
      s.active=null; checkOverlap(s,e); s.entries.push(e); redistributePause(s,localDay(e.start)); break;
    }
    case 'fixedPauseConfig': {
      assert(Array.isArray(action.days)&&action.days.length===7&&action.days.every(v=>typeof v==='boolean')&&validWindow(action.window),'Bitte gültige Pausentage und ein Zeitfenster mit Ende nach Beginn wählen.');
      s.fixedPauseConfig={days:action.days.slice(),window:action.window.slice()};adoptActiveWindow(s);
      if(action.applyDay!==undefined){assert(action.confirmed===true&&configuredWindow(action.applyDay,s),'Bitte den Wochentag auswählen und die Tageskorrektur bestätigen.');applyFixedDay(s,action.applyDay,true,now);}break;
    }
    case 'activeFixedApply': {
      assert(a&&action.id===a.id&&action.confirmed===true&&activeNeedsWindow(s),'Bitte die aktuelle laufende Buchung und Pausenregel prüfen.');
      const day=localDay(a.start);s.fixedPauseDays={...(s.fixedPauseDays||{}),[day]:configuredWindow(day,s).slice()};redistributePause(s,day);break;
    }
    case 'fixedPauseApply': {
      applyFixedDay(s,action.day,action.useFixed,now);break;
    }
    case 'fixedPauseMonthAB': {
      assert(/^\d{4}-(0[1-9]|1[0-2])$/.test(action.month)&&action.confirmed===true,'Bitte Monatskorrektur bestätigen.');
      const days=convertibleABDays(s,action.month,localDay(now));
      assert(days.length&&JSON.stringify(days)===JSON.stringify(action.days),'Buchungen haben sich geändert. Bitte erneut prüfen.');
      for(const day of days)applyFixedDay(s,day,true,now);break;
    }
    case 'pauseDays': {
      const today=localDay(now);assert(action.from===today||action.from===addDay(today,1),'Bitte heute oder morgen als Gültigkeitsbeginn wählen.');
      assert(!a||localDay(a.start)<action.from,'Für den laufenden Tag kann die Regel nicht geändert werden. Bitte ab morgen einstellen.');
      assert(Array.isArray(action.days)&&action.days.length===7&&action.days.every(v=>typeof v==='boolean'),'Ungültige Pausentage.');
      assert(!s.entries.some(e=>localDay(e.start)>=action.from),'Ab diesem Datum sind bereits Arbeitszeiten gespeichert. Bitte einen späteren Gültigkeitsbeginn wählen.');
      const minimums=action.minimums===undefined?pauseMinimumsOn(action.from,s):action.minimums;assert(validPauseMinimums(minimums,modelOf(s)),'Bitte gültige ganze Pausenminuten je Wochentag eingeben.');s.pauseDaysHistory=(s.pauseDaysHistory||[]).filter(p=>p.from!==action.from);s.pauseDaysHistory.push({from:action.from,days:action.days.slice(),minimums:minimums.slice()});s.pauseDaysHistory.sort((x,y)=>x.from.localeCompare(y.from));break;
    }
    case 'saveNote': assert(a,'Keine laufende Arbeitszeit.'); a.note=cleanNote(action.note); break;
    case 'discard': assert(a,'Keine laufende Arbeitszeit.'); assert(action.id===undefined||action.id===a.id,'Die laufende Buchung hat sich geändert. Bitte erneut prüfen.'); s.active=null; break;
    case 'save': {
      const old=action.id?s.entries.find(e=>e.id===action.id):null;
      assert(!action.id || old,'Eintrag nicht gefunden.');
      const start=parseLocal(action.start,old&&old.start),end=parseLocal(action.end,old&&old.end);
      assert(end>start,'Das Arbeitsende muss nach dem Arbeitsbeginn liegen.');
      assert(end<=now,'Das Arbeitsende darf nicht in der Zukunft liegen.');
      const raw=String(action.pause).trim();
      assert(raw!=='' && Number.isFinite(Number(raw)) && Number(raw)>=0,'Bitte eine gültige Pausendauer in Minuten eingeben.');
      const oldBase=old?old.pauseMs-(old.autoPauseMs||0):0;
      const pauseMs=old && raw===String(Math.round(oldBase/MIN*100)/100)?oldBase:Math.round(Number(raw)*MIN);
      assert(pauseMs<=end-start,'Die Pause darf nicht länger als die Arbeitszeit sein.');
      const e={id:old?old.id:newId(now),start,end,pauseMs,note:cleanNote(action.note),autoPause:action.autoPause===true,autoPauseMs:0};
      checkOverlap(s,e); ensureFixedDay(s,localDay(start)); s.entries=s.entries.filter(x=>x.id!==e.id); s.entries.push(e); if(old&&localDay(old.start)!==localDay(start))redistributePause(s,localDay(old.start)); redistributePause(s,localDay(e.start)); break;
    }
    case 'credit': {
      assert(validDay(action.day)&&action.day<=localDay(now),'Ungültiges oder zukünftiges Datum.');
      assert(Object.keys(CREDIT_TYPES).includes(action.kind),'Unbekannte Buchungsart.');
      const timed=action.fromTime!==undefined||action.toTime!==undefined;
      assert(!timed||action.kind==='AB','Zeitintervalle sind nur für Arzt/Behörde vorgesehen.');
      const interval=timed?creditInterval(action.day,action.fromTime,action.toTime):null;
      const minutes=interval?interval.minutes:action.minutes;
      assert(Number.isInteger(minutes)&&minutes>=0&&minutes<=1440,'Ungültige Minutenanzahl.');
      assert(!action.id||s.credits.some(c=>c.id===action.id),'Buchung nicht gefunden.');
      const previous=s.credits.find(c=>c.id===action.id);assert(!previous||!previous.vacationRange,'Bitte die Urlaubsbuchung im Urlaubsdialog bearbeiten.');assert(!s.credits.some(c=>c.id!==action.id&&c.day===action.day&&c.vacationRange),'Für diesen Tag ist Urlaub eingetragen. Bitte zuerst korrigieren.');ensureFixedDay(s,action.day);const other=s.credits.filter(c=>c.id!==action.id);
      const c={id:action.id||newId(now),day:action.day,type:action.kind,minutes,note:cleanNote(action.note)};
      if(previous&&previous.zaDebitMinutes!==undefined&&c.type==='ZA'&&c.minutes>0)c.zaDebitMinutes=c.minutes;
      if(interval){
        assert(interval.end<=now,'Die Einstempelzeit darf nicht in der Zukunft liegen.');
        const activeCandidate=activeCreditSplitCandidate(s,interval,action.day);
        assert(!other.some(x=>hasCreditInterval(x)&&interval.start<x.absenceEnd&&x.absenceStart<interval.end),'Die Gutschrift überschneidet sich mit einer vorhandenen Arzt-/Behörden-Gutschrift.');
        const candidate=creditSplitCandidate(s,interval,action.day);
        if(activeCandidate){
          assert(!candidate&&!action.id,'Bitte die Arbeitsbuchung vor dem Bearbeiten der Gutschrift manuell korrigieren.');
          assert(action.splitActiveId===activeCandidate.id&&!action.splitEntryId,'Bitte die Aufteilung der laufenden Arbeitsbuchung bestätigen.');
          splitActiveForCredit(s,activeCandidate,interval,now);
        }else if(candidate){
          assert(!action.splitActiveId,'Die laufende Arbeitsbuchung hat sich geändert. Bitte erneut prüfen.');
          assert(!action.id,'Bitte die Arbeitsbuchung vor dem Bearbeiten der Gutschrift manuell korrigieren.');
          assert(action.splitEntryId===candidate.id,'Bitte die Aufteilung der vorhandenen Arbeitsbuchung bestätigen.');
          splitWorkForCredit(s,candidate,interval,now);
        }else assert(!action.splitEntryId&&!action.splitActiveId,'Die betroffene Arbeitsbuchung hat sich geändert. Bitte erneut prüfen.');
        c.absenceStart=interval.start;c.absenceEnd=interval.end;
      }
      assert(other.filter(x=>x.day===c.day).reduce((n,x)=>n+x.minutes,0)+c.minutes<=1440,'Zeitgutschriften überschreiten 24 Stunden.');
      s.credits=other.concat(c);if(fixedWindow(c.day,s)||action.splitActiveId)redistributePause(s,c.day);if(previous&&previous.day!==c.day&&fixedWindow(previous.day,s))redistributePause(s,previous.day);break;
    }
    case 'deleteCredit':
      {const c=s.credits.find(c=>c.id===action.id);assert(c,'Buchung nicht gefunden.');s.credits=s.credits.filter(c=>c.id!==action.id);if(fixedWindow(c.day,s))redistributePause(s,c.day);break;}
    case 'fiscalClosing':
      assert(validFiscalMonth(s,action.month)&&monthEnd(action.month)<localDay(now),'Nur abgeschlossene Geschäftsjahre im hinterlegten Abschlussmonat bearbeiten.');
      if(action.value===null){if(s.fiscalClosings)delete s.fiscalClosings[action.month];}else{assert(validFiscalClosing(action.value),'Ungültige Abschlusswerte.');s.fiscalEndMonth=Number(action.month.slice(5));s.fiscalClosings=s.fiscalClosings||{};s.fiscalClosings[action.month]={paidMinutes:action.value.paidMinutes,closingMinutes:action.value.closingMinutes};}break;
    case 'opening':
      assert(/^\d{4}-(0[1-9]|1[0-2])$/.test(action.month),'Ungültiger Monat.');
      if(action.value===null)delete s.openings[action.month];else s.openings[action.month]=action.value;break;
    case 'delete':
      assert(s.entries.some(e=>e.id===action.id),'Eintrag nicht gefunden.');
      const deleted=s.entries.find(e=>e.id===action.id); s.entries=s.entries.filter(e=>e.id!==action.id); redistributePause(s,localDay(deleted.start)); break;
    default: throw new Error('Unbekannte Aktion.');
  }
  s.revision++; return validateState(s);
}
function csvMonth(s,month) {
  assert(/^\d{4}-(0[1-9]|1[0-2])$/.test(month),'Ungültiger Monat.');
  const fmt=t=>{const d=new Date(t);return localInput(t).replace('T',' ')+':'+String(d.getSeconds()).padStart(2,'0');};
  const hrs=ms=>(ms/3600000).toFixed(4).replace('.',',');
  const quote=v=>'"'+String(v).replace(/"/g,'""')+'"';
  const safeNote=v=>/^[\s]*[=+\-@]|^[\t\r\n]/.test(v)?"'"+v:v;
  const rows=[['Datum','Beginn','Ende','Brutto (h)','Pause (h)','Netto (h)','Notiz']];
  s.entries.filter(e=>localDay(e.start).slice(0,7)===month).sort((a,b)=>a.start-b.start).forEach(e=>rows.push([localDay(e.start),fmt(e.start),fmt(e.end),hrs(e.end-e.start),hrs(e.pauseMs),hrs(e.end-e.start-e.pauseMs),safeNote(e.note)]));
  return '\uFEFF'+rows.map(r=>r.map(quote).join(';')).join('\r\n')+'\r\n';
}


// Abrechnungsmodell nach dem vorgelegten Beispiel; keine Lohnverrechnung.
function validateModel(m){
 const minute=v=>Number.isInteger(v)&&v>=0&&v<=1440;
 const time=v=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
 assert(m&&m.schema===1&&typeof m.label==='string'&&m.label.length<=120,'Ungültiges Arbeitszeitprofil.');
 assert(Array.isArray(m.targets)&&m.targets.length===7&&m.targets.every(minute)&&m.targets.some(v=>v>0),'Ungültige Tagessollzeiten.');
 assert(Array.isArray(m.times)&&m.times.length===7&&m.times.every(t=>Array.isArray(t)&&t.length===2&&t.every(time)&&t[0]<t[1]),'Ungültige Regelarbeitszeiten.');
 assert(Array.isArray(m.autoDays)&&m.autoDays.length===7&&m.autoDays.every(v=>typeof v==='boolean'),'Ungültige Pausentage.');
 assert(minute(m.pauseThreshold)&&minute(m.pauseMinimum)&&m.pauseMinimum<=m.pauseThreshold,'Ungültige Pausenregel.');
 assert(Number.isInteger(m.overtimeLimit)&&m.overtimeLimit>=m.targets.reduce((a,b)=>a+b,0)&&m.overtimeLimit<=10080,'Ungültige Überstundengrenze.');
 assert(['AT','none'].includes(m.holidays),'Unbekannter Feiertagskalender.');return m;
}
function modelOf(s){assert(s.model,'Bitte zuerst das private Arbeitszeitprofil importieren.');return s.model;}
function weeklyTarget(s){return modelOf(s).targets.reduce((a,b)=>a+b,0);}
function dayTarget(day,s=state){return modelOf(s).targets[dayDate(day).getDay()];}
const CREDIT_TYPES={KRK:'Krankenstand',FT:'Feiertag',AB:'Arzt / Behörde',URL:'Urlaub',ZA:'Zeitausgleich',FREI:'Ohne Zeitgutschrift / Tag abschließen'};
function dayDate(day){const [y,m,d]=day.split('-').map(Number);return new Date(y,m-1,d,12);}
function validDay(day){return typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(day)&&localDay(dayDate(day).getTime())===day;}
function addDay(day,n){const d=dayDate(day);d.setDate(d.getDate()+n);return localDay(d.getTime());}
function weekStart(day){return addDay(day,-((dayDate(day).getDay()+6)%7));}


// Austrian nationwide statutory holidays; calculated offline (Gregorian Easter).
function holidaysAT(y){
 const a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),n=h+l-7*m+114;
 const easter=localDay(new Date(y,Math.floor(n/31)-1,n%31+1,12).getTime());
 const out={};for(const [date,name] of Object.entries({'01-01':'Neujahr','01-06':'Heilige Drei Könige','05-01':'Staatsfeiertag','08-15':'Mariä Himmelfahrt','10-26':'Nationalfeiertag','11-01':'Allerheiligen','12-08':'Mariä Empfängnis','12-25':'Christtag','12-26':'Stefanitag'}))out[y+'-'+date]=name;
 for(const [offset,name] of [[1,'Ostermontag'],[39,'Christi Himmelfahrt'],[50,'Pfingstmontag'],[60,'Fronleichnam']])out[addDay(easter,offset)]=name;
 return out;
}
function holidayName(day,s=state){return modelOf(s).holidays==='AT'?(holidaysAT(Number(day.slice(0,4)))[day]||''):'';}
function signed(n,plus=true){return (n<0?'−':n>0&&plus?'+':'')+Math.floor(Math.abs(n)/60)+':'+String(Math.abs(n)%60).padStart(2,'0')+' h';}
function daily(s,day,today=localDay(Date.now())){
  const es=s.entries.filter(e=>localDay(e.start)===day),cs=s.credits.filter(c=>c.day===day);
  const work=Math.floor(es.reduce((n,e)=>n+e.end-e.start-e.pauseMs,0)/MIN);
  const counted=cs.filter(c=>!c.vacationRange||day<=today);
  const credit=counted.reduce((n,c)=>n+c.minutes,0),target=dayTarget(day,s);
  const active=!!s.active&&localDay(s.active.start)===day;
  const booked=es.length>0||counted.length>0;
  return {day,work,credit,target,actual:work+credit,diff:booked&&!active?work+credit-target:null,booked,active,es,cs};
}
// Imported ZA may be credited as attendance while separately debited from the time account.
// Read-only employer comparison: the recorded NB pause is included in gross time.
// Keep daily(), official balances, credits, and historical calculations unchanged.
function comparisonDay(d){
 const grossMs=d.es.reduce((n,e)=>n+e.end-e.start,0),work=Math.floor(grossMs/MIN),actual=work+d.credit;
 return {grossMs,work,actual,diff:d.diff===null?null:actual-d.target};
}
function comparisonDays(days){
 return days.reduce((r,d)=>{const c=comparisonDay(d);r.actual+=c.actual;if(c.diff!==null)r.diff+=c.diff;return r;},{actual:0,diff:0});
}
function separateZaDebit(d){return d.cs.reduce((n,c)=>n+(c.zaDebitMinutes||0),0);}
function validFiscalMonth(s,m){return validImportMonth(m)&&(s.fiscalEndMonth===undefined||Number(m.slice(5))===s.fiscalEndMonth);}
function isFiscalBoundary(s,m){return s.fiscalEndMonth!==undefined&&validFiscalMonth(s,m);}
function previousMonth(m){return addDay(m+'-01',-1).slice(0,7);}
function nextMonth(m){return addDay(monthEnd(m),1).slice(0,7);}
function validFiscalClosing(v){return !!v&&Number.isSafeInteger(v.paidMinutes)&&v.paidMinutes>=0&&v.paidMinutes<=5999999&&Number.isSafeInteger(v.closingMinutes)&&Math.abs(v.closingMinutes)<=5999999;}
function fiscalClosing(s,m){return (s.fiscalClosings||{})[m]||null;}
function reportOpening(s,m,today){if(Object.prototype.hasOwnProperty.call(s.openings,m))return s.openings[m];const close=fiscalClosing(s,previousMonth(m));return close&&m+'-01'<=today?close.closingMinutes:null;}
// Split accounting weeks at the locally configured fiscal year end.
// Physical calendar weeks (including Heute) retain their existing meaning.
function accountingParts(s,start){const end=addDay(start,6),m=start.slice(0,7),cut=monthEnd(m);return isFiscalBoundary(s,m)&&cut<end?[[start,cut],[addDay(cut,1),end]]:[[start,end]];}
function weekReport(s,start,today){return intervalReport(s,start,addDay(start,6),today);}
function intervalReport(s,start,end,today){
  const days=[];for(let d=start;d<=end;d=addDay(d,1))days.push(daily(s,d,today));
  const sum=(key)=>days.reduce((n,d)=>n+d[key],0);
  const ref=s.reference&&s.reference.carry;const carry=!!ref&&start===ref.start&&days.length>=ref.days&&days.slice(0,ref.days).every(d=>!d.booked&&!d.active);
  const missing=days.filter((d,i)=>!(carry&&i<ref.days)&&d.target>0&&(!d.booked||d.active));
  const actual=sum('actual')+(carry?ref.actual:0),target=sum('target');
  const complete=end<today&&missing.length===0&&!days.some(d=>d.active);
  // Missing days do not silently accrue debt; on incomplete weeks only compare recorded days.
  const relevant=days.filter(d=>d.booked&&!d.active);
  const plus=relevant.reduce((n,d)=>n+Math.max(0,d.diff),0)+(carry?ref.plus:0);
  const debit=relevant.reduce((n,d)=>n+separateZaDebit(d),0);
  const minus=relevant.reduce((n,d)=>n+Math.min(0,d.diff),0)-debit;
  const recordedActual=relevant.reduce((n,d)=>n+d.actual,0)+(carry?ref.actual:0);
  const ot=Math.max(0,recordedActual-debit-modelOf(s).overtimeLimit);
  return {start,end,days,actual,target,complete,missing,carry,carryActual:carry?ref.actual:0,carryPlus:carry?ref.plus:0,plus:plus-ot,minus,ot,diff:plus+minus};
}
function monthReport(s,month,today){
  const first=month+'-01'; const [y,m]=month.split('-').map(Number);
  const next=localDay(new Date(y,m,1,12).getTime());
  const days=[];for(let d=first;d<next;d=addDay(d,1))days.push(daily(s,d,today));
  const weeks=[];for(let w=weekStart(first);w<next;w=addDay(w,7))for(const [a,b] of accountingParts(s,w))if(b>=first&&a<next)weeks.push(intervalReport(s,a,b,today));
  const assigned=weeks.filter(w=>w.end.slice(0,7)===month);
  const closed=assigned.filter(w=>w.complete);
  const pending=assigned.filter(w=>!w.complete);
  const sum=(key)=>closed.reduce((n,w)=>n+w[key],0);
  const recorded=days.filter(d=>d.booked&&!d.active);
  const opening=reportOpening(s,month,today),closing=monthEnd(month)<today?fiscalClosing(s,month):null;
  const rawDiff=sum('diff'),paid=closing?closing.paidMinutes:0,diff=rawDiff-paid;
  const modelBalance=opening===null?null:opening+diff;
  const accountBalance=closing?closing.closingMinutes:modelBalance;
  const closingAdjustment=closing&&modelBalance!==null&&pending.length===0?closing.closingMinutes-modelBalance:null;
  return {days,weeks,assigned,closed,pending,opening,closing,paid,rawDiff,modelBalance,accountBalance,closingAdjustment,soll:assigned.reduce((n,w)=>n+w.target,0),closedSoll:sum('target'),actual:sum('actual'),plus:sum('plus'),minus:sum('minus'),ot:sum('ot'),diff,calendarWork:days.reduce((n,d)=>n+d.work,0),calendarCredit:days.reduce((n,d)=>n+d.credit,0),calendarTarget:days.reduce((n,d)=>n+d.target,0),recordedDiff:recorded.reduce((n,d)=>n+d.diff,0),missing:days.filter(d=>d.day<today&&d.target>0&&(!d.booked||d.active)).length};
}
// Provisional daily ZA: latest explicit monthly opening, then saved daily differences.
// Weeks belong to the month of Sunday, just as in monthReport. No persisted balance.
function dailyZABalance(s,today){
  const closeMonths=Object.keys(s.fiscalClosings||{}).map(nextMonth).filter(m=>m+'-01'<=today);
  const anchor=[...Object.keys(s.openings),...closeMonths].filter(m=>m<=today.slice(0,7)).sort().pop();
  if(!anchor)return null;
  const first=anchor+'-01',firstWeek=isFiscalBoundary(s,previousMonth(anchor))?first:weekStart(first);
  // Completed entries and credits remain counted even if another booking is running on that day.
  const recorded={...s,active:null};
  const dates=new Set([...s.entries.map(e=>localDay(e.start)),...s.credits.map(c=>c.day)]);
  let balance=reportOpening(s,anchor,today);
  for(const day of dates){
    if(day<firstWeek||day>today)continue;
    const d=daily(recorded,day,today);
    if(d.booked)balance+=d.diff-separateZaDebit(d);
  }
  const ref=s.reference&&s.reference.carry;
  if(ref&&ref.start>=firstWeek&&addDay(ref.start,ref.days-1)<=today&&weekReport(recorded,ref.start,today).carry)balance+=ref.plus;
  return balance;
}
// Read-only week-end planning: reconcile booked daily ZA with the remaining regular schedule.
function zaWeekPlanning(s,now){
 const today=localDay(now),end=addDay(weekStart(today),6),booked=dailyZABalance(s,today);
 const result={booked,projected:null,stopNow:null,end,remaining:0,todayAdjustment:0,missing:0,reason:'',fiscalBoundary:false};
 if(booked===null){result.reason='Kein ZA-Anfangssaldo';return result;}
 const anchors=[...Object.keys(s.openings),...Object.keys(s.fiscalClosings||{}).map(nextMonth)].filter(m=>m<=today.slice(0,7)).sort();
 const anchor=anchors.at(-1),first=isFiscalBoundary(s,previousMonth(anchor))?anchor+'-01':weekStart(anchor+'-01');
 const activeDay=s.active?localDay(s.active.start):null,recorded={...s,active:null};
 const known=new Set([...s.entries.map(e=>localDay(e.start)),...s.credits.filter(c=>!c.vacationRange||c.day<=today).map(c=>c.day)]);
 const ref=s.reference?.carry;if(ref&&weekReport(s,ref.start,today).carry)for(let i=0;i<ref.days;i++)known.add(addDay(ref.start,i));
 for(let d=first;d<today;d=addDay(d,1))if(dayTarget(d,s)>0&&(!known.has(d)||d===activeDay))result.missing++;
 if(activeDay&&activeDay!==today){result.reason='Ältere laufende Buchung zuerst abschließen';return result;}
 const d=daily(recorded,today,today),plan=regularDayPlan(today,s),old=d.booked?d.diff-separateZaDebit(d):0;
 let current=null,expected=null;
 if(s.active){
  const planEnd=plan?parseLocal(today+'T'+plan.times[1]):now;
  current=forecastAt(s,today,now,now);
  expected=forecastAt(s,today,Math.max(now,planEnd),now);
  if(current===null||expected===null){result.reason='Laufende Zeit nicht prognostizierbar';return result;}
 }else if(d.booked){current=d.actual;expected=d.actual;}
 else if(holidayName(today,s)){expected=d.target;result.reason='Heutige Feiertagsgutschrift vorausgesetzt';}
 else if(plan){if(now>=parseLocal(today+'T'+plan.times[1])){result.reason='Heutige Buchung fehlt';return result;}expected=plan.minutes;result.reason='Heute reguläre Buchung vorausgesetzt';}
 else{current=0;expected=0;}
 if(expected===null){result.reason='Kein Tagesplan';return result;}
 result.todayAdjustment=expected-d.target-separateZaDebit(d)-old;
 for(let day=addDay(today,1);day<=end;day=addDay(day,1)){
  const t=dayTarget(day,s),cs=s.credits.filter(c=>c.day===day),p=regularDayPlan(day,s);
  // Future leave is already scheduled but not credited to today's booked balance.
  const value=cs.length?cs.reduce((n,c)=>n+c.minutes-(c.zaDebitMinutes||0),0):holidayName(day,s)?t:p?p.minutes:0;
  result.remaining+=value-t;
  if(isFiscalBoundary(s,previousMonth(day.slice(0,7)))&&day.slice(8)==='01')result.fiscalBoundary=true;
 }
 result.projected=booked+result.todayAdjustment+result.remaining;
 if(current!==null)result.stopNow=booked+current-d.target-separateZaDebit(d)-old+result.remaining;
 return result;
}
let zaPlanningCache=null;
function currentZAPlanning(now=Date.now()){
 const key=state.revision+'|'+Math.floor(now/MIN)+'|'+(state.active?.id||'');
 if(!zaPlanningCache||zaPlanningCache.state!==state||zaPlanningCache.key!==key)zaPlanningCache={state,key,value:zaWeekPlanning(state,now)};
 return zaPlanningCache.value;
}
// One compact ZA tile; a short tap cycles the display only, a long press retains card rearrangement.
// New sessions start with the booked balance; tab/background changes preserve the current choice.
let zaDisplayMode='booked';
function zaDisplayModes(){return state.active?['projected','booked','stopNow']:['projected','booked'];}
function zaDisplay(r){
 const modes=zaDisplayModes();if(!modes.includes(zaDisplayMode))zaDisplayMode='booked';
 const label={projected:'ZA · Planung',booked:'ZA · Gebucht',stopNow:'ZA · Ende jetzt'}[zaDisplayMode],value=r[zaDisplayMode];
 const detail=r.missing?r.missing+' offene Solltage':r.fiscalBoundary?'Jahresgrenze · vorl.':value===null?'Nicht verfügbar':zaDisplayMode==='booked'?'Tagesaktuell · vorl.':'Wochenplan · vorl.';
 return {label,value,detail};
}
function zaPlanningCard(){const d=zaDisplay(currentZAPlanning());return '<button id="zaPlanTile" class="card za-planning-card" onclick="cycleZAPlanning()" aria-label="'+esc(d.label+' '+(d.value===null?'–':signed(d.value))+' · '+d.detail+' · Anzeige wechseln')+'"><span id="zaPlanLabel" class="label">'+esc(d.label)+'</span><span id="zaPlanValue" class="num '+(d.value===null?'':color(d.value))+'">'+esc(d.value===null?'–':signed(d.value))+'</span><small id="zaPlanDetail">'+esc(d.detail)+'</small></button>';}
function cycleZAPlanning(){const modes=zaDisplayModes();zaDisplayMode=modes[(modes.indexOf(zaDisplayMode)+1)%modes.length];updateZAPlanning();}
function updateZAPlanning(){const el=$('zaPlanValue');if(!el)return;const r=currentZAPlanning(),d=zaDisplay(r),key=JSON.stringify(d);if(el.zaDisplayKey===key)return;el.zaDisplayKey=key;el.textContent=d.value===null?'–':signed(d.value);el.className='num '+(d.value===null?'':color(d.value));$('zaPlanLabel').textContent=d.label;$('zaPlanDetail').textContent=d.detail;$('zaPlanTile').setAttribute('aria-label',d.label+' '+el.textContent+' · '+d.detail+' · Anzeige wechseln');}
function openZAPlanning(){const r=currentZAPlanning(),v=n=>n===null?'–':signed(n);openForm('ZA-Planung',extraRow('Gebuchtes ZA-Konto',v(r.booked))+extraRow('Heutige Saldoänderung bis Planende',r.projected===null?'–':v(r.todayAdjustment))+extraRow('Restliche Woche · Sollausgleich',r.projected===null?'–':v(r.remaining))+extraRow('Saldo am Wochenabschluss',v(r.projected),r.projected===null?'':color(r.projected))+(state.active?extraRow('Bei Arbeitsende jetzt',v(r.stopNow),r.stopNow===null?'':color(r.stopNow)):'')+'<p class="sub muted">Rechnerische Planung bis Sonntag '+esc(longDay(r.end))+'. Heute bei planmäßigem Arbeitsende (oder jetzt, falls später); danach reguläre Arbeitszeiten, geplante Abwesenheiten und Feiertagsgutschriften vorausgesetzt. Bereits abgeschlossene heutige Buchungen bleiben unverändert. Laufende Pause: Fortsetzung jetzt angenommen. Keine Buchung wird erzeugt. Ü50 und Auszahlungen nach dem bisherigen Abrechnungsmodell, keine neue Verrechnung.</p>'+(r.reason?'<p class="sub muted">'+esc(r.reason)+'</p>':'')+(r.missing?'<p class="sub neg">'+r.missing+' offene vergangene Solltage seit dem ZA-Bezugspunkt. Saldo nicht abschließend; fehlende Zeiten unter Daten prüfen.</p>':'')+(r.fiscalBoundary?'<p class="sub muted">Geschäftsjahresgrenze in dieser Woche: Auszahlungen und neuer offizieller Saldo nicht vorausberechnet.</p>':'')+'<p class="sub muted">Kein verbindlich genehmigtes Zeitguthaben; betriebliche Freigabe und offizielle Abrechnung bleiben maßgeblich.</p>',null);}
function weekNumber(day){const d=dayDate(weekStart(day));d.setDate(d.getDate()+3);const first=weekStart(d.getFullYear()+'-01-04');return Math.round((Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())-Date.UTC(dayDate(first).getFullYear(),dayDate(first).getMonth(),dayDate(first).getDate())-3*86400000)/604800000)+1;}
function parseSigned(s){const m=String(s).trim().match(/^([+−-]?)(\d{1,5}):([0-5]\d)$/);assert(m,'Bitte Saldo als +H:MM oder -H:MM eingeben.');return (m[1]==='-'||m[1]==='−'?-1:1)*(Number(m[2])*60+Number(m[3]));}

var state=emptyState();
var saved=state.revision, pending=null, seq=0, status='Lokaler Speicher wird geöffnet …', error='', page='home', month=localDay(Date.now()).slice(0,7), selected=localDay(Date.now()), form=null;
const CALENDAR_DEFAULT_KEY='timelog.calendar.defaultDays';
function readCalendarDefault(){try{return localStorage.getItem(CALENDAR_DEFAULT_KEY)==='7'?7:5;}catch{return 5;}}
var calendarDefaultDays=readCalendarDefault(),showWeekends=calendarDefaultDays===7;
function setCalendarDefault(days){if(![5,7].includes(days)||pending)return;try{localStorage.setItem(CALENDAR_DEFAULT_KEY,String(days));}catch{error='Kalenderstandard konnte nicht gespeichert werden.';syncUI();return;}calendarDefaultDays=days;showWeekends=days===7;error='';render();}
function calendarDefaultControl(){return '<div class="appearance-divider"></div><h2>Kalender · Standardansicht</h2><div class="calendar-default-options">'+[[5,'5 Tage'],[7,'7 Tage']].map(([days,label])=>'<button class="theme-choice" aria-pressed="'+(calendarDefaultDays===days)+'" onclick="setCalendarDefault('+days+')">'+label+(calendarDefaultDays===days?' ✓':'')+'</button>').join('')+'</div><p class="sub muted">Gilt beim Öffnen des Kalenders. Der manuelle Wechsel im Kalender bleibt unabhängig davon.</p>';}

var settingsSection='';
var zaSettingsMonth=null;
var ckmMonth=localDay(Date.now()).slice(0,7);
const PALETTE_KEY='timelog.palette';
function readPalette(){try{return localStorage.getItem(PALETTE_KEY)==='pastel'?'pastel':'original';}catch(e){return 'original';}}
var palette=readPalette();
const THEME_KEY='timelog.theme';
function readTheme(){try{const value=localStorage.getItem(THEME_KEY);return ['light','dark','gray','system'].includes(value)?value:'dark';}catch(e){return 'dark';}}
var theme=readTheme();
const SWIPE_KEY='timelog.swipe.v1';
const SWIPE_SENSITIVITY=Object.freeze({low:{distance:120,ratio:2,lock:36,lockRatio:2},normal:{distance:90,ratio:1.8,lock:24,lockRatio:1.8},high:{distance:65,ratio:1.6,lock:12,lockRatio:1.4}});
const SWIPE_RELEASE=Object.freeze({area:true,dynamic:true,direction:true});
const SWIPE_SPEED=Object.freeze({fast:{out:70,in:130},normal:{out:100,in:180},soft:{out:120,in:280},off:{out:0,in:0}});
function normalizeSwipeSettings(v){return {sensitivity:Object.hasOwn(SWIPE_SENSITIVITY,v?.sensitivity)?v.sensitivity:'normal',speed:Object.hasOwn(SWIPE_SPEED,v?.speed)?v.speed:'soft',release:Object.hasOwn(SWIPE_RELEASE,v?.release)?v.release:'dynamic'};}
function readSwipeSettings(){try{return normalizeSwipeSettings(JSON.parse(localStorage.getItem(SWIPE_KEY)));}catch{return normalizeSwipeSettings(null);}}
var swipeSettings=readSwipeSettings();
const TAB_SWIPE_KEY='timelog.tabSwipe.enabled';
function readTabSwipeEnabled(){try{return localStorage.getItem(TAB_SWIPE_KEY)!=='false';}catch{return true;}}
var tabSwipeEnabled=readTabSwipeEnabled();
function setTabSwipeEnabled(enabled){if(pending||updateBusy||typeof enabled!=='boolean')return;try{localStorage.setItem(TAB_SWIPE_KEY,String(enabled));}catch{error='Reiterwischen konnte nicht lokal gespeichert werden.';render();return;}tabSwipeEnabled=enabled;error='';render();}
function tabSwipeControl(){return '<button type="button" class="ckm-switch" role="switch" aria-label="Reiterwischen im Seiteninhalt" aria-checked="'+tabSwipeEnabled+'" onclick="setTabSwipeEnabled('+(!tabSwipeEnabled)+')"><span>Reiterwischen im Seiteninhalt</span><span class="switch-track" aria-hidden="true"><i></i></span></button><p class="sub muted">Ein: Reiter auch im Seiteninhalt wechseln, Monate über Pfeile. Aus: In Kalender und Daten per Wischen den Monat wechseln. Die Menüleiste bleibt immer zyklisch wischbar.</p>';}

function saveSwipeSettings(sensitivity,speed,release=swipeSettings.release){if(pending||updateBusy||!Object.hasOwn(SWIPE_SENSITIVITY,sensitivity)||!Object.hasOwn(SWIPE_SPEED,speed)||!Object.hasOwn(SWIPE_RELEASE,release))return;const next={sensitivity,speed,release};try{localStorage.setItem(SWIPE_KEY,JSON.stringify(next));}catch{error='Wischgesten konnten nicht lokal gespeichert werden.';render();return;}swipeSettings=next;error='';render();}
function swipeControl(){const options=(items,value)=>items.map(([key,label])=>'<option value="'+key+'"'+(key===value?' selected':'')+'>'+label+'</option>').join('');return '<div class="appearance-divider"></div><h2>Wischgesten</h2>'+tabSwipeControl()+'<label for="swipeSensitivity">Empfindlichkeit</label><select id="swipeSensitivity" onchange="saveSwipeSettings(this.value,swipeSettings.speed)">'+options([['low','Niedrig'],['normal','Normal'],['high','Hoch']],swipeSettings.sensitivity)+'</select><p class="sub muted">Gilt für Reiterwechsel in der Menüleiste und bei aktivierter Option auch im Seiteninhalt. Niedrig verlangt eine längere und eindeutigere horizontale Anfangsgeste. Die Seite folgt dem Finger. Bei ausgeschaltetem Reiterwischen im Seiteninhalt gilt dort die bisherige Monatswischgeste. Die Zurück-Geste bleibt unverändert.</p><label for="swipeRelease">Seitenwahl beim Loslassen</label><select id="swipeRelease" onchange="saveSwipeSettings(swipeSettings.sensitivity,swipeSettings.speed,this.value)">'+options([['area','Sichtbare Fläche'],['dynamic','Dynamisch (Fläche + Wischimpuls)'],['direction','Wischrichtung']],swipeSettings.release)+'</select><p class="sub muted">Sichtbare Fläche: mehr als die Hälfte entscheidet. Dynamisch: zusätzlich schneller Wischimpuls nach Erreichen der Mindestdistanz. Wischrichtung: jede ausreichend weite horizontale Geste wechselt die Seite.</p><label for="swipeSpeed">Übergangsanimation</label><select id="swipeSpeed" onchange="saveSwipeSettings(swipeSettings.sensitivity,this.value)">'+options([['fast','Schnell · 200 ms'],['normal','Normal · 280 ms'],['soft','Sanft · 400 ms'],['off','Deaktiviert']],swipeSettings.speed)+'</select><p class="sub muted">Die Dauer bestimmt das Einrasten nach dem Loslassen. Bei deaktivierter Animation oder reduzierter Bewegung erfolgt der Wechsel wie bisher ohne Animation.</p>'+btn('Wischparameter zurücksetzen',"saveSwipeSettings('normal','soft','dynamic')",'full');}
const SPLASH_KEY='timelog.splash.v1', SPLASH_FADE_MS=300;
const SPLASH_DURATIONS=[0.5,1,1.5,2,2.5,3,3.5,4,4.5,5];
const SPLASH_ORDERS=['logo-first','text-first'];
const SPLASH_FADE_DURATIONS=Array.from({length:31},(_,i)=>i*100);
function normalizeSplashSettings(v){const fade=k=>SPLASH_FADE_DURATIONS.includes(v?.[k])?v[k]:SPLASH_FADE_MS;return {enabled:v?.enabled!==false,order:SPLASH_ORDERS.includes(v?.order)?v.order:'logo-first',logoSeconds:SPLASH_DURATIONS.includes(v?.logoSeconds)?v.logoSeconds:0.5,textSeconds:SPLASH_DURATIONS.includes(v?.textSeconds)?v.textSeconds:SPLASH_DURATIONS.includes(v?.seconds)?v.seconds:1.5,logoFadeMs:fade('logoFadeMs'),textFadeMs:fade('textFadeMs'),exitFadeMs:fade('exitFadeMs')};}
function readSplashSettings(){try{return normalizeSplashSettings(JSON.parse(localStorage.getItem(SPLASH_KEY)));}catch{return normalizeSplashSettings(null);}}
var splashSettings=readSplashSettings();
function saveSplashSettings(enabled,logoSeconds,textSeconds,order=splashSettings.order,logoFadeMs=splashSettings.logoFadeMs,textFadeMs=splashSettings.textFadeMs,exitFadeMs=splashSettings.exitFadeMs){if(pending||typeof enabled!=='boolean'||!SPLASH_DURATIONS.includes(logoSeconds)||!SPLASH_DURATIONS.includes(textSeconds)||!SPLASH_ORDERS.includes(order)||![logoFadeMs,textFadeMs,exitFadeMs].every(n=>SPLASH_FADE_DURATIONS.includes(n)))return;const next={enabled,order,logoSeconds,textSeconds,logoFadeMs,textFadeMs,exitFadeMs};try{localStorage.setItem(SPLASH_KEY,JSON.stringify(next));}catch{error='Splashscreen-Einstellung konnte nicht lokal gespeichert werden.';render();return;}splashSettings=next;error='';render();}
function setSplashFade(key,value){if(!['logoFadeMs','textFadeMs','exitFadeMs'].includes(key)||!SPLASH_FADE_DURATIONS.includes(value))return;const next={...splashSettings,[key]:value};saveSplashSettings(next.enabled,next.logoSeconds,next.textSeconds,next.order,next.logoFadeMs,next.textFadeMs,next.exitFadeMs);}
function splashControl(){const disabled=splashSettings.enabled?'':' disabled',textFirst=splashSettings.order==='text-first',options=value=>SPLASH_DURATIONS.map(n=>'<option value="'+n+'"'+(n===value?' selected':'')+'>'+String(n).replace('.',',')+' s</option>').join('');const fadeOptions=key=>SPLASH_FADE_DURATIONS.map(n=>'<option value="'+n+'"'+(n===splashSettings[key]?' selected':'')+'>'+(n===0?'0 s · Sofort':(n/1000).toFixed(1).replace('.',',')+' s')+'</option>').join('');const fadeControl=(key,label)=>'<label for="'+key+'">'+label+'</label><select id="'+key+'" onchange="setSplashFade(this.id,Number(this.value))"'+disabled+'>'+fadeOptions(key)+'</select>';const total=(splashSettings.logoSeconds+splashSettings.textSeconds+(splashSettings.logoFadeMs+splashSettings.textFadeMs+splashSettings.exitFadeMs)/1000).toFixed(1).replace('.',',');return '<div class="appearance-divider"></div><h2>Splashscreen</h2><label class="check"><input type="checkbox" id="splashEnabled" '+(splashSettings.enabled?'checked':'')+' onchange="saveSplashSettings(this.checked,splashSettings.logoSeconds,splashSettings.textSeconds)">Splashscreen anzeigen</label><label for="splashOrder">Reihenfolge</label><select id="splashOrder" onchange="saveSplashSettings(splashSettings.enabled,splashSettings.logoSeconds,splashSettings.textSeconds,this.value)"'+disabled+'>'+[['logo-first','Logo zuerst'],['text-first','Schriftzug zuerst']].map(([value,label])=>'<option value="'+value+'"'+(splashSettings.order===value?' selected':'')+'>'+label+'</option>').join('')+'</select><label for="splashLogoSeconds">'+(textFirst?'Schriftzug allein':'Logo allein')+' (Sekunden)</label><select id="splashLogoSeconds" onchange="saveSplashSettings(splashSettings.enabled,Number(this.value),splashSettings.textSeconds)"'+disabled+'>'+options(splashSettings.logoSeconds)+'</select><label for="splashTextSeconds">Logo und Schriftzug (Sekunden)</label><select id="splashTextSeconds" onchange="saveSplashSettings(splashSettings.enabled,splashSettings.logoSeconds,Number(this.value))"'+disabled+'>'+options(splashSettings.textSeconds)+'</select>'+fadeControl('logoFadeMs','Logo einblenden (Sekunden)')+fadeControl('textFadeMs','Schriftzug einblenden (Sekunden)')+fadeControl('exitFadeMs','Zur App überblenden (Sekunden)')+'<p class="sub muted">'+(textFirst?'Zuerst erscheint TimeLog, dann wird das Logo darüber eingeblendet.':'Zuerst erscheint das Logo, dann wird TimeLog darunter eingeblendet.')+' Standzeiten gelten für die vollständig sichtbare Phase. Einblendzeiten gelten für das jeweilige Element, unabhängig von der Reihenfolge. '+(splashSettings.enabled?'Gesamtdauer ca. '+total+' s (ggf. länger bei App-Start).':'Splashscreen deaktiviert.')+' Bei reduzierter Bewegung entfallen die Animationen. Wirksam beim nächsten vollständigen App-Start.</p>';}

const systemThemeQuery=typeof window.matchMedia==='function'?window.matchMedia('(prefers-color-scheme: dark)'):null;
function effectiveTheme(){return theme==='system'?(systemThemeQuery&&!systemThemeQuery.matches?'light':'dark'):theme;}
function syncSystemTheme(){if(theme==='system')applyTheme();}
function setupSystemTheme(){if(systemThemeQuery){if(typeof systemThemeQuery.addEventListener==='function')systemThemeQuery.addEventListener('change',syncSystemTheme);else if(typeof systemThemeQuery.addListener==='function')systemThemeQuery.addListener(syncSystemTheme);}window.addEventListener('pageshow',syncSystemTheme);window.addEventListener('focus',syncSystemTheme);document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncSystemTheme();});}
function setTheme(value){if(!['light','dark','gray','system'].includes(value)||pending)return;try{localStorage.setItem(THEME_KEY,value);}catch(e){error='Darstellung konnte nicht lokal gespeichert werden.';syncUI();return;}theme=value;error='';render();}
// Align the fixed navigation with the visible viewport after an iOS PWA reload.
// UI only: never reload the document, rerender a form, or write user data.
let viewportFrame=0,viewportTimers=[];
function syncNavViewport(){
 viewportFrame=0;
 if(document.hidden||form)return;
 const focused=document.activeElement;
 if(focused&&focused.matches('input,textarea,select,[contenteditable="true"]')){
  // Retain the existing nav position while editing; shrink only the internal scroll area
  // if the visual viewport really contracts (e.g. the on-screen keyboard).
  const vv=window.visualViewport,root=document.documentElement.style,previous=parseFloat(root.getPropertyValue('--visible-height'));
  if(nativePageScroll()&&vv&&Math.abs(vv.scale-1)<=.01&&Number.isFinite(previous)&&previous-vv.height>120){
   const height=Math.max(0,vv.offsetTop+vv.height-$('page-scroll').getBoundingClientRect().top);
   if(height>=120)root.setProperty('--native-content-height',Math.round(height*100)/100+'px');
  }
  return;
 }
 const nav=$('nav'),vv=window.visualViewport;
 if(!nav||!nav.offsetHeight)return;
 if(vv&&Math.abs(vv.scale-1)>0.01)return;
 const height=vv?vv.height:window.innerHeight,offset=vv?vv.offsetTop:0;
 if(!Number.isFinite(height)||!Number.isFinite(offset)||height<240||offset<0||height>10000)return;
 let top=Math.max(0,offset+height-nav.offsetHeight);
 const root=document.documentElement.style;
 const h=Math.round(height*100)/100+'px',t=Math.round(top*100)/100+'px';
 if(root.getPropertyValue('--visible-height')!==h)root.setProperty('--visible-height',h);
 if(root.getPropertyValue('--visible-nav-top')!==t)root.setProperty('--visible-nav-top',t);
 if(root.getPropertyValue('--visible-nav-bottom')!=='auto')root.setProperty('--visible-nav-bottom','auto');
 // Fixed-position geometry may lag behind viewport metrics; verify the actual edge.
 const edge=offset+height,rect=nav.getBoundingClientRect(),gap=edge-rect.bottom;
 if(Math.abs(gap)>1&&Math.abs(gap)<=Math.min(100,height/4)&&top+gap>=0){
  const adjusted=Math.round((top+gap)*100)/100;
  root.setProperty('--visible-nav-top',adjusted+'px');
  const after=nav.getBoundingClientRect();
  if(Math.abs(edge-after.bottom)<Math.abs(gap)){top=adjusted;}
  else root.setProperty('--visible-nav-top',t);
 }
 // Native content scrolling, independent of the fixed navigation.
 if(document.documentElement.classList.contains('nav-stable-scroll')){
  const surface=$('page-scroll'),contentHeight=Math.max(0,nav.getBoundingClientRect().top-surface.getBoundingClientRect().top);
  const value=Math.round(contentHeight*100)/100+'px';if(root.getPropertyValue('--native-content-height')!==value)root.setProperty('--native-content-height',value);
  if(window.scrollY!==0)window.scrollTo(0,0);
 }
 updateReportScroll(nav.getBoundingClientRect().top);
 updateHomeScroll(nav.getBoundingClientRect().top);
}
function queueViewportSync(){if(previewSurface)return;if(!viewportFrame)viewportFrame=requestAnimationFrame(syncNavViewport);}
function settleNavViewport(){
 queueViewportSync();viewportTimers.forEach(clearTimeout);
 viewportTimers=[80,250,600,1200,2400].map(ms=>setTimeout(queueViewportSync,ms));
}
function watchNavViewport(){
 if(document.hidden||form||document.activeElement?.matches('input,textarea,select,[contenteditable="true"]'))return;
 const nav=$('nav'),vv=window.visualViewport;if(!nav||!nav.offsetHeight||(vv&&Math.abs(vv.scale-1)>0.01))return;
 const height=vv?vv.height:window.innerHeight,offset=vv?vv.offsetTop:0;
 if(!Number.isFinite(height)||!Number.isFinite(offset)||height<240||offset<0||height>10000)return;
 const h=parseFloat(document.documentElement.style.getPropertyValue('--visible-height'));
 if(!Number.isFinite(h)||Math.abs(h-height)>1||Math.abs(nav.getBoundingClientRect().bottom-(offset+height))>1){queueViewportSync();}
}
// Match VinylLog: short and long tabs use one native content scroller in the installed iPhone PWA.
// A document floor is NOT a navigation position: the latter always uses visualViewport.
function nativePageScroll(){return document.documentElement.classList.contains('nav-stable-scroll');}
function pageScrollY(){return nativePageScroll()?$('page-scroll').scrollTop:window.scrollY;}
function scrollPageTo(y){if(nativePageScroll())$('page-scroll').scrollTo(0,y);else window.scrollTo(0,y);}
function setupStableNavScroll(){
 const root=document.documentElement;
 const stable=/iPhone|iPod/.test(navigator.userAgent)&&(!!navigator.standalone||window.matchMedia('(display-mode: standalone)').matches);
 root.classList.toggle('nav-stable-scroll',stable);
 if(stable)root.classList.remove('home-scroll-locked','report-scroll-locked');
 const width=screen.width,height=screen.height;
 // Portrait full-width window only; do not infer fullscreen from a browser tab or zoom.
 const valid=stable&&Number.isFinite(width)&&Number.isFinite(height)&&width>=280&&height>width&&height<=1600&&Math.abs(root.clientWidth-width)<=2;
 const floor=valid?Math.ceil(height+2)+'px':'';
 if(root.style.getPropertyValue('--standalone-scroll-floor')!==floor){
  if(floor)root.style.setProperty('--standalone-scroll-floor',floor);
  else root.style.removeProperty('--standalone-scroll-floor');
 }
}
function setupNavViewport(){
 window.addEventListener('resize',()=>{setupStableNavScroll();queueViewportSync();});
 window.addEventListener('pageshow',settleNavViewport);
 window.addEventListener('focus',settleNavViewport);
 document.addEventListener('focusout',settleNavViewport);
 window.addEventListener('orientationchange',()=>{setupStableNavScroll();settleNavViewport();});
 window.addEventListener('scroll',watchNavViewport,{passive:true});
 setInterval(watchNavViewport,1000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)settleNavViewport();});
 if(window.visualViewport){window.visualViewport.addEventListener('resize',queueViewportSync);window.visualViewport.addEventListener('scroll',queueViewportSync);}
 if(typeof ResizeObserver==='function'){const observer=new ResizeObserver(()=>{if(page==='reports'||page==='home')queueViewportSync();else watchNavViewport();});observer.observe($('main'));observer.observe($('page-scroll').querySelector('header'));observer.observe($('nav'));}
 settleNavViewport();
}
function applyTheme(){const effective=effectiveTheme();document.documentElement.dataset.theme=effective;const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content=effective==='light'?'#f2f2f7':effective==='gray'?'#242428':'#000000';}
function themeControl(){return '<h2>Hell / Grau / Dunkel / System</h2><div class="theme-options">'+[['light','Hell'],['gray','Grau'],['dark','Dunkel'],['system','System']].map(([key,label])=>'<button class="theme-choice" aria-pressed="'+(theme===key)+'" onclick="setTheme(\''+key+'\')">'+label+(theme===key?' ✓':'')+'</button>').join('')+'</div><div class="appearance-divider"></div>';}

const CKM_VISIBILITY_KEY='timelog.ckm.visible';
function readCkmVisible(){try{return localStorage.getItem(CKM_VISIBILITY_KEY)!=='false';}catch(e){return true;}}
var ckmVisible=readCkmVisible();
function setCkmVisible(value){if(typeof value!=='boolean'||pending)return;try{localStorage.setItem(CKM_VISIBILITY_KEY,String(value));}catch(e){error='CKM-Sichtbarkeit konnte nicht lokal gespeichert werden.';syncUI();return;}ckmVisible=value;error='';render();}
// Main tab is in-memory only: a fresh document starts on Heute.
function validMainTab(p){return ['home','calendar','reports','ckm','settings'].includes(p)&&(p!=='ckm'||ckmVisible)?p:'home';}
function navItems(){return [['calendar','Kalender'],['reports','Daten'],['home','Heute'],['ckm','CKM'],['settings','Settings']].filter(([key])=>key!=='ckm'||ckmVisible);}
function ckmVisibilityControl(){return '<div class="appearance-divider"></div><h2>Navigation</h2><button class="ckm-switch" role="switch" aria-label="CKM anzeigen" aria-checked="'+ckmVisible+'" onclick="setCkmVisible('+(!ckmVisible)+')"><span>CKM anzeigen</span><span class="switch-track" aria-hidden="true"><i></i></span></button><p class="sub muted">Blendet den CKM-Reiter und die gelben CKM-Zeiten im Kalender ein oder aus. Einstellungen und gespeicherte Daten bleiben erhalten.</p>';}

function setPalette(value){if(!['original','pastel'].includes(value))return;try{localStorage.setItem(PALETTE_KEY,value);}catch(e){error='Farbwahl konnte nicht lokal gespeichert werden.';syncUI();return;}palette=value;error='';render();}
function openSettingsSection(section){if(!['','model','pause','appearance','backup','ckm','update','za'].includes(section)||pending)return;if(section==='za')zaSettingsMonth=month;settingsSection=section;error='';render();scrollPageTo(0);}

let previewSurface=null;
const $=id=>previewSurface?previewSurface.querySelector('[id="'+id+'"]'):document.getElementById(id);
const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=t=>new Date(t).toLocaleTimeString('de-AT',{hour:'2-digit',minute:'2-digit'});
const longDay=d=>dayDate(d).toLocaleDateString('de-AT',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
const monthName=()=>dayDate(month+'-01').toLocaleDateString('de-AT',{month:'long',year:'numeric'});
function clock(ms){const s=Math.floor(Math.max(0,ms)/1000);return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(n=>String(n).padStart(2,'0')).join(':');}
function percentLabel(value){return Math.round(Math.max(0,Math.min(100,Number(value)||0)))+'%';}
function color(n){return n<0?'neg':n>0?'pos':'';}
function metric(label,value,detail='',cls=''){return '<div class="card"><div class="label">'+esc(label)+'</div><div class="num '+cls+'">'+esc(value)+'</div><small>'+esc(detail)+'</small></div>';}
function btn(text,action,cls=''){return '<button class="'+cls+'" onclick="'+esc(action)+'">'+esc(text)+'</button>';}
function line(title,sub,right,action,edit=false){return '<button class="listrow'+(edit?' entry-edit':'')+'"'+(edit?' aria-label="'+esc(title+' · '+sub+' · Bearbeiten')+'"':'')+' onclick="'+esc(action)+'"><span>'+esc(title)+'<small>'+esc(sub)+'</small></span><span>'+esc(right||'›')+(edit?'<svg class="entry-pencil" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14 5 5 5M4 20l5-1L20 8a2.8 2.8 0 0 0-4-4L5 15z"/></svg>':'')+'</span></button>';}
function go(p){
 cancelTabSlide();
 const next=validMainTab(p);
 // Re-entering either month-based tab starts at the current local month.
 // Re-rendering the same tab or closing a dialog must preserve its selection.
 if(next!==page&&(next==='calendar'||next==='reports')){
  selected=localDay(Date.now());month=selected.slice(0,7);
  if(next==='calendar')showWeekends=calendarDefaultDays===7;
 }
 settingsSection='';page=next;error='';render();scrollPageTo(0);
}
// Keep the same visible card when replacing month-dependent content.
function monthViewTop(){return page==='reports'?Math.max(0,$('page-scroll').querySelector('header').getBoundingClientRect().bottom):0;}
function captureMonthScroll(){
 const y=Math.max(0,pageScrollY()),top=monthViewTop(),region=layoutRegions.find(r=>r.id===page),group=y>0&&region?layoutCurrent(region).find(g=>layoutRect(g).bottom>top+1):null;
 return {y,id:group?.id,offset:group?top-layoutRect(group).top:0,chartOpen:!!$('main').querySelector('.daily-target-card details[open]'),referenceOpen:!!$('main').querySelector('.monthly-reference[open]')};
}
function restoreMonthScroll(view){
 if(view.chartOpen){const d=$('main').querySelector('.daily-target-card details');if(d)d.open=true;}
 if(view.referenceOpen){const d=$('main').querySelector('.monthly-reference');if(d)d.open=true;}
 let y=view.y;const group=layoutRegions.find(r=>r.id===page)?.groups.find(g=>g.id===view.id);
 if(group&&view.y>0){const r=layoutRect(group);y=pageScrollY()+r.top-monthViewTop()+Math.min(view.offset,Math.max(0,r.bottom-r.top-24));}
 scrollPageTo(Math.max(0,y));
}
function shiftMonth(n){const view=captureMonthScroll();let [y,m]=month.split('-').map(Number);month=localDay(new Date(y,m-1+n,1,12).getTime()).slice(0,7);selected=month===localDay(Date.now()).slice(0,7)?localDay(Date.now()):month+'-01';render();restoreMonthScroll(view);}

function calendarWeekendControl(){return '<button class="weekendtoggle month-weekends" aria-label="'+(showWeekends?'Wochenenden ausblenden':'Wochenenden einblenden')+'" title="'+(showWeekends?'Wochenenden ausblenden':'Wochenenden einblenden')+'" onclick="toggleWeekends()">'+(showWeekends?'5 Tage':'7 Tage')+'</button>';}
function monthArrow(direction){const label=direction<0?'Vormonat':'Folgemonat';return '<button type="button" class="month-arrow" aria-label="'+label+'" title="'+label+'" onclick="shiftMonth('+direction+')"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="'+(direction<0?'M15 5 L8 12 L15 19':'M9 5 L16 12 L9 19')+'"/></svg></button>';}
function monthBar(){return '<div class="month month-gesture '+(tabSwipeEnabled?'month-arrows':'month-only')+'">'+(tabSwipeEnabled?monthArrow(-1):'')+'<strong aria-live="polite">'+esc(monthName())+'</strong>'+(tabSwipeEnabled?monthArrow(1):'')+'</div>'+(page==='calendar'&&!tabSwipeEnabled?'<p class="swipe-hint">Monat wechseln: horizontal wischen</p>':'');}
function request(action){if(pending||!db)return;error='';pending={seq:++seq,action};status='Speicherung ausstehend …';syncUI();processRequest(pending);}
// The reset display is local UI state only; do not change completed bookings.
const RESET_PROGRESS_KEY='timelog.resetProgress.v1';
function readResetProgress(){try{const v=JSON.parse(localStorage.getItem(RESET_PROGRESS_KEY));return v&&validDay(v.day)&&Number.isSafeInteger(v.revision)?v:null;}catch{return null;}}
let resetProgress=readResetProgress();
function rememberResetProgress(){resetProgress={day:localDay(Date.now()),revision:state.revision};try{localStorage.setItem(RESET_PROGRESS_KEY,JSON.stringify(resetProgress));}catch{/* The reset itself remains saved in IndexedDB. */}}
function progressWasReset(t){return !t.a&&resetProgress?.day===t.day&&resetProgress.revision===state.revision;}
function receive(id,next,err){if(!pending||pending.seq!==id)return false;const kind=pending.action.type;if(!err&&kind==='ckmSave')ckmMonth=pending.action.day.slice(0,7);pending=null;if(next){state=next;saved=next.revision;if(!err&&['discard','stop'].includes(kind)&&!state.active)rememberResetProgress();}error=err||'';status=err?'Aktion nicht bestätigt':'Lokal gespeichert';const returnSeason=!err?form?.returnSeason:null,returnScroll=form?.returnScroll||0;if(!err&&form){form=null;$('overlay').classList.remove('ckm-season-overlay','settings-gesture-overlay');$('overlay').classList.add('hidden');}if(!err&&['json','profileExport'].includes(kind))status='Export bereitgestellt';if(!err&&kind==='import')status='Import lokal gespeichert';if(!err&&kind==='history')status='Historische Buchungen lokal ergänzt';if(!err||!form){render();if(returnSeason){openCkmSeason(returnSeason);$('overlay').scrollTop=returnScroll;}}else{ $('formError').textContent=error;syncUI(); }return true;}
function syncUI(){const sync=$('sync'),footer=$('settingsSync'),color=pending?'var(--pending,#fbbf24)':error||!db?'var(--red)':'var(--green)';const historical=status==='Historische Buchungen lokal ergänzt'&&!pending&&!error&&!!db,historySync=$('historySync');sync.textContent=historical?'':status;sync.style.color=color;sync.hidden=(status==='Lokal gespeichert'||historical)&&!pending&&!error&&!!db;if(footer){footer.textContent=historical?'Lokal gespeichert':status;footer.style.color=color;}if(historySync){historySync.textContent=historical?status:'';historySync.hidden=!historical;historySync.style.color=color;} $('error').textContent=error;document.querySelectorAll('button[data-write]').forEach(b=>b.disabled=!!pending||!db);}
function act(type){if(type==='stop'){openManualEnd();return;}request({type,note:state.active?state.active.note:''});}
function openManualStart(){
 if(pending||!db||state.active)return;
 const now=Date.now(),today=localDay(now);
 openForm('Arbeitsbeginn festlegen','<p class="muted">'+esc(longDay(today))+'</p>'+field('Beginnzeit heute','fManualStart','time',localInput(now).slice(11),'required step="60"')+'<p class="sub muted">Der Timer rechnet ab dieser Uhrzeit. Ein für den Tag gespeichertes festes Pausenfenster wird in der laufenden Nettozeit berücksichtigt.</p>','manualStart',today);
}
function openManualEnd(){
 if(pending||!db||!state.active||form)return;const now=Date.now(),a=state.active,today=localDay(now),startDay=localDay(a.start);
 const attrs='required step="60" oninput="previewStopReview()" onchange="previewStopReview()"';
 // Capture the proposed end at the tap, not at the later confirmation.
 const dateField=startDay<today?field('Enddatum','fManualEndDay','date',today,'min="'+esc(startDay)+'" max="'+esc(today)+'" onchange="previewStopReview()"'):'';
 openForm('Start-/Endzeit korrekt?','<p class="muted">'+esc(longDay(startDay))+'</p><p class="sub muted">Zeiten prüfen oder direkt korrigieren. Erst mit der Bestätigung wird die Buchung gespeichert.</p>'+field('Startzeit','fReviewStart','time',localInput(a.start).slice(11),attrs)+dateField+field('Endzeit','fManualEnd','time',localInput(now).slice(11),attrs)+'<div id="stopReviewPreview" class="stop-review-preview" aria-live="polite"></div><p class="sub muted">Abbrechen: Die Arbeitszeit läuft weiter.</p>','manualEnd',a.id);
 if(form&&form.kind==='manualEnd'){form.endDay=today;form.reviewEnd=now;previewStopReview();}
}
function stopReviewAction(){
 assert(form&&form.kind==='manualEnd'&&state.active&&state.active.id===form.id,'Die laufende Buchung hat sich geändert.');
 const day=localDay(state.active.start),endDay=$('fManualEndDay')?$('fManualEndDay').value:form.endDay,start=$('fReviewStart').value,end=$('fManualEnd').value;
 assert(validDay(endDay)&&endDay>=day&&endDay<=localDay(Date.now()),'Bitte einen gültigen Endtag wählen.');
 assert(ckmTime(start)&&ckmTime(end),'Bitte gültige Start- und Endzeiten eingeben.');
 return {type:'stop',id:form.id,start:day+'T'+start,end:endDay+'T'+end,reviewEnd:form.reviewEnd,note:state.active.note};
}
function previewStopReview(){
 const el=$('stopReviewPreview');if(!el||!form||form.kind!=='manualEnd')return;
 try{const action=stopReviewAction(),next=change(state,action),e=next.entries.find(x=>x.id===action.id),day=daily(next,localDay(e.start));
 el.innerHTML='<div class="report-row"><span>Pause</span><strong>'+esc(clock(e.pauseMs))+'</strong></div><div class="report-row"><span>Netto-Arbeitszeit</span><strong>'+esc(clock(e.end-e.start-e.pauseMs))+'</strong></div><div class="report-row"><span>Tagessumme Arbeit</span><strong>'+esc(clock(day.es.reduce((n,x)=>n+x.end-x.start-x.pauseMs,0)))+'</strong></div>';
 $('formError').textContent='';
 }catch(e){el.textContent=String(e.message||e);}
}
function openWorkActions(){if(!state.active)return;openForm('Weitere Aktionen',btn(state.active.pauseStart===null?'Pause starten':'Pause beenden',"act('"+(state.active.pauseStart===null?'pause':'resume')+"')",'full warn')+(activeNeedsWindow(state)&&!activeCanAdoptWindow(state)?btn('Festes Pausenfenster für laufenden Tag übernehmen','openActiveFixed()','full'):'')+(workForecast(state,Date.now())?btn('Feierabendprognose','closeForm();openWorkForecast()','full'):'')+btn('Endzeit manuell wählen','closeForm();openManualEnd()','full')+btn('Notiz bearbeiten','editNote()','full')+btn('Laufende Buchung verwerfen','discard()','full'),null);}
function openActiveFixed(){if(pending||!db||!activeNeedsWindow(state))return;const a=state.active,day=localDay(a.start),action={type:'activeFixedApply',id:a.id,confirmed:true};const next=change(state,action),now=Date.now(),before=activeProjection(state,now),after=activeProjection(next,now);openForm('Pausenregel für laufenden Tag','<p>'+esc(longDay(day))+' · '+esc(configuredWindow(day).join(' – '))+'</p><p>Netto aktuell: '+esc(clock(before.total))+' → '+esc(clock(after.total))+'</p><p>'+esc('Gespeicherte Arbeit: '+signed(daily(state,day).work,false)+' → '+signed(daily(next,day).work,false)+' · Arzt / Behörde: '+signed(dayAB(daily(state,day)),false)+' → '+signed(dayAB(daily(next,day)),false))+'</p><p class="sub muted">Bereits gespeicherte Arbeits- und Arztbuchungen dieses Tages werden ebenfalls neu berechnet. Andere Tage bleiben unverändert.</p><label class="check"><input type="checkbox" id="fActiveFixedConfirm"> Tageskorrektur bestätigen</label>','activeFixed',a.id);}
function discard(){
 if(pending||!db||!state.active)return;
 const id=state.active.id;
 openForm('Arbeitszeit zurücksetzen','<div id="discardConfirm" role="alertdialog" aria-modal="true" aria-labelledby="discardTitle" aria-describedby="discardMessage"><h2 id="discardTitle">Arbeitszeit zurücksetzen?</h2><p id="discardMessage">Die laufende Arbeitszeit einschließlich ihrer Pausen wird verworfen. Bereits abgeschlossene Buchungen bleiben erhalten.</p><button id="discardCancel" class="full" onclick="closeForm()">Abbrechen</button><button data-write class="full danger" onclick="confirmDiscard()">Arbeitszeit verwerfen</button></div>',null,id);
 $('discardCancel')?.focus({preventScroll:true});
}
function confirmDiscard(){
 if(pending||!db||!form||!$('discardConfirm')||$('overlay').classList.contains('hidden'))return;
 if(!state.active||state.active.id!==form.id){$('formError').textContent='Die laufende Buchung hat sich geändert. Bitte erneut prüfen.';return;}
 request({type:'discard',id:form.id});
}
function activeProjection(s,now){
 const a=s.active;if(!a)return null;
 const day=localDay(a.start),gross=Math.max(0,now-a.start),manual=Math.min(gross,a.pauseMs+(a.pauseStart===null?0:Math.max(0,now-a.pauseStart)));
 const window=activeFixedWindow(s);
 if(!window||!gross){const entries=s.entries.filter(e=>localDay(e.start)===day).concat({id:a.id,start:a.start,end:a.start+gross,pauseMs:manual,autoPauseMs:0});return {pause:manual,auto:0,net:gross-manual,total:s.entries.filter(e=>localDay(e.start)===day).reduce((n,e)=>n+e.end-e.start-e.pauseMs,0)+gross-manual,entries};}
 const e={id:a.id,start:a.start,end:now,pauseMs:manual,autoPause:true,autoPauseMs:0,note:a.note};
 const projected={...s,fixedPauseDays:{...(s.fixedPauseDays||{}),[day]:window},entries:s.entries.filter(x=>localDay(x.start)===day).map(x=>({...x})).concat(e),credits:s.credits.filter(c=>c.day===day).map(c=>({...c})),active:null};
 redistributePause(projected,day);
 return {pause:e.pauseMs,auto:e.autoPauseMs,net:gross-e.pauseMs,total:projected.entries.reduce((n,x)=>n+x.end-x.start-x.pauseMs,0),entries:projected.entries};
}
function todayMs(day,now){const es=state.entries.filter(e=>localDay(e.start)===day);let work=es.reduce((n,e)=>n+e.end-e.start-e.pauseMs,0);const a=state.active;if(a&&localDay(a.start)===day)return activeProjection(state,now).total;return work;}
function timerSnapshot(now){
 const today=localDay(now),a=state.active,day=a?localDay(a.start):today,d=daily(state,day);
 const last=d.es.slice().sort((x,y)=>y.end-x.end)[0]||null;
 const projected=a?activeProjection(state,now):null;
 const pause=a?projected.pause:last?last.pauseMs:0;
 const net=a?projected.net:0;
 const gross=a?Math.max(0,now-a.start):0,netTotal=projected?projected.total:todayMs(day,now),grossTotal=comparisonDay(d).grossMs+gross;
 return {day,d,a,last,pause,net,total:netTotal,gross,grossTotal,pauseTotal:Math.max(0,grossTotal-netTotal),progressEntries:projected?projected.entries:d.es};
}
// Display-only regular net working time, derived from the private local schedule.
function regularDayPlan(day,s=state){
 if(!dayTarget(day,s))return null;
 const times=defaultTimes(day,s),[start,end]=windowBounds(times,day),gross=Math.max(0,end-start),window=configuredWindow(day,s);
 const pause=window?windowOverlap(start,end,window,day):autoDay(day,s)&&gross>=modelOf(s).pauseThreshold*MIN?Math.min(gross,pauseMinimumOn(day,s)*MIN):0;
 return {times,minutes:Math.max(0,Math.round((gross-pause)/MIN)),grossMinutes:Math.max(0,Math.round(gross/MIN))};
}
// Display-only ordered segments. Fixed windows and current manual pauses have known
// time positions. Legacy cumulative manual durations are approximated without altering data.
function progressSegments(t,s=state){
 const result=[];let approximate=false,excludedPauseMs=0;
 const append=(kind,ms)=>{if(ms<=0)return;const last=result[result.length-1];if(last&&last.kind===kind)last.ms+=ms;else result.push({kind,ms});};
 const w=t.a?activeFixedWindow(s):fixedWindow(t.day,s),bounds=w?windowBounds(w,t.day):null;
 const credits=t.d.cs.filter(c=>(c.minutes>0||(hasCreditInterval(c)&&c.pauseExcludedMinutes>0))&&(!c.vacationRange||c.day<=localDay(t.now??Date.now())));
 const items=t.progressEntries.map(e=>({start:e.start,entry:e})).concat(credits.filter(hasCreditInterval).map(c=>({start:c.absenceStart,credit:c}))).sort((a,b)=>a.start-b.start);
 for(const item of items){
  if(item.credit){
   const c=item.credit,excluded=Math.min(c.absenceEnd-c.absenceStart,Math.max(0,c.pauseExcludedMinutes||0)*MIN);
   if(excluded){
    const reference=fixedWindow(t.day,s),b=reference?windowBounds(reference,t.day):null;
    const from=b?Math.max(c.absenceStart,b[0]):0,to=b?Math.min(c.absenceEnd,b[1]):0;
    // Use the historical window only if it accounts for exactly the stored exclusion.
    const exact=to-from===excluded,at=exact?from:c.absenceStart+Math.floor((c.absenceEnd-c.absenceStart-excluded)/2);
    if(!exact)approximate=true;
    append('absence',at-c.absenceStart);append('pause',excluded);append('absence',c.absenceEnd-at-excluded);excludedPauseMs+=excluded;
   }else append('absence',c.minutes*MIN);
   continue;
  }
  const e=item.entry;
  const gross=Math.max(0,e.end-e.start),total=Math.min(gross,Math.max(0,e.pauseMs));if(!gross)continue;
  const intervals=[];let remaining=total;
  // Allocate from the right within a bounded interval, excluding already allocated portions.
  const allocate=(from,to,requested)=>{
   from=Math.max(e.start,from);to=Math.min(e.end,to);let need=Math.min(remaining,requested),used=0;if(to<=from||need<=0)return 0;
   const occupied=intervals.slice().sort((a,b)=>b[0]-a[0]);let cursor=to;
   const take=(lo,hi)=>{const n=Math.min(need,Math.max(0,hi-lo));if(n>0){intervals.push([hi-n,hi]);need-=n;remaining-=n;used+=n;}};
   for(const [a,b] of occupied){if(b<=from||a>=cursor)continue;take(Math.max(from,b),cursor);cursor=Math.max(from,Math.min(cursor,a));if(!need)break;}
   if(need)take(from,cursor);return used;
  };
  const active=t.a&&e.id===t.a.id?t.a:null,auto=Math.min(total,Math.max(0,e.autoPauseMs||0));
  if(active&&active.pauseStart!==null)allocate(active.pauseStart,e.end,Math.min(total-auto,Math.max(0,e.end-active.pauseStart)));
  if(active&&active.pauseMs>0&&active.lastPauseEnd!==undefined){const desired=Math.min(active.pauseMs,remaining);const used=allocate(active.lastPauseEnd-desired,active.lastPauseEnd,desired);if(used!==desired)approximate=true;/* Only the cumulative duration is stored. */approximate=true;}
  if(auto&&bounds){const used=allocate(bounds[0],bounds[1],auto);if(used!==auto||auto!==windowOverlap(e.start,e.end,w,t.day))approximate=true;}
  // Explicit imported times are display evidence, not a change to stored accounting.
  if(!active&&remaining){
   const m=String(e.note||'').match(/(?:^|[\s·])MP\s+([0-2]\d:[0-5]\d)\s*[–—-]\s*([0-2]\d:[0-5]\d)(?=$|[\s·])/u);
   if(m&&validWindow([m[1],m[2]])){
    const [from,to]=windowBounds([m[1],m[2]],t.day);
    if(from>=e.start&&to<=e.end&&to-from===remaining&&!intervals.some(([a,b])=>from<b&&to>a))allocate(from,to,remaining);
   }
  }
  // Historic automatic durations have no recorded position. The current configured
  // lunch window is a display reference only, never a historic rule or data correction.
  if(!active&&!bounds&&auto&&remaining){
   const reference=configuredWindow(t.day,s);
   if(reference){const [from,to]=windowBounds(reference,t.day);allocate(from,to,Math.min(auto,remaining));approximate=true;}
  }
  // A legacy manual duration matching an entire configured lunch window can use
  // that window as a plausible reference; shorter or incompatible pauses remain unknown.
  if(!active&&remaining&&!bounds){
   const reference=configuredWindow(t.day,s);
   if(reference){const [from,to]=windowBounds(reference,t.day);if(from>=e.start&&to<=e.end&&to-from===remaining&&!intervals.some(([a,b])=>from<b&&to>a)){allocate(from,to,remaining);approximate=true;}}
  }
  // Place any unknown remainder centrally in available work intervals, rather than
  // inventing a pause at clock-out. Preserve all known intervals and exact durations.
  if(remaining>0){
   approximate=true;const gaps=[];let cursor=e.start;
   for(const [a,b] of intervals.slice().sort((x,y)=>x[0]-y[0])){if(a>cursor)gaps.push([cursor,a]);cursor=Math.max(cursor,b);}
   if(cursor<e.end)gaps.push([cursor,e.end]);
   gaps.sort((a,b)=>(b[1]-b[0])-(a[1]-a[0])||a[0]-b[0]);
   for(const [a,b] of gaps){if(!remaining)break;const n=Math.min(remaining,b-a),from=a+Math.floor((b-a-n)/2);allocate(from,from+n,n);}
  }
  let cursor=e.start;for(const [a,b] of intervals.sort((x,y)=>x[0]-y[0])){append('work',a-cursor);append('pause',b-a);cursor=b;}append('work',e.end-cursor);
 }
 for(const c of credits.filter(c=>!hasCreditInterval(c)))append('absence',c.minutes*MIN);
 return {segments:result,approximate,excludedPauseMs,untimed:credits.some(c=>!hasCreditInterval(c))};
}
function comparisonProgress(bar,percentEl,t,target,reset,timeline=progressSegments(t)){
 const segments=timeline.segments,amount=segments.reduce((n,v)=>n+v.ms,0);
 const percent=!reset&&target>0?Math.max(0,Math.min(100,(amount-(timeline.excludedPauseMs||0))/MIN/target*100)):0;
 let pos=0;const stops=[];
 for(const part of segments){const color='var(--comparison-'+part.kind+')',from=pos;pos+=part.ms;stops.push(color+' '+(from/amount*100)+'%',color+' '+(pos/amount*100)+'%');}
 bar.style.width=percent+'%';bar.style.setProperty('--progress-gradient',stops.length?'linear-gradient(to right,'+stops.join(',')+')':'var(--comparison-work)');
 const track=bar.parentElement,notes=[timeline.approximate?'Pausen ohne exakte Zeitlage werden näherungsweise positioniert.':'',timeline.untimed?'Gutschriften ohne Uhrzeit stehen am Ende.':'',timeline.excludedPauseMs?'Mittagspause innerhalb der Arztzeit nur grafisch enthalten.':''].filter(Boolean).join(' ');
 track.setAttribute('aria-valuenow',String(Math.round(percent)));
 const total=kind=>segments.filter(p=>p.kind===kind).reduce((n,p)=>n+p.ms,0);
 track.setAttribute('aria-valuetext',percentLabel(percent)+' · Arbeit '+signed(Math.floor(total('work')/MIN),false)+' · Pause '+signed(Math.floor(total('pause')/MIN),false)+' · Abwesenheit '+signed(Math.floor(total('absence')/MIN),false));track.title=notes;
 if(percentEl)percentEl.textContent=percentLabel(percent);
 return percent;
}
function progressLegend(){return '<div class="progress-legend" aria-label="Farblegende"><span><i class="progress-work"></i>Arbeit</span><span><i class="progress-pause"></i>Pause</span><span><i class="progress-absence"></i>Abwesenheit</span></div>';}
function dayProgressMarkup(prefix=''){
 const id=s=>prefix?prefix+s[0].toUpperCase()+s.slice(1):s;
 return '<div class="home-progress day-progress"><div class="home-progress-row"><div class="track" role="progressbar" aria-label="Soll-Fortschritt inkl. Pause" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div id="'+id('bar')+'" class="bar comparison-bar"></div></div><span id="'+id('barPercent')+'" class="progress-percent">0%</span></div><small id="'+id('target')+'"></small><div class="home-progress-row"><div class="track regular-track" role="progressbar" aria-label="Fortschritt der regulären Zeit inkl. Pause" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div id="'+id('regularBar')+'" class="bar regular-bar comparison-bar"></div></div><span id="'+id('regularPercent')+'" class="progress-percent">0%</span></div><small id="'+id('regularTarget')+'"></small>'+progressLegend()+'<small id="'+id('absenceNote')+'" class="progress-absence-note" hidden></small><small id="'+id('pausePositionNote')+'" hidden></small></div>';
}
function updateDayProgress(t,prefix='',reset=false){
 const id=s=>prefix?prefix+s[0].toUpperCase()+s.slice(1):s,bar=$(id('bar')),regular=$(id('regularBar'));if(!bar||!regular)return;
 const plan=regularDayPlan(t.day,state),timeline=progressSegments(t);
 comparisonProgress(bar,$(id('barPercent')),t,t.d.target,reset,timeline);
 $(id('target')).textContent='Soll '+signed(t.d.target,false)+' · Gutschrift '+signed(t.d.credit,false);
 comparisonProgress(regular,$(id('regularPercent')),t,plan?.grossMinutes||0,reset,timeline);
 $(id('regularTarget')).textContent=plan?'Regelzeit inkl. Pause '+signed(plan.grossMinutes,false)+' · '+plan.times.join('–'):'Keine reguläre Arbeitszeit';
 // A zero-minute or future absence must remain identifiable without inventing time credit.
 const note=$(id('absenceNote')),today=localDay(t.now??Date.now());
 const descriptions=t.d.cs.map(c=>CREDIT_TYPES[c.type]+': '+(c.vacationRange&&c.day>today?'geplant, noch nicht gutgeschrieben':signed(c.minutes,false)+(c.minutes===0?' · ohne Gutschrift':'')));
 if(note){note.textContent=descriptions.join(' · ');note.hidden=!descriptions.length;}
 const pausePositionNote=$(id('pausePositionNote'));if(pausePositionNote){pausePositionNote.textContent=[timeline.approximate?'Pausen ohne gespeicherte Uhrzeit: Position näherungsweise.':'',timeline.excludedPauseMs?'Mittagspause in Arztzeit nur grafisch enthalten; keine zusätzliche Gutschrift.':''].filter(Boolean).join(' ');pausePositionNote.hidden=reset||(!timeline.approximate&&!timeline.excludedPauseMs);}
 // On days without a denominator, still show actual booked segments, but no percentage.
 for(const [b,key,denominator] of [[bar,'barPercent',t.d.target],[regular,'regularPercent',plan?.grossMinutes||0]])if(!denominator&&!reset&&timeline.segments.length){b.style.width='100%';$(id(key)).textContent='–';b.parentElement.removeAttribute('aria-valuenow');}
}
function calendarProgressSnapshot(day,now){const d=daily(state,day,localDay(now)),a=d.active?state.active:null,projected=a?activeProjection(state,now):null;return {day,d,a,now,progressEntries:projected?projected.entries:d.es};}
let ckmRenderedDay='';
function live(){if(page==='ckm'&&!form&&!pending&&ckmRenderedDay!==localDay(Date.now())){ckmRenderedDay=localDay(Date.now());render();return;}if(page==='calendar'&&$('calBar')){updateDayProgress(calendarProgressSnapshot(selected,Date.now()),'cal');return;}if(page!=='home'||!$('timer'))return;const t=timerSnapshot(Date.now());const phase=$('workPhase');if(phase&&t.a){const w=activeFixedWindow(state),now=Date.now(),inWindow=w&&windowBounds(w,t.day).every((v,i)=>i===0?now>=v:now<v);phase.textContent=t.a.pauseStart!==null?'Pause läuft':inWindow?'Mittagspause · automatisch':'Arbeitszeit läuft';phase.classList.toggle('pos',t.a.pauseStart===null&&!inWindow);}
$('timer').textContent=clock(t.gross);$('pauseTime').textContent=clock(t.pause);$('dayTotal').textContent=clock(t.grossTotal);$('dayNetTotal').textContent='Netto '+clock(t.total);updateDayProgress(t,'',progressWasReset(t));updateForecast(t);updateZAPlanning();}
function home(){const now=Date.now(),today=localDay(now),a=state.active,day=a?localDay(a.start):today,d=daily(state,day),w=weekReport(state,weekStart(today),today);const t=timerSnapshot(now),start=a?a.start:t.last?t.last.start:null,forecast=forecastPresentation(t,now);return '<div class="card home-timer-card"><div class="label">'+(a?'Laufende Zeit inkl. Pause':'Zeit inkl. Pause')+'</div>'+(a?'<button class="home-reset" data-write aria-label="Laufende Arbeitszeit zurücksetzen" onclick="discard()"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 1 2.6 6.4M3 12V5m0 7h7"/></svg></button>':'')+'<div id="timer" class="timer">00:00:00</div><p id="workPhase" class="center '+(a?(a.pauseStart===null?'pos':''):'muted')+'">'+(a?(a.pauseStart===null?'Arbeitszeit läuft':'Pause läuft'):(d.booked?'Tag erfasst':'Bereit zum Einstempeln'))+'</p>'+dayProgressMarkup()+'<div id="workForecast" class="work-forecast" data-forecast-key="'+esc(forecast.key)+'"'+(a?'':' hidden')+'>'+forecast.html+'</div><div class="daily-total"><span class="muted">Tagessumme '+(day===today?'':'· '+esc(day)+' ')+'inkl. Pause<small id="dayNetTotal">Netto 00:00:00</small></span><strong id="dayTotal">00:00:00</strong></div></div><div class="grid">'+metric('Beginn',start?fmt(start):'–',a?'Aktuelle Buchung':t.last?'Letzte Buchung':'Noch keine Buchung')+'<div class="card"><div class="label">Pause</div><div id="pauseTime" class="num">00:00:00</div><small>'+ (a?((activeFixedWindow(state)||autoDay(day)&&pauseMinimumOn(day)>0)?'Automatisch erfasst':'Erfasst'):t.last?(t.last.autoPauseMs?'Automatisch erfasst':'Erfasst'):'Keine Buchung') +'</small></div></div>'+'<div class="grid home-summary">'+metric('KW '+weekNumber(today),signed(w.actual,false),'Netto · Soll '+signed(weeklyTarget(state),false)).replace('class="card"','class="card home-week-card"')+zaPlanningCard()+'</div><div class="card home-absence">'+line('Abwesenheit','Urlaub, Krank, Feiertag, Arzt','+',"editCredit(null,'"+today+"')")+'</div>'+(a?(a.pauseStart!==null?btn('Pause beenden',"act('resume')",'full warn'):'')+btn('Arbeit beenden',"act('stop')",'full danger')+btn('Weitere Aktionen','openWorkActions()','full home-more'):btn('Arbeit starten',"act('start')",'full primary')+btn('Beginnzeit manuell wählen','openManualStart()','full'));}
function isWeekend(day){const wd=dayDate(day).getDay();return wd===0||wd===6;}
// Read-only calendar projection: never add CKM minutes to daily(), weekReport() or monthReport().
function calendarCkmMinutes(s,m,enabled){const totals=new Map();if(enabled)for(const e of ckmData(s).entries){if(e.day.slice(0,7)===m)totals.set(e.day,(totals.get(e.day)||0)+ckmDuration(e.start,e.end));}return totals;}
function calendarShowsWeekends(){return showWeekends;}
function visibleSelection(day){if(calendarShowsWeekends()||!isWeekend(day))return day;const forward=addDay(day,dayDate(day).getDay()===6?2:1);return forward.slice(0,7)===month?forward:addDay(day,dayDate(day).getDay()===6?-1:-2);}
function toggleWeekends(){showWeekends=!showWeekends;selected=visibleSelection(selected);render();}
function dayBookingRows(d){
 const w=fixedWindow(d.day,state),rows=[],mp=[];
 const add=(t,h)=>rows.push({t,h});const bounds=w?windowBounds(w,d.day):null;
 const range=(a,b)=>fmt(a)+' – '+fmt(b);
 const piece=(a,b,title,note,act)=>{if(b>a)add(a,line(title,range(a,b)+(note?' · '+note:''),signed(Math.floor((b-a)/MIN),false),act,act.startsWith('editEntry(')||act.startsWith('editCredit(')));};
 const exactWork=w&&d.es.every(e=>e.pauseMs===(e.autoPauseMs||0));
 for(const e of d.es){const act='editEntry('+JSON.stringify(e.id)+','+JSON.stringify(d.day)+')';
  if(exactWork&&e.autoPauseMs){const a=Math.max(e.start,bounds[0]),b=Math.min(e.end,bounds[1]);if(b-a===e.autoPauseMs){piece(e.start,a,'Arbeitszeit · NB',e.note,act);mp.push([a,b]);piece(b,e.end,'Arbeitszeit · NB',e.note,act);continue;}}
  if(w&&!e.pauseMs){piece(e.start,e.end,'Arbeitszeit · NB',(!e.autoPause?'Automatik aus'+(e.note?' · ':''):'')+e.note,act);continue;}
  add(e.start,line(range(e.start,e.end)+(localDay(e.start)!==localDay(e.end)?' (+Tag)':''),'Pause '+clock(e.pauseMs)+(e.autoPauseMs?' (inkl. Auto)':'')+(e.note?' · '+e.note:''),signed(Math.floor((e.end-e.start-e.pauseMs)/MIN),false),act,true));
 }
 for(const c of d.cs){const act='editCredit('+JSON.stringify(c.id)+','+JSON.stringify(d.day)+')';
  if(w&&c.pauseExcludedMinutes>0){const a=Math.max(c.absenceStart,bounds[0]),b=Math.min(c.absenceEnd,bounds[1]);piece(c.absenceStart,a,CREDIT_TYPES[c.type]+' · AB',c.note,act);mp.push([a,b]);piece(b,c.absenceEnd,CREDIT_TYPES[c.type]+' · AB',c.note,act);if(!c.minutes)add(c.absenceStart,line(CREDIT_TYPES[c.type],range(c.absenceStart,c.absenceEnd)+' · vollständig in MP',signed(0,false),act,true));continue;}
  add(hasCreditInterval(c)?c.absenceStart:Infinity,line(CREDIT_TYPES[c.type]+(w&&c.type==='AB'?' · AB':''),hasCreditInterval(c)?range(c.absenceStart,c.absenceEnd)+(c.note?' · '+c.note:''):c.type==='URL'&&c.day>localDay(Date.now())?'Genehmigt · Gutschrift ab Datum'+(c.note?' · '+c.note:''):c.note||'Zeitgutschrift',signed(c.minutes,false),act,c.type==='AB'));
 }
 const merged=[];for(const p of mp.sort((a,b)=>a[0]-b[0])){const last=merged[merged.length-1];if(last&&p[0]<=last[1])last[1]=Math.max(last[1],p[1]);else merged.push(p.slice());}
 for(const [a,b] of merged)add(a,'<div class="listrow"><span>Mittagspause · MP<small>'+esc(range(a,b))+' · automatisch</small></span><span>'+esc(signed(Math.floor((b-a)/MIN),false))+'</span></div>');
 if(w&&!exactWork&&d.es.some(e=>e.pauseMs))add(Infinity,'<p class="sub muted">Erfasste Pausen sind ohne Zeitlage gespeichert; der Arbeitsanteil der Mittagspause ist bereits in den Arbeitsbuchungen berücksichtigt.</p>');
 return rows.sort((a,b)=>a.t-b.t).map(r=>r.h).join('');
}
function calendar(){selected=visibleSelection(selected);const today=localDay(Date.now()),r=monthReport(state,month,today),d=daily(state,selected);const seven=calendarShowsWeekends(),ckmMinutes=calendarCkmMinutes(state,month,ckmVisible);const visible=r.days.filter(x=>seven||!isWeekend(x.day));let cells=(seven?['Mo','Di','Mi','Do','Fr','Sa','So']:['Mo','Di','Mi','Do','Fr']).map(x=>'<div class="label center">'+x+'</div>').join('');for(let i=0;i<(dayDate(visible[0].day).getDay()+6)%7;i++)cells+='<div></div>';for(const x of visible){const holiday=holidayName(x.day),sick=x.cs.some(c=>c.type==='KRK'),vacation=x.cs.some(c=>c.type==='URL'),ft=!!holiday||x.cs.some(c=>c.type==='FT');const kind=ft?'holiday':sick?'sick':vacation?'vacation':(x.es.length||x.active)?'ok':x.booked?'credit':!x.target?'off':'';const futureVacation=vacation&&!x.booked;const detail=x.active?'Läuft':futureVacation?'Genehmigt':x.booked?signed(comparisonDay(x).actual,false).replace(' h',''):ft?'FT':x.target?'·':'Frei';const label=futureVacation?(seven?'URL':'Urlaub'):(ft?'FT ':sick?'KRK ':vacation?'URL ':'')+(x.booked||x.active||futureVacation?detail:ft?'':detail);const ckm=ckmMinutes.get(x.day)||0,combined=ckm&&(ft||sick||vacation||x.booked||x.active||x.cs.length),ckmLabel=ckm?signed(ckm,false).replace(' h',''):'';const tileKind=ckm?(combined?kind+' ckm-combined':'ckm-only'):kind;cells+='<button class="'+tileKind+' '+(x.day===selected?'picked':'')+(x.day===today?' today':'')+'" aria-label="'+esc(longDay(x.day)+(holiday?' · '+holiday:'')+(sick?' · Krankenstand':'')+(vacation?' · Urlaub':'')+' · '+detail+(ckm?' · CKM '+ckmLabel+' h':''))+'" onclick="selectDay(\''+x.day+'\')">'+Number(x.day.slice(8))+(ckm&&!combined?'':'<small>'+esc(label.trim())+'</small>')+(ckm?'<small class="ckm-calendar-hours">'+esc(ckmLabel)+'</small>':'')+'</button>';}
let rows=dayBookingRows(d),comparison=comparisonDay(d);return monthBar()+'<div class="card calendar-month"><div class="calendar '+(seven?'seven':'')+(visible.some(x=>ckmMinutes.has(x.day))?' has-ckm':'')+'">'+cells+'</div><div class="callegend"><span><i class="legend-work"></i>Arbeit</span><span><i class="legend-sick"></i>Krankenstand</span><span><i class="legend-vacation"></i>Urlaub</span><span><i class="legend-holiday"></i>Feiertag</span><span><i class="legend-credit"></i>Sonstige Buchung</span>'+(ckmVisible?'<span><i class="legend-ckm"></i>CKM</span>':'')+'</div><p class="sub muted">Stunden inkl. erfasster Pause</p><div class="calendar-month-footer"><div class="calendar-holidays">'+r.days.filter(x=>holidayName(x.day)).map(x=>'<p class="sub holidaytext">'+esc(x.day.slice(8)+'. '+holidayName(x.day))+'</p>').join('')+'</div>'+calendarWeekendControl()+'</div></div><div class="card calendar-day"><h2>'+esc(longDay(selected))+'</h2>'+(holidayName(selected)?'<p class="holidaytext">'+esc(holidayName(selected))+'</p>':'')+'<div class="row"><small>Soll '+esc(signed(d.target,false))+'</small><strong class="'+color(comparison.diff)+'">'+(d.active?'Läuft':d.booked?esc(signed(comparison.diff)):d.cs.some(c=>c.type==='URL')?'Urlaub':d.target?'Offen':'Frei')+'</strong></div>'+(d.booked&&!d.active?'<div class="row comparison-detail"><small>Ist inkl. Pause '+esc(signed(comparison.actual,false))+'</small><small>Netto '+esc(signed(d.actual,false))+'</small></div>':'')+dayProgressMarkup('cal')+ (rows||'<p class="muted">Keine abgeschlossene Buchung</p>')+(!d.active&&(d.es.length||d.cs.some(hasCreditInterval))?calendarPauseAction(d):'')+'<div class="calendar-actions">'+btn('Arbeitszeit +',"editEntry(null,'"+selected+"')",'full primary')+btn('Abwesenheit +',"editCredit(null,'"+selected+"')",'full')+'</div></div>'+(ckmMinutes.has(selected)?'<div class="card calendar-ckm-day"><div class="row"><h2><i class="legend-ckm" aria-hidden="true"></i> CKM</h2><strong>'+esc(signed(ckmMinutes.get(selected),false))+'</strong></div><p class="sub muted">Separate CKM-Arbeitszeit · keine Anrechnung im ZA-Konto.</p></div>':'');}
function calendarPauseAction(d){
 const day=d.day,w=configuredWindow(day),old=fixedWindow(day);
 if(w||old)return btn(old?'Pausenregel prüfen':'Pausenfenster anwenden',"openFixedDay('"+day+"')",'full');
 if(!state.fixedPauseConfig&&!isWeekend(day))return '<p class="sub muted">Bisherige Dauerregel · festes Pausenfenster noch nicht eingerichtet.</p>'+btn('Pausenfenster einrichten & Tag korrigieren',"openFixedConfig('"+day+"')",'full');
 // An excluded weekday keeps its duration rule; configuration may be changed explicitly under Settings.
 return '';
}
function selectDay(d){selected=d;render();}
function monthCreditTotals(s,m,today=localDay(Date.now())){
 const totals={AB:0,KRK:0,URL:0,ZA:0,FT:0,FREI:0};
 for(const c of s.credits)if(c.day.slice(0,7)===m&&(!c.vacationRange||c.day<=today))totals[c.type]+=c.minutes;
 return totals;
}
// Count distinct recorded leave dates; not an entitlement or fractional-day calculation.
function vacationDayCounts(s,period,today){
 const used=new Set(),future=new Set();
 for(const c of s.credits){if(c.type!=='URL'||!c.day.startsWith(period+'-'))continue;(c.day<=today?used:future).add(c.day);}
 return {used:used.size,future:future.size,total:used.size+future.size};
}
function vacationDaysText(n){return n+' '+(n===1?'Tag':'Tage');}
function validVacationBalance(r){return !!r&&typeof r==='object'&&['previous','used','remaining'].every(k=>typeof r[k]==='number'&&Number.isFinite(r[k])&&Math.abs(r[k])<=10000&&Math.abs(r[k]*100-Math.round(r[k]*100))<1e-7)&&r.used>=0;}
function monthEnd(m){const [y,n]=m.split('-').map(Number);return localDay(new Date(y,n,0,12).getTime());}
function leaveBalanceAt(s,cutoff){
 const records=s.vacationBalances||{},key=Object.keys(records).filter(m=>monthEnd(m)<=cutoff).sort().pop();
 if(!key)return null;
 const asOf=monthEnd(key),source=records[key];
 const used=new Set(s.credits.filter(c=>c.type==='URL'&&c.day>asOf&&c.day<=cutoff).map(c=>c.day)).size;
 return {key,asOf,cutoff,official:source.remaining,used,remaining:Math.round((source.remaining-used)*100)/100};
}
function restDaysText(n){return n.toLocaleString('de-AT',{maximumFractionDigits:2})+' '+(n===1?'Tag':'Tage');}
function restVacationMarkup(s,period,today,includeFuture=false){
 const end=period.length===4?period+'-12-31':monthEnd(period),cutoff=end<today?end:today;
 const row=(label,value)=>'<div class="row report-row"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong></div>';
 if(period.slice(0,4)>today.slice(0,4)||period.length===7&&period>today.slice(0,7))return row('Resturlaub','Noch kein Stichtag');
 const b=leaveBalanceAt(s,cutoff);
 if(!b)return row('Resturlaub','Nicht hinterlegt')+'<p class="sub muted">Offiziellen Urlaubssaldo per Monatsimport übernehmen.</p>';
 const future=includeFuture&&cutoff===today?new Set(s.credits.filter(c=>c.type==='URL'&&c.day>today&&c.day<=end).map(c=>c.day)).size:0;
 return row('Resturlaub · Stand '+b.cutoff.split('-').reverse().join('.'),restDaysText(b.remaining))+row('Offiziell · '+b.asOf.split('-').reverse().join('.'),restDaysText(b.official))+(b.used?row('Seither erfasst',restDaysText(b.used)):'')+(includeFuture&&cutoff===today?row('Noch verfügbar nach genehmigtem Urlaub',restDaysText(Math.round((b.remaining-future)*100)/100)):'')+(cutoff>b.asOf?'<p class="sub muted">Fortgeschrieben aus letztem Beleg; je erfasstem Urlaubstag ein Tag. Neue Ansprüche/Überträge erst mit offiziellem Beleg.</p>':'');
}
function zaDebitMarkup(days){const n=days.filter(d=>d.booked&&!d.active).reduce((a,d)=>a+separateZaDebit(d),0);return n?'<p class="sub muted">ZA-Verbrauch separat belastet: '+esc(signed(-n))+' · im Ist enthalten.</p>':'';}

function abMonthCard(today){
 const pendingDays=convertibleABDays(state,month,today),legacy=legacyABDays(state,month,today);
 const totals=monthCreditTotals(state,month,today);
 return '<div class="card absence-month"><h2>Abwesenheiten</h2>'+['AB','KRK','URL','ZA','FT'].map(k=>'<div class="row report-row"><span>'+esc(CREDIT_TYPES[k])+'</span><strong>'+esc(signed(totals[k],false))+'</strong></div>').join('')+'<p class="sub muted">Kalendermonat · anrechenbare Gutschriften · in Ist enthalten</p>' +(pendingDays.length?'<p class="sub muted">'+pendingDays.length+' ältere Arztbuchungstage nutzen noch die Dauerregel.</p>'+btn('Arztzeiten des Monats prüfen','openFixedMonthAB()','full'):!state.fixedPauseConfig&&legacy.length?'<p class="sub muted">Festes Pausenfenster noch nicht eingerichtet. Ältere Arztzeiten werden nach bisheriger Regel angezeigt.</p>'+btn('Pausenfenster einrichten','openFixedConfig()','full'):'')+'</div>';
}
// Read-only calendar-month chart, using exactly the existing daily report values.
function dailyTargetChart(days,today){
 const recorded=days.filter(d=>d.day<=today&&d.booked&&!d.active&&d.diff!==null);
 const peak=Math.max(0,...days.map(d=>d.target),...recorded.map(d=>d.actual));
 const step=Math.max(60,Math.ceil(peak/240)*60),max=4*step;
 const left=43,right=377,top=14,bottom=154;
 const x=i=>left+(right-left)*i/Math.max(1,days.length-1),y=v=>bottom-(bottom-top)*v/max;
 const n=v=>Number(v.toFixed(2));
 const time=v=>signed(v,false).replace(' h','');
 const eligible=d=>d.day<=today&&d.booked&&!d.active&&d.diff!==null;
 const reached=recorded.filter(d=>d.diff>=0).length;
 let svg='<svg class="daily-target-chart" viewBox="0 0 388 184" role="img" aria-label="'+esc('Tages-Soll und gebuchtes Ist im Kalendermonat. '+reached+' Tage erreicht, '+(recorded.length-reached)+' unterschritten. Genaue Werte in Tageswerte.')+'">';
 for(let i=0;i<=4;i++){const yy=n(y(i*step));svg+='<line class="target-grid" x1="'+left+'" x2="'+right+'" y1="'+yy+'" y2="'+yy+'"/><text class="target-axis" x="'+(left-7)+'" y="'+(yy+3.5)+'" text-anchor="end">'+esc(time(i*step))+'</text>';}
 const labels=new Set([0,4,9,14,19,24,days.length-1]);
 days.forEach((d,i)=>{if(labels.has(i))svg+='<text class="target-axis" x="'+n(x(i))+'" y="175" text-anchor="middle">'+Number(d.day.slice(-2))+'.</text>';});
 svg+='<polyline class="target-plan" points="'+days.map((d,i)=>n(x(i))+','+n(y(d.target))).join(' ')+'"/>';
 days.forEach((d,i)=>{if(i>0&&eligible(d)&&eligible(days[i-1])){const prev=days[i-1],kind=d.diff>=0&&prev.diff>=0?'target-met':d.diff<0&&prev.diff<0?'target-missed':'target-mixed';svg+='<line class="target-actual '+kind+'" x1="'+n(x(i-1))+'" y1="'+n(y(prev.actual))+'" x2="'+n(x(i))+'" y2="'+n(y(d.actual))+'"/>';}});
 days.forEach((d,i)=>{if(eligible(d)){svg+='<circle class="target-dot '+(d.diff>=0?'target-met':'target-missed')+'" cx="'+n(x(i))+'" cy="'+n(y(d.actual))+'" r="3.2"><title>'+esc(d.day.slice(8)+'.'+d.day.slice(5,7)+'. · Ist '+signed(d.actual,false)+' · Soll '+signed(d.target,false)+' · '+signed(d.diff))+'</title></circle>';}});
 svg+='</svg>';
 const details=recorded.length?'<details class="target-details"><summary>Tageswerte anzeigen</summary><table aria-label="Gebuchte Tageswerte"><thead><tr><th scope="col">Tag</th><th scope="col">Soll</th><th scope="col">Ist</th><th scope="col">Diff.</th></tr></thead><tbody>'+recorded.map(d=>'<tr><th scope="row">'+esc(d.day.slice(8)+'.'+d.day.slice(5,7)+'.')+'</th><td>'+esc(time(d.target))+'</td><td>'+esc(time(d.actual))+'</td><td class="'+(d.diff>=0?'pos':'neg')+'">'+esc(signed(d.diff).replace(' h',''))+'</td></tr>').join('')+'</tbody></table></details>':'<p class="sub muted">Noch keine abgeschlossenen Buchungstage in diesem Monat.</p>';
 return '<div class="card daily-target-card"><h2>Tagessoll im Monatsverlauf</h2>'+svg+'<div class="target-legend"><span><i class="target-soll-key"></i>Soll</span><span><i class="target-met-key"></i>Erreicht</span><span><i class="target-missed-key"></i>Unterschritten</span></div><p class="sub muted">Netto-Ist inkl. Gutschriften · offene, laufende und zukünftige Tage ohne Ist-Wert</p>'+details+'</div>';
}
// Calendar-year statistics, independent of ZA opening balances and billing-week assignment.
function annualReport(s,year,today=localDay(Date.now())){
 const first=year+'-01-01',last=year+'-12-31';
 const inYear=day=>day>=first&&day<=last&&day<=today;
 const local={...s,entries:s.entries.filter(e=>inYear(localDay(e.start))),credits:s.credits.filter(c=>inYear(c.day))};
 let plus=0,minus=0,recorded=0,missing=0,sick=0,worked=0,holidays=0,weekends=0,yearDays=0;
 // Calendar totals cover the full selected year, independently of recorded activity.
 for(let day=first;day<=last;day=addDay(day,1)){yearDays++;if(isWeekend(day))weekends++;}
 for(let day=first;day<=last&&day<=today;day=addDay(day,1)){
  const d=daily(local,day,today);
  if(d.cs.some(c=>c.type==='KRK'))sick++;
  // Count distinct elapsed calendar dates, not bookings or credited attendance.
  if(d.es.some(e=>e.end-e.start-e.pauseMs>0))worked++;
  if(holidayName(day,local)||d.cs.some(c=>c.type==='FT'))holidays++;
  if(d.booked&&!d.active&&d.diff!==null){recorded++;plus+=Math.max(0,d.diff);minus+=Math.min(0,d.diff);}
  else if(day<today&&d.target>0)missing++;
 }
 return {year,plus,minus,diff:plus+minus,sick,recorded,missing,worked,holidays,weekends,yearDays};
}
function availableReportYears(s,year,today){return [...new Set([year,today.slice(0,4),...s.entries.map(e=>localDay(e.start).slice(0,4)),...s.credits.map(c=>c.day.slice(0,4)),...Object.keys(s.openings).map(m=>m.slice(0,4)),...Object.keys(s.monthlyReferences||{}).map(m=>m.slice(0,4)),...Object.keys(s.vacationBalances||{}).map(m=>m.slice(0,4)),...Object.keys(s.fiscalClosings||{}).map(m=>m.slice(0,4)),...(s.reference?[s.reference.month.slice(0,4)]:[])])].filter(y=>/^\d{4}$/.test(y)&&validDay(y+'-01-01')).sort().reverse();}
function selectReportYear(year){if(page!=='reports'||pending||form||!availableReportYears(state,month.slice(0,4),localDay(Date.now())).includes(year))return;const view=captureMonthScroll();month=year+month.slice(4);selected=month+'-01';render();restoreMonthScroll(view);}
function monthlyReferenceRows(s,m){return (s.monthlyReferences||{})[m]||(s.reference&&s.reference.month===m?s.reference.rows:null);}
function monthlyReferenceCard(s,m){const rows=monthlyReferenceRows(s,m);return rows&&rows.length?'<details class="sub muted monthly-reference"><summary>Originalabrechnung · '+esc(m)+'</summary>'+rows.map(r=>'<p>'+esc(r)+'</p>').join('')+'<p>Originalwerte zum Vergleich, nicht zusätzlich verrechnet.</p></details>':'';}
// Remaining leave at the selected month's end, projected only from an available official balance.
function annualLeaveAtMonth(s,m,today){
 const end=monthEnd(m),cutoff=end<today?end:today,b=leaveBalanceAt(s,cutoff);
 if(!b)return {value:'–/25 Tage',note:'Resturlaub: kein Beleg zum Stichtag.'};
 const future=new Set(s.credits.filter(c=>c.type==='URL'&&c.day>cutoff&&c.day<=end).map(c=>c.day)).size;
 const remaining=Math.round((b.remaining-future)*100)/100;
 return {value:remaining.toLocaleString('de-AT',{maximumFractionDigits:2})+'/25 Tage',note:'Resturlaub '+(end>today?'voraussichtlich zum Monatsende':'zum Monatsende')+' · Beleg '+b.asOf.split('-').reverse().join('.')+'; genehmigte Tage berücksichtigt.'};
}
function annualCard(s,year,today){
 const r=annualReport(s,year,today),ab=s.credits.filter(c=>c.type==='AB'&&c.day.startsWith(year+'-')&&c.day<=today).reduce((n,c)=>n+c.minutes,0),zaDebit=s.credits.filter(c=>c.day.startsWith(year+'-')&&c.day<=today&&(!s.active||localDay(s.active.start)!==c.day)).reduce((n,c)=>n+(c.zaDebitMinutes||0),0),row=(label,value,cls='')=>'<div class="row report-row"><span>'+esc(label)+'</span><strong class="'+cls+'">'+esc(value)+'</strong></div>';
 return '<div class="card annual-report"><h2>Jahresübersicht '+esc(year)+'</h2><label for="annualYear">Jahr auswählen</label><select id="annualYear" onchange="selectReportYear(this.value)">'+availableReportYears(s,year,today).map(y=>'<option value="'+esc(y)+'"'+(y===year?' selected':'')+'>'+esc(y)+'</option>').join('')+'</select>'+row('Plusstunden',signed(r.plus),'pos')+row('Minusstunden',signed(r.minus),'neg')+'<div class="row report-row report-total"><span>Jahressaldo</span><strong class="'+color(r.diff)+'">'+esc(signed(r.diff))+'</strong></div>'+row('Kalendertage gesamt',vacationDaysText(r.yearDays))+row('Effektiv gearbeitete Tage',vacationDaysText(r.worked))+row('Feiertage',vacationDaysText(r.holidays))+row('Wochenendtage',vacationDaysText(r.weekends))+row('Krankenstandstage',r.sick+' '+(r.sick===1?'Tag':'Tage'))+row('Arzt/Behörde',signed(ab,false))+row('Urlaub konsumiert',vacationDaysText(vacationDayCounts(s,year,today).used))+(zaDebit?row('ZA-Verbrauch',signed(-zaDebit),'neg')+row('Saldo nach ZA-Verbrauch',signed(r.diff-zaDebit),color(r.diff-zaDebit)):'')+yearExtraMarkup(s,year,today)+'</div>';
}
function fiscalReportMarkup(r,m,today){const row=(label,v)=>'<div class="row report-row"><span>'+esc(label)+'</span><strong class="'+color(v)+'">'+esc(signed(v))+'</strong></div>';if(!r.closing)return isFiscalBoundary(state,m)&&monthEnd(m)<today?'<p class="sub muted">Geschäftsjahresabschluss: noch nicht hinterlegt (Settings → ZA-Konto).</p>':'';return row('Auszahlung Grundstunden',-r.paid)+row('Monatssaldo nach Auszahlung',r.diff)+(r.closingAdjustment!==null&&r.closingAdjustment!==0?row('Abschlusskorrektur',r.closingAdjustment):'')+row('ZA nach Abschluss',r.accountBalance)+'<p class="sub muted">Offizieller Abschlussstand; keine Änderung der Arbeitszeitbilanz.'+(r.pending.length?' Modellabrechnung noch unvollständig.':'')+'</p>';}

// Read-only projections; local model parameters are never embedded in public code.
function forecastAt(s,day,at,resumeAt){
 const a=s.active;if(!a||localDay(a.start)!==day||at<a.start)return null;
 const es=s.entries.filter(e=>localDay(e.start)===day).map(e=>({...e}));
 const cs=s.credits.filter(c=>c.day===day).map(c=>({...c}));
 const manual=Math.min(at-a.start,a.pauseMs+(a.pauseStart===null?0:Math.max(0,Math.min(at,resumeAt)-a.pauseStart)));
 if(at>a.start)es.push({id:a.id,start:a.start,end:at,pauseMs:manual,autoPause:effectiveAutoDay(day,s)||!!activeFixedWindow(s),autoPauseMs:0,note:a.note});
 const w=activeFixedWindow(s),copy={...s,active:null,entries:es,credits:cs,fixedPauseDays:{...(s.fixedPauseDays||{})}};
 if(w)copy.fixedPauseDays[day]=w;
 redistributePause(copy,day);return daily(copy,day,day).actual;
}
function workForecast(s,now){
 const a=s.active,day=localDay(now);if(!a||localDay(a.start)!==day)return null;
 const plan=regularDayPlan(day,s);if(!plan)return null;
 s={...s,entries:s.entries.filter(e=>localDay(e.start)===day),credits:s.credits.filter(c=>c.day===day),fixedPauseDays:Object.prototype.hasOwnProperty.call(s.fixedPauseDays||{},day)?{[day]:s.fixedPauseDays[day]}:{}};
 const end=parseLocal(day+'T'+plan.times[1]),limit=parseLocal(addDay(day,1)+'T00:00')-1;
 const current=forecastAt(s,day,now,now);let reached=null;
 // A duration-based automatic pause can cause a downward step. Find the first
 // attainable minute which stays above the target for the rest of this day.
 let lastBelow=null;
 for(let t=Math.ceil(now/MIN)*MIN;t<=limit;t+=MIN){if(forecastAt(s,day,t,now)<plan.minutes)lastBelow=t;}
 const candidate=lastBelow===null?Math.ceil(now/MIN)*MIN:lastBelow+MIN;
 if(candidate<=limit&&forecastAt(s,day,candidate,now)>=plan.minutes)reached=candidate;
 const projected=end>=now?forecastAt(s,day,end,now):null;
 return {plan,goal:reached,current,projected,end,paused:a.pauseStart!==null};
}
let forecastCache=null;
// The same forecast markup is used in the real Home card and its detached swipe preview.
function forecastPresentation(t,now){
 if(!t.a)return {key:'',html:''};
 const key=state.revision+'|'+Math.floor(now/MIN)+'|'+t.a.id;
 if(forecastCache?.key!==key)forecastCache={key,value:workForecast(state,now)};
 const f=forecastCache.value;
 return {key,html:!f?'Keine Regelzeit-Prognose für diese Buchung.':'<div class="forecast-card">'+extraRow('Netto-Regelzeit erreicht',forecastGoalLabel(f,now))+extraRow('Regulärer Feierabend',fmt(f.end))+extraRow('Netto-Abweichung bei Planende',f.projected===null?'–':signed(f.projected-f.plan.minutes),f.projected===null?'':color(f.projected-f.plan.minutes))+'</div>'};
}
function updateForecast(t){const el=$('workForecast');if(!el)return;el.hidden=!t.a;if(!t.a)return;
 const now=Date.now(),key=state.revision+'|'+Math.floor(now/MIN)+'|'+t.a.id;
 if(el.dataset.forecastKey===key)return;
 const f=forecastPresentation(t,now);el.dataset.forecastKey=f.key;el.innerHTML=f.html;queueViewportSync();
}
function forecastGoalLabel(f,now){return f.current>=f.plan.minutes&&f.goal!==null&&f.goal<=Math.ceil(now/MIN)*MIN?'Erreicht':f.goal===null?'Nicht erreichbar':fmt(f.goal);}
function openWorkForecast(){if(!state.active||pending)return;const now=Date.now(),f=workForecast(state,now);if(!f)return;openForm('Feierabendprognose',extraRow('Netto-Regelzeit erreicht',forecastGoalLabel(f,now))+extraRow('Regulärer Feierabend',fmt(f.end))+extraRow('Netto-Abweichung bei Planende',f.projected===null?'–':signed(f.projected-f.plan.minutes),f.projected===null?'':color(f.projected-f.plan.minutes)),null);}
function extraRow(label,value,cls=''){return '<div class="row report-row"><span>'+esc(label)+'</span><strong class="'+cls+'">'+esc(value)+'</strong></div>';}
function yearExtras(s,y,today){
 const first=y+'-01-01',last=y+'-12-31',es=s.entries.filter(e=>localDay(e.start)>=first&&localDay(e.start)<=last&&localDay(e.start)<=today),cs=s.credits.filter(c=>c.day>=first&&c.day<=last),workByDay=new Map(),creditByDay=new Map(),monthly=Array.from({length:12},()=>({diff:0,recorded:0}));
 let work=0,pause=0,actual=0,target=0,elapsedTarget=0,remaining=0,holidays=0,elapsedHolidays=0,worked=0;
 for(const e of es){const d=localDay(e.start);workByDay.set(d,(workByDay.get(d)||0)+e.end-e.start-e.pauseMs);pause+=e.pauseMs;}
 for(const c of cs)if(c.day<=today)creditByDay.set(c.day,(creditByDay.get(c.day)||0)+c.minutes);
 const holidaysBooked=new Set(cs.filter(c=>c.type==='FT').map(c=>c.day)),leave=new Set(cs.filter(c=>c.type==='URL').map(c=>c.day)),active=s.active?localDay(s.active.start):null;
 for(let day=first;day<=last;day=addDay(day,1)){
  const t=dayTarget(day,s),h=!!holidayName(day,s)||holidaysBooked.has(day);target+=t;if(h)holidays++;
  if(day>today){if(t&&!h&&!leave.has(day))remaining++;continue;}
  elapsedTarget+=t;if(h)elapsedHolidays++;
  const ms=workByDay.get(day)||0,w=Math.floor(ms/MIN),credit=creditByDay.get(day)||0;work+=w;actual+=w+credit;if(ms>0)worked++;
  if(day!==active&&(workByDay.has(day)||creditByDay.has(day))){const m=monthly[Number(day.slice(5,7))-1];m.diff+=w+credit-t;m.recorded++;}
 }
 return {work,pause:Math.floor(pause/MIN),actual,target,elapsedTarget,remaining,holidays,elapsedHolidays,worked,monthly,leave:vacationDayCounts(s,y,today)};
}
function yearChart(r){const max=Math.max(1,...r.monthly.map(m=>Math.abs(m.diff))),base=75,svg=r.monthly.map((m,i)=>{const h=Math.abs(m.diff)/max*55,x=10+i*30;return (m.recorded?'<rect x="'+x+'" y="'+(m.diff>=0?base-h:base)+'" width="18" height="'+Math.max(1,h)+'" rx="2" fill="var('+(m.diff<0?'--red':'--green')+')"><title>'+esc(signed(m.diff))+'</title></rect>':'')+'<text x="'+(x+9)+'" y="148" text-anchor="middle" fill="currentColor" font-size="10">'+(i+1)+'</text>';}).join('');return '<svg viewBox="0 0 370 155" width="100%" role="img" aria-label="Monatliche gebuchte Differenz"><line x1="3" x2="367" y1="75" y2="75" stroke="currentColor" opacity=".5"/>'+svg+'</svg>'+r.monthly.map((m,i)=>extraRow(String(i+1).padStart(2,'0'),m.recorded?signed(m.diff):'–',m.recorded?color(m.diff):'')).join('');}
function yearExtraMarkup(s,y,today){const r=yearExtras(s,y,today);return '<details class="target-details"><summary>Erweiterte Jahresstatistik</summary>'+extraRow('Netto-Arbeitszeit',signed(r.work,false))+extraRow('Ø je Arbeitstag',r.worked?signed(Math.round(r.work/r.worked),false):'–')+extraRow('Pausen gesamt',signed(r.pause,false))+extraRow('Jahressoll gesamt',signed(r.target,false))+extraRow('Soll bis Stichtag',signed(r.elapsedTarget,false))+extraRow('Ist inkl. Gutschriften',signed(r.actual,false))+extraRow('Feiertage gesamt',vacationDaysText(r.holidays))+extraRow('Feiertage vergangen',vacationDaysText(r.elapsedHolidays))+extraRow('Verbleibende Arbeitstage',vacationDaysText(r.remaining))+'<p class="sub muted">Nach heute, ohne Feiertage und bereits geplanten Urlaub.</p>'+extraRow('Urlaub geplant',vacationDaysText(r.leave.future))+extraRow('Urlaub konsumiert',vacationDaysText(r.leave.used))+'<details class="target-details"><summary>Monatliche Arbeitszeitbilanz</summary>'+yearChart(r)+'</details>'+btn('Jahresvergleich','openYearComparison()','full')+'</details>';}
function openYearComparison(){const today=localDay(Date.now()),y=month.slice(0,4),years=availableReportYears(state,y,today);openForm('Jahresvergleich','<p class="sub muted">Laufendes Jahr bis heute, ältere Jahre vollständig. Ohne Sammelüberträge.</p>'+years.map(year=>{const r=yearExtras(state,year,today),a=annualReport(state,year,today);return '<h2>'+esc(year)+'</h2>'+extraRow('Netto-Arbeit',signed(r.work,false))+extraRow('Gearbeitete Tage',vacationDaysText(r.worked))+extraRow('Jahressaldo',signed(a.diff),color(a.diff))+extraRow('Urlaub',vacationDaysText(r.leave.used))+extraRow('Krankenstand',vacationDaysText(a.sick));}).join(''),null);}
function ckmYearTotals(s,y){const es=ckmData(s).entries.filter(e=>e.day.startsWith(y+'-')&&e.day<=localDay(Date.now()));return es.reduce((r,e)=>{const a=ckmAmounts(e);for(const k of ['minutes','wage','tip','total'])r[k]+=a[k];r.count++;return r;},{minutes:0,wage:0,tip:0,total:0,count:0});}
function ckmYearMarkup(y){const r=ckmYearTotals(state,y);return extraRow('Einträge',String(r.count))+extraRow('Arbeitsstunden',signed(r.minutes,false))+extraRow('Lohn',ckmEuro(r.wage)+' €')+extraRow('Trinkgeld',ckmEuro(r.tip)+' €',color(r.tip))+extraRow('Gesamtverdienst',ckmEuro(r.total)+' €')+extraRow('Effektiv pro Stunde',r.minutes?ckmEuro(Math.round(r.total*60/r.minutes))+' €':'–');}
// Season statistics are derived solely from saved entries; no schema or rate changes.
function ckmAnalytics(entries){
 const summarize=rows=>rows.reduce((r,e)=>{const a=ckmAmounts(e);for(const k of ['minutes','wage','tip','total'])r[k]+=a[k];r.count++;r.deficit+=Math.max(0,-a.tip);return r;},{minutes:0,wage:0,tip:0,total:0,count:0,deficit:0});
 const all=summarize(entries),groups=['early','late'].map(shift=>({shift,...summarize(entries.filter(e=>e.shift===shift))}));
 const byDay=new Map();for(const e of entries){if(!byDay.has(e.day))byDay.set(e.day,[]);byDay.get(e.day).push(e);}
 const days=Array.from(byDay,([day,rows])=>({day,...summarize(rows)})).sort((a,b)=>a.day.localeCompare(b.day));
 const records=['total','tip','effective'].map(kind=>{const value=e=>{const a=ckmAmounts(e);return kind==='effective'?a.total*60/a.minutes:a[kind];};const ranked=entries.slice().sort((a,b)=>value(b)-value(a)||a.day.localeCompare(b.day)||a.start.localeCompare(b.start));return ranked.length?{day:ranked[0].day,shift:ranked[0].shift,value:Math.round(value(ranked[0]))}:null;});
 return {all,groups,days,records};
}
function ckmAnalyticsMarkup(entries){
 const {all:a,groups,days,records}=ckmAnalytics(entries),money=n=>esc(ckmEuro(Math.round(n)))+' €',hour=n=>money(n)+'/h',date=d=>esc(d.slice(8)+'.'+d.slice(5,7)+'.'+d.slice(0,4)),pct=n=>esc((n*100).toLocaleString('de-AT',{minimumFractionDigits:1,maximumFractionDigits:1}))+' %';
 const avg=(n,d)=>d?money(n/d):'–',perHour=(n,d)=>d?hour(n*60/d):'–';
 const track=(w,t,max,cls='')=>{const paid=Math.max(0,Math.min(w,w+t)),tip=Math.max(0,t),deficit=Math.max(0,-t);return '<div class="ckm-analytics-track '+cls+'" aria-hidden="true">'+(max>0?'<i class="ckm-a-wage" style="width:'+paid/max*100+'%"></i><i class="ckm-a-tip" style="width:'+tip/max*100+'%"></i><i class="ckm-a-deficit" style="width:'+deficit/max*100+'%"></i>':'')+'</div>';};
 const metric=(label,value)=>'<div class="ckm-a-metric"><span class="muted">'+label+'</span><strong>'+value+'</strong></div>';
 const section=(id,title,body)=>'<section class="card ckm-analytics-card" data-ckm-stat-card="'+id+'"><h2>'+title+'</h2>'+body+'</section>';
 if(!a.count)return '<div class="ckm-analytics">'+section('composition','Verdienstaufteilung','<p class="sub muted">Noch keine Einträge für diese Saison.</p>')+'</div>';
 const legend='<div class="ckm-a-legend"><span><i class="ckm-a-wage"></i>Lohn</span><span><i class="ckm-a-tip"></i>Trinkgeld</span>'+(a.deficit?'<span><i class="ckm-a-deficit"></i>Fehlbetrag</span>':'')+'</div>';
 const composition=section('composition','Verdienstaufteilung',track(a.wage,a.tip,Math.max(a.wage,a.total),'ckm-a-composition')+legend+'<div class="ckm-a-metrics">'+metric('Lohn',money(a.wage)+(a.tip>=0&&a.total?'<small>'+pct(a.wage/a.total)+'</small>':''))+metric('Trinkgeld (Differenz)',money(a.tip)+(a.tip>=0&&a.total?'<small>'+pct(a.tip/a.total)+'</small>':''))+'</div>'+(a.deficit?'<p class="sub muted">Summe negativer Schichtdifferenzen: '+money(a.deficit)+'. Balken zeigt bezahlten Lohn, Netto-Trinkgeld bzw. ungedeckten Lohn.</p>':''));
 const averages=section('averages','Durchschnittswerte','<div class="ckm-a-metrics">'+metric('Verdienst / Schicht',avg(a.total,a.count))+metric('Trinkgeld / Schicht',avg(a.tip,a.count))+metric('Verdienst / Stunde',perHour(a.total,a.minutes))+metric('Trinkgeld / Stunde',perHour(a.tip,a.minutes))+metric('Schichtdauer',signed(Math.round(a.minutes/a.count),false))+'</div>');
 const scale=Math.max(1,...groups.map(g=>g.minutes?Math.max(g.total,g.wage)*60/g.minutes:0));
 const shifts=section('shifts','Früh- und Spätschicht',groups.map(g=>'<div class="ckm-a-shift"><div class="ckm-a-line"><strong>'+ckmShiftLabel(g.shift)+'</strong><strong>'+perHour(g.total,g.minutes)+'</strong></div>'+track(g.minutes?g.wage*60/g.minutes:0,g.minutes?g.tip*60/g.minutes:0,scale)+'<div class="ckm-a-metrics">'+metric('Schichten',String(g.count))+metric('Arbeitszeit',signed(g.minutes,false))+metric('Gesamtverdienst',money(g.total))+metric('Trinkgeld',money(g.tip))+metric('Trinkgeldanteil',g.total&&g.tip>=0?pct(g.tip/g.total):'–')+metric('Trinkgeld / Stunde',perHour(g.tip,g.minutes))+metric('Verdienst / Schicht',avg(g.total,g.count))+'</div></div>').join(''));
 const dayMax=Math.max(1,...days.map(d=>Math.max(d.wage,d.total)));
 const evolution=section('evolution','Verdienst pro Arbeitstag','<div class="ckm-a-chart" tabindex="0" aria-label="Verdienst nach Tagen, horizontal scrollbar">'+days.map(d=>{const paid=Math.min(d.wage,d.total),tip=Math.max(0,d.tip),deficit=Math.max(0,-d.tip);return '<div class="ckm-a-column" aria-label="'+date(d.day)+': '+money(d.total)+', Trinkgeld '+money(d.tip)+'"><small>'+esc(ckmEuro(d.total))+'</small><div class="ckm-a-plot"><div style="height:'+Math.max(d.wage,d.total)/dayMax*100+'%"><i class="ckm-a-deficit" style="flex:'+deficit+'"></i><i class="ckm-a-tip" style="flex:'+tip+'"></i><i class="ckm-a-wage" style="flex:'+paid+'"></i></div></div><small>'+esc(d.day.slice(8)+'.'+d.day.slice(5,7)+'.')+'</small></div>';}).join('')+'</div>'+legend+'<p class="sub muted">Tageswerte, gleiche Skala; bei vielen Tagen horizontal wischen.</p>');
 const best=section('records','Saisonrekorde',records.map((r,i)=>'<div class="ckm-a-line"><span>'+['Höchster Verdienst','Höchstes Trinkgeld','Bester Stundenverdienst'][i]+'<small class="muted">'+date(r.day)+' · '+ckmShiftLabel(r.shift)+'</small></span><strong>'+(i===2?hour(r.value):money(r.value))+'</strong></div>').join(''));
 return '<div class="ckm-analytics">'+composition+averages+shifts+evolution+best+'</div>';
}
function ckmSeasonMarkup(key){const r=ckmSeasonTotals(state,key),x=ckmSeasons(state).find(x=>x.from.slice(0,4)===key);return '<div class="ckm-season-values">'+(x?'<p class="sub muted ckm-season-period">'+esc(x.from.split('-').reverse().join('.')+' – '+x.to.split('-').reverse().join('.'))+'</p>':'')+extraRow('Einträge',String(r.count))+extraRow('Arbeitstage',String(r.days))+extraRow('Frühschichten',String(r.early))+extraRow('Spätschichten',String(r.late))+extraRow('Arbeitsstunden',signed(r.minutes,false))+extraRow('Lohn',ckmEuro(r.wage)+' €')+extraRow('Trinkgeld',ckmEuro(r.tip)+' €',color(r.tip))+'<div class="ckm-season-total">'+extraRow('Gesamtverdienst',ckmEuro(r.total)+' €')+'<p class="sub muted ckm-season-effective">Effektiv pro Stunde · '+(r.minutes?ckmEuro(Math.round(r.total*60/r.minutes))+' €':'–')+'</p></div></div>'+ckmAnalyticsMarkup(r.entries);}
function openCkmSeason(preferred){if(pending||!db)return;const seasons=ckmSeasons(state),current=ckmCurrentSeason(state),keys=seasons.map(x=>x.from.slice(0,4));if(!keys.length||ckmSeasonEntries(state,'unassigned').length||preferred==='unassigned')keys.push('unassigned');const key=keys.includes(preferred)?preferred:current?current.from.slice(0,4):keys[0];openForm('CKM-Saisonstatistik','<label class="ckm-season-select-label" for="ckmSeasonSelect">Saison</label><select id="ckmSeasonSelect" onchange="showCkmSeason(this.value);this.blur()">'+keys.map(k=>'<option value="'+esc(k)+'"'+(k===key?' selected':'')+'>'+esc(k==='unassigned'?'Nicht zugeordnet':k)+'</option>').join('')+'</select><div id="ckmSeasonValues"></div>',null);form.readOnlySeason=true;const overlay=$('overlay');overlay.classList.add('ckm-season-overlay');overlay.querySelector('.dialog-close').remove();const holder=$('ckmSeasonValues'),selectorCard=holder.parentElement;selectorCard.classList.add('ckm-season-selector-card');selectorCard.after(holder);selectorCard.insertAdjacentHTML('beforeend','<p class="sub muted ckm-layout-hint">Kacheln lange drücken und verschieben.</p>');showCkmSeason(key);}
function showCkmSeason(key){cancelLayoutHold();const holder=$('ckmSeasonValues'),overlay=$('overlay');holder.innerHTML=ckmSeasonMarkup(key);const list=holder.querySelector('.ckm-analytics'),summary=holder.querySelector('.ckm-season-values');summary.classList.add('card','ckm-season-summary');summary.dataset.ckmStatCard='summary';summary.insertAdjacentHTML('afterbegin','<h2>Saisonübersicht</h2>');list.prepend(summary);prepareCkmSeasonLayout();overlay.querySelector(':scope > .ckm-card')?.remove();const x=ckmSeasons(state).find(x=>x.from.slice(0,4)===key);overlay.insertAdjacentHTML('beforeend',ckmSeasonCard(x?ckmSeasonLabel(x):'Nicht zugeordnet',ckmSeasonEntries(state,key)));}
// TimeLog closing check: local JSON comparison, no OCR or network.
const CLOSING_TEST_MONTH='2026-10', CLOSING_FIRST_MONTH='2026-11';
function closingEligible(m,today){return validImportMonth(m)&&m>=CLOSING_TEST_MONTH&&m<today.slice(0,7);}
function closingSnapshot(s,m){return {entries:s.entries.filter(e=>localDay(e.start).slice(0,7)===m).sort((a,b)=>a.start-b.start||a.id.localeCompare(b.id)),credits:s.credits.filter(c=>c.day.slice(0,7)===m).sort((a,b)=>a.day.localeCompare(b.day)||a.id.localeCompare(b.id))};}
function closingSignature(s,m){const raw=JSON.stringify([closingSnapshot(s,m),s.model,Object.entries(s.fixedPauseDays||{}).filter(([d])=>d.startsWith(m+'-')).sort(),s.openings[m]??null,s.vacationBalances?.[m]??null,s.fiscalClosings?.[m]??null]);let h=2166136261,g=5381;for(let i=0;i<raw.length;i++){h=Math.imul(h^raw.charCodeAt(i),16777619);g=Math.imul(g,33)^raw.charCodeAt(i);}return raw.length+':'+(h>>>0).toString(16)+':'+(g>>>0).toString(16);}
function validClosingCheck(v,m){return !!v&&isTime(v.at)&&typeof v.signature==='string'&&/^\d+:[0-9a-f]+:[0-9a-f]+$/.test(v.signature)&&v.test===(m===CLOSING_TEST_MONTH)&&(v.source!==undefined?validClosingSource(v.source,m):Array.isArray(v.photos)&&v.photos.length>0&&v.photos.length<=8&&v.photos.every(p=>typeof p==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(p))&&v.photos.reduce((n,p)=>n+p.length,0)<=1500000)&&v.before&&Array.isArray(v.before.entries)&&v.before.entries.every(e=>validEntry(e)&&localDay(e.start).startsWith(m+'-'))&&Array.isArray(v.before.credits)&&v.before.credits.every(c=>c&&validDay(c.day)&&c.day.startsWith(m+'-')&&Object.hasOwn(CREDIT_TYPES,c.type)&&Number.isInteger(c.minutes)&&c.minutes>=0&&c.minutes<=1440&&typeof c.id==='string'&&typeof c.note==='string'&&validCreditInterval(c))&&Array.isArray(v.rows)&&v.rows.length===Number(monthEnd(m).slice(-2))&&Number.isSafeInteger(v.oldTotal)&&Number.isSafeInteger(v.newTotal)&&v.rows.every((r,i)=>r.day===m+'-'+String(i+1).padStart(2,'0')&&typeof r.text==='string'&&r.text.length<=3000&&typeof r.changed==='boolean'&&typeof r.before==='string'&&r.before.length<=3000&&typeof r.after==='string'&&r.after.length<=3000);}
function closingText(es,cs){const time=t=>localInput(t).slice(11);return [...es.slice().sort((a,b)=>a.start-b.start).map(e=>'NB '+time(e.start)+' '+time(e.end)+(localDay(e.start)!==localDay(e.end)?'+1':'')+' '+Math.round(e.pauseMs/MIN)),...cs.map(c=>c.type+' '+c.minutes+(hasCreditInterval(c)?' '+time(c.absenceStart)+' '+time(c.absenceEnd):'')+(c.zaDebitMinutes!==undefined?' ZA-Abzug':''))].join('\n')||'-';}
function closingDayText(s,day){const d=daily(s,day);return closingText(d.es,d.cs);}
function closingNormalized(text){return text.trim().split(/\n+/).map(x=>x.trim().replace(/\s+/g,' ')).filter(Boolean).sort().join('\n');}
function closingParseDay(s,day,text,now){const lines=closingNormalized(text).split('\n');assert(lines.length&&lines[0]&&lines.length<=40,'Tagesdaten fehlen oder sind zu umfangreich: '+day);if(lines.length===1&&lines[0]==='-')return {entries:[],credits:[]};const entries=[],credits=[];for(const line of lines){const p=line.split(' '),type=p[0];if(type==='NB'){assert(p.length===4&&ckmTime(p[1])&&ckmTime(p[2])&&/^\d{1,4}$/.test(p[3]),day+': NB Beginn Ende Pause in Minuten eingeben. Keine Nachtbuchungen automatisch ändern.');const start=parseLocal(day+'T'+p[1]),end=parseLocal(day+'T'+p[2]),pauseMs=Number(p[3])*MIN,e={id:newId(now),start,end,pauseMs,note:'',autoPause:false,autoPauseMs:0};assert(validEntry(e),day+': ungültige Arbeitszeit/Pause.');entries.push(e);}else{assert(Object.hasOwn(CREDIT_TYPES,type)&&/^\d{1,4}$/.test(p[1]||''),day+': unbekannte Zeitart oder Minutenangabe.');const minutes=Number(p[1]),c={id:newId(now),day,type,minutes,note:''};assert(minutes<=1440,day+': ungültige Gutschrift.');if(type==='AB'&&p.length===4){const interval=creditInterval(day,p[2],p[3]),w=fixedWindow(day,s),excluded=w?windowOverlap(interval.start,interval.end,w,day)/MIN:0;assert(minutes===interval.minutes-excluded,day+': Arztzeit passt nicht zur gespeicherten Pausenregel.');c.absenceStart=interval.start;c.absenceEnd=interval.end;if(w)c.pauseExcludedMinutes=excluded;}else if(type==='ZA'&&p.length===3&&p[2]==='ZA-Abzug'&&minutes>0)c.zaDebitMinutes=minutes;else assert(p.length===2,day+': ungültige Zusatzangabe.');credits.push(c);}}assert(credits.reduce((n,c)=>n+c.minutes,0)<=1440,day+': Gutschriften überschreiten 24 Stunden.');return {entries,credits};}
function closingMerge(old,fresh,key,day){const unused=old.slice(),result=[],remaining=[];for(const f of fresh){const i=unused.findIndex(o=>key(o)===key(f));if(i>=0)result.push(unused.splice(i,1)[0]);else remaining.push(f);}for(const f of remaining){const candidates=unused.filter(o=>!f.type||o.type===f.type);if(candidates.length===1){const o=candidates[0];unused.splice(unused.indexOf(o),1);f.id=o.id;f.note=o.note;if(o.vacationRange&&f.type==='URL')f.vacationRange=true;}else assert(!candidates.some(o=>o.note),day+': mehrere Buchungen mit Notizen. Bitte im Kalender eindeutig korrigieren.');result.push(f);}return result;}
function closingPlan(s,m,rows,now){const today=localDay(now);assert(closingEligible(m,today), 'Nur abgeschlossene Monate ab November 2026 bzw. einmalig Oktober 2026.');assert(m!==CLOSING_TEST_MONTH||!s.closingChecks?.[m]?.source, 'Oktobertest bereits abgeschlossen.');assert(!s.active||!localDay(s.active.start).startsWith(m+'-'),'Laufende Buchung zuerst beenden.');const count=Number(monthEnd(m).slice(-2));assert(Array.isArray(rows)&&rows.length===count,'Alle Kalendertage müssen geprüft werden.');const next=JSON.parse(JSON.stringify(s)),before=closingSnapshot(s,m),out=[];let oldTotal=0,newTotal=0;for(let i=0;i<count;i++){const day=m+'-'+String(i+1).padStart(2,'0'),r=rows[i];assert(r&&r.day===day&&typeof r.text==='string'&&r.text.length<=3000&&r.checked===true,day+': noch nicht geprüft.');const old=daily(s,day,today),original=closingDayText(s,day),changed=closingNormalized(original)!==closingNormalized(r.text);oldTotal+=comparisonDay(old).actual;let after=old;if(changed){assert(!old.es.some(e=>localDay(e.end)!==day),day+': Nachtbuchung bitte im Kalender prüfen.');const f=closingParseDay(s,day,r.text,now);const es=closingMerge(old.es,f.entries,e=>closingText([e],[]),day),cs=closingMerge(old.cs,f.credits,c=>closingText([],[c]),day);next.entries=next.entries.filter(e=>localDay(e.start)!==day).concat(es);next.credits=next.credits.filter(c=>c.day!==day).concat(cs);for(const e of es)checkOverlap(next,e);for(const c of cs.filter(hasCreditInterval)){assert(!next.entries.some(e=>c.absenceStart<e.end&&e.start<c.absenceEnd)&&!next.credits.some(x=>x.id!==c.id&&hasCreditInterval(x)&&c.absenceStart<x.absenceEnd&&x.absenceStart<c.absenceEnd),day+': überlappende Arzt-/Arbeitszeit.');}after=daily(next,day,today);assert(closingNormalized(closingText(after.es,after.cs))===closingNormalized(r.text),day+': Korrektur nicht eindeutig.');}newTotal+=comparisonDay(after).actual;out.push({day,text:r.text.trim(),changed,before:original,after:closingText(after.es,after.cs),oldGross:comparisonDay(old).actual,newGross:comparisonDay(after).actual,oldNet:old.actual,newNet:after.actual});}validateState(next);const carry=s.reference?.carry;if(carry&&weekReport(s,carry.start,today).carry&&!weekReport(next,carry.start,today).carry)assert(Array.from({length:carry.days},(_,i)=>daily(next,addDay(carry.start,i),today)).every(d=>d.booked||!d.target),'Historischer Wochenübertrag würde unvollständig ersetzt.');return {next,before,rows:out,oldTotal,newTotal,changed:out.filter(r=>r.changed).length};}
function closingCommit(s,a,now){const m=a.month;assert(a.confirmed===true&&a.signature===closingSignature(s,m),'Monatsdaten geändert. Bitte erneut prüfen.');const input=closingImport(a.source,m),p=closingPlan(s,m,input.rows,now),test=m===CLOSING_TEST_MONTH,next=test?JSON.parse(JSON.stringify(s)):p.next;if(!test)for(const r of input.rows)assert(closingNormalized(closingDayText(next,r.day))===closingNormalized(r.text),r.day+': Abschlusskorrektur nicht vollständig.');const record={at:now,signature:closingSignature(next,m),test,source:input.source,before:p.before,rows:p.rows.map(({day,text,changed,before,after})=>({day,text,changed,before,after})),oldTotal:p.oldTotal,newTotal:p.newTotal};assert(validClosingCheck(record,m),'Ungültige Prüfungsdaten.');next.closingChecks={...(s.closingChecks||{}),[m]:record};assert(JSON.stringify(next).length<=18000000,'Lokaler Sicherungsumfang zu groß. Bitte zuerst eine private Sicherung erstellen.');return next;}
function closingUndo(s,a,now){const m=a.month,v=s.closingChecks?.[m];assert(v&&!v.test&&a.confirmed===true&&v.signature===closingSignature(s,m),'Prüfstatus veraltet oder keine sichere Wiederherstellung möglich.');const next=JSON.parse(JSON.stringify(s));next.entries=next.entries.filter(e=>!localDay(e.start).startsWith(m+'-')).concat(v.before.entries);next.credits=next.credits.filter(c=>!c.day.startsWith(m+'-')).concat(v.before.credits);delete next.closingChecks[m];return validateState(next);}
function closingButton(s,m,today){if(!closingEligible(m,today)||m===CLOSING_TEST_MONTH&&s.closingChecks?.[m]?.source)return '';const v=s.closingChecks?.[m];if(v&&v.signature===closingSignature(s,m))return '';return btn(v?'Erneute Prüfung erforderlich':'Abschlussprüfung',"openClosing('"+m+"')",'full closing-check-button');}
function closingArchiveLink(s,m,today){const v=s.closingChecks?.[m];if(m===CLOSING_TEST_MONTH||!closingEligible(m,today)||!v||v.signature!==closingSignature(s,m))return '';return btn('Prüfprotokoll',"openClosing('"+m+"')",'closing-archive-link');}
// Source validation is independent of the current app bookings. Every date is explicit in the new format.
function closingImport(raw,m){
 assert(raw&&typeof raw==='object'&&!Array.isArray(raw)&&raw.month===m&&validImportMonth(m),'Datei gehört nicht zum gewählten Monat.');
 const legacy=['timelog-month-import-v1','timelog-month-import-v2'].includes(raw.kind);
 assert(raw.kind==='timelog-closing-v1'||legacy&&m===CLOSING_TEST_MONTH,'Bitte eine TimeLog-Abschlussdatei auswählen. Historische Monatsdateien sind nur für den Oktobertest zulässig.');
 assert(Array.isArray(raw.entries)&&Array.isArray(raw.credits)&&raw.entries.length<=1000&&raw.credits.length<=1000,'Ungültige Buchungslisten.');
 assert(raw.entries.length+raw.credits.length>0,'Leere Datei: keine Abschlussprüfung möglich.');
 assert(raw.opening===undefined||Number.isSafeInteger(raw.opening),'Ungültiger Anfangssaldo.');
 assert(raw.referenceRows===undefined||validMonthlyRows(raw.referenceRows),'Ungültige Originalabrechnung.');
 assert(raw.vacationBalance===undefined||validVacationBalance(raw.vacationBalance),'Ungültiger Urlaubssaldo.');
 assert(raw.fiscalClosing===undefined||validFiscalClosing(raw.fiscalClosing),'Ungültiger Geschäftsjahresabschluss.');
 const rows=Array.from({length:Number(monthEnd(m).slice(-2))},(_,i)=>({day:m+'-'+String(i+1).padStart(2,'0'),lines:[]})),map=new Map(rows.map(r=>[r.day,r]));
 const source={kind:raw.kind,month:m,entries:[],credits:[]};
 for(const e of raw.entries){assert(e&&typeof e.start==='string'&&typeof e.end==='string'&&Number.isInteger(e.pauseMinutes)&&e.pauseMinutes>=0,'Ungültige Arbeitsbuchung.');const a=parseLocal(e.start),b=parseLocal(e.end),d=localDay(a);assert(map.has(d)&&localDay(b)===d&&b>a&&e.pauseMinutes*MIN<=b-a,'Ungültige Arbeitszeit oder Datum außerhalb des Monats.');map.get(d).lines.push('NB '+e.start.slice(11)+' '+e.end.slice(11)+' '+e.pauseMinutes);source.entries.push({start:e.start,end:e.end,pauseMinutes:e.pauseMinutes});}
 for(const c of raw.credits){assert(c&&map.has(c.day)&&Object.hasOwn(CREDIT_TYPES,c.type)&&Number.isInteger(c.minutes)&&c.minutes>=0&&c.minutes<=1440,'Ungültige Gutschrift.');const v={day:c.day,type:c.type,minutes:c.minutes};let line=c.type+' '+c.minutes;if(c.start!==undefined||c.end!==undefined){assert(c.type==='AB'&&typeof c.start==='string'&&typeof c.end==='string','Ungültiges Arztintervall.');const a=parseLocal(c.start),b=parseLocal(c.end);assert(localDay(a)===c.day&&localDay(b)===c.day&&b>a&&c.minutes*MIN<=b-a,'Ungültiges Arztintervall.');v.start=c.start;v.end=c.end;line+=' '+c.start.slice(11)+' '+c.end.slice(11);}if(c.zaDebitMinutes!==undefined){assert(c.type==='ZA'&&c.minutes>0&&c.zaDebitMinutes===c.minutes,'Ungültige ZA-Belastung.');v.zaDebitMinutes=c.zaDebitMinutes;line+=' ZA-Abzug';}map.get(c.day).lines.push(line);source.credits.push(v);}
 const blank=rows.filter(r=>!r.lines.length).map(r=>r.day);
 if(!legacy){assert(raw.complete===true&&Array.isArray(raw.unresolved)&&raw.unresolved.length===0,'Datei ist unvollständig oder enthält ungeklärte Angaben.');assert(Array.isArray(raw.emptyDays)&&raw.emptyDays.length===blank.length&&new Set(raw.emptyDays).size===blank.length&&blank.every(d=>raw.emptyDays.includes(d)),'Fehlende oder widersprüchliche Leertage. Kein automatisches Löschen.');source.complete=true;source.unresolved=[];source.emptyDays=blank;}
 for(const k of ['opening','referenceRows','vacationBalance','fiscalClosing'])if(raw[k]!==undefined)source[k]=JSON.parse(JSON.stringify(raw[k]));
 return {source,legacy,rows:rows.map(r=>({day:r.day,text:r.lines.join('\n')||'-',checked:true}))};
}
function validClosingSource(raw,m){try{closingImport(raw,m);return true;}catch{return false;}}
function closingReferenceMarkup(s,m,source){let out='';if(source.opening!==undefined){const old=reportOpening(s,m,localDay(Date.now()));out+=extraRow('ZA-Anfang · TimeLog / Beleg',(old===null?'–':signed(old))+' / '+signed(source.opening));}if(source.vacationBalance!==undefined){const old=s.vacationBalances?.[m];out+=extraRow('Resturlaub · TimeLog / Beleg',(old?restDaysText(old.remaining):'–')+' / '+restDaysText(source.vacationBalance.remaining));}if(source.fiscalClosing!==undefined){const old=fiscalClosing(s,m);out+=extraRow('ZA-Jahresabschluss · TimeLog / Beleg',(old?signed(old.closingMinutes):'–')+' / '+signed(source.fiscalClosing.closingMinutes));out+=extraRow('Auszahlung · TimeLog / Beleg',(old?signed(old.paidMinutes,false):'–')+' / '+signed(source.fiscalClosing.paidMinutes,false));}if(source.referenceRows?.length)out+='<details><summary>Originalabrechnung (Beleg)</summary>'+source.referenceRows.map(r=>'<p class="sub">'+esc(r)+'</p>').join('')+'</details>';return out?'<h2>Offizielle Referenzwerte</h2>'+out+'<p class="sub muted">Nur Anzeige; offizielle Referenzwerte und Anfangssalden werden nicht automatisch überschrieben.</p>':'';}
let closingDraft=null;
function openClosing(m,redo=false){if(pending||!db||!closingEligible(m,localDay(Date.now()))||m===CLOSING_TEST_MONTH&&state.closingChecks?.[m]?.source)return;const v=state.closingChecks?.[m];if(v&&!redo&&m!==CLOSING_TEST_MONTH){const ok=v.signature===closingSignature(state,m);openForm('Abschlussprüfung · '+m,'<p class="'+(ok?'pos':'neg')+'">'+(ok?'Abschluss geprüft':'Erneute Prüfung erforderlich')+'</p>'+extraRow('Prüfdatum',new Date(v.at).toLocaleString('de-AT'))+extraRow('Abweichende Tage',String(v.rows.filter(r=>r.changed).length))+extraRow('Differenz inkl. Pause',signed(v.newTotal-v.oldTotal))+(v.source?closingReferenceMarkup(state,m,v.source):('<p class="sub muted">Frühere manuelle Prüfung</p>'+(v.photos||[]).map((photo,i)=>'<details><summary>Belegseite '+(i+1)+'</summary><img alt="Belegseite '+(i+1)+'" style="width:100%;height:auto" src="'+esc(photo)+'"></details>').join('')))+'<details><summary>Geprüfte Belegdaten</summary>'+v.rows.map(r=>'<p><strong>'+esc(r.day)+'</strong><br>'+(r.changed?'TimeLog vorher: '+esc(r.before).replace(/\n/g,'<br>')+'<br>Beleg: ':'')+esc(r.text).replace(/\n/g,'<br>')+'</p>').join('')+'</details>'+btn('Erneute Abschlussprüfung',"openClosing('"+m+"',true)",'full')+(ok?btn('Abschlusskorrektur rückgängig machen',"confirmClosingUndo('"+m+"')",'full danger'):''),null);return;}closingDraft={month:m,signature:closingSignature(state,m),source:null};openForm('Abschlussprüfung · '+m,'<p class="sub muted">'+(m===CLOSING_TEST_MONTH?'Einmaliger Oktober-Test ohne Zeitkorrekturen. Nach bestätigter Prüfung verschwindet der Button. Auch die bisherige Oktober-Monatsdatei kann verwendet werden.':'Abschlussdatei aus dem Firmenstundenzettel importieren. TimeLog vergleicht alle Tage und korrigiert die abweichenden Buchungen nach deiner Bestätigung automatisch.')+'</p><label for="closingFile">Abschlussdatei (.json)</label><input id="closingFile" type="file" accept=".json,application/json">'+btn('Datei prüfen','closingReadFile()','full primary'),null);}
async function closingReadFile(){const d=closingDraft,f=form;if(!d||d.loading||pending)return;d.loading=true;try{const file=$('closingFile').files[0];assert(file&&file.size<=1000000,'Bitte eine JSON-Abschlussdatei bis 1 MB auswählen.');const raw=await readJSON(file);if(closingDraft!==d||form!==f)return;const input=closingImport(raw,d.month);assert(d.signature===closingSignature(state,d.month),'Monatsdaten geändert. Bitte neu starten.');d.source=input.source;closingPreview();}catch(e){if(form===f)$('formError').textContent=e.message;}finally{d.loading=false;}}
function closingPreview(){const d=closingDraft;if(!d||!d.source)return;try{assert(d.signature===closingSignature(state,d.month),'Monatsdaten geändert. Bitte neu starten.');const input=closingImport(d.source,d.month),p=closingPlan(state,d.month,input.rows,Date.now()),test=d.month===CLOSING_TEST_MONTH;openForm('Abweichungen · '+d.month,extraRow('Übereinstimmende Tage',String(p.rows.length-p.changed))+extraRow('Abweichende Tage',String(p.changed))+extraRow('TimeLog · Ist inkl. Pause',signed(p.oldTotal,false))+extraRow('Beleg · Ist inkl. Pause',signed(p.newTotal,false))+extraRow('Differenz',signed(p.newTotal-p.oldTotal),color(p.newTotal-p.oldTotal))+p.rows.filter(r=>r.changed).map(r=>'<p><strong>'+esc(longDay(r.day))+'</strong><br>TimeLog: '+esc(r.before).replace(/\n/g,'<br>')+'<br>Beleg: '+esc(r.after).replace(/\n/g,'<br>')+'<br>Netto: '+esc(signed(r.oldNet,false)+' → '+signed(r.newNet,false))+'</p>').join('')+closingReferenceMarkup(state,d.month,d.source)+'<p class="sub muted">'+(test?'Oktober: nur Prüfergebnis speichern, keine Zeitkorrekturen.':'Alle angezeigten Abweichungen werden automatisch korrigiert: fehlende Buchungen ergänzt, überzählige entfernt und Zeiten sowie Gutschriften angepasst. Salden werden mit bestehenden Regeln berechnet. Andere Monate, CKM und laufende Buchungen bleiben erhalten.')+'</p>'+(input.legacy?'<p class="sub muted">Historische Datei: nicht enthaltene Tage werden zum Vergleich als unbelegt betrachtet. Nur eine vollständige Monatsdatei bestätigen.</p>':'')+'<label class="check"><input type="checkbox" id="closingConfirm"> Vollständigen Monatsbeleg und alle Abweichungen geprüft</label>'+btn(test?'Oktobertest abschließen':p.changed?'Buchungen automatisch korrigieren':'Abschluss ohne Korrektur speichern','commitClosing()','full primary')+btn('Andere Datei auswählen',"openClosing('"+d.month+"',true)",'full'),null);}catch(e){$('formError').textContent=e.message;}}
function commitClosing(){const d=closingDraft;if(!d||pending)return;try{assert($('closingConfirm').checked,'Bitte Prüfung ausdrücklich bestätigen.');request({type:'closingCommit',month:d.month,signature:d.signature,source:d.source,confirmed:true});}catch(e){$('formError').textContent=e.message;}}
function confirmClosingUndo(m){if(pending||!db)return;openForm('Abschlusskorrektur rückgängig machen','<p>Nur den gesicherten Buchungsstand von '+esc(m)+' wiederherstellen. Andere Monate und CKM bleiben erhalten.</p>'+btn('Wiederherstellung bestätigen',"request({type:'closingUndo',month:'"+m+"',confirmed:true})",'full danger'),null);}

// Reviewed status is independent of the fiscal year closing and of all balances.
function validMonthCheck(v){return !!v&&isTime(v.at)&&typeof v.signature==='string'&&/^\d+:[0-9a-f]+:[0-9a-f]+$/.test(v.signature)&&(v.stale===undefined||v.stale===true)&&v.official&&typeof v.official==='object'&&!Array.isArray(v.official)&&['soll','actual','saldo','plus','minus','ot','za'].every(k=>v.official[k]==null||Number.isSafeInteger(v.official[k])&&Math.abs(v.official[k])<=1000000&&(!['soll','actual','ot'].includes(k)||v.official[k]>=0));}
function monthCheckSignature(s,m,today){
 const first=weekStart(m+'-01'),last=monthEnd(m),range=d=>d>=first&&d<=last;
 const local={...s,entries:s.entries.filter(e=>range(localDay(e.start))).sort((a,b)=>a.id.localeCompare(b.id)),credits:s.credits.filter(c=>range(c.day)).sort((a,b)=>a.id.localeCompare(b.id)),active:s.active&&range(localDay(s.active.start))?s.active:null};
 const {weeks,...r}=monthReport(local,m,today);
 const payload=JSON.stringify([r,local.entries,local.credits,local.active,monthlyReferenceRows(s,m),s.vacationBalances?.[m]||null]);
 let h=2166136261,g=5381;for(let i=0;i<payload.length;i++){h=Math.imul(h^payload.charCodeAt(i),16777619);g=Math.imul(g,33)^payload.charCodeAt(i);}return payload.length+':'+(h>>>0).toString(16)+':'+(g>>>0).toString(16);
}
function monthCheckState(s,m,today){const v=s.monthChecks?.[m];return !v?'Nicht geprüft':!v.stale&&v.signature===monthCheckSignature(s,m,today)?'Geprüft':'Erneut prüfen';}
function reviewedChanges(before,after,today){return Object.keys(before.monthChecks||{}).filter(m=>!before.monthChecks[m].stale&&before.monthChecks[m].signature===monthCheckSignature(before,m,today)&&(!after.model||before.monthChecks[m].signature!==monthCheckSignature(after,m,today)));}
function monthComparison(r,official){return [['Abrechnungssoll',r.soll,official.soll],['Ist (abgeschlossen)',r.actual,official.actual],['Mehrarbeit',r.plus,official.plus],['Minusstunden',r.minus,official.minus],['Ü50 (Modell)',r.ot,official.ot],['Monatssaldo vor Auszahlung',r.rawDiff,official.saldo],['ZA-Konto',r.accountBalance,official.za]].map(([label,local,off])=>extraRow(label,local===null?'–':signed(local,false))+(off==null?'':extraRow('Offiziell / Abweichung',signed(off,false)+' / '+(local===null?'–':signed(local-off)),local===null?'':color(local-off)))).join('');}
function openMonthCheck(){if(pending||!db)return;const m=month,today=localDay(Date.now()),r=monthReport(state,m,today),v=state.monthChecks?.[m],o=v?.official||{soll:null,actual:null,saldo:null},val=k=>o[k]==null?'':signed(o[k],false).replace(' h','');openForm('Monatsprüfung · '+m,'<p>'+esc(monthCheckState(state,m,today))+(v?' · '+esc(new Date(v.at).toLocaleString('de-AT')):'')+'</p>'+'<div id="monthComparePreview">'+monthComparison(r,o)+'</div>'+(r.pending.length?'<p class="sub muted">'+r.pending.length+' Abrechnungsabschnitte noch vorläufig. Prüfung erst nach vollständiger Abrechnung empfohlen.</p>':'')+monthlyReferenceCard(state,m)+(monthEnd(m)<today?'<p class="sub muted">Offizielle Vergleichswerte optional, im Format H:MM. Saldo vor Auszahlung. Nur manuelle Prüfung, keine automatische Änderung von Salden.</p>'+field('Offizielles Abrechnungssoll','checkSoll','text',val('soll'),'oninput="previewMonthCheck()"')+field('Offizielles Ist','checkActual','text',val('actual'),'oninput="previewMonthCheck()"')+field('Offizielle Mehrarbeit','checkPlus','text',val('plus'),'oninput="previewMonthCheck()"')+field('Offizielle Minusstunden (mit Minuszeichen)','checkMinus','text',val('minus'),'oninput="previewMonthCheck()"')+field('Offizielle Ü50','checkOt','text',val('ot'),'oninput="previewMonthCheck()"')+field('Offizieller Monatssaldo','checkSaldo','text',val('saldo'),'oninput="previewMonthCheck()"')+field('Offizielles ZA-Konto','checkZa','text',val('za'),'oninput="previewMonthCheck()"')+btn('Als geprüft speichern',"saveMonthCheck('"+m+"')",'full primary')+(v?btn('Prüfstatus entfernen',"request({type:'monthCheck',month:'"+m+"',value:null})",'full'):''):'<p class="sub muted">Prüfstatus erst nach Monatsende möglich.</p>'),null);}
function previewMonthCheck(){try{const read=id=>$(id).value.trim()?parseSigned($(id).value.trim()):null,o={soll:read('checkSoll'),actual:read('checkActual'),saldo:read('checkSaldo'),plus:read('checkPlus'),minus:read('checkMinus'),ot:read('checkOt'),za:read('checkZa')};$('monthComparePreview').innerHTML=monthComparison(monthReport(state,month,localDay(Date.now())),o);}catch{ /* Wait for complete input. */ }}
function saveMonthCheck(m){try{const read=id=>$(id).value.trim()?parseSigned($(id).value.trim()):null,o={soll:read('checkSoll'),actual:read('checkActual'),saldo:read('checkSaldo'),plus:read('checkPlus'),minus:read('checkMinus'),ot:read('checkOt'),za:read('checkZa')},now=Date.now();const r=monthReport(state,m,localDay(now));if(r.pending.length&&!window.confirm('Abrechnung ist noch vorläufig. Trotzdem als geprüft markieren?'))return;request({type:'monthCheck',month:m,value:{at:now,signature:monthCheckSignature(state,m,localDay(now)),official:o}});}catch(e){$('formError').textContent=String(e.message||e);}}
function bookingIssues(s,now){const today=localDay(now),out=[],a=s.active;if(a&&(localDay(a.start)<today||now-a.start>12*60*MIN)&&!(localDay(a.start)<today&&dayTarget(localDay(a.start),s)>0))out.push({day:localDay(a.start),label:'Laufende Buchung prüfen',kind:'active'});const totals=new Map();for(const e of s.entries){const d=localDay(e.start);totals.set(d,(totals.get(d)||0)+e.end-e.start-e.pauseMs);if(e.end-e.start-e.pauseMs===0)out.push({day:d,label:'Arbeitsbuchung ohne Nettozeit',kind:'entry',id:e.id});}for(const [day,ms] of totals)if(ms>12*60*MIN)out.push({day,label:'Über 12 h Netto-Arbeitszeit',kind:'day'});return out.sort((a,b)=>a.day.localeCompare(b.day));}
function openIssue(day,kind,id){if(pending||!db)return;if(kind==='active'){closeForm();openManualEnd();return;}if(kind==='entry'){editEntry(id,day);return;}closeForm();go('calendar');month=day.slice(0,7);selected=day;if(isWeekend(day))showWeekends=true;render();}
function issueMarkup(s,now){return bookingIssues(s,now).map(d=>'<div class="missing-booking-day"><strong>'+esc(longDay(d.day))+'</strong><small class="muted">'+esc(d.label)+'</small>'+btn('Prüfen',"openIssue("+JSON.stringify(d.day)+','+JSON.stringify(d.kind)+','+JSON.stringify(d.id||null)+')','full')+'</div>').join('');}
function openHolidayBatch(){const days=missingBookingDays(state).filter(d=>!d.active&&holidayName(d.day,state));if(!days.length)return;openForm('Feiertage nachtragen',days.map(d=>extraRow(longDay(d.day)+' · '+holidayName(d.day,state),signed(dayTarget(d.day,state),false))).join('')+'<p class="sub muted">Nur bisher offene vergangene Solltage. Keine bestehenden Buchungen ändern.</p>'+btn('Feiertage bestätigen','confirmHolidayBatch()','full primary'),null);form.days=days.map(d=>d.day);}
function confirmHolidayBatch(){if(form?.days)request({type:'holidayBatch',days:form.days,confirmed:true});}
// Minimal offline PDF (ASCII content stream with standard PDF font, paginated).
function monthPdf(s,m,today){const r=monthReport(s,m,today),rows=['TimeLog - Arbeitszeitbericht '+m,'Kalendermonat, Stand '+today,'Soll '+signed(r.calendarTarget,false)+' | Ist '+signed(r.calendarWork+r.calendarCredit,false),'Gebuchte Differenz '+signed(r.recordedDiff)+' | Gutschriften '+signed(r.calendarCredit,false),'Abrechnung (vollstaendige Abschnitte): Soll '+signed(r.closedSoll,false)+' | Ist '+signed(r.actual,false),'Monatssaldo vor Auszahlung '+signed(r.rawDiff)+' | ZA '+(r.accountBalance===null?'nicht hinterlegt':signed(r.accountBalance)),'','Datum       Soll       Arbeit     Gutschrift Ist        Differenz'];for(const d of r.days){rows.push([d.day,signed(d.target,false),signed(d.work,false),signed(d.credit,false),signed(d.actual,false),d.booked&&!d.active?signed(d.diff):d.active?'Laeuft':d.day>today?'Zukunft':d.target?'Offen':'Frei'].map((v,i)=>v.padEnd(i===0?12:11)).join(''));for(const e of d.es)rows.push('  Arbeit '+fmt(e.start)+' - '+fmt(e.end)+(localDay(e.end)!==d.day?' (+Tag)':'')+' | Pause '+signed(Math.floor(e.pauseMs/MIN),false));for(const c of d.cs)rows.push('  '+CREDIT_TYPES[c.type]+' '+signed(c.minutes,false)+(c.vacationRange&&c.day>today?' (geplant)':''));}rows.push('','Persoenliche Auswertung - keine offizielle Lohnabrechnung.');const ascii=v=>String(v).replace(/−/g,'-').replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue').replace(/Ä/g,'Ae').replace(/Ö/g,'Oe').replace(/Ü/g,'Ue').replace(/ß/g,'ss').replace(/[^\x20-\x7e]/g,'?').replace(/[\\()]/g,'\\$&');const pages=[];for(let i=0;i<rows.length;i+=46)pages.push(rows.slice(i,i+46));const objs=['<< /Type /Catalog /Pages 2 0 R >>','', '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>'];for(const [pi,lines] of pages.entries()){const page=objs.length+1,stream='BT /F1 9 Tf 36 800 Td 15 TL '+['TimeLog | '+m+' | Seite '+(pi+1)+' / '+pages.length,...(pi?['Datum       Soll       Arbeit     Gutschrift Ist        Differenz']:[]),...lines].map((v,i)=>(i?'T* ':'')+'('+ascii(v)+') Tj').join('\n')+' ET';objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents '+(page+1)+' 0 R >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream');}objs[1]='<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(4+2*i)+' 0 R').join(' ')+'] >>';let pdf='%PDF-1.4\n',offsets=[0];objs.forEach((o,i)=>{offsets.push(pdf.length);pdf+=(i+1)+' 0 obj\n'+o+'\nendobj\n';});const xref=pdf.length;return pdf+'xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';}
function exportMonthPdf(){if(pending||!db)return;downloadFile(monthPdf(state,month,localDay(Date.now())),'TimeLog-Monatsbericht-'+month+'.pdf','application/pdf');}

// Read-only, cross-month check from the first known booked date; do not infer employment before that.
function missingBookingDays(s,today=localDay(Date.now())){
 const booked=new Set([...s.entries.map(e=>localDay(e.start)),...s.credits.filter(c=>!c.vacationRange||c.day<=today).map(c=>c.day)].filter(day=>day<=today));
 const active=s.active?localDay(s.active.start):null;
 const anchors=[...booked];if(active&&active<=today)anchors.push(active);
 const ref=s.reference?.carry,covered=new Set();
 if(ref&&ref.start<=today&&weekReport(s,ref.start,today).carry){
  anchors.push(ref.start);for(let i=0;i<ref.days;i++)covered.add(addDay(ref.start,i));
 }
 if(!anchors.length)return [];
 const first=anchors.sort()[0],missing=[];
 for(let day=first;day<today;day=addDay(day,1)){
  if(dayTarget(day,s)>0&&!covered.has(day)&&(!booked.has(day)||day===active))missing.push({day,active:day===active});
 }
 return missing;
}
function missingBookingCard(s,today){
 const count=missingBookingDays(s,today).length,issues=bookingIssues(s,Date.now()).length;if(!count&&!issues)return '';
 return '<div class="card missing-booking-card"><button type="button" class="missing-booking-alert" onclick="openMissingBookings()"><span><strong>'+esc(count?(count===1?'1 offene Buchung':count+' offene Buchungen'):'Buchungen prüfen')+'</strong><small>'+esc((count?'Vergangene Solltage · Jetzt nachtragen':'Plausibilitätsprüfung')+(issues?' · '+issues+' Prüfhinweise':''))+'</small></span><span aria-hidden="true" class="missing-booking-arrow">›</span></button></div>';
}
function openMissingBookings(){
 if(pending||!db||page!=='reports'||!state.model)return;
 const days=missingBookingDays(state),issues=issueMarkup(state,Date.now());if(!days.length&&!issues){if(form)closeForm();render();return;}
 openForm('Buchungen prüfen',(days.some(d=>!d.active&&holidayName(d.day,state))?btn('Offene Feiertage gesammelt nachtragen','openHolidayBatch()','full'):'')+days.map(d=>'<div class="missing-booking-day"><strong>'+esc(longDay(d.day))+'</strong><small class="muted">'+esc(d.active?'Buchung läuft noch':holidayName(d.day,state)||'Keine abgeschlossene Buchung')+'</small><div class="missing-booking-actions">'+(d.active?'<button data-write type="button" onclick="openMissingBooking(\''+d.day+'\',\'finish\')">Buchung beenden</button>':'<button data-write type="button" onclick="openMissingBooking(\''+d.day+'\',\'work\')">Arbeitszeit</button><button data-write type="button" onclick="openMissingBooking(\''+d.day+'\',\'credit\')">Abwesenheit</button>')+'</div></div>').join('')+(issues?'<h2>Weitere Prüfhinweise</h2>'+issues:''),null);
}
function openMissingBooking(day,kind){
 if(pending||!db||page!=='reports'||!form)return;
 const d=missingBookingDays(state).find(x=>x.day===day);if(!d)return;
 if(d.active){if(kind==='finish'){closeForm();openManualEnd();}return;}
 if(kind==='work')editEntry(null,day);else if(kind==='credit')editCredit(null,day);
}
function reports(){const today=localDay(Date.now()),r=monthReport(state,month,today),leave=annualLeaveAtMonth(state,month,today),comparison=comparisonDays(r.days);return missingBookingCard(state,today)+'<h2>Kalendermonat</h2><div class="grid">'+metric('Soll',signed(r.calendarTarget,false))+metric('Ist inkl. Pause',signed(comparison.actual,false),'Netto '+signed(r.calendarWork+r.calendarCredit,false)+' · inkl. Gutschriften')+metric('Differenz inkl. Pause',signed(comparison.diff),'Netto '+signed(r.recordedDiff)+' · abgeschlossene Buchungen',color(comparison.diff))+metric('Gutschriften',signed(r.calendarCredit,false))+'</div><div class="grid za-month"><div class="card za-value"><div class="label">'+(r.closing?'ZA-Konto · Abschluss':'ZA-Konto · Modell')+'</div><div class="num '+(r.accountBalance===null?'':color(r.accountBalance))+'">'+(r.accountBalance===null?'Nicht hinterlegt':esc(signed(r.accountBalance)))+'</div><small>Vormonat: '+(r.opening===null?'–':esc(signed(r.opening)))+'</small></div>'+'<div class="card za-value za-leave" title="'+esc(leave.note)+'"><div class="label">Resturlaub</div><div class="num">'+esc(leave.value)+'</div><small>'+esc(leave.value.startsWith('–')?'Kein Beleg':monthEnd(month)>today?'Prognose Monatsende':'Stand Monatsende')+'</small></div></div>'+closingButton(state,month,today)+'<div class="card"><h2>Abrechnung · '+(isFiscalBoundary(state,month)||isFiscalBoundary(state,previousMonth(month))?'Geschäftsjahresgrenze':'volle Wochen')+'</h2><p class="sub muted">'+(isFiscalBoundary(state,month)||isFiscalBoundary(state,previousMonth(month))?'KW am Geschäftsjahreswechsel getrennt; nur vollständige, abgelaufene Abschnitte.':'Nur vollständige, abgelaufene Wochen zählen zum Saldo.')+'</p><div class="report-summary"><p class="sub muted">'+r.closed.length+' / '+r.assigned.length+' Wochen vollständig · Soll gesamt '+esc(signed(r.soll,false))+'</p><div class="row report-row"><span>Soll (abgeschlossen)</span><strong>'+esc(signed(r.closedSoll,false))+'</strong></div><div class="row report-row"><span>Netto-Ist (abgeschlossen)</span><strong>'+esc(signed(r.actual,false))+'</strong></div></div><div class="row report-row"><span>Mehrarbeit</span><strong class="pos">'+esc(signed(r.plus))+'</strong></div><div class="row report-row"><span>Minusstunden</span><strong class="neg">'+esc(signed(r.minus))+'</strong></div><div class="row report-row"><span>Ü50 (Modell)</span><strong>'+esc(signed(r.ot,false))+'</strong></div><div class="row report-row report-total"><span>'+(r.closing?'Monatssaldo vor Auszahlung':'Monatssaldo')+'</span><strong class="'+color(r.rawDiff)+'">'+esc(signed(r.rawDiff))+'</strong></div>'+fiscalReportMarkup(r,month,today)+zaDebitMarkup(r.closed.flatMap(w=>w.days))+monthlyReferenceCard(state,month)+closingArchiveLink(state,month,today)+'</div>'+abMonthCard(today)+dailyTargetChart(r.days,today)+annualCard(state,month.slice(0,4),today)+'<div class="card"><h2>Kalenderwochen</h2>'+r.weeks.map(w=>line('KW '+weekNumber(w.start),w.start.slice(5)+' – '+w.end.slice(5)+' · '+(w.end.slice(0,7)!==month?'Folgemonat':w.complete?'Vollständig':'Vorläufig'),signed(w.actual,false),"showWeek('"+w.start+"','"+w.end+"')")).join('')+'</div>';}
function showWeek(start,end=addDay(start,6)){const w=intervalReport(state,start,end,localDay(Date.now()));openForm('KW '+weekNumber(start),'<p class="muted">'+esc(w.start+' – '+w.end)+'</p>'+(w.carry?'<p class="sub holidaytext">Aggregierter Übertrag: '+esc(signed(w.carryActual,false))+' Ist ('+esc(signed(w.carryPlus))+'); keine Einzelzeiten vorhanden.</p>':'')+w.days.map(d=>'<div class="listrow"><span>'+esc(longDay(d.day))+'<small>'+esc(d.active?'Läuft':d.booked?signed(d.diff):d.target?'Offen':'Frei')+'</small></span><strong>'+esc(signed(d.actual,false))+'</strong></div>').join('')+'<p class="sub muted">'+w.missing.length+' offene Solltage · kein automatischer Minusabzug</p>'+zaDebitMarkup(w.days)+'<p>MA '+esc(signed(w.plus))+' · Minus '+esc(signed(w.minus))+' · Ü50 '+esc(signed(w.ot,false))+'</p>',null);}
const PAUSE_DAY_NAMES=['So','Mo','Di','Mi','Do','Fr','Sa'];
function pauseDayLabel(days){return PAUSE_DAY_NAMES.filter((_,i)=>days[i]).join(', ')||'Keine';}
function pauseRulesLabel(day,s=state){const days=pauseDaysOn(day,s),mins=pauseMinimumsOn(day,s);return [1,2,3,4,5].filter(i=>days[i]).map(i=>PAUSE_DAY_NAMES[i]+' '+mins[i]+' min').join(' · ')||'Keine';}
function openPauseDays(){if(pending||!db)return;const today=localDay(Date.now()),tomorrow=addDay(today,1),blocked=(state.active&&localDay(state.active.start)>=today)||state.entries.some(e=>localDay(e.start)>=today);const from=blocked?tomorrow:today;const days=pauseDaysOn(from,state),mins=pauseMinimumsOn(from,state);openForm('Dauerregel je Wochentag','<label for="fPauseFrom">Gültig ab</label><select id="fPauseFrom" onchange="loadPauseDays()"><option value="'+today+'" '+(blocked?'disabled':'selected')+'>Heute</option><option value="'+tomorrow+'" '+(blocked?'selected':'')+'>Morgen</option></select>'+[1,2,3,4,5].map(i=>'<label class="check"><input type="checkbox" id="fPauseDay'+i+'" '+(days[i]?'checked':'')+'> '+PAUSE_DAY_NAMES[i]+' · Automatik</label>'+field(PAUSE_DAY_NAMES[i]+' – Mindestpause (Minuten)','fPauseMin'+i,'number',mins[i],'required min="0" max="'+modelOf(state).pauseThreshold+'" step="1"')).join('')+'<p class="sub muted">Schwelle: '+esc(signed(modelOf(state).pauseThreshold,false))+' Brutto. Bereits erfasste Pausen werden angerechnet. Diese Dauerregel gilt nur an Tagen ohne festes Pausenfenster. Dort erhalten ausgeschaltete Tage keinen Auto-Abzug. Die Einstellungen gelten ab dem gewählten Datum; bestehende Buchungen werden nicht geändert.</p>','pauseDays');}
function loadPauseDays(){const day=$('fPauseFrom').value,days=pauseDaysOn(day,state),mins=pauseMinimumsOn(day,state);for(const i of [1,2,3,4,5]){$('fPauseDay'+i).checked=days[i];$('fPauseMin'+i).value=mins[i];}}
function modelDetails(s){const m=modelOf(s);return '<p>'+esc(m.label)+' · '+esc(signed(weeklyTarget(s),false))+' / Woche</p><p class="muted">Überstundengrenze: '+esc(signed(m.overtimeLimit,false))+'</p>'+[1,2,3,4,5].map(i=>'<div class="row"><small>'+PAUSE_DAY_NAMES[i]+' · '+esc(m.times[i].join(' – '))+'</small><strong>'+esc(signed(m.targets[i],false))+'</strong></div>').join('')+'<p class="sub muted">Privates Profil bleibt lokal. Profilwechsel nur über bestätigte Wiederherstellung.</p>';}
function effectivePauseSummary(s,day){const groups=new Map(),days=pauseDaysOn(day,s),mins=pauseMinimumsOn(day,s),p=s.fixedPauseConfig;for(const i of [1,2,3,4,5]){const rule=p&&p.days[i]?p.window.join(' – '):days[i]&&mins[i]>0?mins[i]+' min ab '+signed(modelOf(s).pauseThreshold,false)+' Brutto':'Kein Auto-Abzug';if(!groups.has(rule))groups.set(rule,[]);groups.get(rule).push(PAUSE_DAY_NAMES[i]);}return [...groups].map(([rule,names])=>'<div class="row pause-summary"><small>'+esc(names.join(', '))+'</small><strong>'+esc(rule)+'</strong></div>').join('');}
function openModelDetails(){openForm('Arbeitszeitmodell',modelDetails(state),null);}
function openPauseSettings(){if(pending||!db)return;const today=localDay(Date.now());openForm('Pausenregelung',effectivePauseSummary(state,today)+'<p class="sub muted">Pro Tag gilt nur eine Regel. Das feste Fenster hat Vorrang; die Dauerregel gilt an den übrigen Tagen.</p>'+btn('Festes Pausenfenster ändern','openFixedConfig()','full')+btn('Dauerregel ändern','openPauseDays()','full')+((state.pauseDaysHistory||[]).filter(p=>p.from>today).map(p=>'<p class="sub muted">Ab '+esc(p.from)+'</p>'+effectivePauseSummary(state,p.from)).join('')),null);}

function fixedConfigAction(day){
 const a={type:'fixedPauseConfig',window:[$('fFixedStart').value,$('fFixedEnd').value],days:Array.from({length:7},(_,i)=>i===0||i===6?!!(state.fixedPauseConfig&&state.fixedPauseConfig.days[i]):$('fFixedDay'+i).checked)};
 if(day){a.applyDay=day;a.confirmed=true;}return a;
}
function fixedDaySummary(before,after){return 'Arbeit: '+signed(before.work,false)+' → '+signed(after.work,false)+' · Arzt / Behörde: '+signed(dayAB(before),false)+' → '+signed(dayAB(after),false)+' · Ist: '+signed(before.actual,false)+' → '+signed(after.actual,false)+' · Differenz: '+signed(before.diff)+' → '+signed(after.diff);}
function openFixedConfig(day){
 if(pending||!db)return;
 const p=state.fixedPauseConfig||{days:Array(7).fill(false),window:['','']},days=p.days.slice();
 if(day)days[dayDate(day).getDay()]=true;
 const update=day?' oninput="previewFixedConfigDay()" onchange="previewFixedConfigDay()"':'';
 openForm(day?'Pausenfenster einrichten & Tag korrigieren':'Festes Mittagspausenfenster',(day?'<p>'+esc(longDay(day))+'</p>':'')+field('Beginn','fFixedStart','time',p.window[0],'required step="60"'+update)+field('Ende','fFixedEnd','time',p.window[1],'required step="60"'+update)+[1,2,3,4,5].map(i=>'<label class="check"><input type="checkbox" id="fFixedDay'+i+'" '+(days[i]?'checked':'')+update+'> '+PAUSE_DAY_NAMES[i]+'</label>').join('')+'<p class="sub muted">Für ausgewählte Tage ersetzt das Zeitfenster die dauerabhängige Automatik. Nur überlappende Arbeits-/Arztzeit wird abgezogen. Andere Tage behalten ihre bisherige Regel. Neue Tage und laufende Tage ohne gespeicherte Buchungen übernehmen die Einstellung; abgeschlossene Tage bleiben unverändert'+(day?' (außer dem hier bestätigten Tag).':' bis zur ausdrücklichen Umstellung.')+' Erfasste Pausen ohne Zeitlage werden auf den Arbeitsanteil angerechnet.</p>'+(day?'<p id="fFixedPreview" class="sub muted"></p><label class="check"><input type="checkbox" id="fFixedConfirm"> Einstellung speichern und diesen Tag korrigieren</label>':''),'fixedConfig',day);
 if(day)previewFixedConfigDay();
}
function previewFixedConfigDay(){
 $('fFixedConfirm').checked=false;
 try{const day=form.id,next=change(state,fixedConfigAction(day));$('fFixedPreview').textContent=fixedDaySummary(daily(state,day),daily(next,day));}catch(e){$('fFixedPreview').textContent=String(e.message||e);}
}
function openFixedDay(day){
 if(pending||!db)return;const w=configuredWindow(day)||fixedWindow(day),old=fixedWindow(day);
 openForm('Pausenregel für diesen Tag','<p>'+esc(longDay(day))+'</p><p class="sub muted">Aktuell: '+esc(old?old.join(' – '):'Dauerregel')+'</p><label for="fFixedMode">Abrechnungsregel</label><select id="fFixedMode" onchange="previewFixedDay()">'+(w?'<option value="fixed">'+esc(w.join(' – '))+' · fest</option>':'')+'<option value="duration">Bisherige Dauerregel</option></select><p id="fFixedPreview" class="sub muted"></p><label class="check"><input type="checkbox" id="fFixedConfirm"> Neuberechnung dieses Tages bestätigen</label>','fixedDay',day);previewFixedDay();
}
function previewFixedDay(){
 $('fFixedConfirm').checked=false;try{const day=form.id,next=change(state,{type:'fixedPauseApply',day,useFixed:$('fFixedMode').value==='fixed'});$('fFixedPreview').textContent=fixedDaySummary(daily(state,day),daily(next,day));}catch(e){$('fFixedPreview').textContent=String(e.message||e);}
}
function openFixedMonthAB(){
 if(pending||!db)return;
 try{const days=convertibleABDays(state,month,localDay(Date.now())),action={type:'fixedPauseMonthAB',month,days,confirmed:true},next=change(state,action);
 openForm('Arztzeiten des Monats korrigieren','<p>'+esc(monthName())+' · '+days.length+' Tage</p><p>Arzt / Behörde: <strong>'+esc(signed(monthAB(state,month),false))+' → '+esc(signed(monthAB(next,month),false))+'</strong></p>'+days.map(day=>'<p class="sub"><strong>'+esc(longDay(day))+'</strong><br>'+esc(fixedDaySummary(daily(state,day),daily(next,day)))+'</p>').join('')+'<p class="sub muted">Nur die aufgeführten abgeschlossenen Tage mit zeitlich erfasster Arztzeit und konfiguriertem Pausenfenster werden geändert. Manuelle Minutenbuchungen, bewusst auf Dauerregel gestellte Tage und andere Monate bleiben unverändert.</p><label class="check"><input type="checkbox" id="fFixedConfirm"> Aufgeführte Tage neu berechnen</label>','fixedMonthAB');form.action=action;form.revision=state.revision;
 }catch(e){openForm('Arztzeiten prüfen','<p>'+esc(e.message||e)+'</p>',null);}
}
function settings(){
 const today=localDay(Date.now()),back=btn('‹ Settings','openSettingsSection(\'\')','settings-back'),section=(title,body)=>back+'<div class="card"><h2>'+title+'</h2>'+body+'</div>';
 if(settingsSection==='model'||settingsSection==='pause')return section('Arbeitszeitmodell',state.model?modelDetails(state)+'<div class="appearance-divider"></div><h2>Pausenregelung</h2>'+effectivePauseSummary(state,today)+((state.pauseDaysHistory||[]).some(p=>p.from>today)?'<p class="sub muted">Änderung ab künftigem Datum vorgemerkt</p>':'')+btn('Pausenregelung bearbeiten','openPauseSettings()','full')+btn('Arbeitszeitmodell exportieren',"request({type:'profileExport'})",'full')+'<p class="sub muted">Private JSON-Datei mit Modell und Pausenregeln; ohne Buchungen oder CKM-Daten.</p>':profileRequired());
 if(settingsSection==='appearance')return section('Darstellung',themeControl()+'<p class="muted">Farbschema für Kalender und Buttons</p><div class="palette-options">'+[['original','Original'],['pastel','Pastell']].map(([key,label])=>'<button class="palette-choice" aria-pressed="'+(palette===key)+'" onclick="setPalette(\''+key+'\')"><span>'+label+'</span><span class="palette-swatches '+key+'"><i></i><i></i><i></i><i></i></span><span class="palette-mark">'+(palette===key?'✓':'')+'</span></button>').join('')+'</div><p class="sub muted">System folgt automatisch der Darstellung des Geräts. Original und Pastell sind unabhängig davon. Die Auswahl wird nur auf diesem Gerät gespeichert.</p>'+calendarDefaultControl()+swipeControl()+'<div class="appearance-divider"></div><h2>Kartenanordnung</h2><p class="sub muted">Block ca. eine halbe Sekunde gedrückt halten und direkt verschieben. Andere Kacheln weichen währenddessen aus. Erst beim Loslassen wird die Reihenfolge gespeichert. Auf Heute: Karten eines Paares seitlich tauschen, das gesamte Paar nach oben oder unten verschieben. Andere Raster über die Zwischenräume als Gruppe verschieben. Die Reihenfolge wird für jeden Bereich lokal gespeichert.</p>'+btn('Standardanordnung wiederherstellen','resetLayoutOrder()','full')+'<p class="sub muted">Setzt die Kartenanordnung auf Heute, Kalender, Daten und CKM zurück. Die Reihenfolge der Settings-Zeilen in APP und SYSTEM sowie Buchungen, Farben und übrige Einstellungen bleiben erhalten.</p>'+splashControl());
 if(settingsSection==='za')return section('ZA-Konto',state.model?btn('ZA-Planung · Details','openZAPlanning()','full')+zaMonthFields()+'<p class="sub muted">Bearbeitet wird der offizielle ZA-Vormonatssaldo für den gewählten Abrechnungsmonat.</p><p id="zaMonthError" class="error"></p>'+btn('Saldo bearbeiten','editOpening()','full')+'<p class="sub muted">Geschäftsjahresabschluss: Abschlussmonat auswählen; Auszahlung und offizieller Schlussstand separat erfassen.</p>'+btn('Geschäftsjahresabschluss bearbeiten','editFiscalClosing()','full'):profileRequired());
 if(settingsSection==='ckm')return section('CKM',ckmSettings());
 if(settingsSection==='update')return section('App aktualisieren','<div class="report-row"><span>Installierte Version</span><strong>'+VERSION+'</strong></div><p class="sub muted">Nur öffentliche Programmdateien werden geladen. Deine Buchungen und Einstellungen bleiben lokal erhalten. Eine lokale JSON-Sicherung vor Updates wird empfohlen. Nach einem vorbereiteten Update die App im App-Umschalter vollständig schließen und erneut öffnen.</p><button id="updateButton" class="full primary" onclick="checkAppUpdate()"'+(updateBusy?' disabled':'')+'>Nach Updates suchen</button><p id="updateStatus" class="sub muted" role="status" aria-live="polite">'+esc(updateStatus)+'</p>');
 if(settingsSection==='backup')return section('Datensicherung & Import',btn('JSON-Sicherung',"request({type:'json'})",'full')+btn('Monatsimport · Historische Buchungen','openHistory()','full')+btn('JSON importieren / wiederherstellen','openImport()','full')+'<p id="historySync" class="sub" role="status" aria-live="polite" hidden></p><p class="sub muted">JSON-Sicherung enthält auch das Arbeitszeitmodell, Pausenregeln und alle CKM-Einträge samt Stundenlohn. Unter „Auf meinem iPhone“ ablegen; Browserdaten können verloren gehen. Darstellung und CKM-Sichtbarkeit sind separate Gerätepräferenzen.</p><p id="offlineStatus" class="sub muted">'+esc(offlineStatus)+'</p>');

 const entries={model:['Arbeitszeitmodell','Sollzeiten, Modell und Pausen'],za:['ZA-Konto','Monatssaldo bearbeiten'],ckm:['CKM','Stundenlohn und Navigation'],appearance:['Darstellung',({light:'Hell',gray:'Grau',dark:'Dunkel',system:'System'}[theme])+' · '+(palette==='pastel'?'Pastell':'Original')],backup:['Datensicherung & Import','JSON, Wiederherstellung'],update:['App aktualisieren','Installierte Version '+VERSION]};
 const group=(id,title,keys)=>'<section class="settings-group" aria-label="'+title+'"><h2 class="settings-group-title">'+title+'</h2><div class="card settings-menu" data-settings-group="'+id+'">'+keys.map(key=>line(entries[key][0],entries[key][1],'›',"openSettingsSection('"+key+"')")).join('')+'</div></section>';
 return '<div class="settings-groups">'+group('app','APP',LAYOUT_DEFAULTS.settingsApp)+group('system','SYSTEM',LAYOUT_DEFAULTS.settingsSystem)+'</div><div class="footer settings-footer">TimeLog '+VERSION+' · PWA<br><span id="settingsSync" role="status" aria-live="polite"></span></div>';
}
function ckmShiftLabel(k){return k==='early'?'Früh':'Spät';}
function ckmMonthName(){return dayDate(ckmMonth+'-01').toLocaleDateString('de-AT',{month:'long',year:'numeric'});}
function shiftCkmMonth(n){if(pending)return;const [y,m]=ckmMonth.split('-').map(Number);ckmMonth=localDay(new Date(y,m-1+n,1,12).getTime()).slice(0,7);render();scrollPageTo(0);}
function ckmSettings(){const c=ckmData(state);return '<div class="report-row"><span>Stundenlohn</span><strong>'+esc(c.rateCents===null?'Nicht eingestellt':ckmEuro(c.rateCents)+' €/h')+'</strong></div>'+btn('Stundenlohn bearbeiten','openCkmConfig()','full')+'<p class="sub muted">Der Stundenlohn ist die Vorgabe für neue Einträge. Bestehende Schichten können einzeln oder ausdrücklich gemeinsam korrigiert werden.</p>'+ckmVisibilityControl()+ckmSeasonSettings();}
function ckmSeasonSettings(){return '<div class="appearance-divider"></div><h2>Saisonverwaltung</h2>'+ckmSeasons(state).map(x=>'<div class="report-row"><span>'+esc(ckmSeasonLabel(x))+'</span><strong>'+esc(x.from.split('-').reverse().join('.')+' – '+x.to.split('-').reverse().join('.'))+'</strong></div>'+btn('Zeitraum bearbeiten',"openCkmSeasonConfig('"+x.from.slice(0,4)+"')",'full')).join('')+btn('Neue Saison anlegen','openCkmSeasonConfig()','full')+'<p class="sub muted">Von und Bis einschließlich. Buchungen außerhalb definierter Saisonen bleiben unter Nicht zugeordnet sichtbar. Die nächste Saison wird ab ihrem Beginn angezeigt.</p>'; }
function openCkmSeasonConfig(year){if(pending||!db)return;const x=ckmSeasons(state).find(x=>x.from.slice(0,4)===year);openForm(x?'Saison '+year+' bearbeiten':'Neue CKM-Saison',field('Von','ckmSeasonFrom','date',x?.from||'','required')+field('Bis','ckmSeasonTo','date',x?.to||'','required')+'<p class="sub muted">Die Saison wird nach dem Beginnjahr benannt. Änderungen ordnen Buchungen anhand ihres Datums neu zu; keine Buchung wird gelöscht.</p>','ckmSeason',year);}
function openCkmConfig(){if(pending||!db)return;const c=ckmData(state);openForm('CKM-Einstellungen',field('Stundenlohn (€ pro Stunde)','ckmRate','text',c.rateCents===null?'':(c.rateCents/100).toFixed(2).replace('.',','),'inputmode="decimal" placeholder="0,00"')+'<p class="sub muted">Neue Einträge übernehmen diese Vorgabe. Bestehende Schichten behalten ihren eigenen Stundenlohn.</p>'+(c.entries.length?'<label class="check"><input type="checkbox" id="ckmApplyAll"> Auch alle bisherigen CKM-Einträge korrigieren ('+c.entries.length+' Schichten)</label><p class="sub muted">Nur wenn aktiviert: alle individuellen Stundenlöhne werden überschrieben. Gehalt und Trinkgeld werden neu berechnet; Zeiten und Gesamtbeträge bleiben unverändert.</p>':'')+'<p class="sub muted">CKM rechnet weiterhin ohne Pausenabzug.</p>','ckmConfig');}
function ckmConfigAction(){const c=ckmData(state);return {type:'ckmConfig',rateCents:ckmParseMoney($('ckmRate').value,true),applyAll:$('ckmApplyAll')?.checked===true,shifts:JSON.parse(JSON.stringify(c.shifts||{early:null,late:null}))};}
function ckmSeasonCard(label,entries){const money=n=>esc(ckmEuro(n));const value=(n,cls='')=>'<td class="ckm-money '+cls+'">'+money(n)+'</td>';const rows=entries.map(e=>{const a=ckmAmounts(e),act="editCkm('"+e.id+"')";return '<tr tabindex="0" aria-label="'+esc(e.day+' '+ckmShiftLabel(e.shift)+' bearbeiten')+'" onclick="'+esc(act)+'" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();'+esc(act)+';}"><td>'+esc(e.day.slice(8)+'.'+e.day.slice(5,7)+'.')+'</td><td>'+ckmShiftLabel(e.shift)+'</td><td class="ckm-hours">'+esc(signed(a.minutes,false).replace(/ h$/,''))+'</td>'+value(a.total)+value(a.wage)+value(a.tip,color(a.tip))+'</tr>';}).join('');return '<div class="card ckm-card"><div class="ckm-season-caption ckm-caption-text muted">'+esc(label)+'</div><table class="ckm-table"><colgroup><col style="width:16.6666667%"><col style="width:16.6666667%"><col style="width:16.6666667%"><col style="width:16.6666667%"><col style="width:16.6666667%"><col style="width:16.6666667%"></colgroup><thead><tr><th class="ckm-date-heading"><span class="ckm-date-anchor"><span class="ckm-date-probe" aria-hidden="true">'+esc(entries.length?entries[0].day.slice(8)+'.'+entries[0].day.slice(5,7)+'.':'00.00.')+'</span><span class="ckm-date-text">Datum</span></span></th><th>Schicht</th><th>Stunden</th><th>Gesamt</th><th>Lohn</th><th>TG</th></tr></thead><tbody>'+(rows||'<tr><td colspan="6" class="muted ckm-empty">Noch keine Einträge</td></tr>')+'</tbody></table>'+'</div>'; }
function ckm(){ckmRenderedDay=localDay(Date.now());const c=ckmData(state),current=ckmCurrentSeason(state),key=current?current.from.slice(0,4):'unassigned',r=ckmSeasonTotals(state,key),money=n=>esc(ckmEuro(n));const stat=(label,value,cls='')=>'<div class="card ckm-stat"><div class="label">'+label+'</div><div class="num '+cls+'">'+value+'</div></div>';const seasons=ckmSeasons(state).filter(x=>x.from<=localDay(Date.now())),unassigned=ckmSeasonEntries(state,'unassigned');
 return (!c.rateCents?'<div class="card"><p class="sub muted">Bitte zuerst den CKM-Stundenlohn hinterlegen.</p>'+btn('CKM-Einstellungen','openCkmConfig()','full')+'</div>':'')+(!current?'<div class="card ckm-setup"><p class="sub muted">Bitte Saison in den CKM-Einstellungen definieren.</p>'+btn('Saison anlegen','openCkmSeasonConfig()','full')+'</div>':'')+'<div class="grid ckm-stats">'+stat('STUNDEN',esc(signed(r.minutes,false)))+stat('GEHALT',money(r.wage)+' €')+stat('TRINKGELD',money(r.tip)+' €',color(r.tip))+stat('GESAMTVERDIENST',money(r.total)+' €')+'</div><button class="primary ckm-action ckm-add" aria-label="Eintrag hinzufügen" onclick="editCkm()">+</button>'+btn('Saisonstatistik','openCkmSeason()','ckm-action ckm-statistics')+'<div class="ckm-season-list">'+seasons.map(x=>ckmSeasonCard(ckmSeasonLabel(x),ckmSeasonEntries(state,x.from.slice(0,4)))).join('')+((unassigned.length||!seasons.length)?ckmSeasonCard('Nicht zugeordnet',unassigned):'')+'</div>'+(c.entries.some(e=>ckmAmounts(e).tip<0)?'<p class="sub muted">Negative TG-Werte sind Fehlbeträge zum berechneten Lohn.</p>':'');}
function editCkm(id){if(pending||!db||!ckmVisible)return;const c=ckmData(state),e=id?c.entries.find(x=>x.id===id):null;if(id&&!e)return;if(!e&&!c.rateCents){openCkmConfig();return;}const returnSeason=form?.readOnlySeason?$('ckmSeasonSelect').value:null;const returnScroll=returnSeason?$('overlay').scrollTop:0;const day=e?e.day:localDay(Date.now()),shift=e?e.shift:'early',p=e||{start:'',end:''};openForm(e?'CKM-Eintrag bearbeiten':'CKM-Eintrag hinzufügen',field('Datum','ckmDay','date',day,'max="'+localDay(Date.now())+'"')+'<label for="ckmShift">Schicht</label><select id="ckmShift" onchange="previewCkm()"><option value="early"'+(shift==='early'?' selected':'')+'>Früh</option><option value="late"'+(shift==='late'?' selected':'')+'>Spät</option></select>'+field('Gesamtbetrag (€)','ckmTotal','text',e?(e.totalCents/100).toFixed(2).replace('.',','):'','inputmode="decimal" placeholder="0,00" oninput="previewCkm()"')+'<details id="ckmTimes" class="ckm-times" open><summary>Arbeitszeit <span id="ckmTimesSummary"></span></summary><div class="grid"><div>'+field('Beginn','ckmStart','time',p.start,'step="60" oninput="previewCkm()"')+'</div><div>'+field('Ende','ckmEnd','time',p.end,'step="60" oninput="previewCkm()"')+'</div></div>'+'</details>'+field('Stundenlohn (€ pro Stunde)','ckmEntryRate','text',((e?e.rateCents:c.rateCents)/100).toFixed(2).replace('.',','),'inputmode="decimal" placeholder="0,00" oninput="previewCkm()"')+'<p class="sub muted">Gilt nur für diesen Eintrag. Lohn und Trinkgeld werden automatisch berechnet.</p><div id="ckmPreview" aria-live="polite"></div>','ckmEntry',id);if(returnSeason){form.returnSeason=returnSeason;form.returnScroll=returnScroll;}previewCkm();}
function ckmPreset(){if(!form||form.kind!=='ckmEntry')return;previewCkm();}
function ckmFormAction(){const a={type:'ckmSave',id:form.id,day:$('ckmDay').value,shift:$('ckmShift').value,start:$('ckmStart').value,end:$('ckmEnd').value,totalCents:ckmParseMoney($('ckmTotal').value),rateCents:ckmParseMoney($('ckmEntryRate').value,true)};ckmDuration(a.start,a.end);return a;}
function previewCkm(){const el=$('ckmPreview');if(!el||!form)return;const st=$('ckmStart').value,en=$('ckmEnd').value;$('ckmTimesSummary').textContent=st&&en?st+' – '+en+(en<st?' (+1)':''):'Zeit eintragen';try{const a=ckmFormAction(),r=ckmAmounts(a);el.innerHTML='<div class="ckm-preview"><div class="report-row"><span>Arbeitszeit</span><strong>'+esc(signed(r.minutes,false))+'</strong></div><div class="report-row"><span>Lohn</span><strong>'+esc(ckmEuro(r.wage))+' €</strong></div><div class="report-row"><span>'+(r.tip<0?'Fehlbetrag':'Trinkgeld')+'</span><strong class="'+color(r.tip)+'">'+esc(ckmEuro(r.tip))+' €</strong></div><div class="report-row"><span>Effektiv / Stunde</span><strong>'+esc(ckmEuro(Math.round(r.total*60/r.minutes)))+' €</strong></div></div>'+(a.end<a.start?'<p class="sub muted">Ende am Folgetag.</p>':'');}catch(e){el.textContent=String(e.message||e);}}

const NAV_ICONS={"ckm":"<path d=\"M12 3 5.5 10.5H9L3 18h7v3h4v-3h7l-6-7.5h3.5z\"/>","home":"<path d=\"m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z\"/>","calendar":"<rect x=\"3\" y=\"5\" width=\"18\" height=\"16\" rx=\"2\"/><path d=\"M16 3v4M8 3v4M3 10h18M8 14h2m4 0h2m-8 4h2m4 0h2\"/>","reports":"<path d=\"M3 3v18h18M7 16v-5m5 5V7m5 9V4\"/>","settings":"<circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M9.78 4.73L10.33 2.55L13.67 2.55L14.22 4.73L15.57 5.29L17.51 4.14L19.86 6.49L18.71 8.43L19.27 9.78L21.45 10.33L21.45 13.67L19.27 14.22L18.71 15.57L19.86 17.51L17.51 19.86L15.57 18.71L14.22 19.27L13.67 21.45L10.33 21.45L9.78 19.27L8.43 18.71L6.49 19.86L4.14 17.51L5.29 15.57L4.73 14.22L2.55 13.67L2.55 10.33L4.73 9.78L5.29 8.43L4.14 6.49L6.49 4.14L8.43 5.29z\"/>"};
function navIcon(p){return '<svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+NAV_ICONS[p]+'</svg>';}
function profileRequired(){return '<p>Für die reguläre Arbeitszeit ist ein privates Arbeitszeitprofil erforderlich. CKM benötigt kein Profil.</p>'+btn('Privates Profil einrichten','openProfile()','full primary');}
function mainPageMarkup(){return (!state.model&&['home','calendar','reports'].includes(page))?'<div class="card"><h2>Privates Arbeitszeitprofil erforderlich</h2><p>Importiere dein privates Profil, damit Sollzeit, Pausen und Abrechnungen korrekt berechnet werden. Die Datei bleibt auf diesem Gerät. CKM kann unabhängig davon über den eigenen Reiter verwendet werden.</p>'+btn('Privates Profil einrichten','openProfile()','full primary')+btn('Monatsimport · Historische Buchungen','openHistory()','full')+btn('Vorhandene JSON-Sicherung importieren','openImport()','full')+btn('Vorhandene Daten sichern',"request({type:'json'})",'full')+'<p id="offlineStatus" class="sub muted">'+esc(offlineStatus)+'</p></div>':({home,calendar,reports,settings,ckm}[page])();}
// Only adapt the existing Settings subsection title and back action. The content
// generator, data, and navigation action remain unchanged; also used for snapshots.
function prepareLogAppHeader(){
 const header=$('heading').parentElement;
 header.querySelector(':scope > .settings-back')?.remove();
 if(page!=='settings'||!settingsSection)return;
 const main=$('main'),back=main.querySelector(':scope > .settings-back'),title=main.querySelector(':scope > .card > h2');
 if(!back||!title)return;
 $('heading').textContent=title.textContent;title.remove();back.remove();
}
function render(){cancelTabSlide();document.documentElement.classList.remove('home-scroll-locked');cancelLayoutHold(true);if(page==='ckm'&&!ckmVisible){page='home';}applyTheme();document.body.dataset.palette=palette;document.body.classList.toggle('settings-view',page==='settings');$('nav').dataset.ckmVisible=String(ckmVisible);document.body.classList.toggle('calendar-compact',!!state.model&&page==='calendar');document.body.classList.toggle('home-compact',!!state.model&&page==='home');document.body.classList.toggle('reports-compact',!!state.model&&page==='reports');document.body.classList.toggle('ckm-compact',page==='ckm');const today=localDay(Date.now());$('heading').textContent={home:'Heute',calendar:'Kalender',reports:'Daten',settings:'Settings',ckm:'CKM'}[page];$('subtitle').textContent=page==='home'?today.slice(8,10)+'.'+today.slice(5,7)+'.'+today.slice(2,4):page==='ckm'?ckmSeasonSubtitle(state):'';$('reportMonth').hidden=!(state.model&&page==='reports');$('reportMonth').innerHTML=state.model&&page==='reports'?monthBar():'';$('main').classList.toggle('month-swipe',!!state.model&&(page==='calendar'||page==='reports'));$('main').innerHTML=mainPageMarkup();prepareLogAppHeader();prepareLayout();prepareReportFolds();$('nav').innerHTML=navItems().map(([p,t])=>'<button class="'+(page===p?'sel':'')+'" onclick="go(\''+p+'\')">'+navIcon(p)+'<span>'+t+'</span>'+'</button>').join('');document.querySelectorAll('#main button').forEach(b=>{if(/request\(|act\(|discard\(|openManualStart\(|openManualEnd\(|openPauseDays\(/ .test(b.getAttribute('onclick')||''))b.dataset.write='1';});syncUI();live();queueViewportSync();}
function field(label,id,type,value,extra=''){return '<label for="'+id+'">'+esc(label)+'</label><input id="'+id+'" type="'+type+'" value="'+esc(value)+'" '+extra+'>';}
function noteField(note){return '<label for="fNote">Notiz</label><textarea id="fNote" maxlength="1000">'+esc(note)+'</textarea>';}
function openForm(title,body,kind,id){if(pending)return;cancelLayoutHold();ckmSeasonLayout=null;cancelTabSlide();const gestureOnly=page==='settings'||['ckmConfig','ckmSeason'].includes(kind);form={kind,id,gestureOnly};$('overlay').classList.remove('ckm-season-overlay');$('overlay').classList.toggle('settings-gesture-overlay',gestureOnly);$('overlay').innerHTML='<div class="row dialog-header"><h2>'+esc(title)+'</h2><button class="dialog-close" onclick="closeForm()" aria-label="'+(kind==='manualEnd'?'Abbrechen':'Schließen')+'">'+(kind==='manualEnd'?'Abbrechen':'Schließen')+'</button></div><div class="card">'+body+'<p id="formError" class="error"></p>'+(kind?'<button data-write class="full primary" onclick="submitForm()">'+(kind==='manualStart'?'Arbeit starten':kind==='manualEnd'?'Buchung bestätigen':'Speichern')+'</button>':'')+(id&&['entry','credit','ckmEntry'].includes(kind)?'<button id="deleteButton" data-write class="full danger" onclick="deleteForm()">Löschen</button><div id="deleteConfirm" class="confirmbox hidden"><p>Buchung dauerhaft löschen?</p><button data-write class="full danger" onclick="confirmDelete()">Endgültig löschen</button><button class="full" onclick="cancelDelete()">Abbrechen</button></div>':'')+'</div>';if(gestureOnly)$('overlay').querySelector('.dialog-close')?.remove();$('overlay').classList.remove('hidden');$('overlay').scrollTop=0;syncUI();}
function closeForm(){if(pending)return;cancelLayoutHold();ckmSeasonLayout=null;const returnSeason=form?.returnSeason,returnScroll=form?.returnScroll||0;$('overlay').classList.remove('ckm-season-overlay','settings-gesture-overlay');form=null;$('overlay').classList.add('hidden');settleNavViewport();if(returnSeason){openCkmSeason(returnSeason);$('overlay').scrollTop=returnScroll;}}
function gestureBackForm(){if(!form||pending)return;if(form.gestureOnly&&form.edgeDirty&&!window.confirm('Ungespeicherte Änderungen verwerfen?'))return;document.activeElement?.blur();closeForm();}
function editEntry(id,day){if(pending||!db)return;const e=state.entries.find(x=>x.id===id);if(id&&!e){error='Buchung nicht gefunden.';syncUI();return;}const times=defaultTimes(day),automatic=e?e.autoPause===true:effectiveAutoDay(day);openForm(e?'Buchung bearbeiten':'Arbeitszeit hinzufügen',(e?field('Beginn · Datum','fStartDay','date',localDay(e.start),'required')+field('Beginn','fStart','time',localInput(e.start).slice(11),'required step="60"')+field('Ende · Datum','fEndDay','date',localDay(e.end),'required')+field('Ende','fEnd','time',localInput(e.end).slice(11),'required step="60"'):'<p class="muted">'+esc(longDay(day))+'</p>'+field('Beginn','fStart','time',times[0],'required step="60"')+field('Ende','fEnd','time',times[1],'required step="60"')+'<label class="check"><input type="checkbox" id="fNextDay"> Ende am Folgetag</label>')+field('Erfasste Pause (Minuten)','fPause','number',e?Math.round((e.pauseMs-(e.autoPauseMs||0))/MIN*100)/100:0,'min="0" step="0.01"')+'<label class="check"><input type="checkbox" id="fAuto" '+(automatic?'checked':'')+'> Automatische Tagespause</label>'+(prospectiveWindow(e?localDay(e.start):day)?'<p class="sub muted">Festes Pausenfenster '+esc(prospectiveWindow(e?localDay(e.start):day).join(' – '))+'; nur Überschneidung, ohne zusätzlichen Dauerabzug. Ohne Haken gilt die erfasste Pause.</p>':'<p class="sub muted">Ab '+esc(signed(modelOf(state).pauseThreshold,false))+' Brutto insgesamt '+esc(signed(pauseMinimumOn(e?localDay(e.start):day,state),false))+' für den angezeigten Tag'+(e?' (bei geändertem Beginn gilt dessen Wochentagsregel)':'')+', sofern nicht bereits mehr Pause erfasst wurde. Ohne Haken gilt die eingegebene Pause; weitere automatische Buchungen des Tages können die Tagespause ergänzen.</p>')+(e&&e.autoPauseMs?'<p class="sub muted">Aktuell zusätzlich automatisch: '+esc(clock(e.autoPauseMs))+'</p>':'')+noteField(e?e.note:''),'entry',id);if(!e)form.entryDay=day;}
function editCredit(id,day){
 if(pending||!db)return;
 const c=state.credits.find(x=>x.id===id);if(id&&!c){error='Gutschrift nicht gefunden.';syncUI();return;}
 const kind=c?c.type:holidayName(day)?'FT':'KRK',timed=!!c&&hasCreditInterval(c);
 const rangeAllowed=!c||c.vacationRange===true;
 openForm(c?'Gutschrift bearbeiten':'Abwesenheit / Gutschrift',(timed?'<p class="sub muted">Gesamte ursprüngliche Arzt-/Behördenzeit bearbeiten. Mittagspause wird nach der gespeicherten Tagesregel berücksichtigt. Angrenzende Arbeitsbuchungen bei Bedarf separat korrigieren.</p>':'')+field('Datum / Von','fDay','date',c?c.day:day,'onchange="creditDateChanged()"')+'<label for="fKind">Buchungsart</label><select id="fKind" onchange="defaultCredit()" '+(c&&c.vacationRange?'disabled':'')+'>'+Object.entries(CREDIT_TYPES).map(([k,v])=>'<option value="'+k+'" '+(kind===k?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select>'+(rangeAllowed?'<div id="fVacationRange" class="hidden">'+field('Bis (einschließlich)','fVacationTo','date',c?c.day:day,'oninput="previewVacation()" onchange="previewVacation()"')+'<p id="fVacationPreview" class="sub muted" aria-live="polite"></p><p class="sub muted">Nur Soll-Arbeitstage ohne Feiertage; zukünftige Tage werden erst am jeweiligen Tag gutgeschrieben. Einzelne Urlaubstage können im Kalender bearbeitet oder gelöscht werden.</p></div>':'')+'<div id="fABMode" class="hidden"><label class="check"><input type="checkbox" id="fABManual" onchange="updateCreditMode()" '+(c&&c.type==='AB'&&!timed?'checked':'')+'> Minuten manuell eingeben</label></div><div id="fABTimes" class="hidden">'+field('Ausstempeln','fABFrom','time',timed?localInput(c.absenceStart).slice(11):'','step="60" oninput="updateCreditPreview()"')+field('Einstempeln','fABTo','time',timed?localInput(c.absenceEnd).slice(11):'','step="60" oninput="updateCreditPreview()"')+'<p id="fABPreview" class="sub muted" aria-live="polite"></p><div id="fABSplit" class="hidden"><p id="fABSplitInfo" class="sub muted"></p><label class="check"><input type="checkbox" id="fABSplitConfirm"> Arbeitsbuchung entsprechend aufteilen</label></div></div><div id="fMinuteFields">'+field('Anrechenbare Minuten','fMinutes','number',c?c.minutes:dayTarget(day),'min="0" max="1440" step="1"')+'</div>'+noteField(c?c.note:'')+'<p class="sub muted">ZA/Frei: 0 Minuten; die Sollzeit wird als Minus gebucht. Historisch importierte ZA-Gutschriften mit separater Belastung behalten diese beim Bearbeiten. Arzt/Behörde: Zeit zwischen Aus- und Einstempeln oder tatsächliche Minuten.</p>','credit',id);
 if(form&&form.kind==='credit')updateCreditMode();
}
function creditDateChanged(){if($('fVacationTo')&&$('fVacationTo').value<$('fDay').value)$('fVacationTo').value=$('fDay').value;updateCreditPreview();previewVacation();}
function previewVacation(){
 const el=$('fVacationPreview');if(!el||$('fKind').value!=='URL')return;
 try{const p=vacationPlan(state,$('fDay').value,$('fVacationTo').value,Date.now(),form.id);el.textContent=p.days.length+' Urlaubstage · '+signed(p.minutes,false)+' · '+p.skipped.length+' freie/Feiertage übersprungen'+(p.conflicts.length?' · Konflikt: '+p.conflicts.join(', '):'');}catch(e){el.textContent=String(e.message||e);}
}
function updateCreditMode(){const ab=$('fKind').value==='AB',timed=ab&&!$('fABManual').checked;$('fABMode').classList.toggle('hidden',!ab);$('fABTimes').classList.toggle('hidden',!timed);const vacation=!!$('fVacationRange')&&$('fKind').value==='URL';const dayLabel=document.querySelector('label[for="fDay"]');if(dayLabel)dayLabel.textContent=vacation?'Von (einschließlich)':'Datum';if($('fVacationRange'))$('fVacationRange').classList.toggle('hidden',!vacation);$('fMinuteFields').classList.toggle('hidden',timed||vacation);updateCreditPreview();previewVacation();}
function updateCreditPreview(){
 if(!$('fABPreview'))return;
 const box=$('fABSplit'),confirm=$('fABSplitConfirm');box.classList.add('hidden');confirm.checked=false;form.splitEntryId=null;form.splitActiveId=null;
 let text='Aus- und Einstempelzeit am gewählten Datum eingeben.';
 try{
   const i=creditInterval($('fDay').value,$('fABFrom').value,$('fABTo').value);
   const w=(state.active&&localDay(state.active.start)===$('fDay').value?activeFixedWindow(state):prospectiveWindow($('fDay').value)),excluded=w?windowOverlap(i.start,i.end,w,$('fDay').value)/MIN:0,credited=i.minutes-excluded;
   text='Zeitgutschrift: '+signed(credited,false)+' ('+credited+' Minuten)'+(excluded?' · Mittagspause: '+excluded+' Minuten':'')+(!w&&configuredWindow($('fDay').value)?' · Dieser bestehende Tag nutzt die Dauerregel. Pausenfenster bei Bedarf im Kalender anwenden.':'');
   if($('fKind').value==='AB'&&!$('fABManual').checked){
     assert(i.end<=Date.now(),'Die Einstempelzeit darf nicht in der Zukunft liegen.');
     const activeCandidate=activeCreditSplitCandidate(state,i,$('fDay').value);
     assert(!state.credits.some(c=>c.id!==form.id&&hasCreditInterval(c)&&i.start<c.absenceEnd&&c.absenceStart<i.end),'Die Gutschrift überschneidet sich mit einer vorhandenen Arzt-/Behörden-Gutschrift.');
     const e=creditSplitCandidate(state,i,$('fDay').value);
     if(activeCandidate){
       assert(!e&&!form.id,'Bitte die Arbeitsbuchung vor dem Bearbeiten der Gutschrift manuell korrigieren.');
       $('fABSplitInfo').textContent=(activeCandidate.start<i.start?'Arbeitszeit '+fmt(activeCandidate.start)+'–'+fmt(i.start)+' wird gespeichert. ':'')+'Arztzeit '+fmt(i.start)+'–'+fmt(i.end)+' wird nur als Gutschrift gezählt. Die laufende Buchung wird ab '+fmt(i.end)+' automatisch fortgesetzt. Die bestehende Pausenregel gilt weiter. Beim späteren Löschen der Gutschrift bleiben die Arbeitsbuchungen getrennt.';
       form.splitActiveId=activeCandidate.id;box.classList.remove('hidden');
     }else if(e){
       assert(!form.id,'Bitte die Arbeitsbuchung vor dem Bearbeiten der Gutschrift manuell korrigieren.');
       const parts=[];if(e.start<i.start)parts.push(fmt(e.start)+'–'+fmt(i.start));if(i.end<e.end)parts.push(fmt(i.end)+'–'+fmt(e.end));
       $('fABSplitInfo').textContent='Vorhandene Arbeitsbuchung '+fmt(e.start)+'–'+fmt(e.end)+' wird zu '+parts.join(' und ')+'. Arztzeit wird nur als Gutschrift gezählt. Die automatische Tagespause wird nach den bestehenden Regeln neu berechnet. Beim späteren Löschen der Gutschrift bleiben die Arbeitsbuchungen getrennt.';
       form.splitEntryId=e.id;box.classList.remove('hidden');
     }
   }
 }catch(e){if($('fABFrom').value&&$('fABTo').value)text+=' · '+String(e.message||e);}
 $('fABPreview').textContent=text;
}
function defaultCredit(){const k=$('fKind').value,day=$('fDay').value;$('fMinutes').value=['AB','ZA','FREI'].includes(k)?0:validDay(day)?dayTarget(day):0;$('fABManual').checked=false;updateCreditMode();}
function entryFormTimes(day,start,end,nextDay){
 assert(validDay(day)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(start)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(end),'Bitte Beginn und Ende vollständig eingeben.');
 return {start:day+'T'+start,end:(nextDay?addDay(day,1):day)+'T'+end};
}
function validZaMonth(m){return /^\d{4}-(0[1-9]|1[0-2])$/.test(m)&&validDay(m+'-01');}
function zaMonthFields(){
 const m=validZaMonth(zaSettingsMonth)?zaSettingsMonth:month;
 const options=Array.from({length:12},(_,i)=>{const n=String(i+1).padStart(2,'0');return '<option value="'+n+'"'+(m.slice(5)===n?' selected':'')+'>'+esc(dayDate('2000-'+n+'-01').toLocaleDateString('de-AT',{month:'long'}))+'</option>';}).join('');
 return '<div class="za-month-fields"><div><label for="zaSettingsMonth">Abrechnungsmonat</label><select id="zaSettingsMonth" onchange="rememberZaMonth()">'+options+'</select></div><div>'+field('Jahr','zaSettingsYear','number',m.slice(0,4),'min="1000" max="9999" step="1" inputmode="numeric" onchange="rememberZaMonth()"')+'</div></div>';
}
function selectedZaMonth(){return ($('zaSettingsYear')?.value||'')+'-'+($('zaSettingsMonth')?.value||'');}
function rememberZaMonth(){const m=selectedZaMonth();if(validZaMonth(m)){zaSettingsMonth=m;$('zaMonthError').textContent='';}else $('zaMonthError').textContent='Bitte ein gültiges Jahr und einen Monat wählen.';}
function editFiscalClosing(){if(page!=='settings'||settingsSection!=='za'||pending||form||!state.model)return;const selected=selectedZaMonth();if(!validZaMonth(selected)){$('zaMonthError').textContent='Bitte einen gültigen Monat wählen.';return;}const m=state.fiscalEndMonth===undefined?selected:selected.slice(0,4)+'-'+String(state.fiscalEndMonth).padStart(2,'0'),c=fiscalClosing(state,m);openForm('Geschäftsjahresabschluss', '<p>Stichtag: '+esc(monthEnd(m).split('-').reverse().join('.'))+'</p>'+field('Ausgezahlte Grundstunden (H:MM)','fFiscalPaid','text',c?signed(c.paidMinutes,false).replace(' h',''):'')+field('Offizieller ZA-Schlussstand (+H:MM / -H:MM)','fFiscalBalance','text',c?signed(c.closingMinutes).replace(' h',''):'')+'<p class="sub muted">Beide Werte leer: Abschlusswerte entfernen. Der lokale Geschäftsjahresmonat bleibt eingestellt. Keine Änderung von Arbeitsbuchungen oder vorhandenen Anfangssalden. Zuschläge werden nicht als Grundstunden abgezogen.</p>','fiscalClosing',m);}
function editOpening(){if(page!=='settings'||settingsSection!=='za'||pending||form||!state.model)return;const m=selectedZaMonth();if(!validZaMonth(m)){$('zaMonthError').textContent='Bitte einen gültigen Monat (JJJJ-MM) eingeben.';return;}zaSettingsMonth=m;openForm('Saldo ZA Vormonat','<p>Abrechnungsmonat: <strong>'+esc(dayDate(m+'-01').toLocaleDateString('de-AT',{month:'long',year:'numeric'}))+'</strong></p>'+field('Saldo (+H:MM / -H:MM)','fOpening','text',Object.prototype.hasOwnProperty.call(state.openings,m)?signed(state.openings[m]).replace(' h','').replace('−','-'):'')+'<p class="sub muted">Offizieller Vormonatssaldo ohne gesonderte Wochenmitnahme. Leeres Feld entfernt den Saldo.</p>','opening',m);}
function editNote(){openForm('Tagesnotiz',noteField(state.active.note),'note');}
function submitForm(){if(!form||pending)return;try{let a;if(form.kind==='ckmConfig')a=ckmConfigAction();else if(form.kind==='ckmEntry')a=ckmFormAction();else if(form.kind==='ckmSeason')a={type:'ckmSeasonSave',year:form.id,from:$('ckmSeasonFrom').value,to:$('ckmSeasonTo').value};else if(form.kind==='manualStart'){assert(/^([01]\d|2[0-3]):[0-5]\d$/.test($('fManualStart').value),'Bitte eine gültige Beginnzeit eingeben.');a={type:'start',start:form.id+'T'+$('fManualStart').value};}else if(form.kind==='manualEnd')a=stopReviewAction();else if(form.kind==='activeFixed'){assert($('fActiveFixedConfirm').checked,'Bitte Tageskorrektur bestätigen.');a={type:'activeFixedApply',id:form.id,confirmed:true};}else if(form.kind==='fixedConfig'){if(form.id)assert($('fFixedConfirm').checked,'Bitte Tageskorrektur bestätigen.');a=fixedConfigAction(form.id);}else if(form.kind==='fixedMonthAB'){assert($('fFixedConfirm').checked&&form.revision===state.revision,'Bitte aktuelle Monatskorrektur bestätigen.');a=form.action;}else if(form.kind==='fixedDay'){assert($('fFixedConfirm').checked,'Bitte Neuberechnung bestätigen.');a={type:'fixedPauseApply',day:form.id,useFixed:$('fFixedMode').value==='fixed'};}else if(form.kind==='pauseDays'){a={type:'pauseDays',from:$('fPauseFrom').value,days:Array.from({length:7},(_,i)=>i===0||i===6?pauseDaysOn($('fPauseFrom').value,state)[i]:$('fPauseDay'+i).checked),minimums:Array.from({length:7},(_,i)=>{if(i===0||i===6)return pauseMinimumsOn($('fPauseFrom').value,state)[i];const v=$('fPauseMin'+i).value.trim();assert(/^\d+$/.test(v),'Bitte ganze Pausenminuten eingeben.');return Number(v);})};}else if(form.kind==='entry'){const times=form.entryDay?entryFormTimes(form.entryDay,$('fStart').value,$('fEnd').value,$('fNextDay').checked):{start:$('fStartDay').value+'T'+$('fStart').value,end:$('fEndDay').value+'T'+$('fEnd').value};a={type:'save',id:form.id,...times,pause:$('fPause').value,autoPause:$('fAuto').checked,note:$('fNote').value};}else if(form.kind==='credit'&&$('fKind').value==='URL'&&$('fVacationTo')){a={type:'vacationRange',id:form.id,from:$('fDay').value,to:$('fVacationTo').value,note:$('fNote').value};}else if(form.kind==='credit'){a={type:'credit',id:form.id,day:$('fDay').value,kind:$('fKind').value,note:$('fNote').value};if(a.kind==='AB'&&!$('fABManual').checked){a.fromTime=$('fABFrom').value;a.toTime=$('fABTo').value;if($('fABSplitConfirm').checked){if(form.splitEntryId)a.splitEntryId=form.splitEntryId;if(form.splitActiveId)a.splitActiveId=form.splitActiveId;}}else{assert(/^\d+$/.test($('fMinutes').value),'Bitte ganze Minuten eingeben.');a.minutes=Number($('fMinutes').value);}}else if(form.kind==='fiscalClosing'){const p=$('fFiscalPaid').value.trim(),b=$('fFiscalBalance').value.trim();assert((p&&b)||(!p&&!b),'Bitte beide Abschlusswerte eingeben oder beide leeren.');a={type:'fiscalClosing',month:form.id,value:p?{paidMinutes:parseSigned(p),closingMinutes:parseSigned(b)}:null};}else if(form.kind==='opening')a={type:'opening',month:form.id,value:$('fOpening').value.trim()?parseSigned($('fOpening').value):null};else if(form.kind==='note')a={type:'saveNote',note:$('fNote').value};else return;change(state,a);request(a);}catch(e){$('formError').textContent=String(e.message||e);}}
function deleteForm(){if(!form||!form.id||pending)return;const box=$('deleteConfirm');box.classList.remove('hidden');$('deleteButton').classList.add('hidden');box.scrollIntoView({block:'nearest'});}
function cancelDelete(){$('deleteConfirm').classList.add('hidden');$('deleteButton').classList.remove('hidden');}
function confirmDelete(){if(form&&form.id&&!pending)request({type:form.kind==='ckmEntry'?'ckmDelete':form.kind==='credit'?'deleteCredit':'delete',id:form.id});}
// In-app back gesture; never navigate the browser history or modify stored data.
const BACK_EDGE_WIDTH=24;
function isBackEdge(x){return x>=0&&x<=BACK_EDGE_WIDTH;}
function backSwipeTarget(){
 if(pending||updateBusy||!db)return null;
 if(form){
  const overlay=$('overlay'),confirm=$('deleteConfirm');
  if(overlay.classList.contains('hidden')||(confirm&&!confirm.classList.contains('hidden')))return null;
  if(!form.gestureOnly&&(form.edgeDirty||overlay.querySelector('input[type="file"]')||(!form.readOnlySeason&&document.activeElement?.matches('input,textarea,select,[contenteditable]'))))return null;
  return 'dialog';
 }
 return page==='settings'&&settingsSection?'settings':null;
}
// Local presentation preferences only. Canonical order is frozen at 3.0.61.
const LAYOUT_KEY='timelog.layout.v1';
const LAYOUT_DEFAULTS=Object.freeze({home:['timer','startpause','weekza','absence','actions'],homeStart:['start','pause'],homeSummary:['week','za'],calendar:['month','day','ckmDay'],reports:['overview','za','billing','absence','chart','annual','weeks'],reportMetrics:['target','actual','diff','credits'],reportBalance:['za','leave'],ckm:['summary','add','statistics','table'],ckmMetrics:['hours','wage','tip','total'],ckmSeasonStats:['summary','composition','averages','shifts','evolution','records'],settingsApp:['model','za','ckm'],settingsSystem:['appearance','backup','update']});
const layoutAnimations=new WeakMap();
let layoutRegions=[],ckmSeasonLayout=null,layoutHold=null,layoutBlockTouch=false,layoutClickUntil=0;
function prepareCkmSeasonLayout(){
 const parent=$('ckmSeasonValues')?.querySelector('.ckm-analytics');ckmSeasonLayout=null;if(!parent)return;
 const id='ckmSeasonStats',groups=Array.from(parent.children).filter(n=>LAYOUT_DEFAULTS[id].includes(n.dataset.ckmStatCard)).map(n=>({id:n.dataset.ckmStatCard,label:n.querySelector('h2').textContent,nodes:[n]}));
 const r={id,parent,grid:false,groups,scroller:$('overlay')};ckmSeasonLayout=r;
 for(const g of groups){const n=g.nodes[0];n.dataset.layoutRegion=id;n.dataset.layoutId=g.id;const heading=n.querySelector('h2');heading.tabIndex=0;heading.setAttribute('aria-label',g.label+' – lange drücken zum Verschieben, Alt und Pfeiltaste zum Verschieben per Tastatur');heading.addEventListener('keydown',e=>{if(!e.altKey||!['ArrowUp','ArrowDown'].includes(e.key)||!layoutAllowed()||ckmSeasonLayout!==r)return;e.preventDefault();const current=layoutCurrent(r),from=current.indexOf(g),to=from+(e.key==='ArrowUp'?-1:1);if(to<0||to>=current.length)return;commitLayoutDrag({r,group:g,index:to});heading.focus({preventScroll:true});heading.scrollIntoView({block:'nearest'});});}
 applyLayoutOrder(r,layoutOrder(id),false);
}
function readLayoutOrder(){
 try{const raw=JSON.parse(localStorage.getItem(LAYOUT_KEY)||'{}');return raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};}catch{return {};}
}
function layoutOrder(region,raw=readLayoutOrder()){
 const defaults=LAYOUT_DEFAULTS[region]||[],saved=Array.isArray(raw[region])?raw[region]:((region==='settingsApp'||region==='settingsSystem')&&Array.isArray(raw.settings)?raw.settings:[]);
 if(region==='ckm'&&saved.includes('add')&&!saved.includes('statistics')){const migrated=saved.slice();migrated.splice(migrated.indexOf('add')+1,0,'statistics');return [...new Set(migrated.filter(x=>defaults.includes(x))),...defaults.filter(x=>!migrated.includes(x))];}
 // The old single Settings list is projected into the two new groups, retaining relative order.
 // Add the new annual card before weeks without changing existing relative order.
 if(region==='reports'&&!saved.includes('annual')){
  const order=[...new Set(saved.filter(x=>defaults.includes(x))),...defaults.filter(x=>x!=='annual'&&!saved.includes(x))];
  order.splice(order.indexOf('weeks'),0,'annual');return order;
 }
 return [...new Set(saved.filter(x=>defaults.includes(x))),...defaults.filter(x=>!saved.includes(x))];
}
function saveLayoutOrder(region,order){
 try{const raw=readLayoutOrder();raw[region]=order;localStorage.setItem(LAYOUT_KEY,JSON.stringify(raw));return true;}
 catch{error='Anordnung konnte nicht lokal gespeichert werden.';syncUI();return false;}
}
function resetLayoutOrder(){
 if(pending||form||updateBusy)return;
 try{
  // Preserve both grouped Settings orders and the legacy single-list fallback.
  const stored=localStorage.getItem(LAYOUT_KEY);let raw;
  try{raw=JSON.parse(stored||'{}');}catch{raw={};}
  const kept={};
  for(const key of ['settingsApp','settingsSystem','settings'])if(Array.isArray(raw?.[key]))kept[key]=raw[key];
  if(Object.keys(kept).length)localStorage.setItem(LAYOUT_KEY,JSON.stringify(kept));else localStorage.removeItem(LAYOUT_KEY);
 }catch{error='Standardanordnung konnte nicht wiederhergestellt werden.';syncUI();return;}
 error='';render();
}
function prepareLayout(){
 layoutRegions=[];const main=$('main'),children=Array.from(main.children),q=sel=>main.querySelector(sel),region=(id,parent,defs,grid=false)=>{
  if(!parent)return;const groups=defs.map(([id,label,...nodes])=>({id,label,nodes:nodes.filter(Boolean)})).filter(g=>g.nodes.length&&g.nodes.every(n=>n.parentElement===parent));
  if(!groups.length)return;
  const r={id,parent,grid,groups};layoutRegions.push(r);
  groups.forEach(g=>g.nodes.forEach(n=>{n.dataset.layoutRegion=id;n.dataset.layoutId=g.id;}));
  const order=layoutOrder(id);if(groups.map(g=>g.id).join('|')!==order.filter(id=>groups.some(g=>g.id===id)).join('|'))applyLayoutOrder(r,order,false);
 };
 const grid=(id,parent,defs)=>region(id,parent,defs.map(([key,label],i)=>[key,label,parent?.children[i]]),true);
 if(page==='home'&&state.model){
  const timer=q('#timer')?.closest('.card'),start=q('#pauseTime')?.closest('.grid'),summary=q('.home-summary'),absence=q('.home-absence');
  region('home',main,[['timer','Arbeitszeit',timer],['startpause','Beginn & Pause',start],['weekza','Kalenderwoche & ZA',summary],['absence','Abwesenheit',absence],['actions','Arbeitszeit-Aktionen',...children.filter(n=>n.matches('button.full'))]]);
  grid('homeStart',start,[['start','Beginn'],['pause','Pause']]);grid('homeSummary',summary,[['week','Kalenderwoche'],['za','ZA-Konto']]);
 }else if(page==='calendar'&&state.model){
  region('calendar',main,[['month','Kalender',q('.month'),q('.swipe-hint'),q('.calendar-month')],['day','Tagesdetails',q('.calendar-day')],['ckmDay','CKM-Tagesdetails',q('.calendar-ckm-day')]]);
 }else if(page==='reports'&&state.model){
  const overview=q('#main > .grid')||q('.grid'),heading=children.find(n=>n.matches('h2')),cards=children.filter(n=>n.matches('.card')),billing=cards.find(n=>n.querySelector('.report-summary')),weeks=cards.find(n=>n.querySelector('h2')?.textContent==='Kalenderwochen');
  region('reports',main,[['overview','Kalendermonat',heading,overview],['za','ZA-Konto & Resturlaub',q('.za-month')],['billing','Abrechnung',q('.closing-check-button'),billing],['absence','Abwesenheiten',q('.absence-month')],['chart','Tagessoll im Monatsverlauf',q('.daily-target-card')],['annual','Jahresübersicht',q('.annual-report')],['weeks','Kalenderwochen',weeks]]);
  grid('reportMetrics',overview,[['target','Soll'],['actual','Ist inkl. Pause'],['diff','Differenz inkl. Pause'],['credits','Gutschriften']]);grid('reportBalance',q('.za-month'),[['za','ZA-Konto'],['leave','Resturlaub']]);
 }else if(page==='ckm'){
  const summary=q('.ckm-stats');region('ckm',main,[['summary','Zusammenfassung',summary],['add','Eintrag hinzufügen',q('.ckm-add')],['statistics','Saisonstatistik',q('.ckm-statistics')],['table','CKM-Tabelle',q('.ckm-season-list')]],true);
  grid('ckmMetrics',summary,[['hours','Stunden'],['wage','Gehalt'],['tip','Trinkgeld'],['total','Gesamtverdienst']]);
 }else if(page==='settings'&&!settingsSection){
  const labels={model:'Arbeitszeitmodell',za:'ZA-Konto',ckm:'CKM',appearance:'Darstellung',backup:'Datensicherung & Import',update:'App aktualisieren'};
  for(const [id,key] of [['settingsApp','app'],['settingsSystem','system']]){
   const menu=q('.settings-menu[data-settings-group="'+key+'"]');region(id,menu,LAYOUT_DEFAULTS[id].map(k=>[k,labels[k],menu?.querySelector('button[onclick="openSettingsSection(\''+k+'\')"]')]));
  }
 }
}
// Independent local display preference; never changes the time ledger or card order.
const REPORT_FOLD_KEY='timelog.reportFolds.v1';
const REPORT_FOLD_IDS=['billing','absence','chart','annual','weeks'];
let reportFolds=null;
function readReportFolds(){
 if(reportFolds===null){
  let raw;try{raw=JSON.parse(localStorage.getItem(REPORT_FOLD_KEY)||'[]');}catch{raw=[];}
  reportFolds=new Set(Array.isArray(raw)?raw.filter(id=>REPORT_FOLD_IDS.includes(id)):[]);
 }
 return reportFolds;
}
// Only lock a fully collapsed report when every visible element fits above the nav.
// Use the measured visual viewport, not screen.height; keep scrolling as a safe fallback.
function updateHomeScroll(navTop){
 const root=document.documentElement,main=$('main'),home=page==='home'&&!!state.model;
 if(!home){root.classList.remove('home-scroll-locked');root.classList.remove('home-forecast-inline');return;}
 const visible=Math.max(root.clientHeight,parseFloat(root.style.getPropertyValue('--visible-height'))||0)+1;
 const fitsNow=()=>{const bottom=main.getBoundingClientRect().bottom+window.scrollY+8;return Number.isFinite(navTop)&&bottom<=navTop+.5&&(root.classList.contains('nav-stable-scroll')||root.scrollHeight<=visible);};
 // The forecast stays visible; genuine overflow is scrollable on smaller viewports.
 root.classList.remove('home-forecast-inline');
 const fits=fitsNow();
 const lock=fits&&!root.classList.contains('nav-stable-scroll');
 root.classList.toggle('home-scroll-locked',lock);
 if(lock&&window.scrollY!==0)window.scrollTo(0,0);
}
function updateReportScroll(navTop){
 const root=document.documentElement,main=$('main');
 const compact=page==='reports'&&!!state.model&&main.querySelectorAll('.report-fold-card.report-fold-closed').length===REPORT_FOLD_IDS.length;
 document.body.classList.toggle('reports-all-folded',compact);
 const bottom=main.getBoundingClientRect().bottom+window.scrollY+10;
 const fits=compact&&Number.isFinite(navTop)&&bottom<=navTop+.5;
 const lock=fits&&!root.classList.contains('nav-stable-scroll');
 root.classList.toggle('report-scroll-locked',lock);
 if(lock&&window.scrollY!==0)window.scrollTo(0,0);
}
function prepareReportFolds(preview=false){
 if(!preview){document.documentElement.classList.remove('report-scroll-locked');document.body.classList.remove('reports-all-folded');}
 if(page!=='reports'||!state.model)return;
 const region=layoutRegions.find(r=>r.id==='reports'),closed=readReportFolds();
 for(const group of region?.groups||[]){
  if(!REPORT_FOLD_IDS.includes(group.id))continue;
  const card=group.nodes[0],heading=card.querySelector(':scope > h2');if(!heading)continue;
  const panel=document.createElement('div');panel.className='report-fold-content';panel.id='report-fold-'+group.id;
  while(heading.nextSibling)panel.appendChild(heading.nextSibling);
  card.appendChild(panel);card.classList.add('report-fold-card');
  const toggle=document.createElement('button');toggle.type='button';toggle.className='report-fold-toggle';toggle.setAttribute('aria-controls',panel.id);
  while(heading.firstChild)toggle.appendChild(heading.firstChild);
  const arrow=document.createElement('span');arrow.className='report-fold-chevron';arrow.setAttribute('aria-hidden','true');toggle.appendChild(arrow);heading.appendChild(toggle);
  const display=()=>{const folded=closed.has(group.id);panel.hidden=folded;toggle.setAttribute('aria-expanded',String(!folded));card.classList.toggle('report-fold-closed',folded);};
  display();if(!preview)toggle.addEventListener('click',()=>{
   if(page!=='reports'||layoutHold?.active||layoutBlockTouch)return;
   if(closed.has(group.id))closed.delete(group.id);else closed.add(group.id);
   display();try{localStorage.setItem(REPORT_FOLD_KEY,JSON.stringify([...closed]));}catch{error='Klappzustand konnte nicht dauerhaft gespeichert werden.';syncUI();}
   updateReportScroll($('nav').getBoundingClientRect().top);queueViewportSync();
  });
 }
 if(!preview)updateReportScroll($('nav').getBoundingClientRect().top);
}

function layoutRect(group){const rects=group.nodes.map(n=>n.getBoundingClientRect()),visible=rects.filter(r=>r.width>0&&r.height>0),rs=visible.length?visible:rects;return {left:Math.min(...rs.map(r=>r.left)),right:Math.max(...rs.map(r=>r.right)),top:Math.min(...rs.map(r=>r.top)),bottom:Math.max(...rs.map(r=>r.bottom))};}
function layoutCurrent(r){return r.groups.slice().sort((a,b)=>Array.from(r.parent.children).indexOf(a.nodes[0])-Array.from(r.parent.children).indexOf(b.nodes[0]));}
function applyLayoutOrder(r,order,animate){
 const current=layoutCurrent(r),next=order.map(id=>r.groups.find(g=>g.id===id)).filter(Boolean);
 if(next.length!==current.length||current.every((g,i)=>g===next[i]))return;
 const nodes=current.flatMap(g=>g.nodes),rects=animate?new Map(nodes.map(n=>[n,n.getBoundingClientRect()])):null;
 for(const n of nodes){layoutAnimations.get(n)?.cancel();layoutAnimations.delete(n);}
 // Keep non-sortable elements outside the groups; calendar month bar and grid move together.
 const marker=document.createComment('layout-slot');r.parent.insertBefore(marker,nodes[0]);for(const g of next)for(const n of g.nodes)r.parent.insertBefore(n,marker);marker.remove();
 if(rects&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches)for(const n of nodes){const a=rects.get(n),b=n.getBoundingClientRect();if(n.animate&&(a.left!==b.left||a.top!==b.top))layoutAnimations.set(n,n.animate([{transform:'translate('+(a.left-b.left)+'px,'+(a.top-b.top)+'px)'},{transform:'none'}],{duration:160,easing:'ease-out'}));}
}
function layoutAllowed(){return !!db&&!pending&&(!form||form.readOnlySeason)&&!updateBusy&&!document.hidden;}
function layoutClearGhost(g){
 g.group.nodes.forEach(n=>n.classList.remove('layout-picked'));g.ghost?.remove();g.ghost=null;
 for(const item of g.r.groups)for(const n of item.nodes){layoutAnimations.get(n)?.cancel();layoutAnimations.delete(n);}
}
function cancelLayoutHold(block=false,commit=false){
 const g=layoutHold;layoutHold=null;if(!g)return;clearTimeout(g.timer);if(g.raf)cancelAnimationFrame(g.raf);
 if(g.active){
  const connected=g.r.parent.isConnected&&g.r.groups.every(item=>item.nodes.every(n=>n.parentElement===g.r.parent));
  let ok=commit&&connected;
  if(ok){const next=layoutCurrent(g.r).map(x=>x.id),full=layoutOrder(g.r.id);let i=0;const merged=full.map(id=>next.includes(id)?next[i++]:id);if(next.join('|')!==g.original.join('|'))ok=saveLayoutOrder(g.r.id,merged);}
  layoutClearGhost(g);if(!ok&&connected){if(g.originalNodes?.every(n=>n.parentNode===g.r.parent)&&g.originalNodes.length===g.r.parent.childNodes.length){for(const n of g.originalNodes)g.r.parent.append(n);}else applyLayoutOrder(g.r,g.original,false);}
  document.body.classList.remove('layout-dragging');layoutClickUntil=performance.now()+700;if(block)layoutBlockTouch=true;
 }
}
function layoutCandidate(target,x,y){
 const el=target.closest('[data-layout-id]');if(!el)return null;
 const r=form?.readOnlySeason?(ckmSeasonLayout?.id===el.dataset.layoutRegion?ckmSeasonLayout:null):layoutRegions.find(r=>r.id===el.dataset.layoutRegion),group=r?.groups.find(g=>g.id===el.dataset.layoutId);if(!group||r.groups.length<2)return null;
 return {r,group,x,y,fx:x,fy:y,active:false,index:layoutCurrent(r).indexOf(group)};
}
// Freeze destination centres in parent-relative coordinates; FLIP animations must never become targets.
function layoutStartVisual(g){
 const all=layoutCurrent(g.r);g.original=all.map(x=>x.id);g.originalNodes=Array.from(g.r.parent.childNodes);
 for(const item of all)for(const n of item.nodes){layoutAnimations.get(n)?.cancel();layoutAnimations.delete(n);}
 const p=g.r.parent.getBoundingClientRect(),r=layoutRect(g.group);
 g.slots=all.map(item=>{const b=layoutRect(item);return {x:(b.left+b.right)/2-p.left,y:(b.top+b.bottom)/2-p.top,top:b.top-p.top,item};});
 g.wide=!g.r.grid||r.right-r.left>=p.width*.8;g.rows=[];for(const slot of g.slots.filter(b=>b.item!==g.group)){const row=g.rows.at(-1);if(g.r.grid&&row&&Math.abs(row.top-slot.top)<3){row.count++;row.y=Math.max(row.y,slot.y);}else g.rows.push({top:slot.top,y:slot.y,count:1});}
 g.offsetX=(r.left+r.right)/2-g.x;g.offsetY=(r.top+r.bottom)/2-g.y;
 const ghost=document.createElement('div');ghost.className='layout-ghost';ghost.inert=true;ghost.setAttribute('aria-hidden','true');
 Object.assign(ghost.style,{left:r.left+'px',top:r.top+'px',width:(r.right-r.left)+'px',height:(r.bottom-r.top)+'px'});
 for(const n of g.group.nodes){
  const box=n.getBoundingClientRect();if(!box.width||!box.height)continue;
  const clone=n.cloneNode(true),src=[n,...n.querySelectorAll('*')],dst=[clone,...clone.querySelectorAll('*')];
  for(let i=0;i<dst.length;i++){const c=dst[i],cs=getComputedStyle(src[i]);for(const prop of cs)c.style.setProperty(prop,cs.getPropertyValue(prop));for(const attr of [...c.attributes])if(attr.name==='id'||attr.name==='for'||attr.name==='name'||attr.name==='autofocus'||attr.name.startsWith('on')||attr.name.startsWith('data-'))c.removeAttribute(attr.name);if(c.matches('input,textarea,select')){c.value=src[i].value;if('checked' in c)c.checked=src[i].checked;}}
  Object.assign(clone.style,{position:'absolute',inset:'auto',left:(box.left-r.left)+'px',top:(box.top-r.top)+'px',width:box.width+'px',height:box.height+'px',minWidth:'0',maxWidth:'none',minHeight:'0',maxHeight:'none',margin:'0',transform:'none',transition:'none',animation:'none',pointerEvents:'none'});
  ghost.append(clone);
 }
 document.body.append(ghost);g.ghost=ghost;g.group.nodes.forEach(n=>n.classList.add('layout-picked'));
}
function layoutPreview(g){
 if(!g.active)return;
 const dx=g.fx-g.x,dy=g.fy-g.y;
 // Decide once which hierarchy is intended before moving any node.
 if(!g.axis&&Math.hypot(dx,dy)>=12){g.axis=true;
  if(['homeStart','homeSummary','reportBalance'].includes(g.r.id)&&Math.abs(dy)>=Math.abs(dx)*1.4){const outer=layoutCandidate(g.r.parent,g.x,g.y);if(outer){layoutClearGhost(g);g.r=outer.r;g.group=outer.group;layoutStartVisual(g);}}
 }
 g.ghost.style.transform=`translate3d(${dx}px,${dy}px,0)`;
 if(!g.axis&&!g.scrolled)return;
 const p=g.r.parent.getBoundingClientRect(),cx=g.fx+g.offsetX-p.left,cy=g.fy+g.offsetY-p.top,all=layoutCurrent(g.r),from=all.indexOf(g.group);let to=from;
 if(g.wide){let count=0;for(const row of g.rows){const end=count+row.count;if(cy>row.y+(from>=end?-7:7))count=end;else break;}to=count;}
 else {const distance=b=>Math.hypot(cx-b.x,cy-b.y);let best=g.slots[from];for(const b of g.slots)if(distance(b)<distance(best)-8)best=b;to=g.slots.indexOf(best);}
 if(to===from||to<0)return;
 const next=all.filter(x=>x!==g.group);next.splice(to,0,g.group);applyLayoutOrder(g.r,next.map(x=>x.id),true);
}
function beginLayoutDrag(g){
 if(layoutHold!==g||!layoutAllowed()||!g.group.nodes.every(n=>n.isConnected))return;
 g.active=true;document.body.classList.add('layout-dragging');layoutStartVisual(g);layoutPreview(g);
 const tick=()=>{if(layoutHold!==g)return;if(!layoutAllowed()||!g.r.parent.isConnected||page!==g.page){cancelLayoutHold(true);return;}const nav=$('nav').getBoundingClientRect(),bounds=g.r.scroller?.getBoundingClientRect(),top=Math.max(window.visualViewport?.offsetTop||0,bounds?bounds.top:monthViewTop()),edge=65,upper=top+edge,lower=(bounds?Math.min(bounds.bottom,window.visualViewport?.height||innerHeight):nav.top)-edge;let d=0;if(g.fy<upper)d=-Math.min(15,(upper-g.fy)/3);else if(g.fy>lower)d=Math.min(15,(g.fy-lower)/3);if(d&&Math.hypot(g.fx-g.x,g.fy-g.y)>=12){const scroller=g.r.scroller||(nativePageScroll()?$('page-scroll'):window),old=scroller===window?scrollY:scroller.scrollTop;scroller.scrollBy(0,d);if((scroller===window?scrollY:scroller.scrollTop)!==old){g.scrolled=true;layoutPreview(g);}}g.raf=requestAnimationFrame(tick);};g.raf=requestAnimationFrame(tick);
}
// Existing keyboard alternative stays independent of touch preview.
function commitLayoutDrag(g){
 const current=layoutCurrent(g.r),from=current.indexOf(g.group);if(g.index===from)return;
 const visible=current.filter(x=>x!==g.group);visible.splice(g.index,0,g.group);const next=visible.map(x=>x.id),full=layoutOrder(g.r.id);let i=0;const merged=full.map(id=>next.includes(id)?next[i++]:id);
 if(saveLayoutOrder(g.r.id,merged))applyLayoutOrder(g.r,merged,true);
}
function setupLayoutDrag(){
 const stop=e=>{if(e.cancelable)e.preventDefault();e.stopImmediatePropagation();};
 document.addEventListener('touchstart',e=>{
  if(layoutHold?.active){cancelLayoutHold(true);stop(e);return;}
  cancelLayoutHold();if(e.touches.length!==1)return;layoutBlockTouch=false;layoutClickUntil=0;
  if(!layoutAllowed()||!e.target.closest(form?.readOnlySeason?'#ckmSeasonValues':'#main')||e.target.closest('input,textarea,select,[contenteditable],a,summary,.calendar button,.entry-edit,.home-reset,.ckm-table tbody,.ckm-a-chart'))return;
  const t=e.touches[0];if(isBackEdge(t.clientX))return;const g=layoutCandidate(e.target,t.clientX,t.clientY);if(!g)return;g.id=t.identifier;g.page=page;layoutHold=g;g.timer=setTimeout(()=>beginLayoutDrag(g),500);
 },{capture:true,passive:false});
 document.addEventListener('touchmove',e=>{
  if(layoutBlockTouch){stop(e);return;}const g=layoutHold;if(!g)return;const t=e.touches[0];if(e.touches.length!==1||!t||t.identifier!==g.id||!layoutAllowed()||page!==g.page){cancelLayoutHold(g.active);if(g.active)stop(e);return;}
  if(!g.active){if(Math.hypot(t.clientX-g.x,t.clientY-g.y)>10)cancelLayoutHold();return;}
  stop(e);g.fx=t.clientX;g.fy=t.clientY;layoutPreview(g);
 },{capture:true,passive:false});
 document.addEventListener('touchend',e=>{
  if(layoutBlockTouch){stop(e);if(!e.touches.length){layoutBlockTouch=false;layoutClickUntil=performance.now()+700;}return;}
  const g=layoutHold;if(!g)return;if(!g.active){cancelLayoutHold();return;}stop(e);const t=Array.from(e.changedTouches).find(t=>t.identifier===g.id),valid=t&&!e.touches.length&&layoutAllowed()&&page===g.page;
  if(valid){g.fx=t.clientX;g.fy=t.clientY;layoutPreview(g);}cancelLayoutHold(false,!!valid);
 },{capture:true,passive:false});
 document.addEventListener('touchcancel',e=>{const active=layoutHold?.active;if(active||layoutBlockTouch){stop(e);layoutClickUntil=performance.now()+700;}cancelLayoutHold();layoutBlockTouch=false;},{capture:true,passive:false});
 document.addEventListener('contextmenu',e=>{if(layoutHold||layoutBlockTouch||e.target.closest('#nav'))stop(e);},{capture:true});
 document.addEventListener('click',e=>{if(layoutHold?.active||layoutBlockTouch||(e.detail!==0&&performance.now()<layoutClickUntil))stop(e);},{capture:true});
 window.addEventListener('blur',()=>cancelLayoutHold(true));window.addEventListener('resize',()=>cancelLayoutHold(true));window.addEventListener('orientationchange',()=>cancelLayoutHold(true));document.addEventListener('keydown',e=>{if(e.key==='Escape'&&layoutHold?.active){e.preventDefault();e.stopImmediatePropagation();cancelLayoutHold(true);}},true);document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelLayoutHold(true);});
}

function setupBackSwipe(){
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&form&&(form.readOnlySeason||form.gestureOnly)&&backSwipeTarget()==='dialog'){e.preventDefault();gestureBackForm();}});
 let gesture=null;
 const reset=()=>{gesture=null;};
 const markDirty=()=>{if(form&&!form.readOnlySeason)form.edgeDirty=true;};
 $('overlay').addEventListener('input',markDirty,true);
 $('overlay').addEventListener('change',markDirty,true);
 const same=g=>g&&g.page===page&&g.section===settingsSection&&g.form===form&&backSwipeTarget()===g.target;
 document.addEventListener('touchstart',e=>{
  reset();if(e.touches.length!==1||e.target.closest('input,textarea,select,[contenteditable],#nav'))return;
  const t=e.touches[0],target=backSwipeTarget();
  if(!target||!isBackEdge(t.clientX))return;
  gesture={id:t.identifier,x:t.clientX,y:t.clientY,page,section:settingsSection,form,target,axis:false};
 },{capture:true,passive:true});
 document.addEventListener('touchmove',e=>{
  const g=gesture;if(!g)return;
  if(e.touches.length!==1||!same(g)){reset();return;}
  const t=e.touches[0];if(t.identifier!==g.id){reset();return;}
  const dx=t.clientX-g.x,dy=Math.abs(t.clientY-g.y);
  if(!g.axis&&Math.max(Math.abs(dx),dy)>=12){if(dx>dy*1.5)g.axis=true;else if(dx<0||dy>Math.abs(dx)*1.2){reset();return;}}
  if(g.axis&&e.cancelable)e.preventDefault();
 },{capture:true,passive:false});
 document.addEventListener('touchend',e=>{
  const g=gesture;reset();if(!same(g)||e.touches.length!==0)return;
  const t=Array.from(e.changedTouches).find(t=>t.identifier===g.id);if(!t)return;
  const dx=t.clientX-g.x,dy=Math.abs(t.clientY-g.y);
  if(dx<65||dx<1.6*dy)return;
  if(e.cancelable)e.preventDefault();
  if(g.target==='dialog')gestureBackForm();else openSettingsSection('');
 },{capture:true,passive:false});
 document.addEventListener('touchcancel',reset,{capture:true,passive:true});
}

// Two inert, isolated visual copies share a fixed clipping plane. The live page,
// root scroll geometry and navigation are never transformed. The shadow roots
// preserve ID-specific styles without duplicate IDs in the live document.
let tabSlide=null;
function cancelTabSlide(){const previous=tabSlide;tabSlide=null;if(previous){previous.animations.forEach(a=>a.cancel());previous.layer.remove();}}
let tabSnapshotCSS=null;
function tabSnapshot(surface,top,target=null){
 const rect=surface.getBoundingClientRect(),host=document.createElement('div');host.className='tab-push-panel';host.setAttribute('aria-hidden','true');host.inert=true;
 const shadow=host.attachShadow({mode:'closed'}),css=document.createElement('style');
 if(tabSnapshotCSS===null)tabSnapshotCSS=Array.from(document.querySelectorAll('head style')).map(n=>n.textContent).join('\n').replace(/:root\b/g,'html');
 css.textContent=tabSnapshotCSS;
 const root=document.documentElement.cloneNode(false),body=document.body.cloneNode(false),copy=surface.cloneNode(true);
 // Recreate the current theme and per-tab selectors in an isolated tree.
 root.style.cssText+=';position:absolute;inset:0;width:100%;height:100%;min-height:0;overflow:visible;';
 body.style.cssText+=';position:absolute;inset:0;width:100%;max-width:none;height:100%;min-height:0;margin:0;padding:0;overflow:visible;display:block;';
 const innerScroll=nativePageScroll()?surface.scrollTop:0;
 Object.assign(copy.style,{position:'absolute',top:(rect.top-top-innerScroll)+'px',left:rect.left+'px',width:rect.width+'px',height:(nativePageScroll()?Math.max(rect.height,surface.scrollHeight):rect.height)+'px',minHeight:'0',margin:'0',overflow:'visible',transform:'none'});
 // A scrolled report has a sticky header; keep its actual viewport position.
 const header=surface.querySelector('header'),headerCopy=copy.querySelector('header');
 if(header&&headerCopy&&getComputedStyle(header).position==='sticky'){
  const offset=header.getBoundingClientRect().top-rect.top+innerScroll-(parseFloat(getComputedStyle(surface).paddingTop)||0)-(parseFloat(getComputedStyle(header).marginTop)||0);
  headerCopy.style.position='relative';headerCopy.style.top=offset+'px';
 }
 if(target){
  const savedView={page,settingsSection,month,selected,showWeekends,layoutRegions,zaDisplayMode,forecastCache,zaPlanningCache,error};
  try{
   page=target;settingsSection='';error='';
   if(target==='calendar'||target==='reports'){selected=localDay(Date.now());month=selected.slice(0,7);if(target==='calendar')showWeekends=calendarDefaultDays===7;}
   for(const [cls,on] of [['home-compact',!!state.model&&target==='home'],['calendar-compact',!!state.model&&target==='calendar'],['reports-compact',!!state.model&&target==='reports'],['ckm-compact',target==='ckm'],['settings-view',target==='settings']])body.classList.toggle(cls,on);
   body.classList.remove('reports-all-folded');root.classList.remove('home-scroll-locked','report-scroll-locked','home-forecast-inline');
   copy.style.top=-top+'px';copy.style.height='auto';copy.style.minHeight='0';
   if(headerCopy){headerCopy.style.removeProperty('position');headerCopy.style.removeProperty('top');}
   previewSurface=copy;
   const today=localDay(Date.now());$('heading').textContent={home:'Heute',calendar:'Kalender',reports:'Daten',settings:'Settings',ckm:'CKM'}[target];$('subtitle').textContent=target==='home'?today.slice(8,10)+'.'+today.slice(5,7)+'.'+today.slice(2,4):target==='ckm'?ckmSeasonSubtitle(state):'';
   $('error').textContent='';$('reportMonth').hidden=!(state.model&&target==='reports');$('reportMonth').innerHTML=state.model&&target==='reports'?monthBar():'';
   $('main').classList.toggle('month-swipe',!!state.model&&(target==='calendar'||target==='reports'));$('main').innerHTML=mainPageMarkup();prepareLogAppHeader();prepareLayout();prepareReportFolds(true);live();
   if(target==='reports')body.classList.toggle('reports-all-folded',!!state.model&&$('main').querySelectorAll('.report-fold-card.report-fold-closed').length===REPORT_FOLD_IDS.length);
  }finally{previewSurface=null;({page,settingsSection,month,selected,showWeekends,layoutRegions,zaDisplayMode,forecastCache,zaPlanningCache,error}=savedView);}
 }
 for(const el of [root,body,copy,...copy.querySelectorAll('*')])for(const attr of Array.from(el.attributes))if(/^on/i.test(attr.name))el.removeAttribute(attr.name);
 body.append(copy);root.append(body);shadow.append(css,root);return host;
}
function tabSwipeAllowed(){return !pending&&!form&&!updateBusy&&!document.hidden&&!layoutHold?.active&&!layoutBlockTouch&&$('overlay').classList.contains('hidden')&&!document.activeElement?.matches('input,textarea,select,[contenteditable]')&&(!window.visualViewport||Math.abs(window.visualViewport.scale-1)<0.01);}
function swipeToTab(next,direction){
 if(!tabSwipeAllowed()||next===page)return;
 cancelTabSlide();const surface=$('page-scroll'),timing=SWIPE_SPEED[swipeSettings.speed],duration=timing.out+timing.in;
 if(!duration||!surface.animate||!surface.attachShadow||window.matchMedia('(prefers-reduced-motion: reduce)').matches){go(next);return;}
 const top=window.visualViewport?.offsetTop||0,width=document.documentElement.clientWidth,height=$('nav').getBoundingClientRect().top-top;
 if(width<1||height<1){go(next);return;}
 let outgoing;
 try{outgoing=tabSnapshot(surface,top);}catch(e){go(next);return;}
 go(next);
 // Render the target first; both snapshots then move together on the same timeline.
 // The real target remains underneath, ready for instant cancellation or cleanup.
 const layer=document.createElement('div');layer.className='tab-push-layer';layer.setAttribute('aria-hidden','true');layer.inert=true;
 Object.assign(layer.style,{top:top+'px',width:width+'px',height:height+'px'});
 const animations=[];
 try{
  const incoming=tabSnapshot(surface,top);layer.append(outgoing,incoming);document.body.append(layer);
  const options={duration,easing:'cubic-bezier(.25,.65,.25,1)',fill:'both'};
  animations.push(outgoing.animate([{transform:'translateX(0px)'},{transform:'translateX('+(-direction*width)+'px)'}],options));
  animations.push(incoming.animate([{transform:'translateX('+(direction*width)+'px)'},{transform:'translateX(0px)'}],options));
  const slide={layer,animations,animation:animations[1],phase:'push'};tabSlide=slide;
  slide.animation.onfinish=()=>{if(tabSlide===slide)cancelTabSlide();};
 }catch(e){animations.forEach(a=>a.cancel());layer.remove();}
}
// Drag on a read-only pair of snapshots; the actual route changes only on commit.
function interactiveSwipeEnabled(){const speed=SWIPE_SPEED[swipeSettings.speed];return speed.out+speed.in>0&&!!$('page-scroll').attachShadow&&!!$('page-scroll').animate&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches;}
function beginTabDrag(direction){
 const surface=$('page-scroll'),keys=navItems().map(([key])=>key),index=keys.indexOf(page),next=keys[(index+direction+keys.length)%keys.length];
 const top=window.visualViewport?.offsetTop||0,width=document.documentElement.clientWidth,height=$('nav').getBoundingClientRect().top-top;
 if(index<0||keys.length<2||width<1||height<1)return null;
 const layer=document.createElement('div');layer.className='tab-push-layer';layer.setAttribute('aria-hidden','true');layer.inert=true;Object.assign(layer.style,{top:top+'px',width:width+'px',height:height+'px'});
 try{const outgoing=tabSnapshot(surface,top),incoming=tabSnapshot(surface,top,next);layer.append(outgoing,incoming);document.body.append(layer);const slide={layer,animations:[],phase:'drag',direction,next,width,progress:0,outgoing,incoming};tabSlide=slide;moveTabDrag(slide,0);return slide;}catch(e){layer.remove();return null;}
}
function moveTabDrag(slide,dx){const progress=Math.max(0,Math.min(1,-slide.direction*dx/slide.width));slide.progress=progress;slide.outgoing.style.transform='translate3d('+(-slide.direction*slide.width*progress)+'px,0,0)';slide.incoming.style.transform='translate3d('+(slide.direction*slide.width*(1-progress))+'px,0,0)';}
function settleTabDrag(slide,commit){
 if(tabSlide!==slide)return;
 const target=commit?1:0,speed=SWIPE_SPEED[swipeSettings.speed],duration=Math.round((speed.out+speed.in)*Math.abs(target-slide.progress));
 const finish=()=>{if(tabSlide!==slide)return;const next=slide.next;cancelTabSlide();if(commit)go(next);};
 if(!duration){finish();return;}
 slide.phase='settle';const options={duration,easing:'cubic-bezier(.25,.65,.25,1)',fill:'both'};
 try{for(const [panel,end] of [[slide.outgoing,-slide.direction*slide.width*target],[slide.incoming,slide.direction*slide.width*(1-target)]])slide.animations.push(panel.animate([{transform:panel.style.transform},{transform:'translate3d('+end+'px,0,0)'}],options));slide.animations[1].onfinish=finish;}catch(e){finish();}
}
// Preserve the document floor needed by iOS viewport recovery, but never scroll into
// its artificial reserve. Only genuine content extending behind the nav can scroll.
function contentScrollLimit(){const main=$('main'),surface=$('page-scroll'),nav=$('nav');if(!main||!surface||!nav||!nav.offsetHeight||form||document.activeElement?.matches('input,textarea,select,[contenteditable]')||window.visualViewport&&Math.abs(window.visualViewport.scale-1)>.01)return null;
 const edge=Math.max(main.getBoundingClientRect().bottom,surface.querySelector('header').getBoundingClientRect().bottom)+window.scrollY+(parseFloat(getComputedStyle(surface).paddingBottom)||0);const limit=edge-nav.getBoundingClientRect().top;return Number.isFinite(limit)?Math.max(0,Math.ceil(limit)):null;}
function setupMicroScrollGuard(){
 const clamp=()=>{if(nativePageScroll()||document.hidden||layoutHold?.active||tabSlide)return;const limit=contentScrollLimit();if(limit!==null&&(scrollY>limit+.5||scrollY<-.5))window.scrollTo(0,Math.max(0,Math.min(scrollY,limit)));};
 window.addEventListener('scroll',clamp,{passive:true});
 document.addEventListener('touchmove',e=>{if(nativePageScroll()||e.touches.length!==1||!e.cancelable||e.target.closest('#overlay,#startup-splash,input,textarea,select,[contenteditable]')||layoutHold?.active)return;const limit=contentScrollLimit();if(limit===0)e.preventDefault();},{passive:false});
}
// One horizontal gesture owner. The navigation bar always cycles through tabs;
// the setting only controls content swipes (month paging when disabled).
// Only recent movement counts as a fling; a held finger must not retain old velocity.
function trackSwipeSample(g,x,t){if(!Number.isFinite(t))return;g.samples.push({x,t});g.samples=g.samples.filter(v=>t-v.t<=120).slice(-12);}
function releaseTabDrag(g,dx,width,now){
 const progress=Math.min(1,Math.abs(dx)/width),mode=swipeSettings.release;
 if(mode==='area')return progress>.5;
 if(mode==='direction')return Math.abs(dx)>=g.thresholds.distance;
 if(progress>.5)return true;
 if(Math.abs(dx)<g.thresholds.distance)return false;
 const first=g.samples.find(v=>now-v.t>=12&&now-v.t<=120);
 if(!first)return false;
 const velocity=(g.x+dx-first.x)/(now-first.t);
 return Math.sign(velocity)===Math.sign(dx)&&Math.abs(velocity)>=.55;
}
function setupNavSwipe(){
 let gesture=null,suppressClickUntil=0;
 const reset=()=>{gesture=null;};
 const abort=()=>{reset();cancelTabSlide();};
 const same=g=>g&&tabSwipeAllowed()&&g.page===page&&g.section===settingsSection&&g.ckm===ckmVisible&&g.tabSwipe===tabSwipeEnabled&&(g.kind!=='month'||g.month===month);
 document.addEventListener('touchstart',e=>{
  abort();suppressClickUntil=0;
  if(!tabSwipeAllowed()||e.touches.length!==1||e.target.closest('#overlay,#startup-splash,input,textarea,select,[contenteditable],a'))return;
  const t=e.touches[0];if(isBackEdge(t.clientX)&&backSwipeTarget()&&!e.target.closest('#nav'))return;
  const monthSurface=!!state.model&&(page==='calendar'||page==='reports')&&!!e.target.closest('#main,#reportMonth');
  const navSurface=!!e.target.closest('#nav');
  if(!navSurface&&!tabSwipeEnabled&&!monthSurface)return;
  const kind=navSurface||tabSwipeEnabled?'tab':'month';
  const thresholds=kind==='month'?SWIPE_SENSITIVITY.high:SWIPE_SENSITIVITY[swipeSettings.sensitivity];
  gesture={id:t.identifier,x:t.clientX,y:t.clientY,page,section:settingsSection,ckm:ckmVisible,tabSwipe:tabSwipeEnabled,month,kind,thresholds,samples:[{x:t.clientX,t:e.timeStamp}],axis:false,interactive:kind==='tab'&&interactiveSwipeEnabled()};
 },{passive:true});
 document.addEventListener('touchmove',e=>{
  const g=gesture;if(!g)return;if(!same(g)||e.touches.length!==1){abort();return;}
  const t=e.touches[0];if(t.identifier!==g.id){abort();return;}
  const dx=t.clientX-g.x,x=Math.abs(dx),y=Math.abs(t.clientY-g.y);trackSwipeSample(g,t.clientX,e.timeStamp);
  if(!g.axis&&Math.max(x,y)>=12){if(y>1.2*x){reset();return;}if(x>=g.thresholds.lock&&x>g.thresholds.lockRatio*y)g.axis=true;}
  if(!g.axis)return;if(e.cancelable)e.preventDefault();
  if(g.interactive){const direction=dx<0?1:-1;if(tabSlide&&tabSlide.direction!==direction)cancelTabSlide();if(!tabSlide&&!beginTabDrag(direction)){g.interactive=false;return;}moveTabDrag(tabSlide,dx);}
 },{passive:false});
 document.addEventListener('touchend',e=>{
  const g=gesture;reset();if(!g)return;if(!same(g)||e.touches.length!==0){if(g.axis)suppressClickUntil=performance.now()+500;cancelTabSlide();return;}
  const t=Array.from(e.changedTouches).find(t=>t.identifier===g.id);if(!t){cancelTabSlide();return;}
  const dx=t.clientX-g.x,dy=t.clientY-g.y;
  if(g.interactive&&tabSlide?.phase==='drag'){if(e.cancelable)e.preventDefault();suppressClickUntil=performance.now()+500;if(dx!==0&&tabSlide.direction!==(dx<0?1:-1)){cancelTabSlide();if(!beginTabDrag(dx<0?1:-1))return;}moveTabDrag(tabSlide,dx);trackSwipeSample(g,t.clientX,e.timeStamp);settleTabDrag(tabSlide,releaseTabDrag(g,dx,tabSlide.width,e.timeStamp));return;}
  if(Math.abs(dx)<g.thresholds.distance||Math.abs(dx)<g.thresholds.ratio*Math.abs(dy))return;
  if(e.cancelable)e.preventDefault();suppressClickUntil=performance.now()+500;
  const direction=dx<0?1:-1;
  if(g.kind==='month'){shiftMonth(direction);return;}
  const keys=navItems().map(([key])=>key),i=keys.indexOf(page);
  if(i>=0&&keys.length>1)swipeToTab(keys[(i+direction+keys.length)%keys.length],direction);
 },{passive:false});
 document.addEventListener('touchcancel',abort,{passive:true});
 document.addEventListener('click',e=>{if(e.detail!==0&&performance.now()<suppressClickUntil){e.preventDefault();e.stopImmediatePropagation();}},{capture:true});
 window.addEventListener('blur',abort);window.addEventListener('orientationchange',abort);window.addEventListener('resize',abort);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)abort();});
}



function reportCSV(month){const r=monthReport(state,month,localDay(Date.now())),q=v=>'"'+String(v).replace(/"/g,'""')+'"';const rows=[['Datum','Soll Minuten','Arbeit Minuten','Gutschrift Minuten','Ist Minuten','Differenz Minuten','Status','Buchungsarten','Feiertag AT']];for(const d of r.days)rows.push([d.day,d.target,d.work,d.credit,d.actual,d.booked&&!d.active?d.diff:'',d.active?'Läuft':d.booked?'Gebucht':d.cs.some(c=>c.type==='URL')?'Urlaub':d.target?'Offen':'Frei',d.cs.map(c=>c.type).join(', '),holidayName(d.day)]);rows.push([],['KW','Von','Bis','Soll Minuten','Ist Minuten','MA Minuten','Minus Minuten','Ü50 Minuten','Differenz Minuten','Status']);for(const w of r.weeks)rows.push([weekNumber(w.start),w.start,w.end,w.target,w.actual,w.plus,w.minus,w.ot,w.diff,(w.complete?'Vollständig':'Vorläufig')+(w.carry?' · inkl. aggregiertem Übertrag '+signed(w.carryActual,false)+' Ist':'')]);rows.push([],['Kalendermonat','Arzt / Behörde (anrechenbare Minuten)'],[month,monthAB(state,month)]);return '\uFEFF'+rows.map(r=>r.map(q).join(';')).join('\r\n');}

// PWA storage. All data operations stay in the browser; only static assets use the network.
let db=null, offlineStatus='Offline-Bereitschaft wird geprüft …';
function openDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open('arbeitszeit-local-v1',1);r.onupgradeneeded=()=>{r.result.createObjectStore('states');};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(new Error('Bitte andere TimeLog-Fenster schließen.'));});}
function readState(){return new Promise((resolve,reject)=>{const tx=db.transaction('states','readonly'),r=tx.objectStore('states').getAll();let value; r.onsuccess=()=>{try{const all=r.result,valid=[];for(const item of all){try{valid.push(checkStored(item));}catch{}}assert(!all.length||valid.length,'Keine lesbaren lokalen Daten. Es wird nichts überschrieben.');value=valid.sort((a,b)=>b.revision-a.revision)[0]||null;}catch(e){reject(e);}};tx.oncomplete=()=>resolve(value);tx.onerror=tx.onabort=()=>reject(tx.error||new Error('Lesefehler'));});}
function checkStored(value){const checked=validateState(value);assert(!checked.octoberReference||checked.reference,'Private Referenzdaten fehlen.');return checked;}
function persist(next,expected){return new Promise((resolve,reject)=>{const tx=db.transaction('states','readwrite'),store=tx.objectStore('states'),r=store.getAll();let failure; r.onsuccess=()=>{try{const valid=[];for(const item of r.result){try{valid.push(checkStored(item));}catch{}}assert(!r.result.length||valid.length,'Lokale Daten beschädigt.');const latest=valid.sort((a,b)=>b.revision-a.revision)[0];assert((latest?latest.revision:0)===expected,'Daten wurden in einem anderen Fenster geändert. App bitte neu öffnen.');checkStored(next);store.put(next,next.revision%2);const v=store.get(next.revision%2);v.onsuccess=()=>{try{assert(JSON.stringify(v.result)===JSON.stringify(next),'Speicherprüfung fehlgeschlagen.');}catch(e){failure=e;tx.abort();}};}catch(e){failure=e;tx.abort();}};tx.oncomplete=()=>resolve(next);tx.onerror=tx.onabort=()=>reject(failure||tx.error||new Error('Speicherung fehlgeschlagen.'));});}
function downloadFile(text,name,mime){const file=new Blob([text],{type:mime});const url=URL.createObjectURL(file),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
function privateProfileExport(s){
 const result={kind:'arbeitszeit-private-profile-v1',model:validateModel(s.model)};
 for(const key of ['pauseDaysHistory','fixedPauseConfig'])if(s[key]!==undefined)result[key]=s[key];
 const copy=JSON.parse(JSON.stringify(result));
 // Check the same structure that will be accepted on a new installation.
 applyProfile(emptyState(),copy);return copy;
}
function exportAction(a){
 if(a.type==='profileExport'){downloadFile(JSON.stringify(privateProfileExport(state),null,2),'TimeLog-Arbeitszeitmodell-'+localDay(Date.now())+'.json','application/json');return;}
 assert(a.type==='json','CSV-Export ist deaktiviert.');downloadFile(JSON.stringify(state,null,2),'TimeLog-Sicherung-'+localDay(Date.now())+'.json','application/json');
}
async function processRequest(req){let err='';try{const a=req.action;if(['csv','report','json','ckmCsv','profileExport'].includes(a.type)){exportAction(a);}else{const next=['import','profile','history'].includes(a.type)?a.value:change(state,a);const affected=state.model&&a.type!=='monthCheck'?reviewedChanges(state,next,localDay(Date.now())).filter(m=>!['closingCommit','closingUndo'].includes(a.type)||m!==a.month):[];if(affected.length&&!window.confirm('Geprüfte Monate werden geändert: '+affected.join(', ')+'. Änderungen speichern und erneut prüfen?'))throw new Error('Änderung abgebrochen.');for(const m of affected)if(next.monthChecks?.[m])next.monthChecks[m].stale=true;state=await persist(next,state.revision);}}catch(e){err=String(e.message||e);}receive(req.seq,state,err);}
function prepareLegacyHistory(raw,current,now=Date.now()){
 const src=checkStored(JSON.parse(JSON.stringify(raw))),next=JSON.parse(JSON.stringify(current));
 assert(src.active===null&&src.model&&src.reference&&src.octoberReference,'Keine vollständige historische Importdatei.');
 const month=src.reference.month,today=localDay(now);
 assert(month<today.slice(0,7),'Nur abgeschlossene historische Monate importieren.');
 assert(src.entries.every(e=>localDay(e.start).slice(0,7)===month&&localDay(e.end)===localDay(e.start))&&src.credits.every(c=>c.day.slice(0,7)===month),'Die Datei enthält Buchungen außerhalb des Referenzmonats.');
 // Profile compare by known fields; do not replace or alter an installed profile.
 if(next.model){for(const k of Object.keys(src.model)){assert(JSON.stringify(next.model[k])===JSON.stringify(src.model[k]),'Das Arbeitszeitprofil weicht ab. Keine Daten verändert.');}}else next.model=src.model;
 if(next.reference){assert(next.reference.month===month&&JSON.stringify(next.reference.carry)===JSON.stringify(src.reference.carry)&&JSON.stringify(next.reference.rows)===JSON.stringify(src.reference.rows),'Vorhandene Referenzdaten weichen ab. Keine Daten verändert.');}else next.reference=src.reference;
 const days=[...new Set([...src.entries.map(e=>localDay(e.start)),...src.credits.map(c=>c.day)])].sort(),skipped=[],keptOpenings=[];let entries=0,credits=0;
 for(const day of days){
  const es=src.entries.filter(e=>localDay(e.start)===day),cs=src.credits.filter(c=>c.day===day);
  if(next.entries.some(e=>localDay(e.start)<=day&&localDay(e.end)>=day)||next.credits.some(c=>c.day===day)||(next.active&&localDay(next.active.start)<=day)||es.some(e=>next.entries.some(x=>x.id===e.id||e.start<x.end&&x.start<e.end)||(next.active&&(next.active.id===e.id||next.active.start<e.end)))||cs.some(c=>next.credits.some(x=>x.id===c.id))){skipped.push(day);continue;}
  next.entries.push(...es);next.credits.push(...cs);if(Object.prototype.hasOwnProperty.call(src.fixedPauseDays||{},day)){next.fixedPauseDays=next.fixedPauseDays||{};next.fixedPauseDays[day]=src.fixedPauseDays[day];}else if(next.fixedPauseDays)delete next.fixedPauseDays[day];entries+=es.length;credits+=cs.length;
 }
 for(const [k,v] of Object.entries(src.openings)){if(!Object.prototype.hasOwnProperty.call(next.openings,k))next.openings[k]=v;else if(next.openings[k]!==v)keptOpenings.push(k);}
 if(!next.octoberReference)next.octoberReference={entries,credits,skipped};
 next.revision=current.revision+1;checkStored(next);return {next,entries,credits,skipped,keptOpenings,month};
}
// Private, additive month packets. No profile, CKM, active timer or replacement state in this format.
function validImportMonth(m){return typeof m==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(m)&&validDay(m+'-01');}
function validMonthlyRows(rows){return Array.isArray(rows)&&rows.length<=30&&rows.every(t=>typeof t==='string'&&t.length<=1000);}
function prepareMonthHistory(raw,current,now=Date.now()){
 const m=raw.month,today=localDay(now);assert(validImportMonth(m)&&m<today.slice(0,7),'Bitte einen abgeschlossenen Monat wählen.');
 assert(current.model,'Bitte zuerst das private Arbeitszeitmodell einrichten.');
 assert(Array.isArray(raw.entries)&&Array.isArray(raw.credits)&&raw.entries.length<=1000&&raw.credits.length<=1000,'Ungültige Monatsdatei.');
 assert(raw.opening===undefined||Number.isSafeInteger(raw.opening),'Ungültiger Anfangssaldo.');
 assert(raw.referenceRows===undefined||validMonthlyRows(raw.referenceRows),'Ungültige Originalabrechnung.');
 assert(raw.vacationBalance===undefined||validVacationBalance(raw.vacationBalance),'Ungültiger offizieller Urlaubssaldo.');
 assert(raw.fiscalClosing===undefined||validFiscalClosing(raw.fiscalClosing),'Ungültiger Geschäftsjahresabschluss in Monatsdatei.');
 const next=JSON.parse(JSON.stringify(current)),src={...emptyState(),model:current.model,...(current.fiscalEndMonth!==undefined?{fiscalEndMonth:current.fiscalEndMonth}:{})};
 const inMonth=d=>validDay(d)&&d.slice(0,7)===m;
 const ids=new Set([...next.entries,...next.credits,...(next.active?[next.active]:[])].map(e=>e.id));
 function id(){let v;do{v=newId(now);}while(ids.has(v));ids.add(v);return v;}
 for(const e of raw.entries){assert(e&&typeof e.start==='string'&&typeof e.end==='string'&&Number.isInteger(e.pauseMinutes)&&e.pauseMinutes>=0,'Ungültige Arbeitsbuchung.');const start=parseLocal(e.start),end=parseLocal(e.end);assert(inMonth(localDay(start))&&localDay(end)===localDay(start),'Arbeitsbuchung außerhalb des Monats oder über Mitternacht.');src.entries.push({id:id(),start,end,pauseMs:e.pauseMinutes*MIN,autoPause:false,autoPauseMs:0,note:cleanNote(e.note)});}
 for(const c of raw.credits){assert(c&&inMonth(c.day)&&Number.isInteger(c.minutes),'Ungültige Gutschrift oder Datum außerhalb des Monats.');const row={id:id(),day:c.day,type:c.type,minutes:c.minutes,note:cleanNote(c.note)};if(c.zaDebitMinutes!==undefined)row.zaDebitMinutes=c.zaDebitMinutes;if(c.start!==undefined||c.end!==undefined){row.absenceStart=parseLocal(c.start);row.absenceEnd=parseLocal(c.end);assert(localDay(row.absenceStart)===c.day&&localDay(row.absenceEnd)===c.day,'Arzt-/Behördenintervall muss am Buchungstag liegen.');}src.credits.push(row);}
 validateState(src);
 for(const c of src.credits.filter(hasCreditInterval)){assert(!src.entries.some(e=>c.absenceStart<e.end&&e.start<c.absenceEnd)&&!src.credits.some(x=>x!==c&&hasCreditInterval(x)&&c.absenceStart<x.absenceEnd&&x.absenceStart<c.absenceEnd),'Überschneidende Arbeits-/Abwesenheitsintervalle in der Datei.');}
 const days=[...new Set([...src.entries.map(e=>localDay(e.start)),...src.credits.map(c=>c.day)])].sort(),identical=[],conflicts=[],keptOpenings=[],referenceConflicts=[],warnings=[],skipped=[];let entries=0,credits=0;
 assert(days.length>0||raw.fiscalClosing!==undefined,'Keine Buchungen im Monat.');
 const workSig=es=>es.map(e=>JSON.stringify([e.start,e.end,e.pauseMs])).sort().join('|');
 const creditSig=cs=>cs.map(c=>JSON.stringify([c.type,c.minutes,c.absenceStart??null,c.absenceEnd??null,c.zaDebitMinutes??null])).sort().join('|');
 for(const day of days){const es=src.entries.filter(e=>localDay(e.start)===day),cs=src.credits.filter(c=>c.day===day),oldEs=next.entries.filter(e=>localDay(e.start)<=day&&localDay(Math.max(e.start,e.end-1))>=day),oldCs=next.credits.filter(c=>c.day===day),active=next.active&&localDay(next.active.start)<=day;
  if(oldEs.length||oldCs.length||active){skipped.push(day);if(!active&&workSig(es)===workSig(oldEs)&&creditSig(cs)===creditSig(oldCs))identical.push(day);else conflicts.push(day);continue;}
  next.entries.push(...es);next.credits.push(...cs);next.fixedPauseDays=next.fixedPauseDays||{};next.fixedPauseDays[day]=null;entries+=es.length;credits+=cs.length;
 }
 // Legacy aggregate is preserved until all relevant prefix dates have real bookings.
 const carry=current.reference&&current.reference.carry;
 if(carry&&weekReport(current,carry.start,today).carry&&!weekReport(next,carry.start,today).carry){
  const prefix=Array.from({length:carry.days},(_,i)=>daily(next,addDay(carry.start,i),today));
  assert(prefix.every(d=>!d.active&&(d.booked||d.target===0)),'Der vorhandene Wochenübertrag kann nur vollständig durch Einzelbuchungen ersetzt werden. Bitte alle betroffenen Solltage gemeinsam importieren.');
  const actual=prefix.reduce((a,d)=>a+d.actual,0);if(actual!==carry.actual)warnings.push('Einzelbuchungen des bisherigen Wochenübertrags weichen um '+signed(actual-carry.actual)+' vom alten Sammelwert ab. Der Sammelwert wird nicht zusätzlich gezählt.');else warnings.push('Bisheriger Wochenübertrag durch Einzelbuchungen abgedeckt; keine Doppelzählung.');
 }
 if(raw.opening!==undefined){if(!Object.prototype.hasOwnProperty.call(next.openings,m))next.openings[m]=raw.opening;else if(next.openings[m]!==raw.opening)keptOpenings.push(m);}
 if(raw.referenceRows!==undefined){const old=monthlyReferenceRows(next,m);if(old&&JSON.stringify(old)!==JSON.stringify(raw.referenceRows))referenceConflicts.push(m);else if(!old){next.monthlyReferences=next.monthlyReferences||{};next.monthlyReferences[m]=raw.referenceRows.slice();}}
 if(raw.vacationBalance!==undefined){const old=(next.vacationBalances||{})[m],fresh={previous:raw.vacationBalance.previous,used:raw.vacationBalance.used,remaining:raw.vacationBalance.remaining};if(old&&['previous','used','remaining'].some(k=>old[k]!==fresh[k]))warnings.push('Abweichender offizieller Urlaubssaldo für '+m+'; vorhandener Wert bleibt erhalten.');else{next.vacationBalances=next.vacationBalances||{};next.vacationBalances[m]=fresh;warnings.push('Offizieller Resturlaub am '+monthEnd(m)+': '+restDaysText(fresh.remaining)+(old?' (bereits vorhanden)':' (wird ergänzt)'));}}
 if(raw.fiscalClosing!==undefined){const old=fiscalClosing(next,m),fresh={paidMinutes:raw.fiscalClosing.paidMinutes,closingMinutes:raw.fiscalClosing.closingMinutes};if(!validFiscalMonth(next,m))warnings.push('Abweichender Geschäftsjahresmonat; vorhandene Einstellung bleibt erhalten.');else if(old&&(old.paidMinutes!==fresh.paidMinutes||old.closingMinutes!==fresh.closingMinutes))warnings.push('Abweichender Geschäftsjahresabschluss; vorhandener Wert bleibt erhalten.');else{next.fiscalEndMonth=Number(m.slice(5));next.fiscalClosings=next.fiscalClosings||{};next.fiscalClosings[m]=fresh;warnings.push('Geschäftsjahresabschluss: Auszahlung '+signed(fresh.paidMinutes,false)+' · offizieller ZA '+signed(fresh.closingMinutes)+(old?' (bereits vorhanden)':' (wird ergänzt)'));}}
 if(src.credits.some(c=>c.zaDebitMinutes!==undefined))warnings.push('Historischer Zeitausgleich: Ist-Gutschrift und separate ZA-Kontobelastung.');
 next.revision=current.revision+1;checkStored(next);
 return {next,month:m,entries,credits,skipped,identical,conflicts,keptOpenings,referenceConflicts,warnings,sourceReport:days.length?monthReport(src,m,today):null,resultReport:monthReport(next,m,today)};
}
function prepareHistory(raw,current,now=Date.now()){return raw&&['timelog-month-import-v1','timelog-month-import-v2'].includes(raw.kind)?prepareMonthHistory(raw,current,now):prepareLegacyHistory(raw,current,now);}
function openHistory(){if(pending||!db)return;openForm('Monatsimport · Historische Buchungen','<p>Private Monats-JSON-Datei auswählen. Beliebige abgeschlossene Monate und Jahre, auch in rückläufiger Reihenfolge. Vorhandene Tage, Salden, laufende Buchung, Profil und CKM bleiben erhalten. Nur freie Tage werden ergänzt. Bitte vorher lokal sichern.</p><label for="historyFile">Private Importdatei (.json)</label><input id="historyFile" type="file" accept=".json,application/json">'+btn('Import prüfen','previewHistory()','full primary'),null);}
let historyPreview=null;
function historyPreviewMarkup(r){const dates=(label,list)=>'<p>'+esc(label)+': '+esc((list||[]).join(', ')||'Keine')+'</p>';const sum=r.sourceReport?'<p>Importdatei · Ist: '+esc(signed(r.sourceReport.calendarWork+r.sourceReport.calendarCredit,false))+' · Differenz: '+esc(signed(r.sourceReport.recordedDiff))+'</p><p>Nach Ergänzung · Ist im Monat: '+esc(signed(r.resultReport.calendarWork+r.resultReport.calendarCredit,false))+' · Differenz: '+esc(signed(r.resultReport.recordedDiff))+'</p>':'';return '<p>Monat: '+esc(r.month)+'</p><p>Neue Arbeitsbuchungen: '+r.entries+'<br>Neue Gutschriften: '+r.credits+'</p>'+sum+(r.identical?dates('Identische Tage',r.identical)+dates('Konflikte – vorhandene Tage bleiben unverändert',r.conflicts):dates('Vorhandene Tage übersprungen',r.skipped))+dates('Abweichende Anfangssalden bleiben erhalten',r.keptOpenings)+dates('Abweichende Originalreferenzen bleiben erhalten',r.referenceConflicts)+(r.warnings||[]).map(w=>'<p class="muted">'+esc(w)+'</p>').join('')+btn('Jetzt lokal ergänzen','commitHistory()','full primary');}
async function previewHistory(){if(pending||!db)return;try{const f=form,rev=state.revision,raw=await readJSON($('historyFile').files[0]);assert(form===f&&!pending&&state.revision===rev,'Import abgebrochen. Bitte erneut prüfen.');const result=prepareHistory(raw,state);openForm('Import prüfen',historyPreviewMarkup(result),null);historyPreview={form,rev,result};}catch(e){if($('formError'))$('formError').textContent=String(e.message||e);}}
function commitHistory(){if(pending||!db)return;try{assert(historyPreview&&historyPreview.form===form&&historyPreview.rev===state.revision,'Importvorschau veraltet. Bitte erneut prüfen.');request({type:'history',value:historyPreview.result.next});historyPreview=null;}catch(e){$('formError').textContent=String(e.message||e);}}
function openProfile(){openForm('Privates Profil einrichten','<p>Nur die private Profil-Datei auswählen. Bestehende Buchungen bleiben erhalten.</p><label for="profileFile">Privates Arbeitszeitprofil (.json)</label><input id="profileFile" type="file" accept=".json,application/json">'+btn('Profil lokal speichern','importProfile()','full primary'),null);}
function openImport(){openForm('Lokale JSON-Sicherung importieren','<p>Wähle deine Sicherung aus „Auf meinem iPhone“. Der Import ersetzt den aktuellen PWA-Datenbestand. Ältere Sicherungen ohne CKM-Bereich behalten vorhandene CKM-Daten; Sicherungen mit CKM ersetzen auch diesen Bereich. Vorher eine JSON-Sicherung des aktuellen Stands erstellen.</p><label for="backupFile">TimeLog-Sicherung (.json)</label><input id="backupFile" type="file" accept=".json,application/json"><label for="refFile">Privates Arbeitszeitprofil (nur für reguläre Arbeitszeit erforderlich)</label><input id="refFile" type="file" accept=".json,application/json"><label class="check"><input id="importConfirm" type="checkbox"> Ich möchte den aktuellen Bestand ersetzen.</label>'+btn('Importieren','importLocal()','full primary'),null);}
async function readJSON(file){assert(file&&file.size<=20000000,'Bitte eine JSON-Datei bis 20 MB auswählen.');return JSON.parse(await file.text());}
function applyProfile(next,extra){assert(extra&&extra.kind==='arbeitszeit-private-profile-v1','Falsche private Profildatei.');assert(!next.model||JSON.stringify(next.model)===JSON.stringify(extra.model),'Die Sicherung enthält ein anderes Arbeitszeitprofil. Bitte ohne zusätzliche Profildatei importieren.');const hadModel=!!next.model;next.model=validateModel(extra.model);
 // Only initialize rules with a newly imported model; never overwrite rules in a full backup.
 if(!hadModel)for(const key of ['pauseDaysHistory','fixedPauseConfig'])if(next[key]===undefined&&extra[key]!==undefined)next[key]=JSON.parse(JSON.stringify(extra[key]));
 if(next.octoberReference&&!next.reference&&extra.reference)next.reference=extra.reference;return checkStored(next);
}
function prepareImport(raw,extra,current){const next=validateState(raw);if(next.ckm===undefined&&current.ckm!==undefined)next.ckm=JSON.parse(JSON.stringify(current.ckm));if(extra){if(extra.kind==='arbeitszeit-private-reference-v1'){assert(next.octoberReference&&!next.reference,'Referenz-Ergänzung nicht erforderlich.');next.reference=extra.reference;}else applyProfile(next,extra);}if(!next.model&&current.model)next.model=current.model;if(!next.model&&(next.entries.length||next.credits.length||next.active||Object.keys(next.openings).length||next.octoberReference||next.reference||next.monthlyReferences||next.vacationBalances||next.fiscalClosings||next.fiscalEndMonth!==undefined))modelOf(next);checkStored(next);next.revision=Math.max(next.revision,current.revision)+1;assert(Number.isSafeInteger(next.revision),'Ungültige Revision.');return next;}
async function importProfile(){if(pending||!db)return;try{assert(!state.model,'Profil bereits eingerichtet.');const f=form,extra=await readJSON($('profileFile').files[0]);const next=applyProfile(JSON.parse(JSON.stringify(state)),extra);assert(form===f&&!pending,'Import abgebrochen.');next.revision=state.revision+1;assert(Number.isSafeInteger(next.revision),'Ungültige Revision.');request({type:'profile',value:next});}catch(e){if($('formError'))$('formError').textContent=String(e.message||e);}}
async function importLocal(){if(pending||!db)return;try{assert($('importConfirm').checked,'Bitte Ersetzen bestätigen.');const f=form,backup=$('backupFile').files[0],supplement=$('refFile').files[0];const raw=await readJSON(backup),extra=supplement?await readJSON(supplement):null;const next=prepareImport(raw,extra,state);assert(form===f&&!pending,'Import abgebrochen.');request({type:'import',value:next});}catch(e){if($('formError'))$('formError').textContent=String(e.message||e);}}
let updateBusy=false,updateStatus='Für die Prüfung ist eine Internetverbindung erforderlich.';
function showUpdateStatus(message){updateStatus=message;const text=$('updateStatus'),button=$('updateButton');if(text)text.textContent=message;if(button)button.disabled=updateBusy;}
function updateTimeout(promise,ms=45000){let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Zeitüberschreitung. Bitte online erneut versuchen.')),ms);})]).finally(()=>clearTimeout(timer));}
function workerVersion(worker){if(!worker)return Promise.resolve(null);const channel=new MessageChannel();return updateTimeout(new Promise((resolve,reject)=>{channel.port1.onmessage=e=>resolve(e.data&&e.data.type==='TIMELOG_VERSION'?e.data.version:null);try{worker.postMessage({type:'TIMELOG_GET_VERSION'},[channel.port2]);}catch(e){reject(e);}}),3000).catch(()=>null).finally(()=>channel.port1.close());}
function waitForWorker(reg,observed){return new Promise((resolve,reject)=>{const deadline=Date.now()+40000;const tick=()=>{if(observed.some(w=>w.state==='redundant')){reject(new Error('Neue Programmdateien konnten nicht installiert werden.'));return;}if(reg.waiting||(!reg.installing&&reg.active&&reg.active.state==='activated')){resolve();return;}if(Date.now()>=deadline){reject(new Error('Neue Programmdateien noch nicht vollständig installiert. Bitte erneut versuchen.'));return;}setTimeout(tick,200);};tick();});}
async function checkAppUpdate(){
 if(updateBusy||pending||form||!db)return;
 updateBusy=true;showUpdateStatus('Suche nach Updates …');
 try{
  assert('serviceWorker' in navigator,'Update-Funktion benötigt eine installierbare HTTPS-Web-App.');
  const sw=navigator.serviceWorker,reg=await updateTimeout(sw.getRegistration());assert(reg,'Offline-Installation noch nicht bereit. Bitte online neu öffnen.');
  const observed=reg.installing?[reg.installing]:[];const found=()=>{if(reg.installing&&!observed.includes(reg.installing))observed.push(reg.installing);};reg.addEventListener('updatefound',found);try{await updateTimeout(reg.update());found();await waitForWorker(reg,observed);}finally{reg.removeEventListener('updatefound',found);}
  if(reg.waiting){if(pending||form||page!=='settings'||settingsSection!=='update'||document.hidden){showUpdateStatus('Update bereit. Nach Abschluss der Eingaben erneut prüfen.');return;}showUpdateStatus('Neue Programmdateien installiert. Update wird aktiviert …');reg.waiting.postMessage({type:'TIMELOG_ACTIVATE_UPDATE'});const deadline=Date.now()+40000;while(reg.waiting||reg.installing||!reg.active||reg.active.state!=='activated'){assert(Date.now()<deadline,'Aktivierung noch nicht abgeschlossen. Bitte erneut prüfen.');await new Promise(r=>setTimeout(r,200));}}
  const latest=await workerVersion(reg.active);assert(latest&&/^\d+\.\d+\.\d+$/.test(latest),'Aktive Programmversion konnte nicht bestätigt werden. Bitte online neu öffnen.');
  if(latest===VERSION){showUpdateStatus('TimeLog '+VERSION+' ist aktuell.');return;}
  const deadline=Date.now()+10000;while(sw.controller!==reg.active){assert(Date.now()<deadline,'Update bereit. Bitte App online neu öffnen.');await new Promise(r=>setTimeout(r,100));}
  if(pending||form||page!=='settings'||settingsSection!=='update'||document.hidden){showUpdateStatus('Version '+latest+' ist bereit. Nach Abschluss der Eingaben und Speicherung TimeLog vollständig schließen und erneut öffnen.');return;}
  showUpdateStatus('Version '+latest+' ist vollständig vorbereitet. Bitte TimeLog im App-Umschalter vollständig schließen und über den Home-Bildschirm erneut öffnen. Kein Löschen der App erforderlich.');
 }catch(e){showUpdateStatus('Update nicht bestätigt: '+String(e.message||e)+' Die lokale Datensicherung bleibt unverändert.');}
 finally{updateBusy=false;showUpdateStatus(updateStatus);}
}
async function offlineSetup(){try{assert('serviceWorker' in navigator,'Offline-Funktion benötigt HTTPS.');await navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'});await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(new Error('Offline-Installation noch nicht abgeschlossen; bitte online neu öffnen.')),15000))]);offlineStatus='Offline-Dateien installiert. Offline-Start nach Schließen testen.';if(navigator.storage&&navigator.storage.persist){const yes=await navigator.storage.persist().catch(()=>false);offlineStatus+=' Dauerhafter Speicher: '+(yes?'gewährt':'nicht bestätigt')+'.';}}catch(e){offlineStatus='Offline-Installation nicht bestätigt: '+String(e.message||e);}if($('offlineStatus'))$('offlineStatus').textContent=offlineStatus;}
// A retained PWA document stays on its current tab and preserves open forms on resume.
// Two foreground phases in the chosen order; positions remain fixed. Keep the startup readiness gate.
function minimumStartupDisplay(){
 splashSettings=readSplashSettings();
 const splash=$('startup-splash');
 if(!splash||!splashSettings.enabled){splash?.remove();return {promise:Promise.resolve(),cancel(){}};}
 document.documentElement.removeAttribute('data-splash-disabled');
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches,logo=splash.querySelector('.startup-logo');
 const logoFade=reduced?0:splashSettings.logoFadeMs,textFade=reduced?0:splashSettings.textFadeMs;
 splash.style.setProperty('--splash-logo-fade',logoFade+'ms');splash.style.setProperty('--splash-text-fade',textFade+'ms');splash.style.setProperty('--splash-exit-fade',(reduced?0:splashSettings.exitFadeMs)+'ms');
 const textFirst=splashSettings.order==='text-first',firstClass=textFirst?'startup-name-visible':'startup-revealed',secondClass=textFirst?'startup-revealed':'startup-name-visible',firstFade=textFirst?textFade:logoFade,secondFade=textFirst?logoFade:textFade;
 let frame=0,timer=0,done=false,resolve,run=0;
 const promise=new Promise(r=>resolve=r);
 const clear=()=>{run++;cancelAnimationFrame(frame);clearTimeout(timer);};
 const finish=()=>{if(done)return;done=true;clear();document.removeEventListener('visibilitychange',arm);resolve();};
 const arm=()=>{clear();if(!$('startup-splash')){finish();return;}splash.classList.remove('startup-revealed','startup-name-visible');if(document.hidden)return;
  const id=run,valid=()=>!done&&!document.hidden&&id===run;let started=false;
  const reveal=()=>{if(!valid()||started)return;started=true;frame=requestAnimationFrame(()=>{frame=requestAnimationFrame(()=>{if(!valid())return;splash.classList.add(firstClass);
   frame=requestAnimationFrame(()=>{if(!valid())return;timer=setTimeout(()=>{if(!valid())return;splash.classList.add(secondClass);
    frame=requestAnimationFrame(()=>{if(valid())timer=setTimeout(finish,splashSettings.textSeconds*1000+secondFade);});
   },splashSettings.logoSeconds*1000+firstFade);});
  });});};
  // Decode the cached local icon before timing; a bounded fallback avoids blocking startup on a broken image.
  if(logo&&typeof logo.decode==='function'){timer=setTimeout(reveal,1500);logo.decode().catch(()=>{}).then(()=>{if(!valid()||started)return;clearTimeout(timer);reveal();});}else reveal();
 };
 document.addEventListener('visibilitychange',arm);arm();return {promise,cancel:finish};
}
function finishStartupSplash(immediate=false){
 const splash=$('startup-splash');if(!splash)return;
 splash.setAttribute('aria-hidden','true');
 const fade=splashSettings.exitFadeMs;
 if(immediate||!fade||window.matchMedia('(prefers-reduced-motion: reduce)').matches){splash.remove();return;}
 splash.style.setProperty('--splash-exit-fade',fade+'ms');
 splash.classList.add('startup-finished');
 splash.addEventListener('transitionend',event=>{if(event.target===splash&&event.propertyName==='opacity')splash.remove();});
 setTimeout(()=>splash.remove(),fade+100);
}
async function init(){const minimum=minimumStartupDisplay();let failed=false;try{applyTheme();setupSystemTheme();db=await openDB();const loaded=await readState();state=loaded||emptyState();saved=state.revision;status='Lokal gespeichert';page='home';settingsSection='';setupStableNavScroll();render();setupNavViewport();setupLayoutDrag();setupBackSwipe();setupNavSwipe();setupMicroScrollGuard();setInterval(live,250);offlineSetup();await minimum.promise;}catch(e){failed=true;if(db)db.close();db=null;status='Speicher nicht verfügbar';error=String(e.message||e);$('heading').textContent='Speicherfehler';$('main').textContent='Es wird nichts überschrieben. Bitte App erneut öffnen.';syncUI();}finally{minimum.cancel();finishStartupSplash(failed);}}
init();
