import { Link } from 'react-router-dom'
import { Steps, Tip, SectionBlock, GuideHeader, GuideMasthead, GuideTOC, QuickRefTable, GuideFooter } from './TrainingComponents'

// Text first; screenshots are added in the screenshot pass (public/training/admin/).
const NAV = [
  { id: 'start',     num: '01', label: 'Before you start' },
  { id: 'settings',  num: '02', label: 'Org Settings' },
  { id: 'lists',     num: '03', label: 'Departments & lists' },
  { id: 'users',     num: '04', label: 'Adding staff' },
  { id: 'templates', num: '05', label: 'Job Roles' },
  { id: 'access',    num: '06', label: "One person's access" },
  { id: 'residents', num: '07', label: 'Residents & families' },
  { id: 'billing',   num: '08', label: 'Billing & add-ons' },
  { id: 'celebrate', num: '09', label: 'Celebrations' },
  { id: 'phi',       num: '10', label: 'Health Data Access' },
  { id: 'pcc',       num: '11', label: 'PointClickCare' },
]

const B = ({ children }) => <b className="text-slate-900">{children}</b>
const H3 = ({ children }) => <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">{children}</h3>
const P = ({ children }) => <p className="text-[15px] text-slate-700 mb-6">{children}</p>
const GuideLink = ({ to, children }) => <Link to={to} className="text-brand-700 font-semibold hover:underline">{children}</Link>

export default function AdminSetupGuide() {
  return (
    <div className="min-h-screen bg-slate-50">
      <GuideHeader backTo="/training" backLabel="← All training guides" />
      <GuideMasthead
        eyebrow="ElderLoop Admin Training"
        title="Admin Setup"
        dek="Everything an Org Admin sets up for a community: settings and modules, departments, staff logins, what each role can see and change, residents, billing, and the staff celebration calendar."
        chips={['For: Org Admins, Platform Admins', 'Where: Sidebar → Admin Panel', '10 tabs']}
      />

      <div className="max-w-5xl mx-auto px-6 grid md:grid-cols-[200px_minmax(0,1fr)] gap-10 py-4">
        <GuideTOC nav={NAV} />

        <main className="min-w-0">

          <SectionBlock id="start" num="01" title="Before you start"
            dek="Who can use the Admin Panel, and the order that makes setup go smoothly.">
            <H3>Who sees what</H3>
            <P>
              <B>Org Admins</B> see every Admin Panel tab. The <B>Administrator</B> (the community's NHA) sees only <B>Billing</B>, unless they've also been made a <B>Platform Admin</B> (Users → edit the Administrator → <B>Also a Platform Admin</B>). Org Admin is the system role that runs ElderLoop. It isn't a rank above the Administrator.
            </P>
            <H3>Recommended order</H3>
            <Steps items={[
              { k: 1, text: <><B>Org Settings</B>: name, logo, regulatory state, which modules are on, approval thresholds.</> },
              { k: 2, text: <><B>Lists &amp; Pick Lists</B>: departments, vehicles, inspection areas, checkpoints, and the other lists your modules use.</> },
              { k: 3, text: <><B>Job Roles</B>: check the default roles (one per department and level), and build any custom ones before you add people.</> },
              { k: 4, text: <><B>Users</B>: add staff with their department and level.</> },
              { k: 5, text: <><B>Residents</B>: import from a spreadsheet, then link family members.</> },
              { k: 6, text: <><B>One person's access</B>: add an extra Job Role, or add or remove a single permission, only where someone needs something different.</> },
            ]} />
            <Tip>For how Job Roles, levels, approvals, and Emergency Edit work, see <GuideLink to="/training/access">Roles &amp; Access</GuideLink>.</Tip>
          </SectionBlock>

          <SectionBlock id="settings" num="02" title="Org Settings"
            dek="The community's details and which modules appear in the sidebar.">
            <Steps items={[
              { k: 1, text: <>Open <B>Admin Panel → Org Settings</B> and click <B>Edit</B>.</> },
              { k: 2, text: <>Set the <B>Organization Name</B>, the address (<B>Street Address</B>, <B>City</B>, <B>State</B>, <B>ZIP Code</B>), <B>Phone</B> and <B>Website</B>, and upload a <B>Community Logo</B> (square works best). The logo appears in the sidebar and on printouts. The ZIP code is also where the weather page on Digital Signage gets its forecast.</> },
              { k: 3, text: <>Choose the <B>Regulatory State</B> the community is licensed under. It drives the state-specific citations in Maintenance → Compliance.</> },
              { k: 4, text: <>Under <B>Enabled Modules</B>, click modules on or off. Off modules disappear from everyone's sidebar.</> },
              { k: 5, text: <>Click <B>Save Settings</B>. The sidebar updates right away.</> },
            ]} />
            <H3>Locked modules</H3>
            <P>
              A lock with <B>Upgrade</B> means the module isn't in your plan (see Billing). <B>Needs BAA</B> marks the health modules (Nursing, Social Services, Incident Reports, clinical AI). ElderLoop turns those on once the business associate agreements are signed, so health information is protected from day one.
            </P>
            <H3>Approval thresholds</H3>
            <P>
              On the same tab, set the amounts above which the Administrator approves first: <B>purchase order or vendor job over ($)</B> (default $1,000) and <B>overtime per employee per week over (hours)</B> (default 8). Click <B>Save Thresholds</B>.
            </P>
            <H3>Idle sign-out</H3>
            <P>
              ElderLoop signs people out after a stretch with no activity. On the same tab, <B>Idle Sign-out</B> sets how long. <B>Health-information departments</B> can be 5 to 60 minutes (HIPAA expects a short time). <B>All other departments</B> can be up to 12 hours, which suits a maintenance or front-desk computer. Tick the <B>Departments that work with resident health information</B>. Someone in several departments gets the health-information time if any of theirs is ticked. Org Admins, the Administrator, portal logins and staff with no department always get the health-information time. Click <B>Save Idle Sign-out</B>. A change applies at each person's next sign-in or page reload. Both times start at 30 minutes.
            </P>
            <Tip>PointClickCare Facility ID is optional. Fill it in only if the community uses PointClickCare; it enables a Sync Now button when importing residents.</Tip>
          </SectionBlock>

          <SectionBlock id="lists" num="03" title="Departments & lists"
            dek="The pick lists every module draws from. Set them up once; staff choose from them every day.">
            <P>Open <B>Admin Panel → Lists &amp; Pick Lists</B>. Each list has its own tab:</P>
            <Steps items={[
              { k: '•', text: <><B>Departments</B>: the departments staff belong to. ElderLoop starts with the common ones (Nursing, Dietary, Housekeeping, Maintenance, Activities, and more); add any your community uses.</> },
              { k: '•', text: <><B>Vehicles</B>: name, plate, and capacity for Transportation.</> },
              { k: '•', text: <><B>Inspection Areas</B> and <B>Inspect. Checklist</B>: rooms and common areas for Housekeeping inspections, and the items checked in each.</> },
              { k: '•', text: <><B>Security Checkpoints</B>: each checkpoint's location and radius for GPS-verified rounds.</> },
              { k: '•', text: <><B>Certification Types</B>: custom certifications to track, with how many days ahead to warn before they expire.</> },
              { k: '•', text: <><B>Utility Types</B>, <B>IT Categories</B>, <B>Asset Types</B>, <B>Asset Locations</B>: for Meter Readings and IT.</> },
            ]} />
          </SectionBlock>

          <SectionBlock id="users" num="04" title="Adding staff"
            dek="Each person gets their own login. Their department and level hand out the matching Job Roles.">
            <Steps items={[
              { k: 1, text: <>Open <B>Admin Panel → Users</B> and click <B>Add User</B>.</> },
              { k: 2, text: <>Enter their name and <B>email</B>. They'll get an email with a link to set their own password, so there's no temporary password to hand out.</> },
              { k: 3, text: <>Choose the <B>Account Type</B>: <B>Staff</B> for almost everyone, <B>Administrator</B> for the NHA, <B>Org Admin</B> for the person who runs ElderLoop. (Resident and Family logins are made from the resident's profile instead.)</> },
              { k: 4, text: <>For Staff, add their <B>department and level</B>: Employee, Supervisor, or Manager. Each one gives them that department's default Job Role. Someone can belong to more than one department (for example a Dietary Manager who also supervises Housekeeping).</> },
              { k: 5, text: <>Click <B>Create User</B>. Edit them later (pencil icon) to add a job title, phones, hire date, or admin-only notes.</> },
            ]} />
            <Tip warn>Department and level matter. Someone with no department has only the Everyone role: the shared pages and their own items. Check every person's department before go-live.</Tip>
            <H3>When someone leaves</H3>
            <P>Click the <B>deactivate</B> icon on their row. Their login stops working, but their history (notes, work orders, time punches) stays. Uncheck <B>Active Account</B> in their edit form to do the same thing. Your plan's staff limit counts active accounts only.</P>
            <P>The <B>2FA</B> column shows who has two-factor sign-in on. See <GuideLink to="/training/two-factor">Two-Factor Sign-In</GuideLink> for resets.</P>
          </SectionBlock>

          <SectionBlock id="templates" num="05" title="Job Roles"
            dek="A Job Role is a set of things someone can do, module by module. People can hold several; the database enforces exactly what they add up to.">
            <Steps items={[
              { k: 1, text: <>Open <B>Admin Panel → Job Roles</B>. Roles are grouped: <B>Everyone</B> (every staff login), <B>Administrator</B> (the NHA), <B>Custom roles</B>, and <B>Department roles</B> (one per department and level).</> },
              { k: 2, text: <>Click a role to see its grid: modules down the side, the seven actions across the top (<B>View, Create, Edit, Approve, Delete, Settings, Costs</B>). Click a box to turn it on or off; it saves right away. Hover a box to see what that action allows in that module.</> },
              { k: 3, text: <>Click <B>New Job Role</B> to make your own, for example "Transportation Coordinator" or "Dietary Aide (no costs)". Start empty or from a copy of an existing role. Add people under <B>People with this role</B>.</> },
              { k: 4, text: <>Changing a role changes it for everyone who has it, the next time they sign in or refresh.</> },
            ]} />
            <Tip>Department roles are handed out automatically from each person's department and level, so you rarely need to assign them by hand. View is separate: give View when people should see everyone's records, and leave it off when they only file requests (they always see their own). Org Admins can always do everything; Job Roles don't apply to them.</Tip>
          </SectionBlock>

          <SectionBlock id="access" num="06" title="One person's access"
            dek="Extra roles and one-off changes for a single person, on their Edit User screen.">
            <Steps items={[
              { k: 1, text: <>Open <B>Admin Panel → Users</B> and edit the person. Their Job Roles are listed; ones marked <B>auto</B> come from their department and level (plus Everyone, or Administrator for the NHA).</> },
              { k: 2, text: <>Use <B>Add a Job Role</B> for anything extra. For example, a Social Services Director who also oversees rides gets <B>Transportation Supervisor</B>. Remove a role you added with its ×.</> },
              { k: 3, text: <>Open <B>Effective access</B> to see the grid of what they can do. <B>Blue</B> boxes come from their roles (hover to see which), <B>green</B> are added just for them, <B>red</B> are removed just for them. Click a box to add or remove one permission; click again to go back.</> },
            ]} />
            <Tip>Use one-off changes sparingly. If several people need the same thing, make or change a Job Role instead. That keeps everyone's access easy to read.</Tip>
            <H3>Changing someone's sign-in email</H3>
            <P>On their Edit User screen, click <B>Change</B> next to the email (or edit the email on the Staff screen). The new address becomes their login right away and their password stays the same, so there's no new setup email. ElderLoop emails both the old and new address to let them know. Org Admins and HR/Payroll Managers can do this for staff.</P>
          </SectionBlock>

          <SectionBlock id="residents" num="07" title="Residents & families"
            dek="Bring residents in from a spreadsheet, then connect their family members.">
            <Steps items={[
              { k: 1, text: <>Open <B>Admin Panel → Lists &amp; Pick Lists → Residents</B> and click <B>Import from CSV/Excel</B>. Download the CSV template if you need one.</> },
              { k: 2, text: <>Drop in a CSV or Excel file (up to 5,000 residents), match your columns to ElderLoop's, and choose what to do with residents who are already in ElderLoop.</> },
              { k: 3, text: <>Review the result. Any rows that couldn't be imported are listed with the reason.</> },
              { k: 4, text: <>Under <B>Family Links</B>, connect family members to their resident. Family Portal logins are granted from the resident's profile in the Directory. Org Admins can change a resident's or family member's portal email there too; their password stays the same.</> },
            ]} />
          </SectionBlock>

          <SectionBlock id="billing" num="08" title="Billing & add-ons" roleNote="Org Admin & Administrator"
            dek="Your plan, add-ons, and invoices. The Administrator can use this tab too.">
            <Steps items={[
              { k: 1, text: <>Open <B>Admin Panel → Billing</B> to see your plan and status.</> },
              { k: 2, text: <><B>Change Plan</B> to move up or down. Paid plans differ in how many residents and active staff you can have (Starter also has fewer modules). Upgrades are prorated; downgrades take effect at the end of the billing period.</> },
              { k: 3, text: <>Add or remove <B>add-ons</B> on Essential and Plus: the <B>AI Add-on</B> ($99/month) and <B>Budgets Add-on</B> ($79/month). Professional includes both. Budgets is also included for groups of three or more communities.</> },
              { k: 4, text: <>Download past <B>invoices</B> at the bottom of the tab.</> },
            ]} />
            <P>After adding AI, choose which sections use it and which model under <B>Admin Panel → AI Add-on</B>. See <GuideLink to="/training/ai">AI Assist</GuideLink>.</P>
          </SectionBlock>

          <SectionBlock id="celebrate" num="09" title="Celebrations"
            dek="The 'Celebrate Our Staff' calendar: appreciation weeks and days like Veterans Day, shown on everyone's Dashboard and in the accent color for staff who chose it.">
            <Steps items={[
              { k: 1, text: <>Open <B>Admin Panel → Celebrations</B>. Until you customize it, the community uses ElderLoop's standard calendar (National Nurses Week, Skilled Nursing Care Week, CNA Week, Environmental Services Week, Veterans Day, and more).</> },
              { k: 2, text: <>Add, edit, pause, or remove celebrations, with a name, emoji, color, and when it happens (fixed dates, or "the 2nd week of May").</> },
              { k: 3, text: <>While a celebration is running, every staff member's <B>Dashboard</B> shows a banner for it in that celebration's color, like "Happy Veterans Day!" Under that goes the celebration's <B>Dashboard message</B> if you wrote one, like "Thank you to every veteran in our community", or else "Thank you to everyone we're celebrating."</> },
              { k: 4, text: <>Staff who pick <B>Celebrate</B> as their accent color in Settings also see the whole app in each celebration's color during its week.</> },
            ]} />
          </SectionBlock>

          <SectionBlock id="phi" num="10" title="Health Data Access" roleNote="Org Admin & Platform Admin"
            dek="Who opened or changed residents' health information, and when. Use it to answer 'who looked at Mrs. X's chart?' or to review access for HIPAA.">
            <Steps items={[
              { k: 1, text: <>Open <B>Admin Panel → Health Data Access</B>. It shows the last 7 days of views and changes to nursing charts, Social Services records, incident reports, emergency and medical contacts, diet profiles, resident records, and anything sent to PointClickCare.</> },
              { k: 2, text: <>Narrow it by <B>Dates</B>, <B>Type</B> (viewed, changed, or both), <B>Staff member</B>, or <B>Resident</B>. Clicking a name in the list filters to that person or resident.</> },
              { k: 3, text: <><B>Export CSV</B> saves what's shown, for your privacy officer or a surveyor.</> },
            ]} />
            <P>Opening the same record again within 10 minutes counts once. The report lists names and records only, never the health information itself. "System (automatic)" means a change made by an import, a sync, or a scheduled job rather than a person. "ElderLoop support" is our team, when we open records while helping your community; that access is logged and checked by the same alerts as your staff's. Views are recorded from November 16, 2026 on.</P>
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3 mt-6">Unusual access alerts</h3>
            <P>ElderLoop checks each time health information is opened and flags four patterns at the top of the page, with a bell to the Org Admins and Platform Admins:</P>
            <Steps items={[
              { k: 1, text: <><B>Many residents in a short time</B>: one person opens 25 or more different residents' records within an hour.</> },
              { k: 2, text: <><B>Late-night access</B>: someone opens health information between 10 PM and 5 AM and has rarely been signed in at night, so night-shift staff aren't flagged.</> },
              { k: 3, text: <><B>Former resident's record</B>: a resident who has been inactive for 30 days or more.</> },
              { k: 4, text: <><B>After employment end date</B>: the person's Employment End Date has passed.</> },
            ]} />
            <P>An alert isn't proof of a problem. Click <B>Show activity</B> to see what the person opened, then <B>Mark reviewed</B> with what you found, or <B>Expected</B> if there was a good reason. Every review is kept in the audit log. An alert about you goes to the other admins, and you can't review it yourself. <B>Rules</B> changes the numbers, the hours, the time zone, and who gets the bell. Bells never include staff or resident names.</P>
          </SectionBlock>

          <SectionBlock id="pcc" num="11" title="PointClickCare" roleNote="Org Admin"
            dek="Connect the community to PointClickCare, bring residents in, and see what has been sent.">
            <Steps items={[
              { k: 1, text: <>Enter the <B>PointClickCare Facility ID</B> and <B>PointClickCare Org UUID</B> in <B>Org Settings</B>. Until they're there, none of the PointClickCare buttons appear.</> },
              { k: 2, text: <>Bring residents in with <B>Lists & Pick Lists → Residents → Import from CSV/Excel → Sync Now</B>. That links each resident to their PointClickCare record, which they need before anything can be sent for them.</> },
              { k: 3, text: <><B>Admin Panel → PointClickCare</B> is the log of Social Services progress notes sent to PointClickCare: who sent each one, when, and any that failed.</> },
            ]} />
            <P>There's no approval step. Only the person who wrote a case note or discharge plan sends it, by signing in with their own PointClickCare login, so it goes into the chart under their name. ElderLoop never keeps their PointClickCare login. A sent case note that was marked entered in error can be struck out in PointClickCare by its author or the Social Services Director. Emergency contacts and meter charges aren't sent through this: PointClickCare has no way to receive them, and meter charges go through the Resident Charges export instead.</P>
            <Tip>Until the connection is turned on, Social Services notes show a greyed-out <B>PointClickCare: coming soon</B> label. It doesn't do anything yet.</Tip>
          </SectionBlock>

          <QuickRefTable rows={[
            ['Change the community name or logo', 'Org Settings → Edit'],
            ['Turn a module on or off', 'Org Settings → Edit → Enabled Modules'],
            ['Set PO / overtime approval amounts', 'Org Settings → Approval Thresholds'],
            ['Set the community address (and weather ZIP)', 'Org Settings → Edit → Street Address … ZIP Code'],
            ['Change how long before idle sign-out', 'Org Settings → Idle Sign-out'],
            ['Add a department, vehicle, or checkpoint', 'Lists & Pick Lists'],
            ['Add a staff member', 'Users → Add User'],
            ['Change someone\'s department or level', 'Users → pencil icon'],
            ['Turn off a login for someone who left', 'Users → deactivate icon'],
            ['Change what a role can do', 'Job Roles → click the role → click boxes'],
            ['Make a custom role', 'Job Roles → New Job Role'],
            ['Give one person an extra role', 'Users → edit → Add a Job Role'],
            ['Add or remove one permission for one person', 'Users → edit → Effective access'],
            ['Import residents', 'Lists & Pick Lists → Residents → Import from CSV/Excel'],
            ['Change plan or add AI / Budgets', 'Billing'],
            ['Reset someone\'s two-factor', 'Users → reset icon'],
            ['See who looked at a resident\'s health information', 'Health Data Access → Resident'],
            ['Review an unusual-access alert', 'Health Data Access → Show activity → Mark reviewed'],
            ['See what was sent to PointClickCare', 'PointClickCare tab'],
          ]} />

          <GuideFooter label="Admin Setup" />
        </main>
      </div>
    </div>
  )
}
