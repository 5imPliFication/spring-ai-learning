import React, { useState } from 'react';
import { Link } from 'react-router';
import { ChatReplay, ReplayRow, SCENARIOS } from './ChatReplay';

/*
 * The public page at /. Same graphite palette and typeface as the app, so the page looks like the product:
 * one accent (glacier, Azura's colour), hairlines instead of cards, and the live product window as the hero.
 */
const LINE = 'border-white/[0.08]';
const H2 = 'font-medium tracking-[-0.035em] leading-[1.05] text-[clamp(34px,4.6vw,60px)] text-white';
const PRIMARY = 'h-11 px-5 inline-flex items-center rounded-full bg-white text-slate-950 text-[15px] font-medium hover:bg-slate-200 transition-colors';
const SECONDARY = 'h-11 px-5 inline-flex items-center rounded-full border border-white/15 text-[15px] text-slate-200 hover:border-white/40 hover:text-white transition-colors';

const FEATURES: { title: string; body: string; demo: React.ReactNode }[] = [
  {
    title: 'Ask @ai, right in the conversation',
    body: 'Mention @ai and Azura answers in the room, for everyone, streaming its reply as it writes. It reads the recent chat, so you never have to explain the context.',
    demo: <AskDemo />,
  },
  {
    title: 'It remembers what your room said',
    body: 'Azura looks back through older messages in the same room when they matter: allergies mentioned weeks ago, the venue you voted on, who owes whom. Nothing leaves the room it came from.',
    demo: <MemoryDemo />,
  },
  {
    title: 'Plans become calendar events',
    body: 'Connect Google Calendar and Azura can check when you are free and propose events. Nothing is added until you press Approve.',
    demo: <CalendarDemo />,
  },
  {
    title: 'See who is here and who has read it',
    body: 'Online dots, "last seen" in direct messages, and small avatars under the last message each person has read.',
    demo: <PresenceDemo />,
  },
  {
    title: 'A room for every group',
    body: 'Public rooms anyone can find, private rooms joined by invite link, password-protected rooms, and direct messages with friends. Share photos, files and voice notes in all of them.',
    demo: <RoomsDemo />,
  },
];

const STEPS = [
  { title: 'Create a room', body: 'Name it after the trip, the team or the group chat it replaces.' },
  { title: 'Invite your people', body: 'Send the invite link, or add friends and message them directly.' },
  { title: 'Mention @ai', body: 'Ask Azura anything in the flow of the conversation. Everyone sees the answer.' },
];

const FAQ = [
  {
    q: 'Does Azura read every message?',
    a: 'Azura only replies when someone mentions @ai. To answer, it uses the room\'s recent messages plus older messages from that same room that relate to the question.',
  },
  {
    q: 'Who can see what I write?',
    a: 'Members of the room. Private rooms need an invite link, and password-protected rooms need the password, before anyone can read them.',
  },
  {
    q: 'Can Azura change my calendar on its own?',
    a: 'No. Calendar access is off until you connect Google Calendar in your profile, and every event Azura proposes waits for you to approve it.',
  },
  {
    q: 'What powers Azura?',
    a: 'Replies come from DeepSeek\'s language model. Long-term memory runs on a small embedding model on our own server.',
  },
  {
    q: 'How do I stop being signed in everywhere?',
    a: 'Open your profile and choose Sign out everywhere. Every browser and device is signed out at once.',
  },
];

export const LandingPage: React.FC = () => (
  <div className="h-screen overflow-y-auto scroll-smooth bg-slate-950 text-slate-300 text-[16px]">
    <Nav />
    <Hero />
    <Features />
    <Steps />
    <Questions />
    <FinalCta />
    <footer className={`border-t ${LINE} max-w-6xl mx-auto px-6 py-10 flex flex-wrap gap-4 justify-between text-[14px] text-slate-500`}>
      <span className="text-white font-semibold tracking-tight">Azura</span>
      <nav className="flex gap-6" aria-label="Footer">
        <a href="#features" className="hover:text-white">Features</a>
        <a href="#how" className="hover:text-white">How it works</a>
        <a href="#faq" className="hover:text-white">Questions</a>
        <Link to="/login" className="hover:text-white">Sign in</Link>
      </nav>
    </footer>
  </div>
);

const Nav: React.FC = () => (
  <nav className={`sticky top-0 z-20 border-b ${LINE} bg-slate-950/70 backdrop-blur-md`} aria-label="Main">
    <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
      <span className="text-white text-[17px] font-semibold tracking-tight">Azura</span>
      <div className="hidden md:flex items-center gap-8 text-[14px] text-slate-400">
        <a href="#features" className="hover:text-white">Features</a>
        <a href="#how" className="hover:text-white">How it works</a>
        <a href="#faq" className="hover:text-white">Questions</a>
      </div>
      <div className="flex items-center gap-1">
        <Link to="/login" className="h-9 px-4 inline-flex items-center rounded-full text-[14px] text-slate-300 hover:text-white">Sign in</Link>
        <Link to="/signup" className="h-9 px-4 inline-flex items-center rounded-full bg-white text-slate-950 text-[14px] font-medium hover:bg-slate-200">Get started</Link>
      </div>
    </div>
  </nav>
);

const Hero: React.FC = () => (
  <header className="relative overflow-hidden">
    <div className="landing-grid absolute inset-0" aria-hidden />
    <div className="absolute left-1/2 top-[55%] -translate-x-1/2 w-[900px] h-[500px] rounded-full bg-emerald-500/15 blur-[120px]" aria-hidden />

    <div className="relative max-w-6xl mx-auto px-6 pt-20 md:pt-28 text-center">
      <h1 className="landing-rise mx-auto max-w-4xl font-medium text-white tracking-[-0.045em] leading-[1] text-[clamp(44px,7vw,88px)]">
        The group chat that makes the plans.
      </h1>
      <p className="landing-rise [animation-delay:120ms] mx-auto mt-6 max-w-[54ch] text-[18px] leading-relaxed text-slate-400">
        Azura is a chat app for friends and teams with an AI that joins the conversation when you mention @ai.
        It remembers what your room decided, splits the bill and puts the trip in everyone's calendar.
      </p>
      <div className="landing-rise [animation-delay:220ms] mt-9 flex flex-wrap justify-center gap-3">
        <Link to="/signup" className={PRIMARY}>Start a room</Link>
        <a href="#features" className={SECONDARY}>See what it does</a>
      </div>
    </div>

    <div className="landing-rise [animation-delay:360ms] relative max-w-5xl mx-auto px-6 mt-16 md:mt-20 pb-24 md:pb-32">
      <ProductWindow />
    </div>
  </header>
);

/** A slice of the real app: the rooms in the sidebar switch which conversation plays. */
const ProductWindow: React.FC = () => {
  const [scenario, setScenario] = useState(SCENARIOS[0]);
  return (
    <div className="rounded-2xl border border-white/10 bg-slate-900/80 backdrop-blur shadow-[0_40px_120px_-30px_rgba(0,0,0,0.8)] overflow-hidden text-left">
      <div className={`h-10 px-4 flex items-center gap-2 border-b ${LINE}`} aria-hidden>
        <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
        <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
        <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
      </div>
      <div className="flex flex-col md:flex-row">
        <div className={`md:w-56 shrink-0 border-b md:border-b-0 md:border-r ${LINE} p-3`}>
          <span className="hidden md:block px-2 pt-1 pb-2 text-[12px] text-slate-500">Rooms</span>
          <div className="flex md:flex-col gap-1 overflow-x-auto" role="tablist" aria-label="Example conversations">
            {SCENARIOS.map((sc) => (
              <button
                key={sc.id}
                role="tab"
                aria-selected={scenario.id === sc.id}
                onClick={() => setScenario(sc)}
                className={`shrink-0 text-left h-9 px-3 rounded-lg text-[14px] transition-colors ${
                  scenario.id === sc.id ? 'bg-white/[0.08] text-white' : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                # {sc.label.toLowerCase().replace(/ /g, '-')}
              </button>
            ))}
          </div>
        </div>
        <div className="flex-1 min-w-0 p-6 md:p-8">
          <ChatReplay key={scenario.id} lines={scenario.lines} />
        </div>
      </div>
    </div>
  );
};

const Features: React.FC = () => (
  <section id="features" className={`border-t ${LINE}`}>
    <div className="max-w-6xl mx-auto px-6 py-24 md:py-32">
      <h2 className={`${H2} max-w-3xl`}>Everything a group chat needs, plus someone who's paying attention.</h2>
      <div className="mt-16">
        {FEATURES.map((f) => (
          <article key={f.title} className={`grid md:grid-cols-2 gap-8 md:gap-16 items-center py-12 border-t ${LINE}`}>
            <div>
              <h3 className="text-white text-[24px] font-medium tracking-[-0.02em]">{f.title}</h3>
              <p className="mt-3 max-w-[48ch] text-[16px] leading-relaxed text-slate-400">{f.body}</p>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-slate-900 p-6">{f.demo}</div>
          </article>
        ))}
      </div>
    </div>
  </section>
);

const Steps: React.FC = () => (
  <section id="how" className={`border-t ${LINE}`}>
    <div className="max-w-6xl mx-auto px-6 py-24 md:py-32">
      <h2 className={H2}>Up and running in a minute.</h2>
      <ol className="mt-14 grid md:grid-cols-3 gap-10 md:gap-8">
        {STEPS.map((s, i) => (
          <li key={s.title} className="border-t border-white/15 pt-6">
            <span className="text-[14px] text-emerald-300 tabular-nums">Step {i + 1}</span>
            <h3 className="mt-3 text-white text-[20px] font-medium">{s.title}</h3>
            <p className="mt-2 text-[16px] leading-relaxed text-slate-400 max-w-[34ch]">{s.body}</p>
          </li>
        ))}
      </ol>
    </div>
  </section>
);

const Questions: React.FC = () => (
  <section id="faq" className={`border-t ${LINE}`}>
    <div className="max-w-6xl mx-auto px-6 py-24 md:py-32 grid lg:grid-cols-[1fr_1.5fr] gap-12">
      <h2 className={H2}>Questions</h2>
      <div className={`border-b ${LINE}`}>
        {FAQ.map((f) => (
          <details key={f.q} className={`group border-t ${LINE} py-5`}>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-6 text-[17px] text-white">
              {f.q}
              <span className="shrink-0 text-slate-500 text-xl transition-transform group-open:rotate-45" aria-hidden>+</span>
            </summary>
            <p className="mt-3 max-w-[62ch] text-[16px] leading-relaxed text-slate-400">{f.a}</p>
          </details>
        ))}
      </div>
    </div>
  </section>
);

const FinalCta: React.FC = () => (
  <section className={`relative overflow-hidden border-t ${LINE}`}>
    <div className="absolute left-1/2 top-full -translate-x-1/2 -translate-y-1/2 w-[800px] h-[400px] rounded-full bg-emerald-500/20 blur-[120px]" aria-hidden />
    <div className="relative max-w-6xl mx-auto px-6 py-28 md:py-36 text-center">
      <h2 className={`${H2} text-[clamp(40px,6vw,76px)]`}>Bring your group.</h2>
      <p className="mt-5 text-[18px] text-slate-400">Create a room, share the link, mention @ai.</p>
      <Link to="/signup" className={`${PRIMARY} mt-9`}>Create your account</Link>
    </div>
  </section>
);

/* ---- Small, static illustrations of each feature, drawn like the real app ---- */

const Demo: React.FC<{ children: React.ReactNode }> = ({ children }) => <ol className="space-y-4">{children}</ol>;

function AskDemo() {
  return (
    <Demo>
      <ReplayRow line={{ who: 'Leo', text: '' }} text="@ai what's the cheapest way to get 6 of us to the airport?" />
      <ReplayRow line={{ who: 'Azura', ai: true, text: '' }} text="Two rideshares XL come to about $70 total, cheaper than six train tickets at $14 each ($84)." />
    </Demo>
  );
}

function MemoryDemo() {
  return (
    <Demo>
      <li className="flex gap-3 text-[14px] text-slate-500">
        <span className="shrink-0 w-14 text-slate-400">Sep 3</span>
        <span>Ana: heads up, I'm allergic to peanuts</span>
      </li>
      <li className="flex gap-3 text-[14px] text-slate-500">
        <span className="shrink-0 w-14 text-slate-400">Today</span>
        <span>Jon: @ai any food to avoid on Saturday?</span>
      </li>
      <ReplayRow line={{ who: 'Azura', ai: true, text: '' }} text="Ana mentioned a peanut allergy on September 3, so skip anything with peanut sauce." />
    </Demo>
  );
}

function CalendarDemo() {
  return (
    <div>
      <span className="block text-[13px] text-emerald-300">Add to Google Calendar?</span>
      <span className="block mt-1 text-[18px] text-white font-medium">Cabin weekend</span>
      <span className="block text-[14px] text-slate-400">Fri 14:30 to Sun 18:00</span>
      <div className="flex gap-2 mt-5">
        <span className="flex-1 h-9 rounded-full bg-white text-slate-950 text-[14px] font-medium flex items-center justify-center">Approve</span>
        <span className="flex-1 h-9 rounded-full border border-white/15 text-[14px] text-slate-300 flex items-center justify-center">Decline</span>
      </div>
    </div>
  );
}

function PresenceDemo() {
  const people = [['Priya', true], ['Leo', true], ['Sam', false], ['Mia', true]] as const;
  return (
    <div>
      <ul className="space-y-3">
        {people.map(([name, online]) => (
          <li key={name} className="flex items-center gap-3">
            <span className="relative w-8 h-8 rounded-full bg-slate-700 text-slate-200 text-[13px] flex items-center justify-center">
              {name[0]}
              {online && <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-400 ring-2 ring-slate-900" />}
            </span>
            <span className="text-white text-[15px]">{name}</span>
            <span className="ml-auto text-[13px] text-slate-500">{online ? 'Online' : 'Last seen 12m ago'}</span>
          </li>
        ))}
      </ul>
      <div className={`mt-5 pt-4 border-t ${LINE} flex items-center justify-end gap-2 text-[13px] text-slate-500`}>
        Seen by
        <span className="flex -space-x-1.5">
          {people.slice(0, 3).map(([n]) => (
            <span key={n} className="w-5 h-5 rounded-full bg-slate-700 ring-2 ring-slate-900 text-[10px] text-slate-200 flex items-center justify-center">{n[0]}</span>
          ))}
        </span>
      </div>
    </div>
  );
}

function RoomsDemo() {
  const rooms = [['#', 'design-crit', 'Public'], ['#', 'cabin-weekend', 'Password'], ['#', 'surprise-party', 'Invite only'], ['@', 'Priya', 'Direct message']] as const;
  return (
    <ul className="space-y-1">
      {rooms.map(([icon, name, kind]) => (
        <li key={name} className="flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-white/[0.04]">
          <span className="w-4 text-slate-500" aria-hidden>{icon}</span>
          <span className="text-white text-[15px]">{name}</span>
          <span className="ml-auto text-[13px] text-slate-500">{kind}</span>
        </li>
      ))}
    </ul>
  );
}
