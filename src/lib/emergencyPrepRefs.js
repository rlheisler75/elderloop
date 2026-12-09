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
