import { supabase } from '../../lib/supabase'

// Sign in with PointClickCare in a small window and send one prepared pcc_outbound item
// (see supabase/functions/pcc-note-signin). The window is opened straight away, inside the
// click, so browsers don't block it; it's pointed at PointClickCare once we have the address.
// Takes one id or a list (several notes, one sign-in).
// Resolves to { result: 'sent' | 'partial' | 'failed' | 'cancelled' | 'expired' | 'closed', message }.
// Pass the ids, or an async function that prepares the items and returns their ids (it runs
// after the window is open, so a slow prepare can't get the pop-up blocked); if it throws, the
// window closes and its message comes back as a failure.
export async function sendWithPointClickCare(idsOrPrepare) {
  const w = 520, h = 680
  const left = Math.max(0, window.screenX + (window.outerWidth - w) / 2)
  const top = Math.max(0, window.screenY + (window.outerHeight - h) / 2)
  const popup = window.open('', 'pcc-signin', `width=${w},height=${h},left=${left},top=${top}`)
  if (popup) popup.document.write('<p style="font-family:system-ui;padding:24px;color:#475569">Opening PointClickCare sign-in...</p>')

  let ids
  try {
    const got = typeof idsOrPrepare === 'function' ? await idsOrPrepare() : idsOrPrepare
    ids = (Array.isArray(got) ? got : [got]).filter(Boolean)
    if (!ids.length) throw new Error('Nothing to send.')
  } catch (e) {
    popup?.close()
    return { result: 'failed', message: e?.message || 'Could not prepare the notes.' }
  }

  const { data, error } = await supabase.functions.invoke('pcc-note-signin', {
    body: { outbound_ids: ids, return_origin: window.location.origin },
  })
  const startError = error ? await readFnError(error) : (!data?.success ? data?.error : null)
  if (startError || !data?.url) {
    popup?.close()
    return { result: 'failed', message: startError || 'Could not start PointClickCare sign-in.' }
  }
  if (!popup || popup.closed) {
    // Pop-ups blocked: go in this window instead (the page will reload afterwards).
    window.location.href = data.url
    return { result: 'redirected' }
  }
  popup.location.href = data.url

  return new Promise(resolve => {
    const finish = (r) => { window.removeEventListener('message', onMsg); clearInterval(poll); resolve(r) }
    const onMsg = (e) => {
      if (e.origin !== window.location.origin || e.data?.type !== 'pcc-signin') return
      finish({ result: e.data.result, message: e.data.message })
    }
    window.addEventListener('message', onMsg)
    const poll = setInterval(() => { if (popup.closed) finish({ result: 'closed' }) }, 700)
  })
}

// supabase.functions.invoke puts a non-2xx body in error.context
async function readFnError(error) {
  try {
    const body = await error.context?.json?.()
    if (body?.error) return body.error
  } catch { /* fall through */ }
  return error.message
}
