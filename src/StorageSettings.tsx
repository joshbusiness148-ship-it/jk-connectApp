import {DeviceMediaSettings} from './DeviceMedia'
import {useState} from 'react'
import {Database, ShieldCheck, ImageDown, HardDrive} from 'lucide-react'
import {formatBytes,readUploadStats,resetUploadStats} from './lib/mediaStorage'

export function StorageSettings({userId}:{userId:string}){
  const [stats,setStats]=useState(()=>readUploadStats(userId))
  return <section className="jk-storage-card">
    <header><span className="jk-feature-icon"><HardDrive size={22}/></span><div><h3>Storage &amp; privacy</h3><p>Manage data use and understand where your files go.</p></div></header>
    <div className="jk-storage-stats"><div><small>Uploaded from this device</small><strong>{formatBytes(stats.uploadedBytes)}</strong></div><div><small>Photo data saved</small><strong>{formatBytes(Math.max(0,stats.originalBytes-stats.uploadedBytes))}</strong></div><div><small>Files uploaded</small><strong>{stats.files}</strong></div></div>
    <p className="jk-detail">These are local upload totals since this update, not your server quota or current stored files.</p>
    <DeviceMediaSettings userId={userId}/><div className="jk-storage-note"><ImageDown size={19}/><div><b>Smart photo uploads</b><p>Large JPEG photos are compressed when possible. Video and audio keep their original quality. Uploads are limited to 50 MB per chat or My Day file, and 5 MB per profile picture.</p></div></div>
    <div className="jk-storage-note"><Database size={19}/><div><b>Current storage: Supabase</b><p>Messages and media still use your existing storage. Cloudflare R2 is not active, so this update does not add a storage subscription.</p></div></div>
    <div className="jk-storage-note"><ShieldCheck size={19}/><div><b>Privacy information</b><p>Existing media uses public file URLs. Anyone with those links may access the files. Chats are not end-to-end encrypted. My Day expiration hides an update but does not guarantee file deletion.</p></div></div>
    <button type="button" className="small-action" onClick={()=>{resetUploadStats(userId);setStats(readUploadStats(userId))}}>Reset device counters</button>
  </section>
}
