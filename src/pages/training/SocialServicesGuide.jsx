import { Frame, ShotsPair, Steps, Tip, SectionBlock, GuideHeader, GuideMasthead, GuideTOC, QuickRefTable, GuideFooter } from './TrainingComponents'

const SHOT = (name) => `/training/social-services/${name}`

const NAV = [
  { id: 'profiles', num: '01', label: 'Social Profiles' },
  { id: 'mood', num: '02', label: 'Mood & Behavior' },
  { id: 'notes', num: '03', label: 'Case Notes' },
  { id: 'goals', num: '04', label: 'Goals' },
  { id: 'grievances', num: '05', label: 'Grievances' },
  { id: 'conferences', num: '06', label: 'Care Conferences' },
  { id: 'discharge', num: '07', label: 'Discharge Planning' },
  { id: 'resources', num: '08', label: 'Resources' },
  { id: 'dashboard', num: '09', label: 'Director Dashboard' },
  { id: 'ai', num: '10', label: 'AI Assist' },
  { id: 'pcc', num: '11', label: 'Sending to PointClickCare' },
]

export default function SocialServicesGuide() {
  return (
    <div className="min-h-screen bg-slate-50">
      <GuideHeader backTo="/training" backLabel="← All training guides" />
      <GuideMasthead
        eyebrow="ElderLoop Staff Training"
        title="Social Services"
        dek="A working guide to every tab in the Social Services module — what each screen is for, how to use it day-to-day, and where the data ends up."
        chips={['For: Social Services staff, Supervisors, Managers', 'Where: Sidebar → Social Services', '9 tabs', 'AI Assist available']}
      />

      <div className="max-w-5xl mx-auto px-6 grid md:grid-cols-[200px_minmax(0,1fr)] gap-10 py-4">
        <GuideTOC nav={NAV} />

        {/* Content */}
        <main className="min-w-0">

          <SectionBlock id="profiles" num="01" title="Social Profiles"
            dek="The full psycho-social record for a resident — cognitive status, background, family & support system, advance directives, and (new) caseload assignment and annual review tracking.">
            <Frame src={SHOT('social-profiles.png')} alt="Social Profile detail view" caption="A resident's Social Profile, open to the Case Management & Review section" />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">How to use it</h3>
            <Steps items={[
              { k: 1, text: 'Search or scroll the resident list on the left, then click a name to open their profile.' },
              { k: 2, text: 'Work down the sections: Cognitive & Functional Status, Personal Background, Family & Support, Psycho-Social Assessment, Advance Directives & Legal.' },
              { k: 3, text: <>In <b className="text-slate-900">Case Management &amp; Review</b>, set the <b className="text-slate-900">Assigned Social Worker</b> and click <b className="text-slate-900">Mark Reviewed Today</b> once you've completed an annual review — this logs today's date and automatically sets the next review due date one year out.</> },
              { k: 4, text: <>A resident with no profile yet shows an amber <b className="text-slate-900">No profile yet</b> badge; residents nearing or past their review date show a due-soon or overdue badge next to their name.</> },
            ]} />
            <Tip>Only social workers appear in the Assigned Social Worker dropdown: anyone in the Social Services department, at any level. Managers, supervisors, Org Admins and the Administrator of other departments don't. To add someone, put them in the Social Services department on their staff record.</Tip>
          </SectionBlock>

          <SectionBlock id="mood" num="02" title="Mood & Behavior"
            dek="A quick daily log of resident mood and any behavioral concerns — built for logging in seconds between rounds, not a long-form note.">
            <Frame src={SHOT('mood-behavior.png')} alt="Mood and Behavior log" caption="The Mood & Behavior log, filterable by resident, mood, and shift" />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">How to use it</h3>
            <Steps items={[
              { k: 1, text: <>Click <b className="text-slate-900">Quick Log Mood</b>, pick the resident, mood, and shift.</> },
              { k: 2, text: <>If anything is off, flag <b className="text-slate-900">Concerns</b> and add a short trigger note (e.g. "Family visit," "Medication change") — these notes feed the Director Dashboard's trigger-keyword chart.</> },
              { k: 3, text: "Use the filter bar to pull up one resident's history before a care conference or physician visit." },
            ]} />
          </SectionBlock>

          <SectionBlock id="notes" num="03" title="Case Notes"
            dek="A general contact log — phone calls, family meetings, hallway check-ins — for anything worth a record that doesn't need its own dedicated form.">
            <ShotsPair>
              <Frame src={SHOT('case-notes-list.png')} alt="Case Notes list" caption="Case Notes list, with follow-up and EMR badges" />
              <Frame src={SHOT('case-notes-modal.png')} alt="New Case Note form" caption="Logging a new contact" />
            </ShotsPair>
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">How to use it</h3>
            <Steps items={[
              { k: 1, text: 'Click New Case Note, choose the resident and contact type (in person, phone, family meeting, email, other).' },
              { k: 2, text: <>Write what was discussed or observed in <b className="text-slate-900">Summary</b>. Add duration if useful for your records.</> },
              { k: 3, text: <>Toggle <b className="text-slate-900">Follow-up needed</b> and set a date if something needs a second touch.</> },
            ]} />
            <Tip><b className="text-slate-900">Also documented in EMR</b> is a manual flag so your team knows a contact is already charted in PointClickCare or MatrixCare, and this entry is just the quick internal log, not a duplicate of the official chart. Once your community is connected to PointClickCare, this becomes <b className="text-slate-900">I already charted this in PointClickCare</b>, and you can send the note there instead of charting it twice: see <a href="#pcc" className="text-brand-600 underline">Sending to PointClickCare</a> below. Set a follow-up date and you'll get a push notification the morning it's due — see the note at the end of the Goals section below for how that works.</Tip>
          </SectionBlock>

          <SectionBlock id="goals" num="04" title="Goals"
            dek="Trackable social/emotional goals for a resident — not a single free-text field, but a real list where each goal has its own category, status, and target date.">
            <ShotsPair>
              <Frame src={SHOT('goals-list.png')} alt="Goals list" caption="Active goals, filterable by resident and status" />
              <Frame src={SHOT('goals-modal.png')} alt="New Goal form" caption="Setting a new goal — category, plan, status, and target date" />
            </ShotsPair>
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">How to use it</h3>
            <Steps items={[
              { k: 1, text: <>Click <b className="text-slate-900">New Goal</b>, pick the resident and a category — Social Engagement, Emotional Wellbeing, Family Relationships, Independence / ADLs, Cognitive / Behavioral, or Other.</> },
              { k: 2, text: <>Write the goal itself in <b className="text-slate-900">Goal</b> (short and specific — e.g. "Attend 2 group activities per week") and use <b className="text-slate-900">Description / Plan</b> for how you'll work toward it.</> },
              { k: 3, text: <>Move <b className="text-slate-900">Status</b> from Not Started → In Progress as work happens, then to <b className="text-slate-900">Met</b> once it's achieved — that reveals an Achieved Date field, pre-filled with today. Use <b className="text-slate-900">Discontinued</b> for a goal that's no longer relevant rather than deleting it.</> },
              { k: 4, text: 'By default the list shows only active (Not Started / In Progress) goals — switch the status filter to see everything, or just goals that are Met.' },
            ]} />
            <Tip>A goal past its target date and still active shows a red <b className="text-slate-900">Overdue</b> badge right on the card — no need to cross-check dates by hand. And every morning, anyone with Push Notifications turned on (Settings → Push Notifications) gets a single reminder summarizing that day's due Case Note follow-ups and Goal target dates together — sent to whoever created the note or goal, so it always reaches the right person.</Tip>
          </SectionBlock>

          <SectionBlock id="grievances" num="05" title="Grievances"
            dek="Formal complaint intake through investigation and resolution — filed by or on behalf of a resident, tracked until closed.">
            <Frame src={SHOT('grievances.png')} alt="Grievances list" caption="Open and resolved grievances, with days-open tracking" />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">How to use it</h3>
            <Steps items={[
              { k: 1, text: "Click New Grievance to file a complaint — who it's from, what it's about, and the date received." },
              { k: 2, text: 'Move it through Investigating to Resolved (or Withdrawn), logging your findings and resolution along the way.' },
              { k: 3, text: "Grievances open longer than 30 days surface as a compliance alert on the Director Dashboard — don't let one sit untouched." },
            ]} />
          </SectionBlock>

          <SectionBlock id="conferences" num="06" title="Care Conferences"
            dek="Scheduled care-plan meetings with residents and families — the agenda, attendees, and notes all live in one place.">
            <Frame src={SHOT('care-conferences.png')} alt="Care Conferences list" caption="Scheduled and completed care conferences" />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">How to use it</h3>
            <Steps items={[
              { k: 1, text: 'Schedule a conference with a date, facilitator, and the resident it’s for.' },
              { k: 2, text: 'After the meeting, log attendees and notes, and mark it complete.' },
            ]} />
          </SectionBlock>

          <SectionBlock id="discharge" num="07" title="Discharge Planning"
            dek="The full discharge workflow — destination, post-acute needs, barriers, family involvement, and the resources you've lined up — from first planning conversation to the day someone leaves.">
            <Frame src={SHOT('discharge-planning.png')} alt="Discharge Planning list" caption="Discharge Planning — status tiles and plan list" />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">How to use it</h3>
            <Steps items={[
              { k: 1, text: <>Click <b className="text-slate-900">New Discharge Plan</b> as soon as discharge becomes a real possibility — status starts at Planning.</> },
              { k: 2, text: <>Check off <b className="text-slate-900">Post-Acute Needs</b> (home health, PT/OT, DME, transportation, etc.) as you identify them, and note what's been arranged and any barriers.</> },
              { k: 3, text: <>Move status to <b className="text-slate-900">Ready</b> when the plan is set, then to <b className="text-slate-900">Discharged</b> on the day itself — that unlocks the Actual Discharge Date field and writes the final Discharge Summary.</> },
            ]} />
            <Tip>Plans due within 14 days show up under <b className="text-slate-900">Due Within 14 Days</b> on this tab and on the Director Dashboard's <b className="text-slate-900">Upcoming Discharges</b> tile — a quick way to see who needs attention this week.</Tip>
          </SectionBlock>

          <SectionBlock id="resources" num="08" title="Resources"
            dek="Your community's own directory of outside agencies — hospice, home health, transportation, legal aid, and more — plus a log of every referral you send out.">
            <ShotsPair>
              <Frame src={SHOT('resources-directory.png')} alt="Resources directory" caption="Directory — build this once, reuse it for every referral" />
              <Frame src={SHOT('resources-referrals.png')} alt="Referral log" caption="Referral Log — tracked from Pending through Completed" />
            </ShotsPair>
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">How to use it</h3>
            <Steps items={[
              { k: 1, text: 'Build the Directory once: click Add Resource, pick a category, add contact details and the area they serve.' },
              { k: 2, text: <>To refer a resident, click <b className="text-slate-900">Log Referral</b> directly on a resource's card — it pre-fills that agency so you only need to pick the resident and reason.</> },
              { k: 3, text: <>For a one-off agency that isn't in your directory yet, start a referral from scratch and switch to <b className="text-slate-900">Not in directory</b> to type the name in free-text.</> },
              { k: 4, text: 'Update the referral’s status as it moves from Pending → Contacted → Scheduled → Completed (or Declined), and log the outcome.' },
            ]} />
            <Tip>This directory is entirely local to your organization — it's a reference tool for your team, not something that syncs to PointClickCare, MatrixCare, or any outside system. Keep it current directly here.</Tip>
          </SectionBlock>

          <SectionBlock id="dashboard" num="09" title="Director Dashboard" roleNote="Directors & Admins only"
            dek="Facility-wide compliance alerts, trend charts, and a per-worker caseload summary — the view a Social Services Director uses to know where to spend the week's attention.">
            <Frame src={SHOT('director-dashboard.png')} alt="Director Dashboard compliance alerts" caption="Compliance alert banner and the Open Referrals / Upcoming Discharges tiles" />
            <Frame src={SHOT('director-dashboard-caseload.png')} alt="Caseload Summary table" caption="Caseload Summary — assigned residents, open grievances, and workload per worker" />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">What's on it</h3>
            <Steps items={[
              { k: '•', text: 'Compliance alerts: residents missing an initial assessment, past their review due date, missing an advance directive on file, or with a grievance open more than 30 days.' },
              { k: '•', text: 'Open Referrals and Upcoming Discharges: live counts pulled from the Resources and Discharge Planning tabs.' },
              { k: '•', text: 'Trend charts: mood distribution, grievances by month, behavioral concern trend, and common trigger keywords.' },
              { k: '•', text: 'Caseload Summary: every Social Services / Supervisor / Manager / Org Admin / Administrator, with their assigned residents, open grievances, scheduled conferences, and a workload indicator.' },
            ]} />
          </SectionBlock>

          <SectionBlock id="ai" num="10" title="AI Assist" roleNote="AI Add-on · Clinical"
            dek="Three time-savers for documentation: turn rough notes into a structured case note, sort care conference notes into the right boxes, and get care-plan goal ideas drawn from a resident's records. Nothing is saved until you choose to use it.">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">Polish a case note</h3>
            <Frame narrow src={SHOT('ai-case-note.png')} alt="Polished DAP case note suggestion" caption="Rough notes in, a Data / Assessment / Plan note out — with the resident's own words kept and a follow-up suggested" />
            <Steps items={[
              { k: 1, text: <>In <b className="text-slate-900">New Case Note</b>, type your notes into <b className="text-slate-900">Summary</b> however they come — shorthand and all.</> },
              { k: 2, text: <>Click <b className="text-slate-900">Polish note (DAP format)</b>. The AI rewrites them as <b className="text-slate-900">Data / Assessment / Plan</b>, keeps the resident's own words in quotes, and suggests whether a follow-up is needed and why.</> },
              { k: 3, text: <>Click <b className="text-slate-900">Use this note</b> to replace the Summary (and turn on Follow-up if it was suggested). <b className="text-slate-900">Undo</b> restores your original text.</> },
            ]} />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">Organize care conference notes</h3>
            <Frame narrow src={SHOT('ai-care-conference.png')} alt="Care conference notes organized into sections" caption="Goals reviewed with status, the new goal, and follow-ups with who's responsible — ready to drop into the form" />
            <Steps items={[
              { k: 1, text: <>During or after the meeting, type or paste your raw notes into <b className="text-slate-900">Meeting Summary</b>.</> },
              { k: 2, text: <>Click <b className="text-slate-900">Organize into sections</b>. The AI sorts everything into Meeting Summary, Goals Reviewed (with met / not met status), New Goals Set, and Follow-up Action Items — with who's responsible and the target date when your notes say so.</> },
              { k: 3, text: <>Review the preview and click <b className="text-slate-900">Use these</b> to fill all four boxes. Anything you'd already typed in the goal or follow-up boxes is kept and merged in. <b className="text-slate-900">Undo</b> puts everything back.</> },
            ]} />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">Suggest care-plan goals</h3>
            <Frame narrow src={SHOT('ai-goals.png')} alt="Suggested care-plan goals" caption="Each suggestion shows its category, review period, plan, and what in the record it's based on" />
            <Steps items={[
              { k: 1, text: <>In <b className="text-slate-900">New Goal</b>, pick the resident. Optionally type a focus in the Goal box first — e.g. "loneliness since roommate moved out".</> },
              { k: 2, text: <>Click <b className="text-slate-900">Suggest goals from this resident's records</b>. The AI reviews their social profile, recent case notes, mood logs, latest care conference, and existing goals, and suggests three measurable goals — each with a plan, a 30/60/90-day review period, and <b className="text-slate-900">what in the record it's based on</b>.</> },
              { k: 3, text: <>Click <b className="text-slate-900">Use this goal</b> to fill in the category, goal, plan, and target date. Use <b className="text-slate-900">Show other suggestions</b> to pick a different one, or <b className="text-slate-900">Undo</b>.</> },
            ]} />
            <Tip>The AI only uses what's in your notes and records — it's told never to add diagnoses, events, or plans that aren't there, and to leave a section as "None noted" rather than guess. Resident names are never sent to the AI. Still, you're the professional of record: read every suggestion before using it.</Tip>
            <div className="mt-4" />
            <Tip warn>Because these features handle resident health information, they're only available once ElderLoop has enabled Clinical AI for your community. If Admin Panel → AI Add-on shows Social Services as "Requires HIPAA approval," the buttons won't appear yet.</Tip>
          </SectionBlock>

          <SectionBlock id="pcc" num="11" title="Sending to PointClickCare" roleNote="Communities connected to PointClickCare"
            dek="Send your case note or discharge plan into the resident's PointClickCare chart as a progress note, so it's charted once. You send your own notes, signed in with your own PointClickCare login.">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">Sending a note</h3>
            <Steps items={[
              { k: 1, text: <>Save the case note or discharge plan first, then open it again.</> },
              { k: 2, text: <>Under <b className="text-slate-900">Send to PointClickCare</b>, click <b className="text-slate-900">Sign in with PointClickCare</b>. A PointClickCare window opens: sign in with your own PointClickCare username and password.</> },
              { k: 3, text: <>The note posts to the resident's chart under your name, and the window closes. The note now shows <b className="text-slate-900">PointClickCare: In PointClickCare</b>. Hover over it to see who sent it and when.</> },
            ]} />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">Several notes at once</h3>
            <Steps items={[
              { k: 1, text: <>On Case Notes or Discharge Planning, click <b className="text-slate-900">Send N unsent to PointClickCare</b>. It lists your own notes that aren't in PointClickCare yet.</> },
              { k: 2, text: <>Tick the ones to send and sign in once. They're all posted under your PointClickCare login.</> },
            ]} />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">Already charted, or a mistake</h3>
            <Steps items={[
              { k: '•', text: <>If you typed the note straight into PointClickCare, tick <b className="text-slate-900">I already charted this in PointClickCare</b> on the note. ElderLoop then won't send it or list it as unsent, so it's never charted twice.</> },
              { k: '•', text: <>If a note you sent was wrong, mark it entered in error in ElderLoop, then click <b className="text-slate-900">Sign in with PointClickCare</b> under <b className="text-slate-900">Strike this note out in PointClickCare</b>. The author can do this, and so can the Social Services Director when the author isn't available.</> },
            ]} />
            <Tip>Only the person who wrote a note can send it; other people see "Only the author can send this to PointClickCare." ElderLoop never keeps your PointClickCare login: you sign in each time you send. The resident must be linked to PointClickCare (Import Residents → Sync Now). Every send is listed on the <b className="text-slate-900">PointClickCare</b> tab in Social Services and in Admin Panel → PointClickCare. Until your community is connected, notes show a greyed-out <b className="text-slate-900">PointClickCare: coming soon</b> label.</Tip>
          </SectionBlock>

          <QuickRefTable rows={[
            ['Turn rough notes into a DAP case note', 'New Case Note → Polish note (DAP format)'],
            ['Sort meeting notes into conference sections', 'Care Conference → Organize into sections'],
            ['Get goal ideas from a resident’s records', 'New Goal → Suggest goals from this resident’s records'],
            ['Log today’s mood or a behavioral concern', 'Mood & Behavior → Quick Log Mood'],
            ['Record a phone call or family meeting', 'Case Notes → New Case Note'],
            ['Set or update a resident’s goal', 'Goals → New Goal'],
            ['See what’s overdue across goals', 'Goals → Overdue badge, or daily push reminder'],
            ['File a complaint', 'Grievances → New Grievance'],
            ['Schedule or write up a care conference', 'Care Conferences'],
            ['Start or update a discharge plan', 'Discharge Planning'],
            ['Refer a resident to an outside agency', 'Resources → Log Referral'],
            ['See who’s overdue for their annual review', 'Social Profiles badge, or Director Dashboard'],
            ['Check my caseload or team workload', 'Director Dashboard → Caseload Summary'],
            ['Send a note to PointClickCare', 'Open the saved note → Sign in with PointClickCare'],
            ['Send several of your notes at once', 'Case Notes → Send N unsent to PointClickCare'],
            ['Mark a note already charted in PointClickCare', 'Open the note → I already charted this in PointClickCare'],
          ]} />

          <GuideFooter label="Social Services Module" />
        </main>
      </div>
    </div>
  )
}
