/* ElderLoop website connection: paste-in script for a community's own website.
 *
 *   <script src="https://elderloop.xyz/embed/elderloop-website.js" data-site-key="YOUR SITE KEY" defer></script>
 *
 * Then put a spot wherever each part should appear:
 *   <div data-elderloop="jobs"></div>       open jobs (each with an Apply button)
 *   <div data-elderloop="apply"></div>      the job application form (with resume upload)
 *   <div data-elderloop="chapel"></div>     live service, upcoming services, recent recordings
 *   <div data-elderloop="events"></div>     events Activities marked "Show on website"
 *   <div data-elderloop="waitlist"></div>   waiting list sign-up (goes to Marketing)
 *
 * Optional settings on the script tag: data-phone="(417) 555-0100" (shown in thank-you and error
 * messages), data-accent="#1d4ed8" (button and heading colour), data-no-style (use only your own CSS;
 * every element has an elw- class).
 * Optional settings on a spot: data-limit="6" (events, recordings), data-hide="spiritual" (events
 * categories to leave out, comma-separated), data-state="MO" (application form state default).
 *
 * Which parts show is set in ElderLoop: Admin Panel -> Website. A part that's turned off there
 * shows nothing. Applications go to Hiring; waiting-list sign-ups become Marketing leads. */
(function () {
  'use strict'
  var API = 'https://zrijcrzlyndnudflhbls.supabase.co'
  var ANON = 'sb_publishable_IziauqaiuYOfl2ijdM2vWg_e258EKV6'
  var script = document.currentScript || document.querySelector('script[data-site-key]')
  if (!script) return
  var KEY = (script.getAttribute('data-site-key') || '').trim()
  var PHONE = script.getAttribute('data-phone') || ''
  var ACCENT = script.getAttribute('data-accent') || '#1d4ed8'
  var callUs = PHONE ? ' or call us at ' + PHONE : ''

  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    })
  }

  // Text typed on several lines (duty lists) keeps its line breaks
  var escLines = function (s) { return esc(s).replace(/\r?\n/g, '<br>') }

  if (!script.hasAttribute('data-no-style')) {
    var css = '.elw{--elw-accent:' + ACCENT + ';font:inherit;color:inherit;line-height:1.5}' +
      '.elw *{box-sizing:border-box}.elw h3{margin:0 0 .25em;font-size:1.15em;color:var(--elw-accent)}' +
      '.elw-card{border:1px solid rgba(0,0,0,.12);border-radius:10px;padding:16px 18px;margin:0 0 14px;background:rgba(255,255,255,.6)}' +
      '.elw-meta{opacity:.75;font-size:.92em;margin:0 0 .5em}.elw-empty{opacity:.75;font-style:italic}' +
      '.elw-btn{display:inline-block;background:var(--elw-accent);color:#fff!important;border:0;border-radius:8px;padding:10px 18px;font:inherit;font-weight:600;cursor:pointer;text-decoration:none}' +
      '.elw-btn[disabled]{opacity:.6;cursor:wait}.elw-list{list-style:none;margin:0;padding:0}' +
      '.elw-list li{display:flex;gap:14px;padding:12px 0;border-bottom:1px solid rgba(0,0,0,.1)}' +
      '.elw-date{flex:0 0 58px;text-align:center;border-radius:8px;background:var(--elw-accent);color:#fff;padding:6px 0;line-height:1.15}' +
      '.elw-date b{display:block;font-size:1.5em}.elw-date span{font-size:.75em;text-transform:uppercase}' +
      '.elw-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px}' +
      '.elw-thumb{display:block;color:inherit;text-decoration:none}.elw-thumb img{width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:8px;display:block}' +
      '.elw-thumb span{display:block;margin-top:6px;font-size:.92em}' +
      '.elw-video{position:relative;padding-top:56.25%;margin:0 0 16px}.elw-video iframe{position:absolute;inset:0;width:100%;height:100%;border:0;border-radius:8px}' +
      '.elw-live{font-weight:700;color:#b91c1c;margin:0 0 8px}' +
      '.elw-form fieldset{border:0;padding:0;margin:0 0 18px}.elw-form legend{font-weight:700;font-size:1.05em;margin:0 0 8px;color:var(--elw-accent)}' +
      '.elw-field{margin:0 0 12px}.elw-field label{display:block;font-weight:600;margin:0 0 4px}.elw-hint{font-weight:400;opacity:.7}' +
      '.elw-form input[type=text],.elw-form input[type=email],.elw-form input[type=tel],.elw-form input[type=date],.elw-form select,.elw-form textarea' +
      '{width:100%;padding:9px 11px;border:1px solid rgba(0,0,0,.25);border-radius:7px;font:inherit;background:#fff;color:#111}' +
      '.elw-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:0 14px}' +
      '.elw-check{display:block;margin:0 0 8px}.elw-hp{position:absolute!important;left:-9999px!important;height:0;width:0;opacity:0}' +
      '.elw-msg{padding:10px 14px;border-radius:8px;margin:0 0 14px}.elw-msg.err{background:#fee2e2;color:#991b1b}' +
      '.elw-done{text-align:center;padding:28px 12px}.elw-done b{display:block;font-size:2em;color:var(--elw-accent)}'
    var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st)
  }

  function rpc(name, args) {
    return fetch(API + '/rest/v1/rpc/' + name, {
      method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify(args),
    }).then(function (r) {
      return r.json().catch(function () { return {} }).then(function (b) {
        if (!r.ok) throw new Error(b.message || 'Something went wrong. Please try again' + callUs + '.')
        return b
      })
    })
  }
  var feedPromise = null
  var feed = function () { return feedPromise || (feedPromise = rpc('website_feed', { p_key: KEY })) }

  var day = function (d) { var p = String(d).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]) }
  var time = function (t) {
    if (!t) return ''
    var p = t.split(':').map(Number)
    return (p[0] % 12 || 12) + ':' + String(p[1]).padStart(2, '0') + (p[0] < 12 ? ' AM' : ' PM')
  }
  var dateBox = function (d) {
    var x = day(d)
    return '<div class="elw-date"><span>' + x.toLocaleDateString('en-US', { month: 'short' }) + '</span><b>' + x.getDate() +
      '</b><span>' + x.toLocaleDateString('en-US', { weekday: 'short' }) + '</span></div>'
  }
  var TYPES = { full_time: 'Full-time', part_time: 'Part-time', prn: 'PRN / as needed', temporary: 'Temporary' }
  var wrap = function (el, html) { el.classList.add('elw'); el.innerHTML = html }
  var hp = '<input class="elw-hp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">'

  function msg(form, text) {
    var m = form.querySelector('.elw-msg')
    if (!m) { m = document.createElement('div'); form.insertBefore(m, form.firstChild) }
    m.className = 'elw-msg err'; m.setAttribute('role', 'alert'); m.textContent = text
    m.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
  function done(form, title, text) {
    var d = document.createElement('div')
    d.className = 'elw-done'; d.setAttribute('role', 'status')
    d.innerHTML = '<b>&#10003;</b><h3>' + esc(title) + '</h3><p>' + esc(text) + '</p>'
    form.replaceWith(d)
  }

  // ── Jobs ──
  function renderJobs(el, f) {
    if (!f.jobs_enabled) { el.innerHTML = ''; return }
    var jobs = f.jobs || []
    var applyForm = document.querySelector('[data-elderloop="apply"]')
    wrap(el, jobs.length ? jobs.map(function (j) {
      return '<article class="elw-card elw-job"><h3>' + esc(j.title) + '</h3>' +
        '<p class="elw-meta">' + esc([j.department, TYPES[j.type], j.shift].filter(Boolean).join(' · ')) +
        (j.pay ? '<br>' + esc(j.pay) : '') + '</p>' +
        (j.description ? '<p>' + escLines(j.description) + '</p>' : '') +
        (j.requirements ? '<details><summary>What you need</summary><p>' + escLines(j.requirements) + '</p></details>' : '') +
        (applyForm ? '<p><a class="elw-btn" href="#elw-apply" data-job="' + esc(j.id) + '">Apply for this job</a></p>' : '') +
        '</article>'
    }).join('') : '<p class="elw-empty">No openings are posted right now' + (applyForm ? ', but you can still send a general application.' : '.') + '</p>')
    el.querySelectorAll('[data-job]').forEach(function (a) {
      a.addEventListener('click', function () {
        var sel = document.querySelector('.elw-form select[name=posting_id]')
        if (sel) sel.value = a.getAttribute('data-job')
      })
    })
  }

  // ── Application form ──
  function renderApply(el, f) {
    if (!f.jobs_enabled) { el.innerHTML = ''; return }
    var community = f.community || 'us'
    var st = el.getAttribute('data-state') || ''
    var field = function (name, label, type, extra) {
      return '<div class="elw-field"><label for="elw-' + name + '">' + label + '</label>' +
        (type === 'textarea' ? '<textarea id="elw-' + name + '" name="' + name + '" rows="' + (extra || 3) + '"></textarea>'
          : '<input id="elw-' + name + '" name="' + name + '" type="' + type + '"' + (extra || '') + '>') + '</div>'
    }
    wrap(el, '<form class="elw-form" id="elw-apply" novalidate>' + hp +
      '<fieldset><legend>The job</legend><div class="elw-field"><label for="elw-posting_id">Which job are you applying for?</label>' +
      '<select id="elw-posting_id" name="posting_id"><option value="">Any job / general application</option>' +
      (f.jobs || []).map(function (j) { return '<option value="' + esc(j.id) + '">' + esc(j.title) + '</option>' }).join('') +
      '</select></div></fieldset>' +
      '<fieldset><legend>About you</legend><div class="elw-row">' +
      field('first_name', 'First name', 'text', ' autocomplete="given-name" required') +
      field('last_name', 'Last name', 'text', ' autocomplete="family-name" required') + '</div><div class="elw-row">' +
      field('email', 'Email', 'email', ' autocomplete="email" required') +
      field('phone', 'Phone', 'tel', ' autocomplete="tel" required') + '</div>' +
      field('address', 'Street address', 'text', ' autocomplete="street-address"') + '<div class="elw-row">' +
      field('city', 'City', 'text', ' autocomplete="address-level2"') +
      field('state', 'State', 'text', ' autocomplete="address-level1" value="' + esc(st) + '"') +
      field('zip', 'ZIP', 'text', ' autocomplete="postal-code" inputmode="numeric"') + '</div></fieldset>' +
      '<fieldset><legend>When you can work</legend><div class="elw-row">' +
      field('available_start', 'When could you start?', 'date') +
      field('desired_pay', 'Pay you\'re looking for <span class="elw-hint">(optional)</span>', 'text') + '</div>' +
      field('availability', 'Days and shifts you can work', 'textarea', 2) + '</fieldset>' +
      '<fieldset><legend>Your background</legend>' +
      field('licenses', 'Licenses and certifications <span class="elw-hint">(RN, LPN, CNA, CPR, driver\'s license…)</span>', 'textarea', 2) +
      field('experience', 'Where have you worked? <span class="elw-hint">Most recent first: employer, job, dates</span>', 'textarea', 5) +
      field('education', 'School and training', 'textarea', 2) +
      field('references', 'References <span class="elw-hint">Name, how you know them, phone</span>', 'textarea', 3) +
      field('why_here', 'Why would you like to work at ' + esc(community) + '? <span class="elw-hint">(optional)</span>', 'textarea', 3) +
      '<div class="elw-field"><label for="elw-resume">Attach your resume <span class="elw-hint">(optional: PDF, Word or a photo, up to 5 MB)</span></label>' +
      '<input id="elw-resume" name="resume" type="file" accept=".pdf,.doc,.docx,.rtf,.txt,image/jpeg,image/png"></div></fieldset>' +
      '<fieldset><legend>A few questions</legend>' +
      '<label class="elw-check"><input type="checkbox" name="over_18" value="yes"> I am 18 or older.</label>' +
      '<label class="elw-check"><input type="checkbox" name="authorized" value="yes"> I am legally allowed to work in the United States.</label>' +
      '<p class="elw-meta">' + esc(community) + ' is an equal opportunity employer. By sending this application, you confirm what you wrote is true. We never ask for your Social Security number online.</p></fieldset>' +
      '<button class="elw-btn" type="submit">Send my application</button></form>')
    var want = new URLSearchParams(location.search).get('job')
    var sel = el.querySelector('select[name=posting_id]')
    if (want && sel) sel.value = want
    var form = el.querySelector('form')
    form.addEventListener('submit', function (e) {
      e.preventDefault()
      var btn = form.querySelector('button[type=submit]')
      var data = new FormData(form)
      data.set('site_key', KEY)
      var file = data.get('resume')
      if (file && file.size > 5 * 1024 * 1024) { msg(form, 'The resume file is too large. Please keep it under 5 MB.'); return }
      btn.disabled = true; btn.textContent = 'Sending…'
      fetch(API + '/functions/v1/job-apply', { method: 'POST', headers: { apikey: ANON }, body: data })
        .then(function (r) {
          return r.json().catch(function () { return {} }).then(function (b) {
            if (!r.ok) throw new Error(b.error || 'Something went wrong. Please try again' + callUs + '.')
          })
        })
        .then(function () {
          done(form, 'Thank you for applying!', 'We received your application. Someone from our team will call or email you soon.' + (PHONE ? ' Questions? Call ' + PHONE + '.' : ''))
        })
        .catch(function (err) { msg(form, err.message); btn.disabled = false; btn.textContent = 'Send my application' })
    })
  }

  // ── Chapel ──
  function renderChapel(el, f) {
    var c = f.chapel
    if (!c) { el.innerHTML = ''; return }
    var limit = Number(el.getAttribute('data-limit') || 6)
    var html = ''
    if (c.live) {
      html += '<p class="elw-live">&#9679; Live now: ' + esc(c.live.title) + '</p><div class="elw-video"><iframe src="https://www.youtube-nocookie.com/embed/' +
        encodeURIComponent(c.live.youtube_id) + '?autoplay=1" title="Live chapel service" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe></div>'
    }
    var up = c.upcoming || []
    if (up.length) {
      html += '<h3>Upcoming services</h3><ul class="elw-list">' + up.slice(0, limit).map(function (s) {
        return '<li>' + dateBox(s.date) + '<div><div><b>' + esc(s.title) + '</b></div><div class="elw-meta">' +
          esc([time(s.start), s.officiant].filter(Boolean).join(' · ')) + '</div></div></li>'
      }).join('') + '</ul>'
    }
    var rec = (c.recent || []).slice(0, limit)
    if (rec.length) {
      html += '<h3 style="margin-top:18px">Recent services</h3><div class="elw-grid">' + rec.map(function (v) {
        return '<a class="elw-thumb" href="https://www.youtube.com/watch?v=' + encodeURIComponent(v.youtube_id) + '" target="_blank" rel="noopener">' +
          '<img src="https://i.ytimg.com/vi/' + encodeURIComponent(v.youtube_id) + '/hqdefault.jpg" alt="" loading="lazy"><span>' + esc(v.title) + '</span></a>'
      }).join('') + '</div>'
    }
    wrap(el, html || '<p class="elw-empty">Service times and recordings will appear here.</p>')
  }

  // ── Events ──
  function renderEvents(el, f) {
    if (!f.events) { el.innerHTML = ''; return }
    var hide = (el.getAttribute('data-hide') || '').split(',').map(function (s) { return s.trim() }).filter(Boolean)
    var seen = {}
    var ev = f.events.filter(function (e) {
      if (hide.indexOf(e.category) >= 0 || seen[e.title]) return false
      seen[e.title] = true; return true   // repeating events show once, at their next date
    }).slice(0, Number(el.getAttribute('data-limit') || 8))
    wrap(el, ev.length ? '<ul class="elw-list">' + ev.map(function (e) {
      return '<li>' + dateBox(e.date) + '<div><div><b>' + esc(e.title) + '</b></div><div class="elw-meta">' +
        (e.all_day ? 'All day' : esc([time(e.start), time(e.end)].filter(Boolean).join(' – '))) +
        (e.location ? ' · ' + esc(e.location) : '') + '</div>' +
        (e.description ? '<div>' + esc(e.description) + '</div>' : '') + '</div></li>'
    }).join('') + '</ul>' : '<p class="elw-empty">Check back soon for upcoming events.</p>')
  }

  // ── Waiting list ──
  function renderWaitlist(el, f) {
    if (!f.waitlist_enabled) { el.innerHTML = ''; return }
    var opt = function (pairs) { return pairs.map(function (p) { return '<option value="' + p[0] + '">' + p[1] + '</option>' }).join('') }
    var input = function (name, label, type, extra) {
      return '<div class="elw-field"><label for="elw-w-' + name + '">' + label + '</label><input id="elw-w-' + name + '" name="' + name + '" type="' + type + '"' + (extra || '') + '></div>'
    }
    wrap(el, '<form class="elw-form" novalidate>' + hp +
      '<fieldset><legend>About you</legend><div class="elw-row">' +
      input('first_name', 'First name', 'text', ' autocomplete="given-name" required') +
      input('last_name', 'Last name', 'text', ' autocomplete="family-name" required') + '</div><div class="elw-row">' +
      input('email', 'Email', 'email', ' autocomplete="email"') + input('phone', 'Phone', 'tel', ' autocomplete="tel"') + '</div>' +
      '<p class="elw-meta">Please give an email or a phone number so we can reach you.</p></fieldset>' +
      '<fieldset><legend>Who is it for?</legend><div class="elw-field"><select name="for" aria-label="Who is it for?">' +
      opt([['self', 'Me'], ['spouse', 'My spouse and me / my spouse'], ['parent', 'My parent'], ['sibling', 'My brother or sister'],
        ['other_family', 'Another family member'], ['friend', 'A friend'], ['professional_referral', 'Someone I work with (professional referral)']]) +
      '</select></div><div class="elw-row elw-prospect" hidden>' +
      input('prospect_first', 'Their first name', 'text') + input('prospect_last', 'Their last name', 'text') + '</div></fieldset>' +
      '<fieldset><legend>What are you interested in?</legend>' +
      [['independent', 'Independent Living'], ['assisted', 'Assisted Living'], ['skilled_nursing', 'Long-term care'], ['memory_care', 'Memory care'], ['rehab', 'Rehab']]
        .map(function (c) { return '<label class="elw-check"><input type="checkbox" name="care" value="' + c[0] + '"> ' + c[1] + '</label>' }).join('') +
      '<div class="elw-row"><div class="elw-field"><label for="elw-w-home">Type of home</label><select id="elw-w-home" name="home_type">' +
      opt([['', 'No preference'], ['house', 'House'], ['duplex', 'Duplex'], ['apartment', 'Apartment']]) + '</select></div>' +
      '<div class="elw-field"><label for="elw-w-time">When are you thinking of moving?</label><select id="elw-w-time" name="timeframe">' +
      opt([['', 'Not sure yet'], ['Within 3 months', 'Within 3 months'], ['3-6 months', '3–6 months'], ['6-12 months', '6–12 months'], ['More than a year', 'More than a year']]) +
      '</select></div></div>' +
      input('heard', 'How did you hear about us? <span class="elw-hint">(optional)</span>', 'text') +
      '<div class="elw-field"><label for="elw-w-msg">Anything you\'d like us to know? <span class="elw-hint">(optional)</span></label><textarea id="elw-w-msg" name="message" rows="3"></textarea></div>' +
      '</fieldset><button class="elw-btn" type="submit">Add me to the waiting list</button></form>')
    var form = el.querySelector('form')
    var who = form.elements['for'], pros = form.querySelector('.elw-prospect')
    var toggle = function () { pros.hidden = who.value === 'self' }
    who.addEventListener('change', toggle); toggle()
    form.addEventListener('submit', function (e) {
      e.preventDefault()
      var v = function (n) { var x = form.elements[n]; return x ? String(x.value || '').trim() : '' }
      var btn = form.querySelector('button[type=submit]')
      btn.disabled = true; btn.textContent = 'Sending…'
      rpc('website_waitlist_signup', {
        p_key: KEY, p_first: v('first_name'), p_last: v('last_name'), p_email: v('email'), p_phone: v('phone'),
        p_for: v('for') || 'self', p_prospect_first: v('prospect_first') || null, p_prospect_last: v('prospect_last') || null,
        p_care: Array.prototype.map.call(form.querySelectorAll('input[name=care]:checked'), function (i) { return i.value }),
        p_home_type: v('home_type') || null, p_timeframe: v('timeframe') || null, p_heard: v('heard') || null,
        p_message: v('message') || null, p_website: v('website') || null,
      }).then(function () {
        done(form, 'You\'re on the list!', 'Thank you. Our team will be in touch soon.' + (PHONE ? ' To talk sooner, call ' + PHONE + '.' : ''))
      }).catch(function (err) { msg(form, err.message); btn.disabled = false; btn.textContent = 'Add me to the waiting list' })
    })
  }

  var RENDER = { jobs: renderJobs, apply: renderApply, chapel: renderChapel, events: renderEvents, waitlist: renderWaitlist }
  function start() {
    var spots = document.querySelectorAll('[data-elderloop]')
    if (!spots.length) return
    if (!KEY) { console.error('ElderLoop: add data-site-key to the script tag.'); return }
    feed().then(function (f) {
      // Applications first, so the jobs list knows whether there's a form to jump to.
      var order = ['apply', 'jobs', 'chapel', 'events', 'waitlist']
      order.forEach(function (kind) {
        document.querySelectorAll('[data-elderloop="' + kind + '"]').forEach(function (el) {
          try { RENDER[kind](el, f) } catch (err) { console.error('ElderLoop ' + kind, err) }
        })
      })
    }).catch(function (err) {
      console.error('ElderLoop:', err.message)
      spots.forEach(function (el) {
        el.classList.add('elw')
        el.innerHTML = '<p class="elw-empty">This section isn\'t available right now' + (PHONE ? '. Please call us at ' + esc(PHONE) : '') + '.</p>'
      })
    })
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start)
  else start()
})()
