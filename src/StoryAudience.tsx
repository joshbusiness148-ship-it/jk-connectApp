import {useEffect,useState} from 'react'
import {supabase} from './lib/supabase'
export type StoryAudienceValue={audience:'friends'|'selected'|'except'|'only_me';audience_ids:string[]}
type Friend={id:string;full_name?:string;username?:string}
export function StoryAudience({userId,value,onChange,onAvailable}:{userId:string;value:StoryAudienceValue;onChange:(v:StoryAudienceValue)=>void;onAvailable:(v:boolean)=>void}){
 const [available,setAvailable]=useState(false),[friends,setFriends]=useState<Friend[]>([])
 useEffect(()=>{let alive=true;void(async()=>{try{const check=await supabase!.rpc('jk_story_audience_ready');if(check.error||check.data!==true||!alive)return;setAvailable(true);onAvailable(true);const {data}=await supabase!.from('friend_requests').select('sender_id,receiver_id').eq('status','accepted').or(`sender_id.eq.${userId},receiver_id.eq.${userId}`);const ids=[...new Set((data||[]).map(x=>x.sender_id===userId?x.receiver_id:x.sender_id))];if(ids.length){const {data:p}=await supabase!.from('profiles').select('id,full_name,username').in('id',ids);if(alive)setFriends(p||[])}}catch{}})();return()=>{alive=false}},[userId])
 return <div className="jk-story-audience"><label>Who can see this update?<select value={available?value.audience:'friends'} disabled={!available} onChange={e=>onChange({audience:e.target.value as StoryAudienceValue['audience'],audience_ids:[]})}><option value="friends">My friends</option><option value="selected">Only selected friends</option><option value="except">Friends except…</option><option value="only_me">Only me</option></select></label>
 {available&&(value.audience==='selected'||value.audience==='except')&&<div className="jk-group-guest-list">{friends.map(f=><label key={f.id}><input type="checkbox" checked={value.audience_ids.includes(f.id)} onChange={e=>onChange({...value,audience_ids:e.target.checked?[...value.audience_ids,f.id]:value.audience_ids.filter(x=>x!==f.id)})}/>{f.full_name||f.username||'Friend'}</label>)}</div>}
 <small>{available?'Controls visibility in the My Day feed. Existing media links may still be public.':'My friends is active. Additional audience presets require the database security update.'}</small></div>
}
