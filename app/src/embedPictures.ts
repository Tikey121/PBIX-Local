/** Optional HTTPS images for a self-contained Light file. Only URLs from
 * image fields already approved by the reader are supplied. Never inherit
 * credentials, follow redirects, or relax browser read permissions. */
const limit = 4 * 1024 * 1024
const budget = 24 * 1024 * 1024
type Progress = { signal: AbortSignal; progress: (done: number, total: number) => void }

// Decode SVG in image mode. Only pixels are carried into the report,
// never the source markup or any external document dependencies.
async function flattenSVG(source:Blob,signal:AbortSignal) {
  const url=URL.createObjectURL(source)
  const img=new Image()
  try {
    img.src=url
    await img.decode()
    signal.throwIfAborted()
    if(!img.naturalWidth||!img.naturalHeight)return
    const canvas=document.createElement('canvas')
    const scale=Math.min(2,1536/Math.max(img.naturalWidth,img.naturalHeight))
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale))
    canvas.height=Math.max(1,Math.round(img.naturalHeight*scale))
    const ctx=canvas.getContext('2d')
    if(!ctx)return
    ctx.drawImage(img,0,0,canvas.width,canvas.height)
    return await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/png'))
  }finally{URL.revokeObjectURL(url)}
}

async function readPicture(source:string, abort:AbortSignal, remaining:number) {
  const url=new URL(source)
  if(url.protocol!=='https:'||url.username||url.password||!remaining)return
  const signal=AbortSignal.any([abort,AbortSignal.timeout(10000)])
  const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',mode:'cors',signal})
  const mime=response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  const cap=Math.min(remaining,limit)
  if(!response.ok||!response.body||!mime||!/^image\/(png|gif|jpeg|webp|bmp|svg\+xml)$/.test(mime)
    ||Number(response.headers.get('content-length'))>cap){
    await response.body?.cancel()
    return
  }
  const reader=response.body.getReader()
  const chunks:BlobPart[]=[]
  let size=0
  for(;;){
    const {done,value}=await reader.read()
    if(done)break
    size+=value.byteLength
    if(size>cap){await reader.cancel();return}
    chunks.push(new Uint8Array(value))
  }
  if(!size)return
  const sourceBlob=new Blob(chunks,{type:mime})
  const blob=mime==='image/svg+xml'?await flattenSVG(sourceBlob,signal):sourceBlob
  if(!blob||!blob.size||blob.size>cap)return
  size=blob.size
  const image=await createImageBitmap(blob)
  image.close()
  const data=await new Promise<string>((resolve,reject)=>{
    const file=new FileReader()
    file.onload=()=>resolve(String(file.result))
    file.onerror=()=>reject(file.error)
    file.readAsDataURL(blob)
  })
  return {data,size}
}

export async function embedPictures(links:string[],task:Progress) {
  const sources=[...new Set(links)].slice(0,256)
  let cursor=0,done=0,remaining=budget
  const entries:[string,string][]=[]
  async function work(){
    while(cursor<sources.length&&remaining>0){
      task.signal.throwIfAborted()
      const url=sources[cursor++]
      try {
        const item=await readPicture(url,task.signal,remaining)
        if(item&&item.size<=remaining){
          remaining-=item.size
          entries.push([url,item.data])
        }
      }catch{
        task.signal.throwIfAborted()
        // The report is still usable if an optional image cannot be read.
      }
      task.progress(++done,sources.length)
    }
  }
  await Promise.all(Array.from({length:4},work))
  return entries
}
