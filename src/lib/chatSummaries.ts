export type PreviewMessage = {
  id: string
  sender_id: string
  created_at: string
  body?: string | null
  image_url?: string | null
  video_url?: string | null
  audio_url?: string | null
}
export type ChatSummary = { messageId:string; preview: string; createdAt: string; senderId: string }

export function summarizeChat(rows: PreviewMessage[], hidden: ReadonlySet<string>, userId: string): ChatSummary | undefined {
  const latest = rows.filter(row => !hidden.has(row.id)).sort((a,b) => Date.parse(b.created_at)-Date.parse(a.created_at))[0]
  if (!latest) return undefined
  const body = latest.body?.trim()
  const media = latest.audio_url ? 'Voice message' : latest.video_url ? 'Video' : latest.image_url ? 'Photo' : ''
  const description = body && body !== '[media]' && body !== '[voice]' ? body : media || 'Message'
  return {messageId:latest.id,preview: (latest.sender_id === userId ? 'You: ' : '') + description, createdAt: latest.created_at, senderId: latest.sender_id}
}

export function sortChats<T extends {id:string; full_name?:string|null; username?:string|null}>(friends: T[], summaries: Record<string, ChatSummary>): T[] {
  return [...friends].sort((a,b) => {
    const at = summaries[a.id] ? Date.parse(summaries[a.id].createdAt) : 0
    const bt = summaries[b.id] ? Date.parse(summaries[b.id].createdAt) : 0
    return bt-at || (a.full_name || a.username || '').localeCompare(b.full_name || b.username || '')
  })
}
