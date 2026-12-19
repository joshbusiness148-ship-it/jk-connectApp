// A finite, frozen play order. Opening your own updates never jumps to friends.
export type PlaybackStory = {id:string;user_id:string;created_at:string;expires_at:string}
export const PHOTO_DURATION_MS=7000
export function activeStory(story:PlaybackStory,now=Date.now()){
  return Date.parse(story.expires_at)>now
}
export function buildStoryQueue<T extends PlaybackStory>(stories:T[],owner:string,self:string,now=Date.now()):T[]{
  const active=stories.filter(s=>activeStory(s,now))
  const owners=[...new Set(active.filter(s=>s.user_id!==self).map(s=>s.user_id))]
  const order=owner===self?[self]:owners.slice(owners.indexOf(owner)).filter(()=>owners.includes(owner))
  return order.flatMap(id=>active.filter(s=>s.user_id===id).sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at)))
}
export function nextStoryIndex(queue:PlaybackStory[],index:number,dir:number,now=Date.now()){
  for(let i=index+dir;i>=0&&i<queue.length;i+=dir)if(activeStory(queue[i],now))return i
  return -1
}
export function storyGesture(dx:number,dy:number,elapsed:number,x:number,width:number){
  if(dy>60&&dy>Math.abs(dx)*1.2)return 'close'
  if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.15)return dx<0?'next':'previous'
  if(elapsed>=230||Math.abs(dx)>12||Math.abs(dy)>12)return 'resume'
  return x<width/2?'previous':'next'
}
