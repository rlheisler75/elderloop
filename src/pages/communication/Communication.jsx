// src/pages/communication/Communication.jsx
import { useState, useEffect, useRef } from 'react'
import { RichBody, RichTextEditor } from '../../components/RichText'
import { htmlToText } from '../../lib/richText'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { useTierAccess } from '../../hooks/useTierAccess'
import BroadcastPanel from './BroadcastPanel'
import AiMessageWriter from '../../components/communication/AiMessageWriter'
import SignageScreens from '../../components/communication/SignageScreens'
import ScreenPicker from '../../components/communication/ScreenPicker'
import {
  Plus, Pin, Cake, Star, Calendar, CloudSun,
  Church, UtensilsCrossed, Bell, Megaphone,
  X, Edit2, Trash2, Search, Monitor, Clock,
  Image, Palette, Upload, Send, Film
} from 'lucide-react'
import { VideoPlayer, VIDEO_LAYOUTS, VIDEO_EVERY, VIDEO_MAX_MB, youtubeId } from '../../components/communication/SignageVideo'

const CATEGORIES = [
  { key: 'general',            label: 'General',            icon: Megaphone,       color: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700' },
  { key: 'birthday',           label: 'Birthday',           icon: Cake,            color: 'bg-pink-50 text-pink-600 border-pink-200 dark:bg-pink-950/50 dark:text-pink-400 dark:border-pink-800' },
  { key: 'resident_spotlight', label: 'Resident Spotlight', icon: Star,            color: 'bg-yellow-50 text-yellow-600 border-yellow-200 dark:bg-yellow-950/50 dark:text-yellow-400 dark:border-yellow-800' },
  { key: 'event',              label: 'Event',              icon: Calendar,        color: 'bg-blue-50 text-blue-600 border-blue-200 dark:bg-blue-950/50 dark:text-blue-400 dark:border-blue-800' },
  { key: 'weather',            label: 'Weather',            icon: CloudSun,        color: 'bg-sky-50 text-sky-600 border-sky-200 dark:bg-sky-950/50 dark:text-sky-400 dark:border-sky-800' },
  { key: 'chapel',             label: 'Chapel',             icon: Church,          color: 'bg-purple-50 text-purple-600 border-purple-200 dark:bg-purple-950/50 dark:text-purple-400 dark:border-purple-800' },
  { key: 'menu',               label: 'Menu',               icon: UtensilsCrossed, color: 'bg-green-50 text-green-600 border-green-200 dark:bg-green-950/50 dark:text-green-400 dark:border-green-800' },
  { key: 'alert',              label: 'Alert',              icon: Bell,            color: 'bg-red-50 text-red-600 border-red-200 dark:bg-red-950/50 dark:text-red-400 dark:border-red-800' },
]

const BG_PRESETS = [
  { label: 'Category Default', value: '' },
  { label: 'Navy',        value: '#0a406b' },
  { label: 'Forest',      value: '#1a3a2a' },
  { label: 'Burgundy',    value: '#5a1a2a' },
  { label: 'Slate',       value: '#1e293b' },
  { label: 'Charcoal',    value: '#1c1917' },
  { label: 'Midnight',    value: '#0f172a' },
  { label: 'Plum',        value: '#3b1a5a' },
  { label: 'Custom',      value: 'custom' },
]

const getCat      = (key) => CATEGORIES.find(c => c.key === key) || CATEGORIES[0]
const toDateInput = (iso) => iso ? iso.split('T')[0] : ''
const today       = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` }
const isScheduled = (item) => item.starts_at && new Date(item.starts_at) > new Date()
const isExpired   = (item) => item.expires_at && new Date(item.expires_at) < new Date()

// ── Announcement Card ──────────────────────────────────────────
function AnnouncementCard({ item, canEdit, canDelete, onEdit, onDelete }) {
  const cat = getCat(item.category)
  const Icon = cat.icon
  const scheduled = isScheduled(item)
  const expired   = isExpired(item)

  return (
    <div className={`bg-white dark:bg-slate-900 rounded-2xl border shadow-sm p-5 flex gap-4 transition-all hover:shadow-md
      ${expired ? 'opacity-50' : ''}
      ${scheduled ? 'border-dashed border-amber-300 dark:border-amber-800 bg-amber-50/30 dark:bg-amber-950/20' : item.pinned ? 'border-amber-200 dark:border-amber-900/50 bg-amber-50/20 dark:bg-amber-950/10' : 'border-slate-100 dark:border-slate-800'}`}>
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${cat.color}`}>
        <Icon size={18} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            {item.pinned && <Pin size={12} className="text-amber-500 fill-amber-400 flex-shrink-0" />}
            {scheduled && <span className="text-[10px] bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 px-1.5 py-0.5 rounded-full font-semibold">Scheduled</span>}
            {expired   && <span className="text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 px-1.5 py-0.5 rounded-full font-semibold">Expired</span>}
            <h3 className="font-semibold text-slate-800 dark:text-slate-100 text-sm">{item.title}</h3>
          </div>
          {(canEdit || canDelete) && (
            <div className="flex items-center gap-1 flex-shrink-0">
              {canEdit && (
                <button onClick={() => onEdit(item)}
                  className="p-1.5 text-slate-400 hover:text-brand-600 rounded-lg hover:bg-brand-50 transition-colors">
                  <Edit2 size={14} />
                </button>
              )}
              {canDelete && (
                <button onClick={() => onDelete(item.id)}
                  className="p-1.5 text-slate-400 hover:text-red-500 rounded-lg hover:bg-red-50 transition-colors">
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          )}
        </div>
        {item.body && <RichBody value={item.body} className="text-slate-600 dark:text-slate-300 text-sm mt-1.5 leading-relaxed" />}
        {item.image_url && (
          <img src={item.image_url} alt="" className="mt-3 rounded-xl w-full max-h-48 object-cover border border-slate-100 dark:border-slate-800" />
        )}
        <div className="flex items-center gap-3 mt-2 text-xs text-slate-400 flex-wrap">
          <span>Created {new Date(item.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
          {item.expires_at && <span>Expires {new Date(item.expires_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>}
          {item.profiles && <span>by {item.profiles.first_name} {item.profiles.last_name}</span>}
        </div>
      </div>
    </div>
  )
}

// ── Announcement Modal ─────────────────────────────────────────
function AnnouncementModal({ item, onClose, onSave }) {
  const { organization, user } = useAuth()
  const fileRef = useRef()
  const [form, setForm] = useState({
    title:      item?.title     || '',
    body:       item?.body      || '',
    category:   item?.category  || 'general',
    pinned:     item?.pinned    || false,
    starts_at:  item?.starts_at  ? toDateInput(item.starts_at)  : today(),
    expires_at: item?.expires_at ? toDateInput(item.expires_at) : '',
    bg_custom:  item?.bg_custom  || '',
    image_url:  item?.image_url  || '',
    signage_screen_ids: item?.signage_screen_ids || [],
    video_url:    item?.video_url    || '',
    video_kind:   item?.video_kind   || '',
    video_layout: item?.video_layout || 'full',
    video_every:  item?.video_every  || 1,
    video_sound:  !!item?.video_sound,
  })
  const videoRef = useRef()
  const [videoSource, setVideoSource] = useState(item?.video_kind === 'youtube' ? 'youtube' : 'upload')
  const [youtubeText, setYoutubeText] = useState(item?.video_kind === 'youtube' ? item.video_url : '')
  const [videoUploading, setVideoUploading] = useState(false)
  const [bgMode, setBgMode]             = useState(item?.bg_custom ? (BG_PRESETS.find(p => p.value === item.bg_custom) ? item.bg_custom : 'custom') : '')
  const [customHex, setCustomHex]       = useState(item?.bg_custom || '#0a406b')
  const [imagePreview, setImagePreview] = useState(item?.image_url || '')
  const [uploading, setUploading]       = useState(false)
  const [saving, setSaving]             = useState(false)
  const [error, setError]               = useState('')

  // Use setField to avoid minifier collisions
  const setField = (key, val) => setForm(f => ({ ...f, [key]: val }))

  const handleBgSelect = (val) => {
    setBgMode(val)
    setField('bg_custom', val === 'custom' ? customHex : val)
  }

  const handleCustomHex = (hex) => {
    setCustomHex(hex)
    setField('bg_custom', hex)
  }

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    setError('')
    const ext  = file.name.split('.').pop()
    const path = `${user.id}/${Date.now()}.${ext}`
    const { error: upErr } = await supabase.storage.from('announcement-images').upload(path, file)
    if (upErr) { setError('Image upload failed: ' + upErr.message); setUploading(false); return }
    const { data } = supabase.storage.from('announcement-images').getPublicUrl(path)
    setField('image_url', data.publicUrl)
    setImagePreview(data.publicUrl)
    setUploading(false)
  }

  const removeImage = () => { setField('image_url', ''); setImagePreview('') }

  const handleVideoUpload = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!['video/mp4', 'video/webm', 'video/quicktime'].includes(file.type)) { setError('Video must be an MP4, WebM or MOV file'); return }
    if (file.size > VIDEO_MAX_MB * 1024 * 1024) { setError(`Video is over ${VIDEO_MAX_MB} MB. Trim it or use a YouTube link.`); return }
    setVideoUploading(true)
    setError('')
    const ext  = (file.name.split('.').pop() || 'mp4').toLowerCase()
    const path = `${organization.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
    const { error: upErr } = await supabase.storage.from('signage-videos').upload(path, file, { contentType: file.type })
    if (upErr) { setError('Video upload failed: ' + upErr.message); setVideoUploading(false); return }
    const { data } = supabase.storage.from('signage-videos').getPublicUrl(path)
    setForm(f => ({ ...f, video_url: data.publicUrl, video_kind: 'upload' }))
    setVideoUploading(false)
  }

  const applyYoutube = (text) => {
    setYoutubeText(text)
    const id = youtubeId(text)
    setForm(f => ({ ...f, video_url: id ? `https://www.youtube.com/watch?v=${id}` : '', video_kind: id ? 'youtube' : '' }))
  }

  const removeVideo = () => { setForm(f => ({ ...f, video_url: '', video_kind: '' })); setYoutubeText('') }

  const handleSave = async () => {
    if (!form.title.trim()) { setError('Title is required'); return }
    if (form.expires_at && form.starts_at && form.expires_at < form.starts_at) {
      setError('Expiration date must be after the post date'); return
    }
    if (videoSource === 'youtube' && youtubeText.trim() && !form.video_url) {
      setError("That doesn't look like a YouTube link"); return
    }
    setSaving(true)
    const payload = {
      video_url:       form.video_url  || null,
      video_kind:      form.video_url ? form.video_kind : null,
      video_layout:    form.video_layout,
      video_every:     Number(form.video_every) || 1,
      video_sound:     !!(form.video_url && form.video_sound),
      title:           form.title.trim(),
      body:            htmlToText(form.body).trim() ? form.body.trim() : null,
      category:        form.category,
      pinned:          form.pinned,
      starts_at:       form.starts_at || new Date().toISOString(),
      expires_at:      form.expires_at || null,
      bg_custom:       form.bg_custom  || null,
      image_url:       form.image_url  || null,
      signage_screen_ids: form.signage_screen_ids,
      organization_id: organization.id,
      updated_at:      new Date().toISOString(),
    }
    let err
    if (item?.id) {
      ({ error: err } = await supabase.from('announcements').update(payload).eq('id', item.id))
    } else {
      ({ error: err } = await supabase.from('announcements').insert({ ...payload, is_active: true }))
    }
    if (err) { setError(err.message); setSaving(false); return }
    onSave()
  }

  const isScheduledPost = form.starts_at && form.starts_at > today()

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 sticky top-0 bg-white dark:bg-slate-900 rounded-t-2xl z-10">
          <h2 className="font-display font-semibold text-slate-800 dark:text-slate-100">{item ? 'Edit Announcement' : 'New Announcement'}</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><X size={20} /></button>
        </div>

        <div className="px-6 py-5 space-y-5">
          {error && <div className="px-4 py-2 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg text-red-700 dark:text-red-400 text-sm">{error}</div>}

          <AiMessageWriter kind="announcement" audience="board"
            title={form.title} body={htmlToText(form.body)} category={form.category}
            onApply={({ title, body, category }) => setForm(f => ({ ...f, title, body, category: category || f.category }))} />

          {/* Title */}
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Title *</label>
            <input value={form.title} onChange={e => setField('title', e.target.value)}
              className="w-full px-4 py-2.5 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
              placeholder="Announcement title" />
          </div>

          {/* Category */}
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Category</label>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
              {CATEGORIES.map(cat => {
                const Icon = cat.icon
                return (
                  <button key={cat.key} onClick={() => setField('category', cat.key)}
                    className={`flex flex-col items-center gap-1 p-2 rounded-xl border text-xs font-medium transition-all
                      ${form.category === cat.key ? cat.color + ' ring-2 ring-offset-1 ring-brand-400' : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600'}`}>
                    <Icon size={16} /><span className="leading-tight text-center">{cat.label}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Body */}
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Message</label>
            <RichTextEditor value={form.body} onChange={v => setField('body', v)}
              placeholder="Optional message. Line breaks, spacing, bold, lists and sizes show on the screens and portals." />
          </div>

          {/* Photo Upload */}
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2 flex items-center gap-1.5">
              <Image size={14} /> Photo
            </label>
            {imagePreview ? (
              <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700">
                <img src={imagePreview} alt="Preview" className="w-full h-40 object-cover" />
                <button onClick={removeImage}
                  className="absolute top-2 right-2 p-1.5 bg-black/60 hover:bg-black/80 text-white rounded-lg transition-colors">
                  <X size={14} />
                </button>
              </div>
            ) : (
              <button onClick={() => fileRef.current.click()} disabled={uploading}
                className="w-full h-28 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl flex flex-col items-center justify-center gap-2 text-slate-400 hover:border-brand-400 hover:text-brand-500 transition-colors">
                {uploading
                  ? <><div className="w-5 h-5 border-2 border-brand-400 border-t-transparent rounded-full animate-spin" /><span className="text-xs">Uploading...</span></>
                  : <><Upload size={20} /><span className="text-xs font-medium">Click to upload photo</span><span className="text-xs">JPG, PNG, GIF up to 5MB</span></>
                }
              </button>
            )}
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
          </div>

          {/* Video (signage screens) */}
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2 flex items-center gap-1.5">
              <Film size={14} /> Video <span className="text-slate-400 font-normal">(TV slideshow screens)</span>
            </label>
            {form.video_url ? (
              <div className="space-y-3">
                <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-black">
                  <VideoPlayer preview announcement={{ id: 'preview', video_url: form.video_url, video_kind: form.video_kind }}
                    className="w-full aspect-video" />
                  <button onClick={removeVideo} title="Remove video"
                    className="absolute top-2 right-2 p-1.5 bg-black/60 hover:bg-black/80 text-white rounded-lg transition-colors">
                    <X size={14} />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Where it plays</label>
                    <select value={form.video_layout} onChange={e => setField('video_layout', e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500">
                      {VIDEO_LAYOUTS.map(l => <option key={l.key} value={l.key}>{l.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">How often</label>
                    <select value={form.video_every} onChange={e => setField('video_every', Number(e.target.value))}
                      className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500">
                      {VIDEO_EVERY.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
                    </select>
                  </div>
                </div>
                <label className="flex items-start gap-2 text-sm text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input type="checkbox" checked={!!form.video_sound} onChange={e => setField('video_sound', e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500" />
                  <span>
                    Play with sound
                    <span className="block text-xs text-slate-400">
                      Only on screens set up to allow sound (see the Digital Signage TVs training guide). Other screens still play it with the sound off.
                    </span>
                  </span>
                </label>
                <p className="text-xs text-slate-400">
                  {form.video_sound ? 'The slide' : 'Plays with the sound off, and the slide'} stays up until the clip ends (5 minutes at most).
                  {form.video_layout !== 'full' && form.image_url && ' The video takes the photo’s place on the slide.'}
                  {' '}On other times through the slideshow, the announcement shows without the video.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
                  {[['upload', 'Upload a clip'], ['youtube', 'YouTube link']].map(([k, l]) => (
                    <button key={k} onClick={() => setVideoSource(k)}
                      className={`px-3 py-1 text-xs font-medium rounded-md ${videoSource === k ? 'bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100 shadow-sm' : 'text-slate-500'}`}>
                      {l}
                    </button>
                  ))}
                </div>
                {videoSource === 'upload' ? (
                  <button onClick={() => videoRef.current.click()} disabled={videoUploading}
                    className="w-full h-24 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl flex flex-col items-center justify-center gap-1.5 text-slate-400 hover:border-brand-400 hover:text-brand-500 transition-colors">
                    {videoUploading
                      ? <><div className="w-5 h-5 border-2 border-brand-400 border-t-transparent rounded-full animate-spin" /><span className="text-xs">Uploading video...</span></>
                      : <><Upload size={20} /><span className="text-xs font-medium">Click to upload a short clip</span><span className="text-xs">MP4, WebM or MOV up to {VIDEO_MAX_MB} MB</span></>
                    }
                  </button>
                ) : (
                  <input value={youtubeText} onChange={e => applyYoutube(e.target.value)}
                    placeholder="https://www.youtube.com/watch?v=…"
                    className="w-full px-4 py-2.5 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                )}
                {videoSource === 'youtube' && youtubeText.trim() && !form.video_url && (
                  <p className="text-xs text-red-500">That doesn't look like a YouTube link.</p>
                )}
                <input ref={videoRef} type="file" accept="video/mp4,video/webm,video/quicktime" className="hidden" onChange={handleVideoUpload} />
              </div>
            )}
          </div>

          {/* Background Color */}
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2 flex items-center gap-1.5">
              <Palette size={14} /> Background Color <span className="text-slate-400 font-normal">(signage display)</span>
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {BG_PRESETS.map(preset => (
                <button key={preset.value} onClick={() => handleBgSelect(preset.value)}
                  className={`px-2 py-2 rounded-lg border text-xs font-medium transition-all flex items-center gap-1.5
                    ${bgMode === preset.value ? 'ring-2 ring-brand-500 border-brand-400' : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'}`}>
                  {preset.value && preset.value !== 'custom'
                    ? <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: preset.value }} />
                    : preset.value === 'custom'
                    ? <Palette size={10} className="flex-shrink-0" />
                    : <span className="w-3 h-3 rounded-full flex-shrink-0 bg-gradient-to-br from-pink-400 to-purple-400" />
                  }
                  {preset.label}
                </button>
              ))}
            </div>
            {bgMode === 'custom' && (
              <div className="mt-2 flex items-center gap-3">
                <input type="color" value={customHex} onChange={e => handleCustomHex(e.target.value)}
                  className="w-10 h-10 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer" />
                <input type="text" value={customHex} onChange={e => handleCustomHex(e.target.value)}
                  className="flex-1 px-3 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand-500"
                  placeholder="#000000" />
              </div>
            )}
          </div>

          {/* Schedule */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Post Date</label>
              <input type="date" value={form.starts_at} onChange={e => setField('starts_at', e.target.value)}
                className="w-full px-3 py-2.5 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Expiration Date <span className="text-slate-400 font-normal">(optional)</span></label>
              <input type="date" value={form.expires_at} onChange={e => setField('expires_at', e.target.value)}
                className="w-full px-3 py-2.5 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
            </div>
          </div>

          {isScheduledPost && (
            <div className="flex items-center gap-2 px-3 py-2 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-lg">
              <Clock size={14} className="text-amber-500 flex-shrink-0" />
              <p className="text-xs text-amber-700 dark:text-amber-400">
                Hidden until <strong>{new Date(form.starts_at).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</strong>
              </p>
            </div>
          )}

          {/* Pin */}
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={form.pinned} onChange={e => setField('pinned', e.target.checked)}
              className="w-4 h-4 rounded text-brand-600" />
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Pin to top of board</span>
          </label>

          <ScreenPicker value={form.signage_screen_ids} onChange={v => setField('signage_screen_ids', v)} />
        </div>

        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-3 sticky bottom-0 bg-white dark:bg-slate-900 rounded-b-2xl">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-medium">Cancel</button>
          <button onClick={handleSave} disabled={saving || uploading || videoUploading}
            className="px-5 py-2 bg-brand-600 hover:bg-brand-700 disabled:bg-brand-300 text-white text-sm font-medium rounded-lg transition-colors">
            {saving ? 'Saving...' : isScheduledPost ? 'Schedule Announcement' : item ? 'Save Changes' : 'Post Announcement'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Main Communication Page ────────────────────────────────────
export default function Communication() {
  const { profile, organization, hasAnyDepartmentLevel } = useAuth()
  const [announcements, setAnnouncements] = useState([])
  const [loading, setLoading]             = useState(true)
  const [search, setSearch]               = useState('')
  const [filterCat, setFilterCat]         = useState('all')
  const [showScheduled, setShowScheduled] = useState(false)
  const [showModal, setShowModal]         = useState(false)
  const [editItem, setEditItem]           = useState(null)
  const [showScreens, setShowScreens]     = useState(false)

  // ── Tab state ──────────────────────────────────────────────
  const [activeTab, setActiveTab] = useState('announcements')

  // Only Supervisor+ (any department) and the NHA post or edit community
  // announcements (20260930_access_tiers_remaining_modules.sql)
  const tierAccess = useTierAccess('communication')
  const canPost    = tierAccess.anySupervisor
  const canEditOwn = tierAccess.anySupervisor
  const canDelete  = hasAnyDepartmentLevel('supervisor')
  const canEditAll = hasAnyDepartmentLevel('supervisor')

  // Only org admins or someone who supervises/manages at least one department see the Broadcast tab
  const canSeeBroadcast = hasAnyDepartmentLevel('supervisor')
  // Same for the Digital Signage screen list: staff-level employees don't see it
  const canSeeSignage = hasAnyDepartmentLevel('supervisor')

  useEffect(() => { fetchAnnouncements() }, [organization])

  async function fetchAnnouncements() {
    if (!organization) return
    setLoading(true)
    const { data } = await supabase
      .from('announcements')
      .select('*, profiles(first_name, last_name)')
      .eq('organization_id', organization.id)
      .eq('is_active', true)
      .order('pinned', { ascending: false })
      .order('starts_at', { ascending: false })
    setAnnouncements(data || [])
    setLoading(false)
  }

  async function handleDelete(id) {
    if (!confirm('Delete this announcement?')) return
    await supabase.from('announcements').update({ is_active: false }).eq('id', id)
    fetchAnnouncements()
  }

  const handleEdit = (item) => { setEditItem(item); setShowModal(true) }
  const handleNew  = () => { setEditItem(null); setShowModal(true) }
  const handleSave = () => { setShowModal(false); fetchAnnouncements() }

  const live      = announcements.filter(a => !isScheduled(a))
  const scheduled = announcements.filter(a =>  isScheduled(a))

  const applyFilters = (list) => list.filter(a => {
    const matchSearch = !search || a.title.toLowerCase().includes(search.toLowerCase()) || htmlToText(a.body).toLowerCase().includes(search.toLowerCase())
    const matchCat    = filterCat === 'all' || a.category === filterCat
    return matchSearch && matchCat
  })

  const filteredLive      = applyFilters(live)
  const filteredScheduled = applyFilters(scheduled)
  const pinnedLive        = filteredLive.filter(a => a.pinned)
  const regularLive       = filteredLive.filter(a => !a.pinned)

  return (
    <div className="max-w-4xl mx-auto">

      {/* Page header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-800 dark:text-slate-100">Communication</h1>
          <p className="text-slate-500 text-sm mt-0.5">Announcements, events, and community updates</p>
        </div>
        {activeTab === 'announcements' && (
          <div className="flex items-center gap-2 flex-wrap">
            {canSeeSignage && (
            <button onClick={() => setShowScreens(true)}
              className="flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-brand-600 hover:border-brand-300 rounded-xl text-xs sm:text-sm font-medium transition-colors">
              <Monitor size={16} /> Digital Signage
            </button>
            )}
            {canPost && (
              <button onClick={handleNew}
                className="flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-xs sm:text-sm font-medium transition-colors">
                <Plus size={16} /> New Announcement
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── Tab bar — only show if user has broadcast access ── */}
      {canSeeBroadcast && (
        <div className="flex gap-1 mb-6 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl w-fit">
          <button
            onClick={() => setActiveTab('announcements')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              activeTab === 'announcements' ? 'bg-white dark:bg-slate-900 text-brand-700 dark:text-brand-400 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
            }`}
          >
            <Megaphone size={15} /> Announcements
          </button>
          <button
            onClick={() => setActiveTab('broadcast')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              activeTab === 'broadcast' ? 'bg-white dark:bg-slate-900 text-brand-700 dark:text-brand-400 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
            }`}
          >
            <Send size={15} /> Broadcast Messages
          </button>
        </div>
      )}

      {/* ── Broadcast tab ── */}
      {activeTab === 'broadcast' && <BroadcastPanel isStarter={organization?.plan === 'starter'} />}

      {/* ── Announcements tab (original content, fully intact) ── */}
      {activeTab === 'announcements' && (
        <>
          {/* Filters */}
          <div className="flex flex-wrap items-center gap-2 mb-5">
            <div className="relative flex-1 min-w-48">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search announcements..."
                className="w-full pl-9 pr-4 py-2 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
            </div>
            <div className="flex gap-1.5 flex-wrap">
              <button onClick={() => setFilterCat('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${filterCat === 'all' ? 'bg-brand-600 text-white' : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-brand-300'}`}>
                All
              </button>
              {CATEGORIES.map(cat => {
                const Icon = cat.icon
                return (
                  <button key={cat.key} onClick={() => setFilterCat(cat.key)}
                    className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${filterCat === cat.key ? 'bg-brand-600 text-white' : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-brand-300'}`}>
                    <Icon size={12} />{cat.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Scheduled banner */}
          {canPost && filteredScheduled.length > 0 && (
            <button onClick={() => setShowScheduled(s => !s)}
              className="w-full flex items-center justify-between px-4 py-3 mb-4 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl text-sm text-amber-700 dark:text-amber-400 font-medium hover:bg-amber-100 dark:hover:bg-amber-950/50 transition-colors">
              <div className="flex items-center gap-2">
                <Clock size={15} />
                <span>{filteredScheduled.length} scheduled announcement{filteredScheduled.length > 1 ? 's' : ''} waiting to post</span>
              </div>
              <span className="text-xs">{showScheduled ? 'Hide' : 'Show'}</span>
            </button>
          )}

          {showScheduled && filteredScheduled.length > 0 && (
            <div className="mb-6 space-y-3">
              <div className="text-xs font-semibold text-amber-600 uppercase tracking-wide flex items-center gap-2">
                <Clock size={13} /> Scheduled
              </div>
              {filteredScheduled.map(a => (
                <AnnouncementCard key={a.id} item={a}
                  canEdit={canEditAll || (canEditOwn && a.created_by === profile?.id)}
                  canDelete={canDelete} onEdit={handleEdit} onDelete={handleDelete} />
              ))}
            </div>
          )}

          {loading ? (
            <div className="text-center py-16 text-slate-400">Loading announcements...</div>
          ) : filteredLive.length === 0 ? (
            <div className="text-center py-16 text-slate-400">
              <Megaphone size={40} className="mx-auto mb-3 opacity-30" />
              <p className="font-display text-lg">No announcements yet</p>
              {canPost && <p className="text-sm mt-1">Click "New Announcement" to post the first one.</p>}
            </div>
          ) : (
            <div className="space-y-6">
              {pinnedLive.length > 0 && (
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <Pin size={14} className="text-brand-500" />
                    <span className="text-xs font-semibold text-brand-600 uppercase tracking-wide">Pinned</span>
                  </div>
                  <div className="space-y-3">
                    {pinnedLive.map(a => (
                      <AnnouncementCard key={a.id} item={a}
                        canEdit={canEditAll || (canEditOwn && a.created_by === profile?.id)}
                        canDelete={canDelete} onEdit={handleEdit} onDelete={handleDelete} />
                    ))}
                  </div>
                </div>
              )}
              {regularLive.length > 0 && (
                <div>
                  {pinnedLive.length > 0 && <div className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-3">Recent</div>}
                  <div className="space-y-3">
                    {regularLive.map(a => (
                      <AnnouncementCard key={a.id} item={a}
                        canEdit={canEditAll || (canEditOwn && a.created_by === profile?.id)}
                        canDelete={canDelete} onEdit={handleEdit} onDelete={handleDelete} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {showModal && <AnnouncementModal item={editItem} onClose={() => setShowModal(false)} onSave={handleSave} />}
        </>
      )}
      {showScreens && canSeeSignage && <SignageScreens onClose={() => setShowScreens(false)} />}
    </div>
  )
}
