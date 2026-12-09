// Emergency Preparedness reference data (20261209_emergency_prep.sql).
//
// Federal baseline: 42 CFR 483.73 (emergency preparedness for long-term care
// facilities), applied to every level of care in the community. Guidance: CMS State
// Operations Manual Appendix Z. Paraphrased from the eCFR text (checked 2026-12-09
// against the LII copy, https://www.law.cornell.edu/cfr/text/42/483.73); re-check
// ecfr.gov for later amendments.
//
// Each requirement says what proves it (`proof`), which the screen checks against the
// community's own records:
//   section:<key>   a plan section with that key has been written
//   hazards         the hazard assessment has entries
//   contacts:<cats> each listed contact category has at least one entry
//   review          a yearly review has been signed
//   exercise:<kinds> an exercise of one of those kinds (actual_event counts where the
//                   rule's exemption applies)
//   exercises2      two exercises in the period
//   unannounced     an unannounced drill in the period
//   aar             every exercise in the period has its after-action review filled in
//   training        an Education session with the topic "Emergency preparedness"
//   attest          a "done on" entry (proof kept outside ElderLoop)
// Any requirement can also be marked done with a "done on" entry.
// frequency = months before it is due again (null = once, kept current).
//
// State packs (step 2) add requirements keyed off organizations.compliance_state.

export const EP_TOPIC = 'Emergency preparedness'

export const CATEGORIES = {
  plan: 'Emergency plan (a)',
  policies: 'Policies and procedures (b)',
  communication: 'Communication plan (c)',
  training: 'Training (d)(1)',
  testing: 'Testing and exercises (d)(2)',
  power: 'Emergency and standby power (e)',
  integrated: 'Integrated healthcare systems (f)',
}

const F = '42 CFR 483.73'
export const FEDERAL_REQUIREMENTS = [
  // (a) Emergency plan
  { key: 'a1', citation: `${F}(a)(1)`, category: 'plan', frequency: 12, proof: 'hazards',
    title: 'All-hazards risk assessment',
    summary: 'A documented facility-based and community-based risk assessment using an all-hazards approach, including missing residents.' },
  { key: 'a2', citation: `${F}(a)(2)`, category: 'plan', frequency: 12, proof: 'section:strategies',
    title: 'Strategies for the hazards identified',
    summary: 'The plan includes strategies for the emergencies the risk assessment identifies.' },
  { key: 'a3', citation: `${F}(a)(3)`, category: 'plan', frequency: 12, proof: 'section:population',
    title: 'Resident population, services, continuity of operations',
    summary: 'Addresses the resident population (including at-risk residents), the services the community can provide in an emergency, and continuity of operations, including delegations of authority and succession plans.' },
  { key: 'a4', citation: `${F}(a)(4)`, category: 'plan', frequency: 12, proof: 'section:collaboration',
    title: 'Working with emergency management officials',
    summary: 'A process for cooperating with local, tribal, regional, state and federal emergency preparedness officials so the response is coordinated.' },

  // (b) Policies and procedures
  { key: 'b1', citation: `${F}(b)(1)`, category: 'policies', frequency: 12, proof: 'section:subsistence',
    title: 'Subsistence needs and alternate energy',
    summary: 'Food, water, medical and pharmaceutical supplies for residents and staff, whether evacuating or sheltering in place; and alternate energy to keep safe temperatures and stored provisions, emergency lighting, fire detection, extinguishing and alarm systems, and sewage and waste disposal.' },
  { key: 'b2', citation: `${F}(b)(2)`, category: 'policies', frequency: 12, proof: 'section:tracking',
    title: 'Tracking staff and residents',
    summary: 'A system to track on-duty staff and sheltered residents during and after an emergency, and to record where anyone relocated was taken.' },
  { key: 'b3', citation: `${F}(b)(3)`, category: 'policies', frequency: 12, proof: 'section:evacuation',
    title: 'Safe evacuation',
    summary: 'Evacuees\' care needs, staff duties, transportation, evacuation locations, and primary and alternate communication with outside help.' },
  { key: 'b4', citation: `${F}(b)(4)`, category: 'policies', frequency: 12, proof: 'section:shelter',
    title: 'Shelter in place',
    summary: 'A means to shelter residents, staff and volunteers who stay in the building.' },
  { key: 'b5', citation: `${F}(b)(5)`, category: 'policies', frequency: 12, proof: 'section:records',
    title: 'Medical records in an emergency',
    summary: 'A medical documentation system that keeps resident information available, confidential and secure.' },
  { key: 'b6', citation: `${F}(b)(6)`, category: 'policies', frequency: 12, proof: 'section:volunteers',
    title: 'Volunteers and emergency staffing',
    summary: 'Use of volunteers and other emergency staffing, including state or federally designated health professionals, to meet surge needs.' },
  { key: 'b7', citation: `${F}(b)(7)`, category: 'policies', frequency: 12, proof: 'section:arrangements',
    title: 'Arrangements with other facilities',
    summary: 'Arrangements with other long-term care facilities and providers to receive residents if the community must limit or stop operations.' },
  { key: 'b8', citation: `${F}(b)(8)`, category: 'policies', frequency: 12, proof: 'section:waiver',
    title: 'Alternate care site (1135 waiver)',
    summary: 'The community\'s role in providing care at an alternate care site named by emergency management officials under a section 1135 waiver.' },

  // (c) Communication plan
  { key: 'c1', citation: `${F}(c)(1)`, category: 'communication', frequency: 12, proof: 'contacts:services,physicians,facilities,volunteers',
    title: 'Contact list: staff, services, physicians, facilities, volunteers',
    summary: 'Names and contact information for staff, contracted service providers, residents\' physicians, other long-term care facilities and volunteers. (Staff contact details live in Staff Directory.)' },
  { key: 'c2', citation: `${F}(c)(2)`, category: 'communication', frequency: 12, proof: 'contacts:agencies,licensing,ombudsman',
    title: 'Contact list: agencies, licensing, ombudsman',
    summary: 'Contact information for emergency preparedness officials, the State Licensing and Certification Agency, the State Long-Term Care Ombudsman, and other sources of help.' },
  { key: 'c3', citation: `${F}(c)(3)`, category: 'communication', frequency: 12, proof: 'section:comm_means',
    title: 'Primary and alternate ways to communicate',
    summary: 'Primary and alternate means of reaching staff and emergency management agencies.' },
  { key: 'c4', citation: `${F}(c)(4)`, category: 'communication', frequency: 12, proof: 'section:comm_sharing',
    title: 'Sharing records with other providers',
    summary: 'A method to share information and medical documentation with other providers for continuity of care.' },
  { key: 'c5', citation: `${F}(c)(5)`, category: 'communication', frequency: 12, proof: 'section:comm_release',
    title: 'Releasing resident information in an evacuation',
    summary: 'A means to release resident information during an evacuation, as HIPAA allows (45 CFR 164.510(b)(1)(ii)).' },
  { key: 'c6', citation: `${F}(c)(6)`, category: 'communication', frequency: 12, proof: 'section:comm_condition',
    title: 'Residents\' general condition and location',
    summary: 'A means to share residents\' general condition and location, as HIPAA allows (45 CFR 164.510(b)(4)).' },
  { key: 'c7', citation: `${F}(c)(7)`, category: 'communication', frequency: 12, proof: 'section:comm_occupancy',
    title: 'Reporting occupancy and needs',
    summary: 'A means to report occupancy, needs and ability to help to the authority having jurisdiction or the Incident Command Center.' },
  { key: 'c8', citation: `${F}(c)(8)`, category: 'communication', frequency: 12, proof: 'section:comm_families',
    title: 'Sharing the plan with residents and families',
    summary: 'A method for sharing the parts of the plan the community considers appropriate with residents and their families or representatives.' },

  // Yearly review of (a)-(d)
  { key: 'review', citation: `${F}(a)-(d)`, category: 'plan', frequency: 12, proof: 'review',
    title: 'Yearly review of the plan, policies, communication plan and training program',
    summary: 'The emergency plan, policies and procedures, communication plan, and training and testing program are each reviewed and updated at least every year.' },

  // (d)(1) Training
  { key: 'd1i', citation: `${F}(d)(1)(i)`, category: 'training', frequency: null, proof: 'attest',
    title: 'Initial training for new staff, contractors, volunteers',
    summary: 'Initial emergency preparedness training on the policies and procedures for all new and existing staff, people providing services under arrangement and volunteers, matched to their roles. Mark done when your new-hire orientation covers it.' },
  { key: 'd1ii', citation: `${F}(d)(1)(ii)`, category: 'training', frequency: 12, proof: 'training',
    title: 'Training at least every year',
    summary: 'Emergency preparedness training at least annually. Counted from Education sessions with the topic "Emergency preparedness".' },
  { key: 'd1iii', citation: `${F}(d)(1)(iii)`, category: 'training', frequency: 12, proof: 'training',
    title: 'Training documentation',
    summary: 'Documentation of the training is kept. Education keeps the sessions and attendance.' },
  { key: 'd1iv', citation: `${F}(d)(1)(iv)`, category: 'training', frequency: 12, proof: 'attest',
    title: 'Staff can show they know the procedures',
    summary: 'Staff demonstrate knowledge of emergency procedures (for example a post-test, return demonstration, or questions during a drill).' },

  // (d)(2) Testing
  { key: 'd2i', citation: `${F}(d)(2)(i)`, category: 'testing', frequency: 12, proof: 'exercise:full_scale,functional,actual_event',
    title: 'Full-scale or functional exercise every year',
    summary: 'Take part in a full-scale community-based exercise each year, or if none is available, run a facility-based functional exercise. An actual emergency that activates the plan exempts the community from the next one.' },
  { key: 'd2ii', citation: `${F}(d)(2)(ii)`, category: 'testing', frequency: 12, proof: 'exercises2',
    title: 'A second exercise every year',
    summary: 'One more exercise each year: another full-scale or functional exercise, a mock disaster drill, or a facilitated tabletop exercise or workshop with a clinically relevant scenario.' },
  { key: 'd2u', citation: `${F}(d)(2)`, category: 'testing', frequency: 12, proof: 'unannounced',
    title: 'Unannounced staff drill',
    summary: 'Exercises at least twice a year, including unannounced staff drills using the emergency procedures.' },
  { key: 'd2iii', citation: `${F}(d)(2)(iii)`, category: 'testing', frequency: 12, proof: 'aar',
    title: 'After-action review of every drill and real event',
    summary: 'Analyze the response to every drill, tabletop exercise and actual emergency, keep the documentation, and revise the plan as needed.' },

  // (e) Emergency and standby power
  { key: 'e1', citation: `${F}(e)(1)`, category: 'power', frequency: null, proof: 'attest',
    title: 'Generator location (new construction or renovation)',
    summary: 'When building or renovating, the generator is located per NFPA 99, NFPA 101 and NFPA 110. Turn off if no construction applies.' },
  { key: 'e2', citation: `${F}(e)(2)`, category: 'power', frequency: 12, proof: 'attest',
    title: 'Generator inspection, testing and maintenance',
    summary: 'Emergency power systems are inspected, tested and maintained per NFPA 99, NFPA 110 and the Life Safety Code. (Weekly and monthly tests are logged as Maintenance PM work orders.)' },
  { key: 'e3', citation: `${F}(e)(3)`, category: 'power', frequency: 12, proof: 'section:fuel',
    title: 'Keeping the generator fueled',
    summary: 'With an onsite fuel supply, a plan to keep emergency power running during an emergency unless the community evacuates.' },

  // (f) Integrated healthcare systems (optional)
  { key: 'f', citation: `${F}(f)`, category: 'integrated', frequency: 12, proof: 'attest', optional: true,
    title: 'Part of a health system\'s unified program',
    summary: 'Optional: a community that is part of a system of separately certified facilities may join the system\'s unified program, if each facility took part, its own circumstances are covered, and it has its own facility-based risk assessment. Off unless you use one.' },
]

// Starter plan sections. `prompt` is shown as guidance while the section is empty.
export const PLAN_SECTIONS = [
  { key: 'strategies', part: 'plan', citation: `${F}(a)(2)`, title: 'Strategies for our hazards',
    prompt: 'For each high-risk hazard in the assessment: what we do before, during and after. Who decides to shelter or evacuate, and how.' },
  { key: 'population', part: 'plan', citation: `${F}(a)(3)`, title: 'Our residents, services and continuity of operations',
    prompt: 'Levels of care and number of beds/units. Residents at higher risk (oxygen, dialysis, memory care, bariatric, mobility). Services we can keep providing. Who is in charge if the Administrator is unavailable (line of succession), and who may sign or spend in an emergency.' },
  { key: 'collaboration', part: 'plan', citation: `${F}(a)(4)`, title: 'Working with emergency management',
    prompt: 'County emergency management and health care coalition contacts, how we take part in community exercises, and how we report into the local incident command.' },
  { key: 'subsistence', part: 'policies', citation: `${F}(b)(1)`, title: 'Food, water, supplies and alternate energy',
    prompt: 'Days of food and water kept on hand (per resident and staff), where it is stored, pharmacy and medical supply arrangements. What the generator powers: heating/cooling, refrigeration, emergency lighting, fire alarm and sprinklers, sewage pumps.' },
  { key: 'tracking', part: 'policies', citation: `${F}(b)(2)`, title: 'Tracking residents and staff',
    prompt: 'How we account for every resident and on-duty staff member (census sheets, wristbands, roll call), and how we record where each relocated resident went.' },
  { key: 'evacuation', part: 'policies', citation: `${F}(b)(3)`, title: 'Evacuation',
    prompt: 'Who orders an evacuation. Order of evacuation by area and care need. Staff duties. Transportation (our vehicles, contracts, ambulances). Receiving sites. What goes with each resident (medications, records, equipment). Primary and alternate communication.' },
  { key: 'shelter', part: 'policies', citation: `${F}(b)(4)`, title: 'Shelter in place',
    prompt: 'Safe areas in each building, supplies kept there, how long we can shelter, and caring for staff and volunteers who stay.' },
  { key: 'records', part: 'policies', citation: `${F}(b)(5)`, title: 'Medical records in an emergency',
    prompt: 'How residents\' records stay available if the network or power is down (EHR downtime reports, printed face sheets, MARs), and how they are kept confidential.' },
  { key: 'volunteers', part: 'policies', citation: `${F}(b)(6)`, title: 'Volunteers and emergency staffing',
    prompt: 'Calling in off-duty staff, agency staff, volunteers and state or federal health professionals. How they are checked in, credentialed and supervised.' },
  { key: 'arrangements', part: 'policies', citation: `${F}(b)(7)`, title: 'Arrangements with other facilities',
    prompt: 'Facilities that have agreed to take our residents (and we theirs), and where the written agreements are kept.' },
  { key: 'waiver', part: 'policies', citation: `${F}(b)(8)`, title: 'Alternate care sites (1135 waiver)',
    prompt: 'What we would do if officials designate an alternate care site under a section 1135 waiver.' },
  { key: 'fuel', part: 'policies', citation: `${F}(e)(3)`, title: 'Generator fuel',
    prompt: 'Fuel on hand and hours of run time, fuel vendors and refill priority agreements, and what we do if fuel runs low.' },
  { key: 'comm_means', part: 'communication', citation: `${F}(c)(3)`, title: 'How we communicate',
    prompt: 'Primary (phones, ElderLoop broadcasts, overhead page) and alternate (radios, cell phones, runners, satellite phone) ways to reach staff and agencies.' },
  { key: 'comm_sharing', part: 'communication', citation: `${F}(c)(4)`, title: 'Sharing records with other providers',
    prompt: 'What resident information goes with a transfer and how (paper packet, EHR access, phone report).' },
  { key: 'comm_release', part: 'communication', citation: `${F}(c)(5)`, title: 'Releasing resident information in an evacuation',
    prompt: 'Who may release resident information during an evacuation and what may be shared under HIPAA.' },
  { key: 'comm_condition', part: 'communication', citation: `${F}(c)(6)`, title: 'Telling families about condition and location',
    prompt: 'How families and representatives are told where a resident is and their general condition, and who makes those calls.' },
  { key: 'comm_occupancy', part: 'communication', citation: `${F}(c)(7)`, title: 'Reporting occupancy and needs',
    prompt: 'Who reports our census, open beds, needs and ability to help to the incident command or health care coalition, and how.' },
  { key: 'comm_families', part: 'communication', citation: `${F}(c)(8)`, title: 'Sharing the plan with residents and families',
    prompt: 'What parts of the plan we share with residents and families (admission packet, newsletter, family portal) and how often.' },
]

export const PARTS = {
  plan: 'Emergency plan',
  policies: 'Policies and procedures',
  communication: 'Communication plan',
  state: 'State requirements',
  custom: 'Our own sections',
}

export const CONTACT_CATEGORIES = {
  staff: { label: 'Staff call list', cite: '(c)(1)(i)' },
  services: { label: 'Contracted services (pharmacy, oxygen, dialysis, food, fuel)', cite: '(c)(1)(ii)' },
  physicians: { label: 'Residents\' physicians', cite: '(c)(1)(iii)' },
  facilities: { label: 'Other long-term care facilities', cite: '(c)(1)(iv)' },
  volunteers: { label: 'Volunteers', cite: '(c)(1)(v)' },
  agencies: { label: 'Emergency management and public health', cite: '(c)(2)(i)' },
  licensing: { label: 'State licensing and certification agency', cite: '(c)(2)(ii)' },
  ombudsman: { label: 'State long-term care ombudsman', cite: '(c)(2)(iii)' },
  utilities: { label: 'Utilities and other help', cite: '(c)(2)(iv)' },
  other: { label: 'Other', cite: '' },
}

export const EXERCISE_KINDS = {
  full_scale: 'Full-scale community-based exercise',
  functional: 'Facility-based functional exercise',
  mock_drill: 'Mock disaster drill',
  tabletop: 'Tabletop exercise or workshop',
  actual_event: 'Actual emergency (plan activated)',
  fire_drill: 'Fire drill',
}

export const HAZARD_CATEGORIES = { natural: 'Natural', technological: 'Technological / utility', human: 'Human / security', facility: 'Facility / clinical' }

// Suggested hazards. Missing resident is required by (a)(1).
export const SUGGESTED_HAZARDS = [
  ['Tornado', 'natural'], ['Severe winter storm / ice', 'natural'], ['Flooding', 'natural'],
  ['Extreme heat', 'natural'], ['Severe thunderstorm', 'natural'], ['Earthquake', 'natural'],
  ['Power outage', 'technological'], ['Water outage or contamination', 'technological'],
  ['Heating or cooling failure', 'technological'], ['Phone, internet or EHR outage / cyberattack', 'technological'],
  ['Hazardous material spill', 'technological'], ['Fire', 'facility'],
  ['Missing resident (elopement)', 'facility'], ['Infectious disease outbreak', 'facility'],
  ['Active shooter / violent intruder', 'human'], ['Bomb threat', 'human'],
]

// Hazard Vulnerability Analysis score (Kaiser Permanente model): probability x severity.
// Each 0-3; the three mitigation scores run 1 = well prepared to 3 = not prepared.
export function hazardRisk(h) {
  const sev = (h.human_impact + h.property_impact + h.business_impact + h.preparedness + h.internal_response + h.external_response) / 18
  return Math.round((h.probability / 3) * sev * 100)
}

// ── State packs ───────────────────────────────────────────────────────────────
// Added on top of the federal list for the community's state (organizations.compliance_state).
// Same shape as FEDERAL_REQUIREMENTS, category 'state'. Extra proofs used here:
//   fire_quarter     a fire drill on every shift (ep_settings.shifts) each calendar quarter
//   fire_count:<n>   at least n fire drills in the last 12 months
//   fire_unannounced:<n>  at least n unannounced fire drills in the last 12 months
//   fire_evac        a fire drill that evacuated residents in the last 12 months
//   fire_records     every fire drill in the period has time, people and minutes
//   training:<topic> an Education session with that topic
//   info             reference only (what to do when it happens), no due date
// Any requirement can also be proven by linked Maintenance PMs (ep_requirements.pm_schedule_ids).
//
// Missouri: 19 CSR 30-85.022 (skilled nursing / intermediate care) and 19 CSR 30-86.022
// (residential care / assisted living), both "Fire Safety and Emergency Preparedness
// Standards", effective Oct. 30, 2012, read 2026-12-09 from the LII copies; check the
// Missouri Secretary of State's Code of State Regulations for later amendments.
// Independent living isn't licensed by DHSS; the federal list covers it.
const SNF = '19 CSR 30-85.022', RCF = '19 CSR 30-86.022'
const both = (a, b) => `${SNF}${a}; ${RCF}${b}`
export const STATE_PACKS = {
  MO: {
    label: 'Missouri',
    authority: 'Missouri Department of Health and Senior Services (DHSS)',
    sources: [
      { label: '19 CSR 30-85.022 (skilled nursing / ICF)', url: 'https://www.law.cornell.edu/regulations/missouri/19-CSR-30-85-022' },
      { label: '19 CSR 30-86.022 (residential care / assisted living)', url: 'https://www.law.cornell.edu/regulations/missouri/19-CSR-30-86-022' },
    ],
    requirements: [
      { key: 'mo_plan', citation: both('(33)(A)', '(5)(A)'), frequency: 12, proof: 'review',
        title: 'Written emergency and disaster plan',
        summary: 'A written plan for potential emergencies or disasters, reviewed each year.' },
      { key: 'mo_fire_consult', citation: both('(33)(A)', '(5)(A)'), frequency: 12, proof: 'attest',
        title: 'Yearly review of fire and evacuation plans with the local fire unit',
        summary: 'Ask the local fire unit each year to review the fire and evacuation plans. If it can\'t, tell the State Fire Marshal in writing and ask for help.' },
      { key: 'mo_em_copy', citation: both('(33)(A)', '(5)(A)'), frequency: 12, proof: 'attest',
        title: 'Current plan copy to the local emergency management director',
        summary: 'Give the local emergency management director an up-to-date copy of the whole plan (send it again after changes).' },
      { key: 'mo_phased', citation: both('(33)(B)1.', '(5)(B)1.'), frequency: 12, proof: 'section:mo_phased',
        title: 'Plan: phased response', summary: 'From moving residents within the building, to an area of refuge, up to evacuating the building, consistent with the local fire unit or State Fire Marshal.' },
      { key: 'mo_floor', citation: both('(33)(B)2.', '(5)(B)2.'), frequency: 12, proof: 'section:mo_floor',
        title: 'Plan: evacuation instructions and floor plan for each floor', summary: 'Written instructions per floor (including areas of refuge) and a floor plan showing exits, pull stations, extinguishers and areas of refuge.' },
      { key: 'mo_refuge', citation: both('(33)(B)3.', '(5)(B)3.'), frequency: 12, proof: 'section:mo_refuge',
        title: 'Plan: from the area of refuge to safety outside', summary: 'How residents are moved from an area of refuge to a point of safety outside if needed.' },
      { key: 'mo_water', citation: both('(33)(B)4.', '(5)(B)4.'), frequency: 12, proof: 'section:mo_water',
        title: 'Plan: other water sources on the property', summary: 'Where any other water sources are (cisterns, wells, lagoons, ponds, creeks).' },
      { key: 'mo_comfort', citation: both('(33)(B)5.', '(5)(B)5.'), frequency: 12, proof: 'section:mo_comfort',
        title: 'Plan: safety and comfort of evacuated residents', summary: 'How evacuated residents are kept safe and comfortable.' },
      { key: 'mo_staffing', citation: both('(33)(B)6.', '(5)(B)6.'), frequency: 12, proof: 'section:mo_staffing',
        title: 'Plan: staffing assignments', summary: 'Who does what during an emergency.' },
      { key: 'mo_call_fd', citation: both('(33)(B)7.', '(5)(B)7.'), frequency: 12, proof: 'section:mo_call_fd',
        title: 'Plan: calling the fire department and emergency services', summary: 'Instructions for staff to call the fire department or other emergency services.' },
      { key: 'mo_housing', citation: both('(33)(B)8.', '(5)(B)8.'), frequency: 12, proof: 'section:mo_housing',
        title: 'Plan: alternative housing', summary: 'Instructions for staff to call other places that can house residents if needed.' },
      { key: 'mo_admin', citation: both('(33)(B)9.', '(5)(B)9.'), frequency: 12, proof: 'section:mo_admin',
        title: 'Plan: administrative staff duties', summary: 'What the administrative staff are responsible for.' },
      { key: 'mo_accounting', citation: both('(33)(B)10.', '(5)(B)10.'), frequency: 12, proof: 'section:mo_accounting',
        title: 'Plan: who accounts for every resident', summary: 'A named staff member responsible for knowing where every resident is.' },
      { key: 'mo_posted', citation: both('(33)(C)', '(5)(C)'), frequency: 12, proof: 'attest',
        title: 'Plan available at all times; evacuation diagram posted on each floor', summary: 'The plan is always accessible and an evacuation diagram is posted where everyone can see it on each floor. Mark done after checking each floor.' },
      { key: 'mo_drill_quarter', citation: both('(33)(D)', '(5)(D)'), frequency: 3, proof: 'fire_quarter',
        title: 'Fire drill on every shift every quarter', summary: 'At least one fire drill every three months on each shift.' },
      { key: 'mo_drill_count', citation: both('(33)(D)', '(5)(D)'), frequency: 12, proof: 'fire_count:12',
        title: '12 fire drills a year', summary: 'At least 12 fire drills each year.' },
      { key: 'mo_drill_unannounced', citation: both('(33)(D)', '(5)(D)'), frequency: 12, proof: 'fire_unannounced:4',
        title: '4 unannounced fire drills a year', summary: 'At least 4 of the drills unannounced to residents and staff (staff evaluating the drill excepted).' },
      { key: 'mo_drill_evac', citation: both('(33)(D)', '(5)(D)'), frequency: 12, proof: 'fire_evac',
        title: 'A drill with resident evacuation every year', summary: 'Skilled nursing: a simulated resident evacuation with the local fire department or emergency service each year. Assisted living / residential care: at least one drill a year that evacuates residents.' },
      { key: 'mo_drill_records', citation: both('(33)(E)-(F)', '(5)(E)-(F)'), frequency: 12, proof: 'fire_records',
        title: 'Fire drill records', summary: 'Every drill recorded with time, date, staff taking part, minutes to complete and a narrative of problems. The fire alarm sounds during drills (9 p.m. to 6 a.m. a predetermined message may be used instead).' },
      { key: 'mo_training', citation: both('(34)(A)-(B)', '(6)(A)-(B)'), frequency: 6, proof: 'training:Fire safety',
        title: 'Fire safety training every 6 months', summary: 'All employees at orientation, at least every six months, and when drills show a need: fire prevention, confining fire, moving residents to areas of refuge, alarms, calling the fire department, isolating fire, evacuating, and using the evacuation plan. Counted from Education sessions with the topic "Fire safety".' },
      { key: 'mo_alarm_monthly', citation: both('(10)(E)', '(9)(E)'), frequency: 1, proof: 'attest',
        title: 'Fire alarm system tested every month', summary: 'Activate the complete fire alarm system at least monthly and keep the record. Link the Maintenance PM to track it automatically.' },
      { key: 'mo_alarm_annual', citation: both('(10)(C), (F)', '(9)(D), (F)'), frequency: 12, proof: 'attest',
        title: 'Fire alarm inspected and certified every year', summary: 'Written certification by a qualified service representative at least yearly; keep the test, inspection and certification records.' },
      { key: 'mo_sprinkler_annual', citation: `${SNF}(11)(A)`, frequency: 12, proof: 'attest',
        title: 'Sprinkler system inspected and certified every year (skilled nursing)', summary: 'Sprinkler inspection and written certification by a qualified service representative at least yearly.' },
      { key: 'mo_lights_monthly', citation: `${SNF}(25)`, frequency: 1, proof: 'attest',
        title: 'Battery emergency lights: 30-second test every 30 days (skilled nursing)', summary: 'Test battery emergency lighting at least 30 seconds every 30 days and document it.' },
      { key: 'mo_lights_annual', citation: `${SNF}(25)`, frequency: 12, proof: 'attest',
        title: 'Battery emergency lights: 90-minute test every year (skilled nursing)', summary: 'A full 1.5-hour test of battery emergency lighting each year, documented. (Assisted living batteries must also last 1.5 hours, 19 CSR 30-86.022(12)(C).)' },
      { key: 'mo_extinguishers', citation: both('(8)(D)', '(3)(D)'), frequency: 1, proof: 'attest',
        title: 'Fire extinguishers checked every month', summary: 'Monthly documented pressure check of each extinguisher.' },
      { key: 'mo_smoke_alarms', citation: both('(10)(K)1.', '(9)(B)1.A'), frequency: 1, proof: 'attest', optional: true,
        title: 'Room smoke alarms tested monthly (where required)', summary: 'Only where battery smoke alarms are required in resident rooms: test monthly, record battery changes, keep records 1 year. Off unless it applies.' },
      { key: 'mo_fire_report', citation: both('(2)(F)-(G)', '(2)(C), (E)'), frequency: null, proof: 'info',
        title: 'After any fire: notify DHSS, report in 7 days, check hourly for 24 hours', summary: 'Notify the Department immediately once the emergency is handled, send a complete written fire report within 7 days whatever the size, and check the area hourly for 24 hours with documentation.' },
      { key: 'mo_out_of_service', citation: both('(10)(H), (11)(E)', '(9)(H), (11)(G)'), frequency: null, proof: 'info',
        title: 'Alarm or sprinklers out more than 4 hours: notify and fire watch', summary: 'If the fire alarm or sprinkler system is out of service more than 4 hours in 24, notify the Department (and the local fire authority for the alarm) right away and keep an approved fire watch until it is back.' },
    ],
    sections: [
      ['mo_phased', 'Phased response (move within, area of refuge, full evacuation)', '(33)(B)1. / (5)(B)1.', 'Who decides each step, and the triggers for relocating within the building, moving to an area of refuge, and evacuating.'],
      ['mo_floor', 'Evacuation instructions and floor plans', '(33)(B)2. / (5)(B)2.', 'For each floor: routes, areas of refuge, and where the floor plan showing exits, pull stations and extinguishers is posted.'],
      ['mo_refuge', 'From the area of refuge to outside', '(33)(B)3. / (5)(B)3.', 'How residents get from each area of refuge to a safe point outside, and the equipment used (evacuation chairs, sleds).'],
      ['mo_water', 'Other water sources on the property', '(33)(B)4. / (5)(B)4.', 'Cisterns, wells, ponds, creeks or lagoons, and where they are.'],
      ['mo_comfort', 'Safety and comfort of evacuated residents', '(33)(B)5. / (5)(B)5.', 'Shelter, warmth, water, toileting, medications and supervision at the gathering point.'],
      ['mo_staffing', 'Staffing assignments', '(33)(B)6. / (5)(B)6.', 'Assignments by role and shift (charge nurse, aides, dietary, maintenance, front desk).'],
      ['mo_call_fd', 'Calling the fire department and emergency services', '(33)(B)7. / (5)(B)7.', 'Who calls 911 and what to say (address, building, number of residents, mobility).'],
      ['mo_housing', 'Alternative housing', '(33)(B)8. / (5)(B)8.', 'Facilities, churches, hotels or other sites that can house residents, with phone numbers (also in Contacts).'],
      ['mo_admin', 'Administrative staff responsibilities', '(33)(B)9. / (5)(B)9.', 'Administrator, DON and department heads: command, notifications to DHSS, families and media.'],
      ['mo_accounting', 'Accounting for every resident', '(33)(B)10. / (5)(B)10.', 'The position responsible for knowing where every resident is (by shift), and how they do it. ElderLoop\'s Evacuation tab can be the roster.'],
    ],
  },
}

export const PERSON_STATUS = {
  unaccounted:   { label: 'Not accounted for', tone: 'red' },
  safe_in_place: { label: 'Safe in place', tone: 'green' },
  relocated:     { label: 'Moved in building', tone: 'green' },
  evacuated:     { label: 'Evacuated to', tone: 'green' },
  hospital:      { label: 'Hospital', tone: 'amber' },
  with_family:   { label: 'With family', tone: 'green' },
  missing:       { label: 'MISSING', tone: 'red' },
  returned:      { label: 'Returned home', tone: 'green' },
  accounted:     { label: 'Accounted for', tone: 'green' },
  off_site:      { label: 'Off site', tone: 'slate' },
}
export const RESIDENT_STATUSES = ['unaccounted', 'safe_in_place', 'relocated', 'evacuated', 'hospital', 'with_family', 'missing', 'returned']
export const STAFF_STATUSES = ['unaccounted', 'accounted', 'off_site', 'missing']
export const EVENT_KINDS = { evacuation: 'Evacuation', shelter_in_place: 'Shelter in place', relocation: 'Relocation within the campus', drill: 'Drill (practice roster)' }
