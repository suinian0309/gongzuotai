// Test-only DNS for the reserved .test two-service fixture. No system resolver,
// hosts changes, arbitrary name, wildcard or non-loopback address is accepted.
'use strict'
const {webSession}=require('./web-account-routes.cjs')
function fixturePair(origin,issuer){
 const a=webSession.canonicalOrigin(origin),b=webSession.canonicalOrigin(issuer)
 if(!a||!b||!a.port||!b.port||a.origin===b.origin)return false
 if(a.hostname==='studio.fixture.test'&&b.hostname==='issuer.fixture.test')return 'dns'
 if(['127.0.0.1','localhost'].includes(a.hostname)&&['127.0.0.1','localhost'].includes(b.hostname))return 'loopback'
 return false
}
function fixtureLookup(host,options,callback){
 if(!['studio.fixture.test','issuer.fixture.test'].includes(host)){callback(Error('Unknown reserved fixture hostname'));return}
 const value={address:'127.0.0.1',family:4};if(options?.all)callback(null,[value]);else callback(null,value.address,value.family)
}
module.exports={fixturePair,fixtureLookup}
