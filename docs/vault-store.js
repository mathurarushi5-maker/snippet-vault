// Snippet storage with an optional sample library. While the sample flag is
// on, the three snippet keys are served from memory, so previewing a full
// library never reads or overwrites the user's real snippets and stats.
(() => {
  const FLAG = "sv-snippets-sample";
  const KEYS = new Set(["categories", "snippetStats", "copyLog"]);
  let memory = null;

  const LIBRARY = [
    { id: "s-stake", name: "Stakeholder replies", snippets: [
      { id: "sr-ack", label: "Acknowledge and set a date", pinned: true, weight: 9, content: "Thanks for flagging, {name}. I've looped in the team and we'll have an update for you by {date}." },
      { id: "sr-not-now", label: "Not this quarter", weight: 5, content: "Appreciate the push on this. It isn't on the Q3 plan, but I've logged it against {theme} so it's weighed properly in the next planning cycle." },
      { id: "sr-context", label: "Ask for more context", weight: 6, content: "Before we size this, could you share who is blocked today and roughly how often it comes up? Two or three customer examples would help a lot." },
      { id: "sr-escalation", label: "Escalation received", weight: 3, content: "Got it. I'm treating this as P1. {owner} is on point and we'll post updates in #{channel} every two hours until it's resolved." },
    ] },
    { id: "s-status", name: "Standup and status", snippets: [
      { id: "st-standup", label: "Daily standup", pinned: true, weight: 11, content: "Yesterday: {yesterday}\nToday: {today}\nBlockers: none" },
      { id: "st-weekly", label: "Weekly status", weight: 4, content: "This week we shipped {shipped}. Next up: {next}. Main risk: {risk}. Overall we're on track for the 18 July beta." },
      { id: "st-ooo", label: "Out of office", weight: 1, content: "I'm out until {return_date}. For anything urgent on Checkout, reach Priya Raman. For analytics questions, Tomás Ortega has context." },
    ] },
    { id: "s-launch", name: "Launch", snippets: [
      { id: "la-announce", label: "Launch announcement", pinned: true, weight: 4, content: "Today we're rolling out {feature} to {percent}% of workspaces. Docs: {link}. Questions go to #launch-room." },
      { id: "la-notes", label: "Release notes intro", weight: 3, content: "What's new this sprint: the highlights are below, and the full changelog is linked at the end." },
      { id: "la-gonogo", label: "Go/no-go checklist", weight: 2, content: "Go/no-go for {feature}\n- Support briefed\n- Dashboards live\n- Rollback tested\n- Customer comms scheduled" },
      { id: "la-pause", label: "Rollout paused", weight: 1, content: "We've paused the {feature} rollout while we look into elevated error rates. No customer data is affected, and we'll share an update by 4pm." },
    ] },
    { id: "s-research", name: "Research", snippets: [
      { id: "re-invite", label: "Interview invite", weight: 5, content: "Hi {name}, we're talking to a handful of teams about how they plan releases. Would you have 30 minutes next week? Happy to work around your calendar." },
      { id: "re-thanks", label: "Thanks after an interview", weight: 3, content: "Thank you for the time today. The part about approval bottlenecks was especially useful, and I'll share what we learn across all the conversations." },
      { id: "re-survey", label: "Reporting survey link", weight: 2, content: "Two-minute survey on the new reporting view: https://forms.northwind.app/reporting-q3" },
    ] },
    { id: "s-links", name: "Links", snippets: [
      { id: "li-roadmap", label: "H2 roadmap", pinned: true, weight: 7, content: "https://roadmap.northwind.app/2025-h2" },
      { id: "li-prd", label: "PRD template", weight: 3, content: "https://docs.northwind.app/templates/prd-v4" },
      { id: "li-funnel", label: "Activation funnel dashboard", weight: 5, content: "https://lookerstudio.northwind.app/activation-funnel" },
    ] },
  ];

  const dayKey = time => {
    const date = new Date(time);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  };

  // A seeded generator keeps the sample stable within a session while still
  // producing an uneven, believable month of copying.
  function random(seed) {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const WORK_HOURS = [8, 9, 9, 10, 10, 10, 11, 11, 13, 14, 14, 15, 15, 16, 17, 21];

  function build() {
    const rand = random(20250714);
    const now = Date.now();
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    const utcToday = new Date(now).toISOString().slice(0, 10);
    const stats = {};
    const log = { since: dayKey(now - 44 * 86400000), days: {}, hours: Array(24).fill(0), snips: {} };
    const categories = LIBRARY.map(category => ({
      id: category.id,
      name: category.name,
      snippets: category.snippets.map(({ weight, ...snippet }) => ({ ...snippet })),
    }));
    LIBRARY.forEach(category => category.snippets.forEach(snippet => {
      const entry = { copies: Math.round(snippet.weight * (2 + rand() * 3)), lastCopied: 0, todayCopies: 0, todayDate: utcToday };
      for (let ago = 29; ago >= 0; ago--) {
        const day = new Date(todayStart);
        day.setDate(day.getDate() - ago);
        const weekend = day.getDay() === 0 || day.getDay() === 6;
        const chance = (snippet.weight / 12) * (weekend ? .18 : 1) * (ago > 20 ? .55 : 1);
        let count = 0;
        while (count < 4 && rand() < chance * (count ? .35 : 1)) count++;
        for (let n = 0; n < count; n++) {
          let hour = WORK_HOURS[Math.floor(rand() * WORK_HOURS.length)];
          if (ago === 0 && hour > new Date(now).getHours()) hour = Math.max(0, new Date(now).getHours() - n);
          const time = new Date(day);
          time.setHours(hour, Math.floor(rand() * 60), 0, 0);
          const at = Math.min(time.getTime(), now - 60000 * (n + 1) * 7);
          const key = dayKey(at);
          log.days[key] = (log.days[key] || 0) + 1;
          log.hours[new Date(at).getHours()] += 1;
          (log.snips[snippet.id] = log.snips[snippet.id] || {})[key] = (log.snips[snippet.id][key] || 0) + 1;
          entry.copies++;
          entry.lastCopied = Math.max(entry.lastCopied, at);
          if (new Date(at).toISOString().slice(0, 10) === utcToday) entry.todayCopies++;
        }
      }
      stats[snippet.id] = entry;
    }));
    return { categories: JSON.stringify(categories), snippetStats: JSON.stringify(stats), copyLog: JSON.stringify(log) };
  }

  const isSample = () => { try { return localStorage.getItem(FLAG) === "1"; } catch { return false; } };
  const routed = key => KEYS.has(key) && isSample();
  const sample = () => (memory = memory || build());

  window.vaultStore = {
    isSample,
    getItem(key) {
      if (routed(key)) return sample()[key] ?? null;
      return localStorage.getItem(key);
    },
    setItem(key, value) {
      if (routed(key)) { sample()[key] = String(value); return; }
      localStorage.setItem(key, value);
    },
    removeItem(key) {
      if (routed(key)) { delete sample()[key]; return; }
      localStorage.removeItem(key);
    },
    setSample(on) {
      memory = null;
      try {
        if (on) localStorage.setItem(FLAG, "1");
        else localStorage.removeItem(FLAG);
      } catch {}
    },
  };
})();
