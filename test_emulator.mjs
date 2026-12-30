import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, runTransaction } from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const projectId='wms-v49-test';
const env=await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port:8080,rules:readFileSync('firestore.rules','utf8')}});
const key='1000307041#0', encoded=encodeURIComponent(key);
const sup=env.authenticatedContext('supervisor'), op=env.authenticatedContext('operador');
const path=(c)=>`${c}/${encoded}`;
const decision=(uid,status)=>({sourceKey:key,id:'1000307041',decisao:status,justificativa:'Conferido em teste',uid,supervisor:'TESTE',quando:new Date(),quantidade:1,origem:'V47'});
async function seed(){await env.withSecurityRulesDisabled(async ctx=>{const db=ctx.firestore();await setDoc(doc(db,'wms_users/supervisor'),{ativo:true,perfil:'SUPERVISOR'});await setDoc(doc(db,'wms_users/operador'),{ativo:true,perfil:'OPERADOR'});await setDoc(doc(db,path('wms_legacy_sap_rows')),{sourceKey:key,id:'1000307041'});await setDoc(doc(db,path('wms_recovered_scans')),{sourceKey:key,id:'1000307041',estado:'QUARENTENA'});});}
async function clearDec(){await env.withSecurityRulesDisabled(async ctx=>{const {deleteDoc}=await import('firebase/firestore');await deleteDoc(doc(ctx.firestore(),path('wms_recovery_decisions')));});}
async function attempt(db,uid,status){return runTransaction(db,async tx=>{const refs=['wms_recovered_scans','wms_recovery_decisions','wms_legacy_sap_rows','wms_legacy_scans','wms_occurrence_scans'].map(c=>doc(db,path(c)));const [a,b,c,d,e]=await Promise.all(refs.map(x=>tx.get(x)));if(!a.exists()||b.exists()||!c.exists()||(status==='APROVADA'&&(d.exists()||e.exists())))throw Error('blocked');tx.set(refs[1],decision(uid,status));});}
try{
 await seed();
 await assertSucceeds(attempt(sup.firestore(),'supervisor','APROVADA'));console.log('1A supervisor approval PASS');await clearDec();
 await assertSucceeds(attempt(sup.firestore(),'supervisor','REJEITADA'));console.log('1B supervisor rejection PASS');await clearDec();
 await assertFails(attempt(op.firestore(),'operador','APROVADA'));console.log('2 operator denied PASS');
 const pair=await Promise.allSettled([attempt(sup.firestore(),'supervisor','APROVADA'),attempt(sup.firestore(),'supervisor','APROVADA')]);assert.equal(pair.filter(x=>x.status==='fulfilled').length,1);console.log('3 concurrent approvals PASS');await clearDec();
 await env.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),path('wms_occurrence_scans')),{sourceKey:key,id:'1000307041'}));
 await assert.rejects(attempt(sup.firestore(),'supervisor','APROVADA'));console.log('4 existing scan denied PASS');
 // Audit read from the same collection used by the UI.
 await assertSucceeds(attempt(sup.firestore(),'supervisor','REJEITADA'));const saved=await assertSucceeds(getDoc(doc(sup.firestore(),path('wms_recovery_decisions'))));assert.equal(saved.data().decisao,'REJEITADA');console.log('5 audit document readable PASS');
}finally{await env.cleanup();}
