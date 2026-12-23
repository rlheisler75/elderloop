import { Link } from 'react-router-dom'
import { useTrainingHome } from './TrainingComponents'
import { Sparkles, HeartHandshake, ArrowRight, UtensilsCrossed, Stethoscope, Wrench, SprayCan, CalendarDays, Church, Megaphone, MessageSquare, Car, Building2, Package, ShieldCheck, Gauge, Laptop, Contact, Heart, AlertTriangle, CalendarClock, Users, Clock, ClipboardList, KeyRound, Settings, Wallet, Smartphone, ListChecks, HelpCircle, GraduationCap, Receipt, Globe } from 'lucide-react'

const GUIDES = [
  {
    to: '/training/go-live',
    icon: ListChecks,
    title: 'Go-Live Checklist',
    desc: 'For the Org Admin: everything to have in place before a community starts, from settings and roles to staff, residents, department setup, go-live day, and the first week. Tick items off as you go.',
    tag: 'Onboarding',
  },
  {
    to: '/training/administrator',
    icon: ShieldCheck,
    title: 'Administrator Quick Start',
    desc: 'For the NHA: your view-and-approve role, daily checks, approving orders and menus, incidents and state reporting, Emergency Edit, and budgets.',
    tag: 'Onboarding',
  },
  {
    to: '/training/manager-cards',
    icon: ClipboardList,
    title: 'Manager Quick Cards',
    desc: 'One printable card per department: what your team does, what only managers do, and the daily and monthly checks.',
    tag: 'Onboarding',
  },
  {
    to: '/training/faq',
    icon: HelpCircle,
    title: 'FAQ',
    desc: 'Quick answers to the questions staff ask most: access and View Only, two-factor, records, orders and budgets, rides, texts, and families.',
    tag: 'Onboarding',
  },
  {
    to: '/training/admin-setup',
    icon: Settings,
    title: 'Admin Setup',
    desc: 'Setting up a community: Org Settings and modules, departments and pick lists, adding staff, Job Roles, one person\'s access, importing residents, billing and add-ons, and Celebrations.',
    tag: '9 sections',
  },
  {
    to: '/training/access',
    icon: ShieldCheck,
    title: 'Roles & Access',
    desc: 'Job Roles and the seven actions, levels and default roles, what the defaults allow in each module, the Administrator\'s view-and-approve role and Emergency Edit, approvals, entered-in-error, and the Corporate Portal.',
    tag: '8 sections',
  },
  {
    to: '/training/two-factor',
    icon: KeyRound,
    title: 'Two-Factor Sign-In',
    desc: 'Who needs it, setting up an authenticator app, signing in with a code, changing or losing a phone, and how admins see status and reset it.',
    tag: '5 sections',
  },
  {
    to: '/training/resident-charges',
    icon: Receipt,
    title: 'Resident Charges (Billing)',
    desc: 'For the business office: how charges arrive from Housekeeping, Central Supply, Transportation and electric meters, the price list and charge codes, billing IDs from PointClickCare, recording meter move-ins and move-outs, reviewing and voiding charges, and exporting the PointClickCare upload file.',
    tag: '7 sections',
  },
  {
    to: '/training/website',
    icon: Globe,
    title: 'Website Connection (for your webmaster)',
    desc: 'Showing open jobs, the job application, chapel services, events and the waiting list sign-up on your own website: turning parts on, the paste-in code, what each part looks like, matching your site\'s style, testing, and the endpoints for custom builds.',
    tag: '7 sections',
  },
  {
    to: '/training/signage-tvs',
    icon: Laptop,
    title: 'Digital Signage TVs',
    desc: 'Setting up a lobby or hallway TV: what to buy, the screen address, a Windows PC that starts the signage by itself with video sound allowed, the click-once option for smart TVs, posting videos, and fixes.',
    tag: '6 sections',
  },
  {
    to: '/training/budgets',
    icon: Wallet,
    title: 'Budgets',
    desc: 'Setting monthly budgets, reading spent vs. projected, alerts and over-budget approvals, keeping spend accurate, off-system purchases and census, food cost per resident day, maintenance costs, linen, and resident charges.',
    tag: '8 sections',
  },
  {
    to: '/training/ai',
    icon: Sparkles,
    title: 'AI Assist',
    desc: 'The AI Add-on: what each AI button does, how to review and undo a suggestion, admin settings for sections and models, and what is (and isn’t) sent to the AI.',
    tag: '4 sections',
  },
  {
    to: '/training/social-services',
    icon: HeartHandshake,
    title: 'Social Services',
    desc: 'Social profiles, mood & behavior tracking, case notes, goals, grievances, care conferences, discharge planning, the resource directory, and AI Assist.',
    tag: '10 sections',
  },
  {
    to: '/training/dietary',
    icon: UtensilsCrossed,
    title: 'Dietary',
    desc: 'Resident dietary profiles, meal ticket printing, cycle menu building, Cook’s Count, food waste and cost reporting, meal delivery orders, and physician diet order tracking.',
    tag: '11 sections',
  },
  {
    to: '/training/nursing',
    icon: Stethoscope,
    title: 'Nursing Notes',
    desc: 'Resident vitals with automatic BP classification, scheduled and PRN medications, and shift-by-shift care notes with supervisor flagging.',
    tag: '4 sections',
  },
  {
    to: '/training/maintenance',
    icon: Wrench,
    title: 'Maintenance',
    desc: 'Work orders with SLA tracking and AI triage, the asset registry, preventive maintenance, Life Safety compliance with a one-click surveyor report, reports, and settings.',
    tag: '7 sections',
  },
  {
    to: '/training/housekeeping',
    icon: SprayCan,
    title: 'Housekeeping',
    desc: 'LTC room and common-area inspection checklists, independent living cleanings (one-off and recurring schedules, week and month calendars, requests and cancellations from the portals), and logging linen loss.',
    tag: '6 sections',
  },
  {
    to: '/training/activities',
    icon: CalendarDays,
    title: 'Activities',
    desc: 'Building the activity calendar, recurring classes, attendance and RSVPs, the participation report with engagement alerts, and printing a schedule or seasonal wall calendar.',
    tag: '6 sections',
  },
  {
    to: '/training/chapel',
    icon: Church,
    title: 'Chapel',
    desc: 'The Chaplain Portal — scheduling services, streaming them live to YouTube, and keeping a record of attendance and recordings.',
    tag: '4 sections',
  },
  {
    to: '/training/education',
    icon: GraduationCap,
    title: 'Education',
    desc: 'In-services from start to finish: QR sign-in, marking attendance, makeups, the yearly compliance report, and setting training requirements.',
    tag: '6 sections',
  },
  {
    to: '/training/marketing',
    icon: Megaphone,
    title: 'Marketing',
    desc: 'The lead pipeline, follow-up reminders, automated nurture sequences, the funnel dashboard, campaigns, templates, landing pages, referral sources, and the AI email writer.',
    tag: '10 sections',
  },
  {
    to: '/training/communication',
    icon: MessageSquare,
    title: 'Communication',
    desc: 'The announcements board and Digital Signage, broadcast messaging over push, email, and SMS, text-message consent, and writing or translating messages with AI.',
    tag: '6 sections',
  },
  {
    to: '/training/transportation',
    icon: Car,
    title: 'Transportation',
    desc: 'Medical transport scheduling by month or day, ride requests from Nursing and IL residents, the trip log for actual times and mileage, a daily driver trip sheet, drivers out, and billable rides.',
    tag: '8 sections',
  },
  {
    to: '/training/property-management',
    icon: Building2,
    title: 'Property Management',
    desc: 'Independent living units, tenants, leases and the rent ledger, key tracking, move-in/move-out walkthroughs, legal notices, and short-term guest apartment rentals.',
    tag: '7 sections',
  },
  {
    to: '/training/central-supply',
    icon: Package,
    title: 'Central Supply',
    desc: 'The supply catalog, receiving stock, issuing to departments or residents, cash sales, purchase orders with approval and sending to vendors, vendors, usage reports, and billing resident charges.',
    tag: '8 sections',
  },
  {
    to: '/training/security',
    icon: ShieldCheck,
    title: 'Security',
    desc: 'GPS-verified guard rounds and checkpoints, starting and completing a round, filing security reports, and round history.',
    tag: '5 sections',
  },
  {
    to: '/training/meters',
    icon: Gauge,
    title: 'Meter Readings',
    desc: 'Tracking resident utility meters by type, entering readings with automatic usage and cost calculation, and per-meter history.',
    tag: '5 sections',
  },
  {
    to: '/training/it',
    icon: Laptop,
    title: 'IT & Technology',
    desc: 'Submitting and managing support tickets, tracking every computer, printer, and piece of equipment, and every software license, in the building.',
    tag: '6 sections',
  },
  {
    to: '/training/directory',
    icon: Contact,
    title: 'Directory',
    desc: 'The resident directory with emergency and medical contacts, plus the staff directory for finding a coworker fast.',
    tag: '3 sections',
  },
  {
    to: '/training/portal',
    icon: Smartphone,
    title: 'Family & Resident Portal',
    desc: 'Written for families and IL residents: signing in, updates and messages, maintenance and meal requests, activities and chapel, requesting a ride, housekeeping schedules and cancelling, text messages, and privacy.',
    tag: '7 sections',
  },
  {
    to: '/training/family',
    icon: Heart,
    title: 'Family Messaging',
    desc: 'Two-way family threads, posting resident updates, and granting Family Portal access from a resident’s profile.',
    tag: '3 sections',
  },
  {
    to: '/training/incidents',
    icon: AlertTriangle,
    title: 'Incident Reports',
    desc: 'Filing an incident report of any type, the review workflow from Submitted through Closed, and state reporting with deadline reminders.',
    tag: '4 sections',
  },
  {
    to: '/training/scheduling',
    icon: CalendarClock,
    title: 'Scheduling',
    desc: 'The shift calendar, creating and repeating shifts with overlap/overtime warnings, and shift swap requests.',
    tag: '3 sections',
  },
  {
    to: '/training/staff',
    icon: Users,
    title: 'Staff Management',
    desc: 'Creating staff logins with role-based permissions, and tracking certification compliance across the team.',
    tag: '3 sections',
  },
  {
    to: '/training/timeclock',
    icon: Clock,
    title: 'Time Clock',
    desc: 'GPS-verified clock in/out, the team and payroll export views, and configuring the facility geofence.',
    tag: '3 sections',
  },
  {
    to: '/training/surveys',
    icon: ClipboardList,
    title: 'Surveys',
    desc: 'Building a survey with seven question types, sharing the public link, and reading auto-aggregated results.',
    tag: '3 sections',
  },
]

export default function TrainingHub() {
  const home = useTrainingHome()
  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <div className="bg-brand-950 py-4 px-6">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <Link to={home.to} className="flex items-center gap-2">
            <div className="w-7 h-7 bg-brand-600 rounded-lg flex items-center justify-center overflow-hidden">
              <img src="/icon-192.png" alt="ElderLoop" className="w-full h-full object-cover" />
            </div>
            <span className="text-white font-semibold" style={{ fontFamily: '"Playfair Display", serif' }}>ElderLoop</span>
          </Link>
          <Link to={home.to} className={home.signedIn
            ? 'px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-500 text-white text-sm font-medium transition-colors'
            : 'text-brand-300 hover:text-white text-sm transition-colors'}>← {home.label}</Link>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-6 py-14">
        <div className="text-xs font-semibold tracking-widest uppercase text-brand-600 mb-3">Staff Training</div>
        <h1 className="font-display font-bold text-slate-900 text-4xl mb-4">Training Library</h1>
        <p className="text-slate-500 text-lg max-w-2xl mb-10">
          Practical, step-by-step guides to every module in ElderLoop — written for the people who use it every shift, not the people who built it.
        </p>

        <div className="grid gap-4">
          {GUIDES.map(g => {
            const Icon = g.icon
            return (
              <Link key={g.to} to={g.to}
                className="group flex items-center gap-5 bg-white border border-slate-200 rounded-2xl p-6 hover:border-brand-300 hover:shadow-md transition-all">
                <div className="w-12 h-12 rounded-xl bg-brand-50 flex items-center justify-center flex-shrink-0">
                  <Icon size={22} className="text-brand-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <h2 className="font-display font-bold text-slate-900 text-lg">{g.title}</h2>
                    <span className="text-xs font-semibold text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">{g.tag}</span>
                  </div>
                  <p className="text-slate-500 text-sm">{g.desc}</p>
                </div>
                <ArrowRight size={18} className="text-slate-300 group-hover:text-brand-500 group-hover:translate-x-0.5 transition-all flex-shrink-0" />
              </Link>
            )
          })}
        </div>

        <p className="text-slate-400 text-sm mt-12">
          More module guides are on the way. Have a request? <a href="mailto:info@loopwaresolutions.com" className="text-brand-600 hover:underline">Let us know</a>.
        </p>
      </div>
    </div>
  )
}
