// The worker's inner search is synchronous. Termination interrupts it even
// when an analysis iteration would run too long to service a stop message.
export class Izzy{
  constructor(failure){this.failure=failure}
  cancel(){
    if(!this.job)return
    this.job=null
    this.worker.terminate()
    this.worker=null
  }
  search(job){
    this.cancel()
    const worker=this.worker??=new Worker(new URL('./worker.mjs',import.meta.url),{type:'module'})
    this.job=job
    worker.onerror=e=>{if(this.job===job)this.failure(e)}
    worker.onmessage=({data})=>{
      if(this.job!==job)return
      if(data.done){
        this.job=null
        job.finish?.(data.move)
      }else if(job.lines)job.lines(data.depth,data.batch)
      else job.update(data.batch[0].ev)
    }
    worker.postMessage({moves:job.moves,ms:job.ms,count:job.lines?job.count:1})
  }
}
