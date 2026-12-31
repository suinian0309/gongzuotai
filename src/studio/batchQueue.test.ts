import {describe,test,expect} from 'vitest'
import {batchQueueCounts,cancelBatchJob,enqueueBatchJobs,getNextBatchJob,interruptBatchJob,maxBatchJobs,normalizeBatchQueue,recoverBatchQueue,removeBatchJob,retryBatchJob,settleBatchJob,startBatchJob,validBatchReference,type BatchJobInput} from './batchQueue'
const IMAGE='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+KDvGyAAAAABJRU5ErkJggg=='
const one:BatchJobInput={id:'one',kind:'image',prompt:'第一格',model:'image-model',target:{projectId:'p1',stageId:'s1',slotId:'slot-1',slotKind:'comic-panel',slotFingerprint:'sha256-example'},reference:IMAGE}
const two:BatchJobInput={id:'two',kind:'image',prompt:'第二格',model:'image-model',target:{projectId:'p1',slotId:'slot-2'},referenceWorkId:'work-1'}

describe('local persistent batch queue',()=>{
  test('explicit enqueue preserves local references and targets; round trips cleanly',()=>{
    const q=enqueueBatchJobs([], [one,two],100)
    expect(q.map(x=>x.status)).toEqual(['queued','queued'])
    expect(q[0].target).toEqual(one.target)
    expect(normalizeBatchQueue(JSON.parse(JSON.stringify(q)))).toEqual(q)
    expect(getNextBatchJob(q)?.id).toBe('one')
    expect(batchQueueCounts(q).queued).toBe(2)
  })
  test('one in flight; successful result is a local work pointer; queued next is not auto-started',()=>{
    let q=enqueueBatchJobs([], [one,two],100)
    q=startBatchJob(q,'one',101)
    expect(q[0].attempt).toBe(1)
    expect(getNextBatchJob(q)).toBeUndefined()
    expect(startBatchJob(q,'two',102)).toBe(q)
    q=settleBatchJob(q,'one',{workId:'result-1'},1,103)
    expect(q[0].result).toEqual({workId:'result-1'})
    expect(q[0].status).toBe('succeeded')
    expect(q[1].status).toBe('queued')
    expect(getNextBatchJob(q)?.id).toBe('two')
  })
  test('restart marks uncertain requests interrupted; stale callback cannot settle explicit retry',()=>{
    let q=startBatchJob(enqueueBatchJobs([], [one],100),'one',101)
    q=recoverBatchQueue(q,102)
    expect(q[0].status).toBe('interrupted')
    expect(interruptBatchJob(q,'one','late',1,103)).toBe(q)
    expect(getNextBatchJob(q)).toBeUndefined()
    expect(settleBatchJob(q,'one',{workId:'late'},1,103)).toBe(q)
    q=retryBatchJob(q,'one',104)
    expect(q[0].status).toBe('queued')
    q=startBatchJob(q,'one',105)
    expect(q[0].attempt).toBe(2)
    expect(interruptBatchJob(q,'one','expired attempt',1,106)).toBe(q)
    expect(interruptBatchJob(q,'one','connection timeout',2,106)[0].status).toBe('interrupted')
    expect(settleBatchJob(q,'one',{workId:'late'},1,106)).toBe(q)
    expect(settleBatchJob(q,'one',{workId:'new'},2,107)[0].result).toEqual({workId:'new'})
  })
  test('cancel only locally queued; failed history errors are bounded and redact URLs/credentials',()=>{
    let q=enqueueBatchJobs([], [one,two],100)
    q=cancelBatchJob(q,'two',101)
    expect(q[1].status).toBe('canceled')
    q=startBatchJob(q,'one',102)
    expect(cancelBatchJob(q,'one',103)).toBe(q)
    q=settleBatchJob(q,'one',{error:'HTTP 401 Bearer abc-secret api_key=xyz https://example.com/private'},1,104)
    expect(q[0].status).toBe('failed')
    expect(q[0].error).not.toContain('abc-secret')
    expect(q[0].error).not.toContain('xyz')
    expect(q[0].error).not.toContain('example.com')
    expect(removeBatchJob(q,'one')).toHaveLength(1)
    expect(retryBatchJob(q,'two',105)[1].status).toBe('queued')
  })
  test('invalid explicit materials reject atomically; remote, SVG and false raster not accepted',()=>{
    expect(validBatchReference(IMAGE)).toBe(true)
    for(const bad of ['https://example.com/img.png','data:image/svg+xml;base64,PHN2Zz4=','data:image/png;base64,PHNjcmlwdD5hPC9zY3JpcHQ+']){
      expect(validBatchReference(bad)).toBe(false)
      expect(()=>enqueueBatchJobs([], [one,{...two,referenceWorkId:undefined,reference:bad}])).toThrow()
    }
    expect(()=>enqueueBatchJobs([], [one,{...two,reference:IMAGE}])).toThrow()
    expect(()=>enqueueBatchJobs([], [{...one,target:{projectId:'p1',slotKind:'panel'}}])).toThrow()
    expect(()=>enqueueBatchJobs([], [{...one,kind:'video'}])).toThrow()
  })
  test('discard corrupt or duplicate persisted records and never persist unrecognized credential fields',()=>{
    const q=enqueueBatchJobs([], [one,two],100)
    const normalized=normalizeBatchQueue([{...q[0],apiKey:'secret'},{...q[0]}, {...q[1],referenceWorkId:'invalid url'}, {...q[1],status:'succeeded'}])
    expect(normalized).toEqual([q[0]])
    expect(JSON.stringify(normalized)).not.toContain('secret')
  })
  test('capacity and duplicate IDs are enforced before queue extension',()=>{
    const q=enqueueBatchJobs([],Array.from({length:maxBatchJobs},(_,i)=>({id:'x-'+i,kind:'chat',prompt:'文稿',model:'chat'})),100)
    expect(q).toHaveLength(maxBatchJobs)
    expect(()=>enqueueBatchJobs(q,[one],101)).toThrow()
    expect(()=>enqueueBatchJobs([], [one,one],100)).toThrow()
  })
})
