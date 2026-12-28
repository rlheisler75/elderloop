import { Frame, ShotsPair, Steps, Tip, SectionBlock, GuideHeader, GuideMasthead, GuideTOC, QuickRefTable, GuideFooter } from './TrainingComponents'

const SHOT = (name) => `/training/property/${name}`

const NAV = [
  { id: 'units',        num: '01', label: 'Units' },
  { id: 'tenants',      num: '02', label: 'Tenants' },
  { id: 'leases',       num: '03', label: 'Leases & Rent Ledger' },
  { id: 'keys',         num: '04', label: 'Keys' },
  { id: 'walkthroughs', num: '05', label: 'Walkthroughs' },
  { id: 'notices',      num: '06', label: 'Notices' },
  { id: 'rentals',      num: '07', label: 'Short-Term Rentals' },
]

export default function PropertyGuide() {
  return (
    <div className="min-h-screen bg-slate-50">
      <GuideHeader backTo="/training" backLabel="← All training guides" />
      <GuideMasthead
        eyebrow="ElderLoop Staff Training"
        title="Property Management"
        dek="A working guide to running independent living units — from vacancy to lease to rent collection, plus keys, move-in/move-out walkthroughs, legal notices, and the guest apartments families can stay in."
        chips={['For: Property managers, Leasing staff, Admins', 'Where: Sidebar → Property Mgmt', '7 sections']}
      />

      <div className="max-w-5xl mx-auto px-6 grid md:grid-cols-[200px_minmax(0,1fr)] gap-10 py-4">
        <GuideTOC nav={NAV} />

        <main className="min-w-0">

          <SectionBlock id="units" num="01" title="Units"
            dek="Every independent living unit with its status, rent, size, and — if occupied — a direct link to the current tenant's lease and ledger.">
            <Frame src={SHOT('units.png')} alt="Property Management Units tab" caption="Import from residents builds units from where Independent Living residents live" />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">How to use it</h3>
            <Steps items={[
              { k: 1, text: <>Starting out? Click <b className="text-slate-900">Import from residents</b>. It creates a unit for every home where an Independent Living resident lives (Occupied), plus the empty homes beside them (Available). Run it again any time; units already there are skipped. Use <b className="text-slate-900">Add Unit</b> for anything else: unit number, building, type, bedrooms/bathrooms, square footage, market rent, and amenities.</> },
              { k: 2, text: <>Set <b className="text-slate-900">Status</b> — Available, Occupied, Notice Given, On Hold, Maintenance, or Offline — to keep the occupancy stat accurate.</> },
              { k: 3, text: <>An occupied unit's card shows its current tenant and lease number, with a dollar-sign shortcut straight to that lease's rent ledger. With no lease yet, the card shows the residents who live there.</> },
              { k: 4, text: <>If a Marketing lead has pointed at this exact unit as their interest, a rose-colored badge on the card shows who — a heads-up for which prospects to prioritize as a unit nears availability.</> },
            ]} />
            <Tip>The interest badge is read-only here — it's set from the Marketing module's Add/Edit Lead form, under "Interested In Specific Unit."</Tip>
          </SectionBlock>

          <SectionBlock id="tenants" num="02" title="Tenants"
            dek="Your tenants are your Independent Living residents: contact and emergency contact info, plus background check status, for everyone who has or has had a lease.">
            <Frame src={SHOT('tenants.png')} alt="Property Management Tenants tab" caption="Each row links to that tenant's active lease number and unit" />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">How to use it</h3>
            <Steps items={[
              { k: 1, text: <>Click <b className="text-slate-900">Add IL residents</b> to create a tenant for every Independent Living resident who doesn't have one yet. For one person, click <b className="text-slate-900">Add Tenant</b> and pick the resident; their name and contact details come from the resident record, so there's nothing to type twice.</> },
              { k: 2, text: <>Set <b className="text-slate-900">Background Check</b> status (Pending, Passed, Failed, Waived) as it's completed — a colored pill on the table tracks it at a glance.</> },
              { k: 3, text: <>A tenant isn't tied to a unit until they're attached to a lease — add the tenant first, then create their lease.</> },
            ]} />
            <Tip warn>When a resident moves out or moves to another level of care, an amber banner at the top lists any lease still open for them, and the lease row is flagged. End the lease and update the unit's status.</Tip>
          </SectionBlock>

          <SectionBlock id="leases" num="03" title="Leases & Rent Ledger"
            dek="Lease terms — rent, due day, late fee, utilities — and a running rent ledger per lease with a live balance.">
            <Frame src={SHOT('leases.png')} alt="Property Management Leases tab" caption="Status updates automatically feed the dashboard's occupancy stats" />
            <Frame src={SHOT('rent-ledger-modal.png')} alt="Rent Ledger modal" caption="Charges push the balance up, payments and credits bring it down" />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">How to use it</h3>
            <Steps items={[
              { k: 1, text: <>Click <b className="text-slate-900">New Lease</b>, pick a unit and tenant, set monthly rent, rent due day, and lease type (Month-to-Month, Fixed Term, Short Term).</> },
              { k: 2, text: <>Set which utilities the tenant pays, and pet deposit/fee if applicable.</> },
              { k: 3, text: <>Click the dollar-sign icon on any lease to open its <b className="text-slate-900">Rent Ledger</b> — post charges, payments, credits, late fees, or refunds, and the balance updates live.</> },
              { k: 4, text: <>Made a posting mistake? Click the <b className="text-slate-900">×</b> next to any ledger entry to void it — voided entries drop out of the balance but stay on record.</> },
            ]} />
            <Tip>Charges (rent, late fees, damage charges) push the balance up; payments, credits, and refunds bring it down — the balance banner turns red when a tenant owes money.</Tip>
            <Tip>Leases also tell electric billing who lives in each home. When the tenant pays the electric, saving the lease records them moving in on the start date. Setting a lease to <b className="text-slate-900">Terminated</b> with a <b className="text-slate-900">Move-out Date</b> records the move-out. The business office sees these in <b className="text-slate-900">Resident Charges → Meter Moves</b>, so keep start dates and move-out dates accurate. Draft leases don't count.</Tip>
          </SectionBlock>

          <SectionBlock id="keys" num="04" title="Keys"
            dek="A chain-of-custody log for every unit key, mailbox key, fob, and access code issued — so you always know what's out and to whom.">
            <Frame src={SHOT('keys.png')} alt="Property Management Keys tab" caption="Green checkmark returns a key; the warning icon marks one lost" />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">How to use it</h3>
            <Steps items={[
              { k: 1, text: <>Click <b className="text-slate-900">Issue Key</b>, pick the unit and tenant, key type (unit, mailbox, fob, keypad code, and more), and how many copies.</> },
              { k: 2, text: <>Click the checkmark icon when a key is returned, or the warning icon to mark it lost — both close out that key record.</> },
              { k: 3, text: <>The header count shows how many key records exist and how many are still checked out.</> },
            ]} />
          </SectionBlock>

          <SectionBlock id="walkthroughs" num="05" title="Walkthroughs"
            dek="A room-by-room condition checklist for move-in, move-out, periodic, and pre-lease inspections, with per-item notes and damage charges.">
            <Frame src={SHOT('walkthroughs.png')} alt="Property Management Walkthroughs tab" caption="Damage charges roll up from the checklist; Create work order sends repairs to Maintenance" />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">How to use it</h3>
            <Steps items={[
              { k: 1, text: <>Click <b className="text-slate-900">New Walkthrough</b>, choose the unit and type, and note whether the tenant was present.</> },
              { k: 2, text: <>Work through the room-by-room checklist — each item gets a condition (Good, Fair, Poor, Damaged, Missing), notes, and an optional charge.</> },
              { k: 3, text: <>Set the <b className="text-slate-900">Total Damage Charges</b> and notes to summarize what's owed — this shows directly on the walkthrough card.</> },
              { k: 4, text: <>Repairs needed? Click <b className="text-slate-900">Create work order</b> on the walkthrough. Maintenance gets a ticket with the unit's location and every Fair, Poor, Damaged or Missing item, and the card shows the work order number and status.</> },
            ]} />
            <Tip>Maintenance staff can do walkthroughs too. They see only this tab under Property Mgmt: no rents, leases or tenant details.</Tip>
          </SectionBlock>

          <SectionBlock id="notices" num="06" title="Notices"
            dek="Legal notices tied to a specific lease — late rent, pay-or-quit, lease violations, and more — tracked from draft through resolution.">
            <Frame src={SHOT('notices.png')} alt="Property Management Notices tab" caption="Overdue cure deadlines are highlighted in red" />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">How to use it</h3>
            <Steps items={[
              { k: 1, text: <>Click <b className="text-slate-900">Issue Notice</b> and select the lease — the unit and tenant fill in automatically.</> },
              { k: 2, text: <>Pick a <b className="text-slate-900">Notice Type</b> (Late Rent, Pay or Quit, Lease Violation, Eviction Filing, Rent Increase, and more), amount owed if applicable, and a cure deadline.</> },
              { k: 3, text: <>Move the <b className="text-slate-900">Status</b> forward as it progresses — Draft → Issued → Delivered → Acknowledged → Resolved, or Escalated if it needs to go further.</> },
            ]} />
          </SectionBlock>

          <SectionBlock id="rentals" num="07" title="Short-Term Rentals"
            dek="Guest apartments that residents' families and friends can stay in. Residents and family ask for dates from their portal, the office approves them, and Housekeeping and billing follow along on their own.">
            <Frame src={SHOT('rentals-calendar.png')} alt="Short-Term Rentals calendar" caption="One row per guest apartment. Yellow dashed bars are requests waiting for an answer; blue are confirmed stays; striped are blocked days." />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">Set up the apartments (Property manager)</h3>
            <Frame src={SHOT('rentals-setup.png')} alt="Rentals setup" caption="Rentals: what residents and family see, and who hears about new requests" />
            <Steps items={[
              { k: 1, text: <>Open <b className="text-slate-900">Short-Term Rentals → Rentals</b>. Click the pencil on an apartment (or <b className="text-slate-900">New Rental</b>) and link it to its unit.</> },
              { k: 2, text: <>Enter the <b className="text-slate-900">rate per night</b>, how many it <b className="text-slate-900">sleeps</b>, the <b className="text-slate-900">fewest and most nights</b>, and the <b className="text-slate-900">check-in and check-out times</b>. The check-out time is when Housekeeping's turnover clean is booked.</> },
              { k: 3, text: <>Pick the <b className="text-slate-900">usual payment</b>: <b className="text-slate-900">Bill the resident</b> (the stay goes to Resident Charges for the monthly statement), <b className="text-slate-900">Paid outside ElderLoop</b> (the office marks it paid), or <b className="text-slate-900">No charge</b>. Each stay can still be changed.</> },
              { k: 4, text: <>Tick <b className="text-slate-900">Residents and family can request it in their portal</b> once the rate is set. Add a description and house rules; families see both.</> },
              { k: 5, text: <>Under <b className="text-slate-900">Who approves requests</b>, add the people who should get a notice when a request comes in. With nobody picked, Property managers get it.</> },
            ]} />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">Approve or decline a request</h3>
            <Frame src={SHOT('rentals-request.png')} alt="A guest stay request" caption="Everything the family sent, the cost, and how it will be paid" />
            <Steps items={[
              { k: 1, text: <>A new request rings the bell. Open <b className="text-slate-900">Requests</b> (the yellow number shows how many are waiting) and click <b className="text-slate-900">Review</b>, or click the yellow bar on the calendar.</> },
              { k: 2, text: <>Click <b className="text-slate-900">Approve</b>, or <b className="text-slate-900">Decline</b> with a reason. The person who asked gets a notice in their portal and an email either way; a decline shows them the reason.</> },
              { k: 3, text: <>Requests that overlap a confirmed stay or blocked days are flagged in red, and ElderLoop won't let two confirmed stays share a night.</> },
            ]} />
            <Tip>Approving a stay books a <b className="text-slate-900">turnover clean</b> in Housekeeping automatically, for the check-out day at the apartment's check-out time. If the dates change, the clean moves with them; if the stay is cancelled, the clean is cancelled too. You never have to call Housekeeping about a guest stay.</Tip>
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">Phone calls, blocked days, check-in and check-out</h3>
            <Steps items={[
              { k: 1, text: <>Took a request by phone? Click an empty day on the calendar (or <b className="text-slate-900">New Stay</b>), enter the guests and pick the payment. A resident is only needed when the stay goes on their bill. Add the guests' vehicle and plate if you have them (optional); Security sees them while the guests are here. A stay entered by staff is confirmed right away.</> },
              { k: 2, text: <>Painting, repairs, or owner use? <b className="text-slate-900">Block Dates</b> marks the days taken so nobody can request them.</> },
              { k: 3, text: <>When guests arrive, open the stay and click <b className="text-slate-900">Check In</b>; when they leave, <b className="text-slate-900">Check Out</b>. A stay billed to the resident goes onto <b className="text-slate-900">Resident Charges</b> at check-out (nights × the rate), ready for the business office's next export.</> },
              { k: 4, text: <>For stays paid outside ElderLoop, click <b className="text-slate-900">Mark Paid</b> and note how. The <b className="text-slate-900">Stays</b> list has a filter for ones not paid yet.</> },
            ]} />
            <Tip warn>The business office needs a charge code for guest stays: <b className="text-slate-900">Resident Charges → Price List → Guest stay</b>. Without one, the stay's charge still appears but is flagged as missing a code.</Tip>
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">What residents and family see</h3>
            <ShotsPair>
              <Frame src={SHOT('portal-guest-stays.png')} alt="Guest Stays in the family portal" caption="Their requests and the guest apartments" />
              <Frame src={SHOT('portal-guest-calendar.png')} alt="Picking dates in the portal" caption="Tap the arrival day, then the day they leave" />
            </ShotsPair>
            <Steps items={[
              { k: 1, text: <>A <b className="text-slate-900">Guest Stays</b> tile appears in the resident and family portals once at least one apartment allows portal requests.</> },
              { k: 2, text: <>They tap <b className="text-slate-900">Request a Stay</b>, pick the arrival and departure days on the calendar (booked nights are crossed out; other families' names are never shown), enter the guests and send it.</> },
              { k: 3, text: <>They can cancel a request while it's waiting. Once it's approved, changes go through the front desk.</> },
            ]} />
          </SectionBlock>

          <QuickRefTable rows={[
            ['Build units from where IL residents live', 'Units tab → Import from residents'],
            ['Add a new unit', 'Units tab → Add Unit'],
            ['Make tenants of all IL residents', 'Tenants tab → Add IL residents'],
            ['Move a new resident in', 'Add Tenant, then New Lease'],
            ['Record a rent payment', 'Leases tab → $ icon → Post Entry'],
            ['Record a move-out for electric billing', 'Leases tab → edit → Terminated → Move-out Date'],
            ['Issue or return a key', 'Keys tab → Issue Key / checkmark icon'],
            ['Document a move-in or move-out condition', 'Walkthroughs tab → New Walkthrough'],
            ['Send walkthrough repairs to Maintenance', 'Walkthrough card → Create work order'],
            ['Start a late rent or lease violation notice', 'Notices tab → Issue Notice'],
            ["Set a guest apartment's rate and rules", 'Short-Term Rentals → Rentals → pencil'],
            ['Approve a guest stay request', 'Short-Term Rentals → Requests → Review'],
            ['Book a stay taken by phone', 'Short-Term Rentals → click an empty day'],
            ['Block days for repairs', 'Short-Term Rentals → Block Dates'],
          ]} />

          <GuideFooter label="Property Management Module" />
        </main>
      </div>
    </div>
  )
}
