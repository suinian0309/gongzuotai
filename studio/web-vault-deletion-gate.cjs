'use strict'
// Offline cross-check of a candidate against the operator's independently confirmed
// latest deletion checkpoint. Never decides lineage, retention or service activation.
const fs=require('node:fs/promises'),path=require('node:path'),{DatabaseSync}=require('node:sqlite')
const {checked,restoreNew}=require('./web-vault-snapshot.cjs')
const dbName='studio-vault.sqlite'
function counts(candidateFile,authorityFile){
 let a,b
 try{
  a=new DatabaseSync(candidateFile,{readOnly:true});b=new DatabaseSync(authorityFile,{readOnly:true})
  const all=b.prepare('SELECT owner,id FROM studio_asset_removed_v1 ORDER BY owner,id')
  const marker=a.prepare('SELECT 1 FROM studio_asset_removed_v1 WHERE owner=? AND id=?'),active=a.prepare('SELECT 1 FROM studio_asset_v1 WHERE owner=? AND id=?')
  const incoherent=q=>q.prepare('SELECT 1 FROM studio_asset_v1 a JOIN studio_asset_removed_v1 r ON r.owner=a.owner AND r.id=a.id LIMIT 1').get()
  if(incoherent(a)||incoherent(b))throw Error('Inconsistent active and retired asset rows.')
  let knownDeletions=0,missingMarkers=0,visibleDeletedOriginals=0
  for(const {owner,id} of all.iterate()){knownDeletions++;if(!marker.get(owner,id))missingMarkers++;if(active.get(owner,id))visibleDeletedOriginals++}
  return {knownDeletions,missingMarkers,visibleDeletedOriginals,matched:missingMarkers===0&&visibleDeletedOriginals===0}
 }finally{a?.close();b?.close()}
}
async function inspectPair(candidate,reference){
 const [a,b]=await Promise.all([checked(candidate),checked(reference)]),[aa,bb]=await Promise.all([fs.realpath(a.p),fs.realpath(b.p)])
 const [sa,sb]=await Promise.all([fs.stat(aa),fs.stat(bb)])
 if(aa===bb||sa.ino&&sa.ino===sb.ino&&sa.dev===sb.dev)throw Error('The deletion reference must be an independently preserved checkpoint, not the candidate itself.')
 for(const x of [a,b])if(!Object.hasOwn(x.v.counts,'studio_asset_removed_v1'))throw Error('Both verified snapshots must contain an asset deletion ledger.')
 return {a,b,result:counts(a.p,b.p)}
}
async function review(candidate,reference){return (await inspectPair(candidate,reference)).result}
async function stageReviewed(candidate,reference,output,provenanceConfirmed=false){
 if(!provenanceConfirmed)throw Error('Operator must verify trusted same-vault identity and the latest authoritative deletion cutoff.')
 const {a,b,result}=await inspectPair(candidate,reference)
 if(!result.matched)throw Error('Candidate is missing known deletions. No restore directory was created.')
 await restoreNew(candidate,output)
 // Mutable input paths must not override what was reviewed. Check the candidate
 // and reference again, and compare the actual restored file to the same reference.
 const current=await inspectPair(candidate,reference),restored=path.join(output,dbName)
 if(current.a.v.sha256!==a.v.sha256||current.b.v.sha256!==b.v.sha256||!current.result.matched)throw Error('Inputs changed during staging. Do not activate the new directory.')
 const {createHash}=require('node:crypto'),{createReadStream}=require('node:fs'),h=createHash('sha256');for await(const part of createReadStream(restored))h.update(part)
 if(h.digest('hex')!==a.v.sha256||!counts(restored,current.b.p).matched)throw Error('Restored bytes do not match the reviewed candidate. Do not activate.')
 const report={format:'kejicode.studio.vault-deletion-review',version:1,status:'staged-offline-not-activated',checkedAt:new Date().toISOString(),candidateSha256:a.v.sha256,referenceSha256:b.v.sha256,knownDeletions:result.knownDeletions}
 await fs.writeFile(path.join(output,'deletion-review.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600})
 return {status:report.status,knownDeletions:result.knownDeletions}
}
if(require.main===module)(async()=>{
 const [cmd,candidate,reference,output,flag,...extra]=process.argv.slice(2)
 if(!candidate||!reference||extra.length)throw Error('Usage')
 if(cmd==='compare'&&!output&&!flag){const r=await review(candidate,reference);console.log(JSON.stringify({status:r.matched?'no-known-deletion-conflict-not-activation':'blocked-known-deletions',knownDeletions:r.knownDeletions,missingMarkers:r.missingMarkers,visibleDeletedOriginals:r.visibleDeletedOriginals}));if(!r.matched)process.exitCode=2;return}
 if(cmd==='stage-reviewed'&&output&&flag==='--same-vault-latest-checkpoint-confirmed'){console.log(JSON.stringify(await stageReviewed(candidate,reference,output,true)));return}throw Error('Usage')
})().catch(()=>{console.error('Deletion review failed. Do not serve a restore directory. Check trusted same-vault snapshots, latest deletion cutoff, access and a new destination.');process.exitCode=1})
module.exports={review,stageReviewed}
