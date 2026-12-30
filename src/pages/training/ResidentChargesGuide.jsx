import { Frame, Steps, Tip, SectionBlock, GuideHeader, GuideMasthead, GuideTOC, QuickRefTable, GuideFooter } from './TrainingComponents'

const SHOT = (name) => `/training/billing/${name}`
const B = ({ children }) => <b className="text-slate-900">{children}</b>
const P = ({ children }) => <p className="text-[15px] text-slate-700 mb-6">{children}</p>

const NAV = [
  { id: 'how',     num: '01', label: 'How charges get here' },
  { id: 'prices',  num: '02', label: 'Price List' },
  { id: 'numbers', num: '03', label: 'Billing IDs' },
  { id: 'meters',  num: '04', label: 'Electric meters & moves' },
  { id: 'review',  num: '05', label: 'Reviewing charges' },
  { id: 'export',  num: '06', label: 'Exporting to PointClickCare' },
  { id: 'access',  num: '07', label: 'Who can do what' },
]

export default function ResidentChargesGuide() {
  return (
    <div className="min-h-screen bg-slate-50">
      <GuideHeader backTo="/training" backLabel="← All training guides" />
      <GuideMasthead
        eyebrow="ElderLoop Staff Training"
        title="Resident Charges (Billing)"
        dek="One place for every charge to a resident. Departments keep recording their work in their own screens; the business office prices the charges, exports one file for PointClickCare, and marks them billed so nothing is charged twice."
        chips={['For: Business office, CFO, Org Admins', 'Where: Sidebar → Resident Charges', '5 tabs']}
      />

      <div className="max-w-5xl mx-auto px-6 grid md:grid-cols-[200px_minmax(0,1fr)] gap-10 py-4">
        <GuideTOC nav={NAV} />

        <main className="min-w-0">

          <SectionBlock id="how" num="01" title="How charges get here"
            dek="Nobody types charges into this screen twice. Each department does its job as usual, and the billable part arrives here on its own.">
            <Steps items={[
              { k: '•', text: <><B>IL housekeeping</B>: when a housekeeper marks an Independent Living cleaning <B>Completed</B>, it becomes a charge for that resident, using the hours on the visit.</> },
              { k: '•', text: <><B>Late cancellations</B>: when a resident or family member cancels a booked cleaning in their portal less than 24 hours ahead, a late-cancel charge is added. Void it if you're not charging for it.</> },
              { k: '•', text: <><B>Central Supply</B>: an item issued to a resident in Central Supply becomes a charge at that item's sale price.</> },
              { k: '•', text: <><B>Transportation</B>: a ride the scheduler marked <B>Bill the resident for this ride</B> becomes a charge once the trip is <B>Completed</B>.</> },
              { k: '•', text: <><B>Maintenance</B>: when maintenance ticks <B>Bill the resident</B> in a work order's close-out and the job is <B>Completed</B>, the labor hours to bill become a <B>Maintenance labor</B> charge at your labor rate, and the parts amount becomes a <B>Maintenance supplies</B> charge. The work order shows whether they're waiting or billed.</> },
              { k: '•', text: <><B>Electric meters</B>: each reading of a meter billed to a resident becomes a charge, split between residents who moved in or out during the billing cycle (see <B>Electric meters &amp; moves</B> below).</> },
              { k: '•', text: <><B>Added by hand</B>: anything else, using <B>Add Charge</B> on the Charges tab.</> },
            ]} />
            <P>While a charge isn't billed yet, it follows the department's record: if the housekeeper corrects the hours or the driver adds the odometer readings, the charge updates. If the visit is reopened or the ride is unticked, the charge goes away.</P>
            <Tip>IL meals will feed this same list once they're added.</Tip>
          </SectionBlock>

          <SectionBlock id="prices" num="02" title="Price List" roleNote="Billing settings"
            dek="One row for each kind of charge: the name that prints on the charge, the PointClickCare charge code, and the price.">
            <Frame src={SHOT('price-list.png')} alt="Price List tab" caption="Each row sets the name, charge code, price and unit for one kind of charge" />
            <Steps items={[
              { k: 1, text: <>Open <B>Resident Charges → Price List</B>.</> },
              { k: 2, text: <>Enter the <B>Charge code</B> exactly as PointClickCare has it (for example <B>UTE</B> for electric). Codes are your community’s own, so ask your business office for the list. PointClickCare rejects lines without one, and the Price List warns about any row in use that has no code.</> },
              { k: 3, text: <>Set the <B>Price</B> and what it's <B>Per</B>: IL housekeeping per <B>Hour</B> or per <B>Visit</B>; transportation as a <B>Flat rate per trip</B> or <B>Per mile</B> (miles come from the odometer readings on the trip).</> },
              { k: 4, text: <>For hourly housekeeping, pick <B>Hours billed</B>: exact hours, <B>round up to the next hour</B> (1.5 hours bills as 2), round down, or nearest hour.</> },
              { k: 5, text: <>Click <B>Save</B>. Every charge that isn't billed yet picks up the new price and code, unless someone set its price by hand.</> },
            ]} />
            <Tip>Central Supply items keep their own sale price from Central Supply; on the Price List you only set their charge code. Untick <B>In use</B> on a row to stop new charges of that kind (for example, if you don't charge for late cancellations).</Tip>
          </SectionBlock>

          <SectionBlock id="numbers" num="03" title="Billing IDs" roleNote="Billing settings or Org Admin"
            dek="PointClickCare posts each charge to the resident's billing ID (the ID column on the business office sheets, for example 932). ElderLoop keeps it on every resident.">
            <Frame src={SHOT('resident-numbers.png')} alt="Resident Numbers tab" caption="How many residents still need a billing ID, a file import, and one box per resident" />
            <Steps items={[
              { k: 1, text: <>Open <B>Resident Charges → Resident Numbers</B>. The top line says how many active residents don't have a billing ID yet.</> },
              { k: 2, text: <>Fastest: run a resident list report in PointClickCare that includes the billing ID and the name, save it as <B>CSV</B>, and click <B>Load from a PointClickCare export (CSV)</B>.</> },
              { k: 3, text: <>ElderLoop matches each line to a resident by name and shows what it found. Lines marked <B>No match</B> or <B>More than one resident has this name</B> are left alone; type those in by hand.</> },
              { k: 4, text: <>Click <B>Save</B> to store the matched IDs. You can also type or correct any ID in the list and click <B>Save changes</B>.</> },
            ]} />
            <Tip warn>Charges for a resident without a billing ID show <B>No resident #</B> in orange, and the PointClickCare file won't export them until it's filled in.</Tip>
          </SectionBlock>

          <SectionBlock id="meters" num="04" title="Electric meters & moves" roleNote="Billing edit or settings"
            dek="Meter readings bill themselves. ElderLoop only needs to know who lived behind each meter, and leases in Property Management tell it most of that on their own.">
            <Frame src={SHOT('meter-price.png')} alt="Utility meter row on the Price List" caption="The meter row on the Price List: charge code, price, the first readings to bill, and an optional minimum charge" />
            <Steps items={[
              { k: 1, text: <>One-time setup: on <B>Price List</B>, the <B>Utility meter</B> row holds the charge code (<B>UTE</B> for electric). Leave <B>Price</B> blank to use the rate on each reading. <B>Bill readings taken on or after</B> keeps readings already billed another way from ever becoming charges. If you bill a <B>Minimum charge</B>, enter it there (0 = none), with its own <B>Minimum charge code</B> if it has one: a resident whose usage costs less pays the minimum instead, and a move-in or move-out month gets the same share of the minimum as of the usage.</> },
              { k: 2, text: <>Leases fill in moves for you. Each meter is linked to its home in Property Management, and saving a lease there records the primary tenant moving in on the lease start date. When a lease is set to <B>Terminated</B>, its <B>Move-out Date</B> becomes the move-out. A new lease on the same home ends the previous resident's stay on the new start date. These moves are marked <B>From lease</B> on Meter Moves. Draft leases, and leases where the tenant doesn't pay the electric, don't record a move.</> },
              { k: 3, text: <>For anything a lease doesn't cover, open <B>Resident Charges → Meter Moves</B>. Every home with a resident-billed meter is listed with who lives there now. Search by address, meter number or name.</> },
              { k: 4, text: <>Someone moved in: click <B>Move in</B> on the home, search for and pick the resident, and enter the <B>Move-in date</B>. If the person who lived there moved out the same day, leave <B>… moved out the same day</B> ticked so both moves are recorded at once. Click <B>Save</B>.</> },
              { k: 5, text: <>Someone moved out and the home is empty: click <B>Move out</B>, pick who moved out, enter the date, and click <B>Save</B>.</> },
              { k: 6, text: <>Click a home to see everyone who has lived there and their dates. Fix a wrong date there and click <B>Save</B>. A blank move-in means they lived there before billing started; a blank move-out means they still live there. A move from a lease that you change here shows <B>Lease, changed here</B>, and later lease edits leave it alone.</> },
            ]} />
            <Tip>A meter that isn't linked to a home says <B>no home linked</B>, and leases can't update it. Click the home and pick it under <B>Home in Property Management</B>.</Tip>
            <Frame src={SHOT('meter-move-in.png')} alt="Record a move-in window" caption="A move-in, with the old resident's move-out on the same day" narrow />
            <Frame src={SHOT('meter-moves.png')} alt="Meter Moves tab" caption="Meter Moves: each home, who lives there, and the move history" />
            <P>ElderLoop splits each reading the way the business office's spreadsheet did: the days each resident lived there, divided by the days in the billing cycle, rounded to a whole kWh. The cycle is the days between the two readings, not counting either reading day. A move-in counts from the move-in date; a move-out counts up to the day before. Days nobody lived there aren't billed to anyone.</P>
            <Frame src={SHOT('meter-charges.png')} alt="Prorated meter charges" caption="Charges filtered to Utility meter: Apt 115 split 20 and 10 days of 313 kWh" />
            <Tip>Each charge says how it was figured, for example <B>20 of 30 days of 313 kWh</B>, so anyone can check it. Record moves as they happen; a move entered after the reading still updates the charge as long as it isn't billed yet.</Tip>
            <Tip warn>Once a reading's charges are exported, that reading is locked: changing a move date later won't change a bill that's already gone out. To correct one, reopen the export first.</Tip>
          </SectionBlock>

          <SectionBlock id="review" num="05" title="Reviewing charges"
            dek="The Charges tab lists every charge with its date, resident, description, quantity, price and amount.">
            <Frame src={SHOT('charges.png')} alt="Charges tab" caption="Not billed charges, ready to select and export" />
            <Steps items={[
              { k: 1, text: <>The tiles at the top show how many charges are <B>Not billed</B>, the dollars <B>Ready to bill</B>, and how many <B>Need a price</B>.</> },
              { k: 2, text: <>Filter by status (<B>Not billed</B>, <B>Billed</B>, <B>Void</B>), by department, and by date range, or search a resident, billing ID or description.</> },
              { k: 3, text: <>Click a charge to open it. You can change the description, date, charge code, quantity or price, and add a note.</> },
              { k: 4, text: <>To take a charge off, type the reason in <B>Void this charge</B> and click <B>Void</B>. Charges are never deleted; a voided charge can be restored.</> },
              { k: 5, text: <>Use <B>Add Charge</B> for anything that didn't come from a department: pick the resident, a preset from the Price List or a description, the quantity and the price.</> },
              { k: 6, text: <>Click <B>Print</B> for a paper copy with totals. It prints the charges on screen, or only the ones you ticked.</> },
            ]} />
            <Frame src={SHOT('charge-modal.png')} alt="A charge opened for editing" caption="Open a charge to adjust it or void it with a reason" narrow />
            <Tip>Once you change a charge's quantity or price by hand, later changes in the department screen won't overwrite it.</Tip>
          </SectionBlock>

          <SectionBlock id="export" num="06" title="Exporting to PointClickCare" roleNote="Billing approve"
            dek="PointClickCare doesn't let outside software post charges directly, so ElderLoop builds the same upload file your PointClickCare import template makes.">
            <Steps items={[
              { k: 1, text: <>On <B>Charges</B>, with <B>Not billed</B> showing, tick the charges to bill or use <B>Select all ready</B>. Charges without a price can't be selected.</> },
              { k: 2, text: <>Leave the format on <B>PointClickCare import file</B> (or choose <B>Spreadsheet (CSV)</B> for other software or to review in Excel).</> },
              { k: 3, text: <>Click <B>Export &amp; mark billed</B>. The file downloads, the charges are marked <B>Billed</B>, and an export number is recorded. The department screens show those items billed too.</> },
              { k: 4, text: <>Upload the file in PointClickCare the same way you upload the template's file today.</> },
            ]} />
            <P>The <B>Exports</B> tab lists every export with its number, date, who ran it, the date range and the total. You can download any export again in either format, or click the printer to print it.</P>
            <Tip warn>If PointClickCare rejects the upload, open <B>Exports</B> and click <B>Reopen</B> on that export. Its charges go back to Not billed so you can fix them and export again. Only reopen an export that was not posted in PointClickCare, or the charges will be billed twice.</Tip>
          </SectionBlock>

          <SectionBlock id="access" num="07" title="Who can do what"
            dek="Org Admins have full access. Anyone else needs a Job Role with Resident Charges permissions (Admin Panel → Job Roles).">
            <Steps items={[
              { k: '•', text: <><B>View</B>: see charges and past exports.</> },
              { k: '•', text: <><B>Create</B>: add a charge by hand.</> },
              { k: '•', text: <><B>Edit</B>: change quantity or price, void a charge, and record meter moves.</> },
              { k: '•', text: <><B>Approve</B>: export charges and mark them billed, or reopen an export.</> },
              { k: '•', text: <><B>Settings</B>: the Price List, charge codes and billing IDs.</> },
            ]} />
            <P>Department staff never need access here; they keep working in Housekeeping, Central Supply, Transportation and Meters. Meters managers can also record meter moves. The Administrator can view but not change billing.</P>
          </SectionBlock>

          <QuickRefTable rows={[
            ['Set a price or charge code', 'Price List → edit the row → Save'],
            ['Bill IL cleanings by the whole hour', 'Price List → IL housekeeping → Hours billed → Round up'],
            ['Bill rides per mile', 'Price List → Transportation → Per → Per mile'],
            ['Set a utility minimum charge', 'Price List → the meter row → Minimum charge → Save'],
            ['Record a move-in', 'Save the lease in Property Management, or Meter Moves → the home → Move in'],
            ['Record a move-out from a lease', 'Property Management → lease → Terminated → Move-out Date'],
            ['Link a meter to its home', 'Meter Moves → click the home → Home in Property Management'],
            ['Record a move-out (home now empty)', 'Meter Moves → the home → Move out'],
            ['Fix a move date', 'Meter Moves → click the home → change the date → Save'],
            ['Load billing IDs from PointClickCare', 'Resident Numbers → Load from a PointClickCare export (CSV)'],
            ['Fix or waive one charge', 'Charges → click the charge → edit, or Void with a reason'],
            ['Add a one-off charge', 'Charges → Add Charge'],
            ['Bill the month', 'Charges → Select all ready → Export & mark billed'],
            ['Print a list of charges', 'Charges → filter or tick charges → Print'],
            ['Print a past export', 'Exports → the printer button'],
            ['Download an export again', 'Exports → PointClickCare file or CSV'],
            ['Undo an export that failed to upload', 'Exports → Reopen'],
          ]} />

          <GuideFooter label="Resident Charges" />
        </main>
      </div>
    </div>
  )
}
