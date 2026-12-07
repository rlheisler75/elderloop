import { Frame, ShotsPair, Steps, Tip, SectionBlock, GuideHeader, GuideMasthead, GuideTOC, QuickRefTable, GuideFooter } from './TrainingComponents'

const SHOT = (name) => `/training/housekeeping/${name}`

const NAV = [
  { id: 'ltc', num: '01', label: 'LTC Inspections' },
  { id: 'il',  num: '02', label: 'Independent Living visits' },
  { id: 'recurring', num: '03', label: 'Recurring cleanings' },
  { id: 'calendar', num: '04', label: 'Week & Month' },
  { id: 'myday', num: '05', label: 'My Day & availability' },
  { id: 'portal', num: '06', label: 'Residents & families' },
  { id: 'linen', num: '07', label: 'Linen' },
]

export default function HousekeepingGuide() {
  return (
    <div className="min-h-screen bg-slate-50">
      <GuideHeader backTo="/training" backLabel="← All training guides" />
      <GuideMasthead
        eyebrow="ElderLoop Staff Training"
        title="Housekeeping"
        dek="A working guide to the Housekeeping module — routine room and common-area inspections, independent living cleanings (one-off and recurring, with week and month calendars), and tracking linen loss."
        chips={['For: Housekeeping staff, Supervisors, Managers', 'Where: Sidebar → Housekeeping', '3 tabs']}
      />

      <div className="max-w-5xl mx-auto px-6 grid md:grid-cols-[200px_minmax(0,1fr)] gap-10 py-4">
        <GuideTOC nav={NAV} />

        <main className="min-w-0">

          <SectionBlock id="ltc" num="01" title="LTC Inspections"
            dek="A checklist-based inspection for every room and common area in the community — pass/fail per item, with a running log of every inspection ever logged.">
            <Frame src={SHOT('ltc-inspections.png')} alt="LTC Inspections tab" caption="Areas with their last inspection result, plus the full Inspection Log below" />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">How to use it</h3>
            <Steps items={[
              { k: 1, text: <>Click <b className="text-slate-900">Add Area</b> once to build out your rooms and common areas — after that, every area shows its last inspection result right on its card.</> },
              { k: 2, text: <>Click <b className="text-slate-900">Start Inspection</b> on an area to open the checklist — every item defaults to Pass; click an item to flip it to Fail.</> },
              { k: 3, text: 'A failed item reveals a note field so you can record exactly what was wrong — add General Notes for anything that doesn’t fit one checklist line.' },
              { k: 4, text: <>Click <b className="text-slate-900">Save Inspection</b> — the overall Pass/Issues result is calculated automatically from the checklist, no separate step needed.</> },
            ]} />
            <Frame src={SHOT('inspection-modal.png')} alt="Inspection checklist with one failed item" caption="A failed item reveals a note field; the footer tracks the running pass/fail count" />
            <p className="text-[15px] text-slate-700 mb-6">Click any row in the <b className="text-slate-900">Inspection Log</b> to see that inspection in full: every checklist item, its result, and the notes. Housekeepers see their own inspections in the log; the Housekeeping Manager sees everyone's.</p>
            <Tip>Housekeepers record and edit their own inspections. Supervisors can correct anyone's. Only the Housekeeping Manager sets up areas and checklists or deletes an inspection.</Tip>
          </SectionBlock>

          <SectionBlock id="il" num="02" title="Independent Living visits"
            dek="One-off cleaning requests from independent-living residents, from the first ask through booking and completion, with a printable receipt at the end. Housekeeping → Independent Living → All Requests.">
            <Frame src={SHOT('il-requests.png')} alt="Independent Living requests list" caption="Pending, Booked, and Unbilled counts at a glance" />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">How to use it</h3>
            <Steps items={[
              { k: 1, text: <>Click <b className="text-slate-900">New Request</b> and search for the resident. Picking them fills in their address and phone. Choose the <b className="text-slate-900">Housekeeper</b> if you know who will go.</> },
              { k: 2, text: <>Move status from <b className="text-slate-900">Pending</b> to <b className="text-slate-900">Booked</b> once you've scheduled it — a Booking Details panel appears for the date, time, and estimated hours.</> },
              { k: 3, text: <>Move to <b className="text-slate-900">Completed</b> after the job is done — a Completion Report panel appears for actual hours worked, services performed, and completion notes.</> },
              { k: 4, text: <>That's it for billing: a completed visit goes to <a href="/training/resident-charges" className="text-brand-700 font-semibold hover:underline">Resident Charges</a> on its own, using the actual hours. The business office bills it from there, and the visit then shows as billed here.</> },
            ]} />
            <Frame src={SHOT('print-receipt-modal.png')} alt="Cleaning receipt preview" caption="A completed request's printable receipt" />
            <Tip>The print icon only appears once a request is marked Completed — it prints a simple receipt with the resident, date, hours, and services performed, ready to hand over or file.</Tip>
          </SectionBlock>

          <SectionBlock id="recurring" num="03" title="Recurring cleanings"
            dek="Residents who have their home cleaned on a regular schedule. Set it up once and the visits book themselves about eight weeks ahead.">
            <Frame src={SHOT('il-recurring.png')} alt="Recurring schedules list" caption="Every regular cleaning, who does it, and when it started" />
            <Steps items={[
              { k: 1, text: <>Open <b className="text-slate-900">Independent Living → Recurring</b> and click <b className="text-slate-900">New Schedule</b>.</> },
              { k: 2, text: <>Search for the resident and pick the <b className="text-slate-900">Housekeeper</b>.</> },
              { k: 3, text: <>Choose how it <b className="text-slate-900">Repeats</b>: daily (Monday to Friday), weekly, twice a week, every 2 weeks, twice a month, monthly, or yearly. Then pick the day or days, and for monthly patterns which week (1st, 2nd, 3rd, 4th or Last).</> },
              { k: 4, text: <>Set the time, estimated hours, start date, an optional end date, and notes that should go on every visit. The summary at the bottom reads the schedule back to you, for example <i>Every Tuesday and Thursday at 10:30 AM</i>.</> },
              { k: 5, text: <>Click <b className="text-slate-900">Create Schedule</b>. The visits appear on the Week and Month views right away.</> },
            ]} />
            <Frame src={SHOT('il-schedule-modal.png')} alt="Recurring cleaning form" caption="A twice-a-week schedule for one resident" narrow />
            <Tip>Editing a schedule replaces the upcoming visits that are still only booked; visits already done, started or cancelled stay as they are. <b className="text-slate-900">Pause</b> stops a schedule and removes its upcoming booked visits; <b className="text-slate-900">Resume</b> books them again. Holidays aren't skipped automatically, so skip those visits by hand.</Tip>
          </SectionBlock>

          <SectionBlock id="calendar" num="04" title="Week & Month"
            dek="See who's going where. Week is the day-by-day list a housekeeper works from; Month is the whole calendar.">
            <Frame src={SHOT('il-week.png')} alt="Week view" caption="The week's visits by day, with the housekeeper, hours and notes" />
            <Steps items={[
              { k: '•', text: <><b className="text-slate-900">Week</b> opens on your own visits if you're a housekeeper. Use the list at the top right to see <b className="text-slate-900">Everyone</b>, <b className="text-slate-900">Unassigned</b>, or one housekeeper, and the arrows to move between weeks.</> },
              { k: '•', text: <>Click a visit to open it and mark it Completed with the actual hours. The <b className="text-slate-900">⊘</b> button skips just that visit (it shows as Cancelled); the rest of the schedule stays the same.</> },
              { k: '•', text: <><b className="text-slate-900">Print</b> gives a sheet for the week, with a Done column to tick off.</> },
              { k: '•', text: <><b className="text-slate-900">Month</b> shows every visit on a calendar with the month's visit count and hours. Click a visit to open it, or a day to jump to that week. A ⚠ marks a visit the resident or family cancelled less than 24 hours ahead.</> },
            ]} />
            <Frame src={SHOT('il-month.png')} alt="Month view" caption="A whole month of visits; click a day to open that week" />
          </SectionBlock>

          <SectionBlock id="myday" num="05" title="My Day & availability"
            dek="My Day is a housekeeper's list for one day, made for a phone. Availability says which days each housekeeper works, so residents and families can only ask for open days.">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">My Day</h3>
            <Steps items={[
              { k: '•', text: <><b className="text-slate-900">Independent Living → My Day</b> opens on today's cleanings. The arrows move a day at a time; <b className="text-slate-900">Today</b> comes back.</> },
              { k: '•', text: <>Tap <b className="text-slate-900">Done</b> when you finish a cleaning. It records the hours shown (use − and + to change them) and goes to Resident Charges for billing. <b className="text-slate-900">Undo</b> takes it back if it hasn't been billed.</> },
              { k: '•', text: <><b className="text-slate-900">Move</b> picks another day. Green days are open, yellow days are full, and grey days are days off.</> },
              { k: '•', text: <><b className="text-slate-900">Log a cleaning I just did</b> is for a cleaning that wasn't booked: search the resident, set the hours, and tap <b className="text-slate-900">Save as done</b>.</> },
              { k: '•', text: <><b className="text-slate-900">Requests waiting</b> lists new requests. Tap <b className="text-slate-900">Book</b> to book the day the resident asked for, or <b className="text-slate-900">Other day</b> to pick another.</> },
              { k: '•', text: <>Supervisors see everyone's day and can choose one housekeeper from the list at the top.</> },
            ]} />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3 mt-6">Availability</h3>
            <Steps items={[
              { k: 1, text: <>Open <b className="text-slate-900">Independent Living → Availability</b>. For each housekeeper, choose their <b className="text-slate-900">work days</b> and how many <b className="text-slate-900">cleaning hours a day</b> they have, then tap <b className="text-slate-900">Set availability</b>.</> },
              { k: 2, text: <>Add <b className="text-slate-900">Days off</b> for vacation, sick days or training. Choose <b className="text-slate-900">Everyone</b> for a holiday.</> },
              { k: 3, text: <><b className="text-slate-900">What residents will see</b> shows the next five weeks. Point at a day to see why it's full or not available.</> },
            ]} />
            <Tip>A day is <b className="text-slate-900">Fully booked</b> once its visits add up to the housekeeper's hours (a visit with no estimate counts as 1 hour). Staff can still book any day: the request form warns you, and so does a recurring schedule on a day the housekeeper doesn't work. Until anyone's availability is set, every weekday shows as open.</Tip>
          </SectionBlock>

          <SectionBlock id="portal" num="06" title="Residents & families"
            dek="Independent Living residents and their families have a Housekeeping tab in their portal.">
            <Frame src={SHOT('portal-housekeeping.png')} alt="Housekeeping tab in the family portal" caption="What a resident or family member sees: the regular schedule and upcoming cleanings" narrow />
            <Steps items={[
              { k: '•', text: <>They can <b className="text-slate-900">Request a Cleaning</b> and pick a day. Only open days can be chosen (see Availability), or they can tick <b className="text-slate-900">Any day is fine</b>. It arrives in All Requests as Pending, tagged <b className="text-slate-900">🏠 Resident</b> or <b className="text-slate-900">👨‍👩‍👧 Family</b>; book it as usual and it shows as Scheduled in their portal.</> },
              { k: '•', text: <>They see their regular schedule and upcoming visits, and can <b className="text-slate-900">Cancel</b> one visit. The assigned housekeeper (or, if no one is assigned, the Housekeeping supervisors) gets a bell.</> },
              { k: '•', text: <>Cancelling a booked visit less than 24 hours ahead is flagged as a <b className="text-slate-900">late cancel</b>: they're warned it may be charged, the visit shows who cancelled and why, and a late-cancel charge goes to Resident Charges for the office to bill or void.</> },
            ]} />
            <Tip>Residents and families never see staff notes, hours or billing. They only see the date, time, estimated length and status.</Tip>
          </SectionBlock>

          <SectionBlock id="linen" num="07" title="Linen"
            dek="Log linen pulled from service so replacement cost is tied to loss. With the Budgets add-on, the tab also shows linen and chemical cost per occupied room day.">
            <Frame src={SHOT('linen.png')} alt="Linen tab" caption="Linen and chemical cost per occupied room day, the loss rate, and a six-month trend" />
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 mb-3">How to use it</h3>
            <Steps items={[
              { k: 1, text: <>Open <b className="text-slate-900">Linen</b> and click <b className="text-slate-900">Log discarded linen</b>. Enter the item, quantity, date, and reason (<b className="text-slate-900">Torn</b>, <b className="text-slate-900">Stained</b>, <b className="text-slate-900">Worn out</b>, <b className="text-slate-900">Lost</b>, <b className="text-slate-900">Other</b>), plus an optional note.</> },
              { k: 2, text: <>A mistake is marked <b className="text-slate-900">Entered in error</b>, never deleted. Housekeepers fix their own; Supervisors fix anyone's.</> },
              { k: 3, text: <>The Housekeeping Manager sets <b className="text-slate-900">linen in circulation</b> with the pencil on the Linen loss rate tile, so the loss rate is a true percentage.</> },
            ]} />
            <p className="text-[15px] text-slate-700 mb-6">Managers with the Budgets add-on also see <b className="text-slate-900">Linen per occupied room day</b>, <b className="text-slate-900">Chemical units per occupied room day</b> (counted in units, so a price change can't hide overuse), the loss rate, the value of discarded linen, and a six-month trend. See the <a href="/training/budgets" className="text-brand-700 font-semibold hover:underline">Budgets</a> guide.</p>
          </SectionBlock>

          <QuickRefTable rows={[
            ['Set up rooms and common areas to inspect', 'LTC Inspections → Add Area'],
            ['Log a room or common-area inspection', 'LTC Inspections → Start Inspection'],
            ['Take a resident’s cleaning request', 'Independent Living → New Request'],
            ['Schedule a booked cleaning', 'Open the request → set status to Booked'],
            ['Record hours and services after a job', 'Open the request → set status to Completed'],
            ['Print a receipt for a resident', 'Independent Living → print icon on a completed request'],
            ['See and finish today’s cleanings', 'Independent Living → My Day → Done'],
            ['Log a cleaning that wasn’t booked', 'My Day → Log a cleaning I just did'],
            ['Set work days, hours and days off', 'Independent Living → Availability'],
            ['Set up a regular cleaning', 'Independent Living → Recurring → New Schedule'],
            ['See this week’s visits', 'Independent Living → Week (My visits or Everyone)'],
            ['See the whole month', 'Independent Living → Month'],
            ['Skip one visit of a schedule', 'Week → ⊘ on the visit'],
            ['Print the week for a housekeeper', 'Week → choose the housekeeper → Print'],
            ['Bill a completed visit', 'Nothing to do here: it goes to Resident Charges'],
            ['Log torn or lost linen', 'Linen → Log discarded linen'],
            ['See a past inspection in full', 'LTC Inspections → click a row in the Inspection Log'],
          ]} />

          <GuideFooter label="Housekeeping Module" />
        </main>
      </div>
    </div>
  )
}
