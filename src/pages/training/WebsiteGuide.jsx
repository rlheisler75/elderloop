import { Frame, Steps, Tip, SectionBlock, GuideHeader, GuideMasthead, GuideTOC, QuickRefTable, GuideFooter } from './TrainingComponents'

const SHOT = (name) => `/training/website/${name}`
const B = ({ children }) => <b className="text-slate-900">{children}</b>
const P = ({ children }) => <p className="text-[15px] text-slate-700 mb-6">{children}</p>
const Code = ({ children }) => <pre className="text-[13px] bg-slate-900 text-slate-100 rounded-xl p-4 overflow-x-auto whitespace-pre mb-6">{children}</pre>
const C = ({ children }) => <code className="text-[13px] bg-slate-100 text-slate-800 rounded px-1.5 py-0.5">{children}</code>

const NAV = [
  { id: 'overview', num: '01', label: 'What it does' },
  { id: 'settings', num: '02', label: 'Turning it on (staff)' },
  { id: 'install',  num: '03', label: 'Adding it to the site' },
  { id: 'parts',    num: '04', label: 'What each part looks like' },
  { id: 'style',    num: '05', label: 'Matching your site' },
  { id: 'test',     num: '06', label: 'Testing it' },
  { id: 'custom',   num: '07', label: 'Building it yourself' },
]

const SNIPPET = `<!-- Once on each page that shows ElderLoop information -->
<script src="https://elderloop.xyz/embed/elderloop-website.js"
        data-site-key="YOUR-SITE-KEY" data-phone="(417) 555-0100" defer></script>

<!-- Then a spot wherever each part should appear -->
<div data-elderloop="jobs"></div>
<div data-elderloop="apply"></div>
<div data-elderloop="chapel"></div>
<div data-elderloop="events"></div>
<div data-elderloop="waitlist"></div>`

export default function WebsiteGuide() {
  return (
    <div className="min-h-screen bg-slate-50">
      <GuideHeader backTo="/training" backLabel="← All training guides" />
      <GuideMasthead
        eyebrow="ElderLoop Setup Guide"
        title="Website Connection (for your webmaster)"
        dek="Show your community's open jobs, a job application, chapel services, events and a waiting list sign-up on your own website, kept up to date from ElderLoop. Your webmaster pastes in a few lines once; after that, staff change what shows from inside ElderLoop."
        chips={['For: Webmasters, Org Admins, HR', 'Where: Admin Panel → Website', 'Works on WordPress, Wix, Squarespace and plain HTML']}
      />

      <div className="max-w-5xl mx-auto px-6 grid md:grid-cols-[200px_minmax(0,1fr)] gap-10 py-4">
        <GuideTOC nav={NAV} />

        <main className="min-w-0">

          <SectionBlock id="overview" num="01" title="What it does"
            dek="Five parts, each one placed wherever you like on the website. All of them read live from ElderLoop, so nobody edits the website when a job opens or an event changes.">
            <Steps items={[
              { k: '•', text: <><B>Open jobs</B>: every job posting that Hiring has marked open, with department, type, shift, pay, description and what you need.</> },
              { k: '•', text: <><B>Job application</B>: a full application form with an optional resume upload. Applications land in ElderLoop <B>Hiring</B>, and the hiring email gets a short notice. It never asks for a Social Security number or birth date.</> },
              { k: '•', text: <><B>Chapel</B>: a live service while one is streaming, the next two weeks of services, and recent recordings from YouTube.</> },
              { k: '•', text: <><B>Events</B>: upcoming activities that the Activities team marked <B>Show on website</B> (next 30 days; a repeating event shows once, at its next date).</> },
              { k: '•', text: <><B>Waiting list</B>: a sign-up form that becomes a <B>Waitlisted</B> lead in ElderLoop Marketing.</> },
            ]} />
            <Tip>Nothing about residents or their health ever goes to the website. The website can only read what staff turned on, and the forms can only add a new application or a new lead.</Tip>
          </SectionBlock>

          <SectionBlock id="settings" num="02" title="Turning it on (staff)" roleNote="Org Admin or Hiring settings"
            dek="Before the webmaster starts, someone at the community turns on the parts you want and copies the code.">
            <Steps items={[
              { k: 1, text: <>Open <B>Admin Panel → Website</B>. (HR staff with Hiring settings who aren't Org Admins: <B>Hiring → Website settings</B> at the top of the page.)</> },
              { k: 2, text: <>Click <B>Turn on the website connection</B> the first time. ElderLoop makes your community's <B>site key</B>.</> },
              { k: 3, text: <>Tick the parts the website should show: jobs and the application, waiting list, chapel, events. Untick one any time to hide it; the website updates the next time a page is opened.</> },
              { k: 4, text: <>Enter the <B>New application email</B> (for example hr@yourcommunity.org) and click <B>Save</B>.</> },
              { k: 5, text: <>Under <B>Code for your webmaster</B>, click <B>Copy code</B> and send it to your webmaster with a link to this guide. The code already has your site key and a spot for each part you turned on.</> },
            ]} />
            <Tip>The site key isn't a password, so it's fine to email it. It only lets a website show what you turned on. Jobs and the application also need the Hiring module turned on for your community.</Tip>
          </SectionBlock>

          <SectionBlock id="install" num="03" title="Adding it to the site" roleNote="Webmaster"
            dek="One script tag, then an empty spot for each part. No account, plug-in or build step is needed.">
            <Code>{SNIPPET}</Code>
            <Steps items={[
              { k: 1, text: <>Put the <C>&lt;script&gt;</C> line once on every page that shows an ElderLoop part (or once in the site-wide header or footer). Replace <C>YOUR-SITE-KEY</C> with the key from the community, and put the community's phone number in <C>data-phone</C> (it's shown in thank-you and error messages; leave it out if you prefer).</> },
              { k: 2, text: <>Put each <C>&lt;div data-elderloop="…"&gt;</C> where that part should appear. A Careers page usually has <C>jobs</C> and then <C>apply</C>: each job's <B>Apply for this job</B> button jumps to the form with that job picked. A part can be on its own page too (for example <C>chapel</C> on the Chapel page).</> },
              { k: 3, text: <><B>WordPress</B>: add a <B>Custom HTML</B> block where the part goes and paste the div; put the script line in the same block or in your theme's header. <B>Wix</B>: Embed → <B>Embed HTML</B> (one embed with the script and the div). <B>Squarespace</B>: a <B>Code</B> block. Plain HTML: paste as shown.</> },
              { k: 4, text: <>A link like <C>careers.html?job=&lt;job id&gt;</C> opens the application with that job already picked.</> },
            ]} />
            <Tip warn>A part that's turned off in ElderLoop shows nothing at all, so the page still looks finished. If a part is missing, check Admin Panel → Website first.</Tip>
          </SectionBlock>

          <SectionBlock id="parts" num="04" title="What each part looks like"
            dek="These are the parts on a plain sample site, with the accent colour set to the site's green. They take on the page's font and text colour.">
            <Frame src={SHOT('jobs.png')} alt="Open jobs on a sample website" caption='data-elderloop="jobs": one card per open job; "What you need" opens the requirements' />
            <Frame src={SHOT('apply.png')} alt="Job application form" caption='data-elderloop="apply": the application, with resume upload and the 18-or-older question' />
            <P>After someone sends the application, the form is replaced with a thank-you message. If something is missing (name, a valid email, a phone with area code, the 18-or-older box) the form says what to fix at the top.</P>
            <Frame src={SHOT('events.png')} alt="Upcoming events list" caption='data-elderloop="events": the date, time, place and description of each event' />
            <Frame src={SHOT('waitlist.png')} alt="Waiting list sign-up form" caption='data-elderloop="waitlist": who it is for, levels of care, type of home and timing' />
            <P><B>Chapel</B> shows a red <B>Live now</B> line with the video player while a service is streaming, then <B>Upcoming services</B> (date box, time, officiant) and <B>Recent services</B> as YouTube thumbnails that open on YouTube.</P>
          </SectionBlock>

          <SectionBlock id="style" num="05" title="Matching your site" roleNote="Webmaster"
            dek="The parts come with light, plain styling that fits most sites. Change as little or as much as you like.">
            <Steps items={[
              { k: '•', text: <><C>data-accent="#2f4f3a"</C> on the script tag sets the colour of headings, buttons and date boxes.</> },
              { k: '•', text: <>On a spot: <C>data-limit="6"</C> (how many events or recordings), <C>data-hide="spiritual"</C> (event categories to leave out, comma-separated; useful when chapel has its own section), <C>data-state="MO"</C> (fills in the State box on the application).</> },
              { k: '•', text: <>Every element has a class starting with <C>elw-</C> (<C>elw-card</C>, <C>elw-btn</C>, <C>elw-form</C>, <C>elw-list</C>, <C>elw-date</C>…) so your own CSS can restyle it. Add <C>data-no-style</C> to the script tag to turn ElderLoop's styling off completely.</> },
            ]} />
          </SectionBlock>

          <SectionBlock id="test" num="06" title="Testing it" roleNote="Webmaster + staff"
            dek="Check each part once after it's added, and send one test of each form.">
            <Steps items={[
              { k: 1, text: <>Open each page. Jobs, chapel and events should match what's in ElderLoop. If a spot says <B>This section isn't available right now</B>, the site key is wrong or the connection was turned off: check the key against Admin Panel → Website.</> },
              { k: 2, text: <>Send a test application with your own name and "TEST" in the last name. Staff should see it in <B>Hiring → Applications</B> within a few seconds, and the hiring email should get a notice. Mark it <B>Not hired</B> with reason <B>Other</B> afterwards.</> },
              { k: 3, text: <>Send a test waiting list sign-up. It shows in <B>Marketing</B> as a <B>Waitlisted</B> lead with source <B>Website waiting list</B>; staff can then close it.</> },
              { k: 4, text: <>Open a page on a phone too. The parts stack to one column on small screens.</> },
            ]} />
            <Tip>The forms have built-in spam protection and limits (a few applications a day from one email). If a test is refused for "already have your application", use a different email.</Tip>
          </SectionBlock>

          <SectionBlock id="custom" num="07" title="Building it yourself" roleNote="Developers"
            dek="If you'd rather design the pages from scratch, call the same public endpoints the script uses. They need only the site key and ElderLoop's public key.">
            <Steps items={[
              { k: '•', text: <><B>Base address</B> <C>https://zrijcrzlyndnudflhbls.supabase.co</C>, header <C>apikey: sb_publishable_IziauqaiuYOfl2ijdM2vWg_e258EKV6</C> (public by design; it's in the script too).</> },
              { k: '•', text: <><B>Everything to show</B>: <C>POST /rest/v1/rpc/website_feed</C> with JSON <C>{'{"p_key":"YOUR-SITE-KEY"}'}</C>. Returns <C>community</C>, <C>jobs_enabled</C>, <C>waitlist_enabled</C>, <C>jobs[]</C> (id, title, department, type, shift, pay, description, requirements), <C>chapel</C> (live, upcoming[], recent[] with youtube_id) and <C>events[]</C> (title, date, start, end, all_day, location, description, category). A part that's turned off is left out.</> },
              { k: '•', text: <><B>Application</B>: <C>POST /functions/v1/job-apply</C> as <C>multipart/form-data</C> with <C>site_key</C>, <C>posting_id</C> (blank = general), <C>first_name</C>, <C>last_name</C>, <C>email</C>, <C>phone</C>, <C>over_18=yes</C> (required), and optional address, city, state, zip, available_start (YYYY-MM-DD), desired_pay, availability, licenses, experience, education, references, why_here, authorized, <C>resume</C> (PDF, Word, RTF, text, JPEG or PNG, 5 MB). Errors come back as <C>{'{"error":"…"}'}</C> in plain words to show the applicant.</> },
              { k: '•', text: <><B>Waiting list</B>: <C>POST /rest/v1/rpc/website_waitlist_signup</C> with <C>p_key</C>, <C>p_first</C>, <C>p_last</C>, <C>p_email</C> and/or <C>p_phone</C>, and optional <C>p_for</C> (self, spouse, parent, sibling, other_family, friend, professional_referral), <C>p_prospect_first</C>/<C>p_prospect_last</C>, <C>p_care</C> (array: independent, assisted, skilled_nursing, memory_care, rehab), <C>p_home_type</C> (house, duplex, apartment, any), <C>p_timeframe</C>, <C>p_heard</C>, <C>p_message</C>.</> },
              { k: '•', text: <>Keep an empty, hidden field named <C>website</C> (or <C>p_website</C>) on both forms: bots fill it in and are quietly ignored. Never add Social Security number or birth date fields.</> },
            ]} />
          </SectionBlock>

          <QuickRefTable rows={[
            ['Turn a part on or off', 'Admin Panel → Website'],
            ['Get the site key or the code', 'Admin Panel → Website → Copy code'],
            ['Change where applications are emailed', 'Admin Panel → Website → New application email'],
            ['Add or close a job', 'Hiring → Job Postings'],
            ['Put an event on the website', 'Activities → event → Show on website'],
            ['See applications', 'Hiring → Applications'],
            ['See waiting list sign-ups', 'Marketing (Waitlisted leads)'],
          ]} />
          <GuideFooter label="Website Connection" />
        </main>
      </div>
    </div>
  )
}
