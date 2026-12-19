export const STORY_STYLES=['violet','ocean','rose','night','forest'] as const
export type StoryStyle=typeof STORY_STYLES[number]
export function storyStyle(url:string):StoryStyle{
 const match=url.match(/^jk:text:([a-z]+)$/)?.[1]
 return STORY_STYLES.includes(match as StoryStyle)?match as StoryStyle:'violet'
}
export function styledText(style:StoryStyle){return style==='violet'?'jk:text':'jk:text:'+style}
