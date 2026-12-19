import type {StorySummaries} from './storyActivity'
export type LikeAlert={storyId:string;likeCount:number;updates:number}
export type SeenLikes=Record<string,{latest:string;count:number}>
// Return one discreet notification for newly observed likes; keep counts per story.
export function nextLikeAlert(activity:StorySummaries,seen:SeenLikes){
  const changes=Object.entries(activity).filter(([id,value])=>value.latestLike&&(!seen[id]||value.latestLike>seen[id].latest||value.likeCount>seen[id].count))
  changes.sort((a,b)=>(b[1].latestLike||'').localeCompare(a[1].latestLike||''))
  const updated:SeenLikes={}
  for(const [id,value] of Object.entries(activity)){
    const last=seen[id]?.latest||''
    updated[id]={latest:value.latestLike&&value.latestLike>last?value.latestLike:last,count:value.likeCount}
  }
  const first=changes[0]
  return {seen:updated,alert:first?{storyId:first[0],likeCount:first[1].likeCount,updates:changes.length}:null}
}
