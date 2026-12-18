export const wallpaperKey=(userId:string)=>'jk-chat-wallpaper:'+userId
export function readWallpaper(userId:string){
  try{return localStorage.getItem(wallpaperKey(userId))||''}catch{return ''}
}
export async function saveWallpaper(file:File,userId:string){
  if(!file.type.startsWith('image/'))throw Error('Choose an image for the chat background.')
  const url=URL.createObjectURL(file)
  try{
    const img=new Image()
    await new Promise<void>((resolve,reject)=>{img.onload=()=>resolve();img.onerror=()=>reject(Error('This image could not be opened. Choose a different photo.'));img.src=url})
    const ratio=Math.min(1,1280/Math.max(img.naturalWidth,img.naturalHeight))
    const canvas=document.createElement('canvas')
    canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio))
    const ctx=canvas.getContext('2d');if(!ctx)throw Error('Your browser could not prepare the photo.')
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height)
    const value=canvas.toDataURL('image/jpeg',.76)
    try{localStorage.setItem(wallpaperKey(userId),value)}catch{throw Error('Not enough browser storage to save the photo. Try a different image.')}
    return value
  }finally{URL.revokeObjectURL(url)}
}
