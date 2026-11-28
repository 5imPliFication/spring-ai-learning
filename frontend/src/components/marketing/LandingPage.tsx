import React, { useState } from 'react';
import { Link } from 'react-router';
import { SCENARIOS, useChatReplay, type ReplayLine } from './ChatReplay';

/*
 * The public page at /. Deliberately louder than the app: poster type, colour bands, one live chat.
 * Colours are literal here (not the app's @theme) because this page has its own palette.
 */
const AZURE = 'bg-[#2E6FE8]';
const INK = 'bg-[#0F1B2D]';
const CLOUD = 'bg-[#EAF1FB]';
const DISPLAY = "font-['Bricolage_Grotesque',var(--font-sans)]";

const PROMPTS = [
  '@ai when is everyone free on Friday?',
  '@ai split $186 four ways',
  '@ai what did we decide about the venue?',
  '@ai add the trip to my calendar',
  '@ai summarise what I missed',
  '@ai who said they were vegetarian?',
  '@ai pick a movie we have not seen',
];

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
  <div className="h-screen overflow-y-auto scroll-smooth bg-white text-[#0F1B2D] [font-family:var(--font-sans)]">
    <Hero />
    <Marquee />
    <Features />
    <Steps />
    <Questions />
    <FinalCta />
    <footer className={`${INK} text-slate-400 text-[13px] px-6 md:px-12 py-8 flex flex-wrap gap-4 justify-between`}>
      <span className={`${DISPLAY} text-white text-lg font-extrabold`}>Azura</span>
      <nav className="flex gap-5" aria-label="Footer">
        <a href="#features" className="hover:text-white">Features</a>
        <a href="#how" className="hover:text-white">How it works</a>
        <a href="#faq" className="hover:text-white">Questions</a>
        <Link to="/login" className="hover:text-white">Sign in</Link>
      </nav>
    </footer>
  </div>
);

const Hero: React.FC = () => {
  const [scenario, setScenario] = useState(SCENARIOS[0]);
  return (
    <header className={`${AZURE} text-white relative overflow-hidden`}>
      <nav className="relative z-10 flex items-center justify-between px-6 md:px-12 h-20" aria-label="Main">
        <span className={`${DISPLAY} text-2xl font-extrabold tracking-tight`}>Azura</span>
        <div className="hidden md:flex items-center gap-8 text-[15px] text-white/85">
          <a href="#features" className="hover:text-white">Features</a>
          <a href="#how" className="hover:text-white">How it works</a>
          <a href="#faq" className="hover:text-white">Questions</a>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/login" className="h-10 px-4 inline-flex items-center rounded-full text-[15px] hover:bg-white/10">Sign in</Link>
          <Link to="/signup" className="h-10 px-5 inline-flex items-center rounded-full bg-[#0F1B2D] text-[15px] font-medium hover:bg-black">Get started</Link>
        </div>
      </nav>

      <div className="relative z-10 px-6 md:px-12 pt-10 pb-24 md:pt-16 md:pb-32 grid lg:grid-cols-[1.15fr_1fr] gap-14 items-center">
        <div>
          <h1 className={`${DISPLAY} font-extrabold leading-[0.92] tracking-[-0.035em] text-[clamp(50px,6.4vw,108px)]`}>
            <span className="landing-rise block lg:whitespace-nowrap">The group chat</span>
            <span className="landing-rise block [animation-delay:90ms]">that makes</span>
            <span className="landing-rise block [animation-delay:180ms]">
              the{' '}
              <span className="relative inline-block">
                plans
                <svg className="landing-underline absolute left-0 -bottom-2 w-full" viewBox="0 0 300 24" preserveAspectRatio="none" aria-hidden>
                  <path d="M4 16 C 80 4, 200 4, 296 14" stroke="#FFC94D" strokeWidth="9" fill="none" strokeLinecap="round" />
                </svg>
              </span>
              .
            </span>
          </h1>
          <p className="landing-rise [animation-delay:300ms] mt-8 max-w-[46ch] text-[19px] leading-relaxed text-white/90">
            Azura is a chat app for friends and teams with an AI that joins the conversation when you mention @ai.
            It remembers what your room decided, splits the bill and puts the trip in everyone's calendar.
          </p>
          <div className="landing-rise [animation-delay:380ms] mt-9 flex flex-wrap gap-3">
            <Link to="/signup" className="h-14 px-8 inline-flex items-center rounded-full bg-[#FFC94D] text-[#0F1B2D] text-[17px] font-semibold hover:-rotate-2 hover:scale-[1.03] transition-transform">
              Start a room
            </Link>
            <a href="#features" className="h-14 px-7 inline-flex items-center rounded-full border-2 border-white/60 text-[17px] font-medium hover:bg-white hover:text-[#2E6FE8] transition-colors">
              See what it does
            </a>
          </div>
        </div>

        <div className="relative">
          <div className="flex flex-wrap gap-2 mb-4" role="tablist" aria-label="Example conversations">
            {SCENARIOS.map((sc) => (
              <button
                key={sc.id}
                role="tab"
                aria-selected={scenario.id === sc.id}
                onClick={() => setScenario(sc)}
                className={`h-9 px-4 rounded-full text-[14px] font-medium border-2 transition-colors ${
                  scenario.id === sc.id ? 'bg-white text-[#2E6FE8] border-white' : 'border-white/50 text-white hover:border-white'
                }`}
              >
                {sc.label}
              </button>
            ))}
          </div>
          <div className="landing-card relative bg-white text-[#0F1B2D] rounded-[28px] p-6 md:p-7 shadow-[0_30px_80px_-20px_rgba(10,25,60,0.55)] -rotate-1 hover:rotate-0 transition-transform duration-500">
            <div className="flex items-center justify-between pb-4 mb-4 border-b border-[#E3EAF5]">
              <span className="font-semibold text-[15px]"># {scenario.label.toLowerCase()}</span>
              <span className="text-[13px] text-[#5B6B82]">4 members</span>
            </div>
            <LiveChat key={scenario.id} lines={scenario.lines} />
            <span className="landing-sticker absolute -top-6 -right-4 rotate-[10deg] bg-[#FFC94D] text-[#0F1B2D] font-extrabold text-xl px-4 py-2 rounded-xl shadow-lg" aria-hidden>
              @ai
            </span>
          </div>
        </div>
      </div>
    </header>
  );
};

/** The hero's chat card: bubbles for people, a glacier block for Azura, replies streamed like the app. */
const LiveChat: React.FC<{ lines: ReplayLine[] }> = ({ lines }) => {
  const { shown, current, partial, typing } = useChatReplay(lines);
  return (
    <ol className="space-y-3 min-h-[320px]" aria-label="Example conversation">
      {shown.map((m, i) => <Bubble key={`${i}-${m.text}`} line={m} text={m.text} />)}
      {current && (typing
        ? (
          <li className="replay-in">
            <span className="block text-[12px] font-semibold text-[#5B6B82] mb-1">{current.ai ? 'Azura is replying' : `${current.who} is typing`}</span>
            <span className="inline-flex gap-1 rounded-2xl bg-[#EEF2F8] px-4 py-3" aria-hidden>
              <span className="typing-dot !bg-[#7C8AA0]" /><span className="typing-dot !bg-[#7C8AA0]" /><span className="typing-dot !bg-[#7C8AA0]" />
            </span>
          </li>
        )
        : <Bubble line={current} text={partial} streaming />)}
    </ol>
  );
};

const Bubble: React.FC<{ line: ReplayLine; text: string; streaming?: boolean }> = ({ line, text, streaming }) => (
  <li className="replay-in">
    <span className={`block text-[12px] font-semibold mb-1 ${line.ai ? 'text-[#1F8A78]' : 'text-[#5B6B82]'}`}>{line.ai ? 'Azura' : line.who}</span>
    <span className={`inline-block max-w-[95%] text-[15px] leading-relaxed px-4 py-2.5 ${
      line.ai ? 'bg-[#DDF6F0] rounded-2xl rounded-tl-md border-l-4 border-[#3FB59E]' : 'bg-[#EEF2F8] rounded-2xl rounded-tl-md'
    }`}>
      {text}
      {streaming && <span className="stream-cursor !bg-[#1F8A78]" aria-hidden />}
    </span>
  </li>
);

const Marquee: React.FC = () => (
  <section className={`${INK} text-[#9FE5D7] py-6 overflow-hidden`} aria-label="Things people ask Azura">
    <div className="landing-marquee flex w-max gap-10 hover:[animation-play-state:paused]">
      {[...PROMPTS, ...PROMPTS].map((p, i) => (
        <span key={i} className={`${DISPLAY} text-[clamp(22px,3vw,34px)] font-bold whitespace-nowrap flex items-center gap-10`} aria-hidden={i >= PROMPTS.length}>
          {p}
          <span className="text-[#FFC94D]" aria-hidden>✦</span>
        </span>
      ))}
    </div>
  </section>
);

const Features: React.FC = () => (
  <section id="features" className={`${CLOUD} px-6 md:px-12 py-24 md:py-32`}>
    <h2 className={`${DISPLAY} max-w-4xl font-extrabold tracking-[-0.03em] leading-[0.95] text-[clamp(40px,6vw,84px)]`}>
      Everything a group chat needs. Plus someone who's paying attention.
    </h2>
    <div className="mt-20 space-y-20 md:space-y-28">
      {FEATURES.map((f, i) => (
        <article key={f.title} className={`grid md:grid-cols-2 gap-10 md:gap-16 items-center ${i % 2 ? 'md:[&>*:first-child]:order-2' : ''}`}>
          <div>
            <h3 className={`${DISPLAY} text-[clamp(28px,3.4vw,44px)] font-bold leading-[1.05] tracking-[-0.02em]`}>{f.title}</h3>
            <p className="mt-5 max-w-[52ch] text-[18px] leading-relaxed text-[#3A4A62]">{f.body}</p>
          </div>
          <div className="landing-demo">{f.demo}</div>
        </article>
      ))}
    </div>
  </section>
);

const Steps: React.FC = () => (
  <section id="how" className={`${INK} text-white px-6 md:px-12 py-24 md:py-32`}>
    <h2 className={`${DISPLAY} font-extrabold tracking-[-0.03em] text-[clamp(40px,6vw,84px)] leading-[0.95]`}>
      Up and running in a minute.
    </h2>
    <ol className="mt-16 grid md:grid-cols-3 gap-12 md:gap-8">
      {STEPS.map((s, i) => (
        <li key={s.title} className="group">
          <span className={`${DISPLAY} block font-extrabold text-[120px] leading-none text-transparent [-webkit-text-stroke:2px_#9FE5D7] group-hover:text-[#9FE5D7] transition-colors`}>
            {i + 1}
          </span>
          <h3 className="mt-4 text-[24px] font-semibold">{s.title}</h3>
          <p className="mt-2 text-[17px] leading-relaxed text-slate-300 max-w-[34ch]">{s.body}</p>
        </li>
      ))}
    </ol>
  </section>
);

const Questions: React.FC = () => (
  <section id="faq" className="px-6 md:px-12 py-24 md:py-32 grid lg:grid-cols-[1fr_1.4fr] gap-12">
    <h2 className={`${DISPLAY} font-extrabold tracking-[-0.03em] text-[clamp(40px,5vw,72px)] leading-[0.95]`}>Questions people ask</h2>
    <div className="divide-y-2 divide-[#0F1B2D]/10 border-y-2 border-[#0F1B2D]/10">
      {FAQ.map((f) => (
        <details key={f.q} className="group py-6">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-6 text-[20px] font-semibold">
            {f.q}
            <span className="shrink-0 w-9 h-9 rounded-full border-2 border-[#0F1B2D] flex items-center justify-center text-xl transition-transform group-open:rotate-45" aria-hidden>+</span>
          </summary>
          <p className="mt-4 max-w-[62ch] text-[17px] leading-relaxed text-[#3A4A62]">{f.a}</p>
        </details>
      ))}
    </div>
  </section>
);

const FinalCta: React.FC = () => (
  <section className={`${AZURE} text-white px-6 md:px-12 py-24 md:py-32 text-center relative overflow-hidden`}>
    <h2 className={`${DISPLAY} font-extrabold tracking-[-0.04em] leading-[0.9] text-[clamp(56px,11vw,180px)]`}>Bring your group.</h2>
    <p className="mt-6 text-[19px] text-white/90">Create a room, share the link, mention @ai.</p>
    <Link to="/signup" className="mt-10 h-16 px-10 inline-flex items-center rounded-full bg-[#FFC94D] text-[#0F1B2D] text-[19px] font-semibold hover:rotate-2 hover:scale-[1.04] transition-transform">
      Create your account
    </Link>
  </section>
);

/* ---- Small, static illustrations of each feature, drawn with the same parts as the real UI ---- */

const Panel: React.FC<{ children: React.ReactNode; tilt?: string }> = ({ children, tilt = 'rotate-1' }) => (
  <div className={`bg-white rounded-[24px] p-6 shadow-[0_20px_60px_-25px_rgba(15,27,45,0.35)] ${tilt} hover:rotate-0 transition-transform duration-500`}>
    {children}
  </div>
);

function AskDemo() {
  return (
    <Panel>
      <Bubble line={{ who: 'Leo', text: '' }} text="@ai what's the cheapest way to get 6 of us to the airport?" />
      <div className="h-3" />
      <Bubble line={{ who: 'Azura', ai: true, text: '' }} text="Two rideshares XL come to about $70 total, cheaper than six train tickets at $14 each ($84)." />
    </Panel>
  );
}

function MemoryDemo() {
  return (
    <Panel tilt="-rotate-1">
      <div className="flex items-center gap-3 text-[13px] text-[#5B6B82] mb-3">
        <span className="px-2 py-0.5 rounded-full bg-[#FFF2CC] text-[#7A5A00] font-semibold">Sep 3</span>
        <span>Ana: heads up, I'm allergic to peanuts</span>
      </div>
      <div className="ml-4 border-l-2 border-dashed border-[#C7D3E6] h-10" aria-hidden />
      <div className="flex items-center gap-3 text-[13px] text-[#5B6B82] mb-3">
        <span className="px-2 py-0.5 rounded-full bg-[#EEF2F8] font-semibold">Today</span>
        <span>Jon: @ai any food to avoid on Saturday?</span>
      </div>
      <Bubble line={{ who: 'Azura', ai: true, text: '' }} text="Ana mentioned a peanut allergy on September 3, so skip anything with peanut sauce." />
    </Panel>
  );
}

function CalendarDemo() {
  return (
    <Panel>
      <div className="rounded-2xl border-2 border-[#2E6FE8]/20 overflow-hidden">
        <div className="px-5 py-4 bg-[#EEF4FF]">
          <span className="block text-[13px] font-semibold text-[#2E6FE8]">Add to Google Calendar?</span>
          <span className="block mt-1 text-[18px] font-semibold">Cabin weekend</span>
          <span className="block text-[14px] text-[#5B6B82]">Fri 14:30 to Sun 18:00</span>
        </div>
        <div className="flex gap-2 p-4">
          <span className="flex-1 h-10 rounded-full bg-[#2E6FE8] text-white text-[14px] font-semibold flex items-center justify-center">Approve</span>
          <span className="flex-1 h-10 rounded-full border-2 border-[#D5DEEC] text-[14px] font-semibold flex items-center justify-center">Decline</span>
        </div>
      </div>
    </Panel>
  );
}

function PresenceDemo() {
  const people = [['Priya', '#E9D5FF', true], ['Leo', '#FDE68A', true], ['Sam', '#BAE6FD', false], ['Mia', '#FBCFE8', true]] as const;
  return (
    <Panel tilt="-rotate-1">
      <ul className="space-y-3">
        {people.map(([name, bg, online]) => (
          <li key={name} className="flex items-center gap-3">
            <span className="relative w-10 h-10 rounded-full flex items-center justify-center font-semibold" style={{ background: bg }}>
              {name[0]}
              {online && <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-[#22C55E] ring-2 ring-white" />}
            </span>
            <span className="font-semibold">{name}</span>
            <span className="ml-auto text-[13px] text-[#5B6B82]">{online ? 'Online' : 'Last seen 12m ago'}</span>
          </li>
        ))}
      </ul>
      <div className="mt-5 pt-4 border-t border-[#E3EAF5] flex items-center justify-end gap-2 text-[13px] text-[#5B6B82]">
        Seen by
        <span className="flex -space-x-1.5">
          {people.slice(0, 3).map(([n, bg]) => (
            <span key={n} className="w-6 h-6 rounded-full ring-2 ring-white text-[11px] font-semibold flex items-center justify-center" style={{ background: bg }}>{n[0]}</span>
          ))}
        </span>
      </div>
    </Panel>
  );
}

function RoomsDemo() {
  const rooms = [['#', 'design-crit', 'Public'], ['🔒', 'cabin-weekend', 'Password'], ['👁', 'surprise-party', 'Private, invite only'], ['@', 'Priya', 'Direct message']] as const;
  return (
    <Panel>
      <ul className="space-y-2">
        {rooms.map(([icon, name, kind]) => (
          <li key={name} className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-[#EEF2F8]">
            <span className="w-8 h-8 rounded-lg bg-[#EEF2F8] flex items-center justify-center text-[15px]" aria-hidden>{icon}</span>
            <span className="font-semibold">{name}</span>
            <span className="ml-auto text-[13px] text-[#5B6B82]">{kind}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
