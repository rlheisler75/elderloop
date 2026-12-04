import { Frame, ShotsPair, Steps, Tip, SectionBlock, GuideHeader, GuideMasthead, GuideTOC, QuickRefTable, GuideFooter } from './TrainingComponents'

const SHOT = (name) => `/training/communication/${name}`

const NAV = [
  { id: 'board',     num: '01', label: 'Announcements Board' },
  { id: 'posting',   num: '02', label: 'Posting an Announcement' },
  { id: 'broadcast', num: '03', label: 'Broadcast Messaging' },
  { id: 'compose',   num: '04', label: 'Composing a Broadcast' },
  { id: 'ai',        num: '05', label: 'Write with AI' },
  { id: 'sms',       num: '06', label: 'Text Message Consent' },
  { id: 'signage',   num: '07', label: 'Digital Signage' },
]

export default function CommunicationGuide() {
  return (
    <div className="min-h-screen bg-slate-50">
      <GuideHeader backTo="/training" backLabel="← All training guides" />
      <GuideMasthead
        eyebrow="ElderLoop Staff Training"
        title="Communication"
        dek="A working guide to the announcements board and broadcast messaging — how community updates get posted, and how staff reach residents, family, and each other directly."
        chips={['For: All staff, Admins, Supervisors', 'Where: Sidebar → Communication', '7 sections', 'AI Assist available']}
      />

      <div className="max-w-5xl mx-auto px-6 grid md:grid-cols-[200px_minmax(0,1fr)] gap-10 py-4">
        <GuideTOC nav={NAV} />

        <main className="min-w-0">

          <SectionBlock id="board" num="01" title="Announcements Board"
            dek="A shared feed of community news — pinned items stay at the top, and the same posts can display on the Digital Signage screens.">
            <Frame src={SHOT('announcements-board.png')} alt="Communication Announcements board" caption="Filter by category; pinned posts always sort first" />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">How to use it</h3>
            <Steps items={[
              { k: 1, text: <>Use the category chips (General, Birthday, Resident Spotlight, Event, Weather, Chapel, Menu, Alert) to filter the board, or search by title and message text.</> },
              { k: 2, text: <>Click <b className="text-slate-900">Digital Signage</b> to see the community's TV screens and their addresses, and to turn on the weather page. Supervisors and up see this button; Org Admins, the Administrator and anyone with Communication edit can change the screens. See <a href="#signage" className="text-brand-600 underline">Digital Signage</a> below.</> },
              { k: 3, text: <>Posts with a dashed amber border are scheduled and not visible yet — click the scheduled banner above the board to preview them before they go live.</> },
            ]} />
          </SectionBlock>

          <SectionBlock id="posting" num="02" title="Posting an Announcement"
            dek="Title and category are all that's required — photo, background color, scheduling, and pinning are all optional extras for making a post stand out.">
            <Frame src={SHOT('new-announcement-modal.png')} alt="New Announcement form" caption="Background color only affects how the post looks on Digital Signage" />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">How to use it</h3>
            <Steps items={[
              { k: 1, text: <>Click <b className="text-slate-900">New Announcement</b>, add a title, and pick a category — the category sets the icon and color shown on the board.</> },
              { k: 2, text: <>Format the <b className="text-slate-900">Message</b> with the toolbar: bold, italic, underline, text size, colors, bulleted and numbered lists, and centering. Text pasted from Word or an email keeps its formatting. To paste or type HTML (a two-column table, for example), click <b className="text-slate-900">HTML</b>, then <b className="text-slate-900">Back to the editor</b> to see the result. The screens show the formatting exactly as it looks here.</> },
              { k: 3, text: <>Attach a photo (JPG, PNG, or GIF up to 5MB) if you have one — it displays under the message on both the board and Digital Signage.</> },
              { k: 4, text: <>Set a future <b className="text-slate-900">Post Date</b> to schedule it ahead of time, and an <b className="text-slate-900">Expiration Date</b> so it automatically stops showing once it's no longer relevant.</> },
              { k: 5, text: <>Check <b className="text-slate-900">Pin to top of board</b> for anything that should stay above the regular feed, like an elevator outage or a policy change.</> },
              { k: 6, text: <>Under <b className="text-slate-900">Show on screens</b>, leave <b className="text-slate-900">All screens</b> on, or pick only the TVs it belongs on — say, the Assisted Living lobby but not Independent Living.</> },
            ]} />
            <Frame narrow src={SHOT('announcement-formatting.png')} alt="Formatting toolbar in the New Announcement message box" caption="The toolbar, and HTML for anything it can't do" />
            <Frame narrow src={SHOT('announcement-screens.png')} alt="Show on screens picker on the New Announcement form" caption="All screens, or only the TVs you pick" />
            <Tip>Signage screens update within a few seconds when you post, edit, hide, or delete an announcement. Nobody needs to refresh the TV.</Tip>
            <Tip>The dining menu on the screens comes straight from Dietary's cycle menus, so nobody has to post it. If Dietary keeps separate menus for different areas, pick each screen's menu in <b className="text-slate-900">Digital Signage</b> (for example, the LTC menu on the LTC screen). Screens without one show the Active menu.</Tip>
            <Tip>Background Color only matters for Digital Signage — it has no effect on how the post looks in the staff app itself.</Tip>
          </SectionBlock>

          <SectionBlock id="broadcast" num="03" title="Broadcast Messaging"
            dek="Direct messages to residents, family, and staff over in-app push, email, and SMS — separate from the announcements board, and only visible to admins, managers, and supervisors.">
            <Frame src={SHOT('broadcast-messaging.png')} alt="Broadcast Messaging tab" caption="Quick Send buttons prefill a message you can send in one more click" />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">How to use it</h3>
            <Steps items={[
              { k: 1, text: <>The stat tiles track <b className="text-slate-900">Total Sent</b>, <b className="text-slate-900">Sent Today</b>, <b className="text-slate-900">Push Delivered</b>, and <b className="text-slate-900">Emails Sent</b>.</> },
              { k: 2, text: <>Use a <b className="text-slate-900">Quick Send</b> button — Meal is ready, Activity starting, Emergency alert, Staff reminder — to prefill a message you can review and send right away.</> },
              { k: 3, text: <>Click any message in the log to expand it and see exact recipient counts and delivery status per channel.</> },
            ]} />
          </SectionBlock>

          <SectionBlock id="compose" num="04" title="Composing a Broadcast"
            dek="Pick channels, a category, and an audience — everyone, one group, a department, or specific people — then write and send.">
            <Frame src={SHOT('compose-modal.png')} alt="New Message compose form" caption="Individuals picker supports search by name, room, or email" />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">How to use it</h3>
            <Steps items={[
              { k: 1, text: <>Click <b className="text-slate-900">New Message</b>, choose <b className="text-slate-900">Send via</b> channels (In-App, Email, SMS), and a category. With SMS picked, the form shows how many people in the audience will get a text (see Text Message Consent below).</> },
              { k: 2, text: <>Pick a <b className="text-slate-900">Send to</b> audience — Everyone, All Staff, All Residents, All Family, one Department, or specific Individuals via search.</> },
              { k: 3, text: <>Click <b className="text-slate-900">Templates</b> for ready-made subject and body text for common messages, or write your own Subject and Message.</> },
              { k: 4, text: <>Click <b className="text-slate-900">Send</b> — the footer always shows exactly which channels and audience the message is about to go to before you send it.</> },
            ]} />
          </SectionBlock>

          <SectionBlock id="ai" num="05" title="Write with AI" roleNote="AI Add-on"
            dek="Write, polish, or translate any announcement or broadcast from a one-line brief — written for whoever you're sending to, and short enough for text messages when SMS is on.">
            <Frame narrow src={SHOT('ai-message-writer.png')} alt="AI-written SMS to all residents" caption="Written for residents, categorized as a Reminder, and kept to 150 of 160 SMS characters" />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">How to use it</h3>
            <Steps items={[
              { k: 1, text: <>In <b className="text-slate-900">New Message</b> or <b className="text-slate-900">New Announcement</b>, pick your channels and audience first (for broadcasts), then open <b className="text-slate-900">Write with AI</b>.</> },
              { k: 2, text: <>Type what it should say — e.g. "water off in Building B tomorrow 9–noon for pipe repair; bottled water at front desk" — and click <b className="text-slate-900">Write it</b>. You get a subject or headline, the message, and a suggested category (Urgent, Reminder, Activity, Meal, Health, or General).</> },
              { k: 3, text: <>Already wrote something? Click <b className="text-slate-900">Improve my draft</b> to make it clearer, or choose a language and click <b className="text-slate-900">Translate to</b> — Spanish, Chinese, Vietnamese, Tagalog, Korean, or Russian.</> },
              { k: 4, text: <>Click <b className="text-slate-900">Use this</b> to fill in the fields and category. <b className="text-slate-900">Undo</b> puts your version back.</> },
            ]} />
            <Tip>The AI writes for the audience you picked — plain and warm for residents, reassuring for families, direct for staff — and keeps urgent messages calm and action-first. With <b className="text-slate-900">SMS</b> selected it keeps the message under 160 characters and shows the count. Missing details (a time, a room, a phone number) come back as <b className="text-slate-900">[BRACKETED]</b> placeholders — fill them in before sending. Translations keep the placeholders in English so you can still spot them.</Tip>
            <div className="mt-4" />
            <Tip warn>Only your brief, your draft, the audience type, and channels are sent to the AI — never the names of the people you're messaging. Always read the message before you send or post it.</Tip>
          </SectionBlock>

          <SectionBlock id="sms" num="06" title="Text Message Consent"
            dek="Texts go only to people who agreed to receive them. Everyone else still gets the in-app and email versions.">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">Who gets a text</h3>
            <Steps items={[
              { k: '•', text: <><b className="text-slate-900">Staff, family, and resident portal logins</b> turn texts on themselves: <b className="text-slate-900">Settings → Text Messages</b> for staff, <b className="text-slate-900">My Account → Notifications → Text Messages</b> in the portals. They need a mobile number on their profile first. Nobody can turn it on for someone else.</> },
              { k: '•', text: <><b className="text-slate-900">Residents without a login:</b> staff record consent on the resident's form in the Directory with <b className="text-slate-900">Agreed to receive community announcements by text at this phone number</b>. Tick it only when the resident or their representative agreed, for example on the move-in paperwork. ElderLoop records who ticked it and when.</> },
              { k: '•', text: <>Everyone starts with texts off. The date they agreed is shown and saved for your records.</> },
            ]} />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">What a text looks like</h3>
            <p className="text-[15px] text-slate-700 mb-6">Each text starts with your community's name and ends with your name, the community, "Sent by Loopware Solutions LLC," and "Reply STOP to opt out." Someone who replies <b className="text-slate-900">STOP</b> is switched off automatically. Long messages are split into several texts, and the form shows the length as you type.</p>
            <Tip warn>Never put health information in a text, email, or phone notification: no diagnoses, medications, care details, or anything about a resident's condition. The form reminds you. For that, use the care team's notes in ElderLoop.</Tip>
          </SectionBlock>

          <SectionBlock id="signage" num="07" title="Digital Signage" roleNote="Supervisor+"
            dek="The TVs around the community. Each screen has its own web address; open it in the TV's browser and leave it full screen.">
            <Frame src={SHOT('signage-manager.png')} alt="Digital Signage manager with the Weather page card" caption="Your screens and their addresses, the Weather page switch, and Add a screen" />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">Screens</h3>
            <Steps items={[
              { k: 1, text: <>Open <b className="text-slate-900">Communication → Digital Signage</b>. The main screen's address is <b className="text-slate-900">elderloop.xyz/</b> plus your facility number. Each extra screen adds its own name, like <b className="text-slate-900">/1002-il</b>.</> },
              { k: 2, text: <>Pick a layout for each screen. <b className="text-slate-900">Signage</b> shows announcements with today's menu and Coming Up beside them. <b className="text-slate-900">TV slideshow</b> shows one full-screen slide at a time.</> },
              { k: 3, text: <>To add a screen, type a name, check the address, pick a layout, and click <b className="text-slate-900">Add screen</b>. Use the copy button to grab its address for the TV.</> },
            ]} />
            <Tip>Nobody needs to sign in on the TV. The screens are public pages that show only what you post for them, and they keep working whoever is or isn't signed in on that computer. They pick up changes within a minute and reload themselves after an ElderLoop update.</Tip>
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3 mt-6">Weather page</h3>
            <Steps items={[
              { k: 1, text: <>Turn on the <b className="text-slate-900">Weather page</b> switch and click <b className="text-slate-900">Save weather setting</b>. It shows on every screen: a weather slide in the rotation, and on the Signage layout the temperature beside the clock as well.</> },
              { k: 2, text: <>The weather is for the community's ZIP code from <b className="text-slate-900">Admin Panel → Org Settings → Edit</b>. To show somewhere else, type a different ZIP code in the box. The town it found shows next to the box. Clear the box to go back to the community's ZIP.</> },
              { k: 3, text: <>It shows the current temperature and the next 5 days with highs, lows and chance of rain, from the National Weather Service. It updates every 15 minutes.</> },
            ]} />
            <Frame src={SHOT('signage-weather.png')} alt="Weather slide on the Signage layout" caption="The weather slide on the Signage layout, with the temperature beside the clock" />
            <Tip warn>Watches and warnings from the National Weather Service (a tornado warning or winter storm watch, for example) show in red on the weather slide. They're a reminder only: follow your community's emergency plan and official alerts, not the TV.</Tip>
          </SectionBlock>

          <QuickRefTable rows={[
            ['Turn on your own texts', 'Settings → Text Messages'],
            ['Record a resident\'s text consent', 'Directory → edit resident → Agreed to receive … by text'],
            ['Have AI write, improve, or translate a message', 'New Message / New Announcement → Write with AI'],
            ['Post a community update', 'New Announcement'],
            ['Pin something important to the top', 'New Announcement → Pin to top of board'],
            ['Schedule a post for later', 'New Announcement → Post Date'],
            ['See the TV screens and their addresses', 'Digital Signage (Supervisor+)'],
            ['Add a TV screen', 'Digital Signage → Add a screen'],
            ['Turn the weather page on or off', 'Digital Signage → Weather page switch → Save weather setting'],
            ['Show weather for a different ZIP', 'Digital Signage → Weather page → ZIP code'],
            ['Format an announcement or paste HTML', 'New Announcement → Message toolbar → HTML'],
            ['Send a direct message to residents or staff', 'Broadcast Messages tab → New Message'],
            ['Send a common message fast', 'Broadcast Messages tab → Quick Send'],
          ]} />

          <GuideFooter label="Communication Module" />
        </main>
      </div>
    </div>
  )
}
