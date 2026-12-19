export const TEXT_STORY='jk:text'
export type StoryKind='text'|'voice'|'video'|'image'
export function storyKind(url:unknown):StoryKind{
  if(url===TEXT_STORY||typeof url==='string'&&/^jk:text:(ocean|rose|night|forest)$/.test(url))return 'text'
  if(typeof url!=='string')return 'image'
  if(/-voice\.(webm|m4a|ogg|wav|mp3|aac|mp4)([?#]|$)/i.test(url)||/\.(m4a|ogg|wav|mp3|aac)([?#]|$)/i.test(url))return 'voice'
  if(/\.(mp4|webm|mov|m4v)([?#]|$)/i.test(url))return 'video'
  return 'image'
}
export function storyText(value:string){return value.trim().slice(0,1000)}
