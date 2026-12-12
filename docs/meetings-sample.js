// Sample week for previewing the Meetings view. Loaded only into memory when the
// "Sample data" switch is on; nothing here is written to the user's storage.
(() => {
  const MIN = 60000;
  const pad = n => String(n).padStart(2, "0");
  const icsLocal = time => { const d = new Date(time); return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`; };
  const icsDate = time => { const d = new Date(time); return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`; };
  const mmss = text => { const [m, s] = text.split(":").map(Number); return (m * 60 + s) * 1000; };

  const people = {
    maya: "Maya Chen", jonah: "Jonah Reyes", priya: "Priya Natarajan", sam: "Sam Okafor",
    daniel: "Daniel Park", elena: "Elena Rossi", tom: "Tom Becker", amara: "Amara Nwosu",
  };

  function build({ now, parseICS }) {
    const today = new Date(now); today.setHours(0, 0, 0, 0);
    const monday = new Date(today); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const at = (fromMonday, hour, minute = 0) => { const d = new Date(monday); d.setDate(d.getDate() + fromMonday); d.setHours(hour, minute, 0, 0); return d.getTime(); };
    const onDay = (base, hour, minute = 0) => { const d = new Date(base); d.setHours(hour, minute, 0, 0); return d.getTime(); };
    const daysAgo = days => { const d = new Date(today); d.setDate(d.getDate() - days); return d.getTime(); };

    const event = ({ uid, title, start, minutes, rrule, attendees = [], location, description, allDay }) => [
      "BEGIN:VEVENT", `UID:${uid}`, `SUMMARY:${title}`,
      allDay ? `DTSTART;VALUE=DATE:${icsDate(start)}` : `DTSTART:${icsLocal(start)}`,
      allDay ? `DTEND;VALUE=DATE:${icsDate(start + 86400000)}` : `DTEND:${icsLocal(start + minutes * MIN)}`,
      rrule ? `RRULE:${rrule}` : null,
      location ? `LOCATION:${location}` : null,
      description ? `DESCRIPTION:${description.replace(/\n/g, "\\n").replace(/,/g, "\\,")}` : null,
      ...attendees.map(person => `ATTENDEE;CN=${person};PARTSTAT=ACCEPTED:mailto:${person.split(" ")[0].toLowerCase()}@example.com`),
      "END:VEVENT",
    ].filter(Boolean).join("\r\n");

    const interviewStart = at(4, 15);
    const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "X-WR-CALNAME:Sample team calendar",
      event({ uid: "standup@sample", title: "Design systems standup", start: at(-21, 9, 30), minutes: 15, rrule: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR",
        attendees: [people.maya, people.jonah, people.priya, people.sam], location: "https://zoom.us/j/5550101234",
        description: "Yesterday, today, blockers. Fifteen minutes, then off you go." }),
      event({ uid: "pricing@sample", title: "Pricing page review", start: at(-20, 11), minutes: 60, rrule: "FREQ=WEEKLY;BYDAY=TU",
        attendees: [people.maya, people.daniel, people.elena], location: "https://meet.google.com/qpr-xvnm-tka",
        description: "1. Comparison table on mobile\n2. Enterprise tier: contact sales or self-serve?\n3. A/B test plan for the billing toggle" }),
      event({ uid: "one-on-one@sample", title: "1:1 with Priya", start: at(-19, 14), minutes: 30, rrule: "FREQ=WEEKLY;BYDAY=WE", attendees: [people.priya] }),
      event({ uid: "offsite@sample", title: "Jonah out of office", start: at(2, 0), allDay: true }),
      event({ uid: "roadmap@sample", title: "Q3 roadmap planning", start: at(3, 10), minutes: 90,
        attendees: [people.maya, people.jonah, people.priya, people.sam, people.daniel, people.elena, people.tom], location: "Room 4B, Harbor building",
        description: "Bring your top three bets for Q3 with a rough size for each. We'll leave with a ranked list and owners." }),
      event({ uid: "vendor@sample", title: "Vendor call: Lumen Analytics", start: at(3, 11), minutes: 30,
        attendees: [people.amara, people.tom], location: "https://zoom.us/j/5550104477" }),
      event({ uid: "interview@sample", title: "Customer interview: Northwind Health", start: interviewStart, minutes: 45,
        attendees: [people.elena, people.amara], location: "https://meet.google.com/nwh-kqzt-ppa",
        description: "Discovery call with Northwind's patient support team. Focus: how they reuse replies across shifts." }),
      event({ uid: "critique@sample", title: "Onboarding flow critique", start: onDay(today, 13), minutes: 60,
        attendees: [people.maya, people.sam], description: "Walk through the new first-run flow end to end. Bring screenshots of anything that felt slow." }),
      event({ uid: "qa@sample", title: "Design QA: billing settings", start: Math.floor(now / (15 * MIN)) * 15 * MIN - 15 * MIN, minutes: 45,
        attendees: [people.sam, people.jonah], location: "https://zoom.us/j/5550107310",
        description: "Pixel pass on the new billing settings screens before handoff. Sam has the build link." }),
      event({ uid: "release@sample", title: "Release readiness check-in", start: onDay(today, 16, 30), minutes: 30,
        attendees: [people.jonah, people.tom, people.daniel], location: "https://zoom.us/j/5550109921" }),
      "END:VCALENDAR"].join("\r\n");
    const parsed = parseICS(ics);

    const note = (time, kind, text, recorded) => ({ id: `n-${Math.random().toString(36).slice(2, 9)}`, t: mmss(time), audio: recorded ? mmss(time) : null, kind, text });
    const record = ({ id, title, series = null, start, minutes, attendees, notes, done = [], recorded = false, transcript = null }) => ({
      id, title, key: series ? `${series}|${start}` : null, series, attendees, start, duration: minutes * MIN, notes,
      actions: notes.filter(item => item.kind === "action").map((item, index) => ({ id: `a-${id}-${index}`, noteId: item.id, text: item.text, done: done.includes(index) })),
      recording: recorded ? { mime: "audio/wav", duration: minutes * MIN, bytes: minutes * 60 * 3000 + 44 } : null,
      transcript: transcript ? transcript.map(([time, speaker, text]) => ({ start: mmss(time), end: null, speaker, text })) : null,
    });

    const lastTuesday = at(-6, 11);
    const lastWednesday = at(-5, 14);
    const standupDay = new Date(today); do standupDay.setDate(standupDay.getDate() - 1); while ([0, 6].includes(standupDay.getDay()));
    const meetings = [
      record({ id: "sample-followup", title: "Pricing follow-up with Maya", start: onDay(daysAgo(3), 17, 10), minutes: 12, attendees: [people.maya], notes: [
        note("01:30", "note", "Finance wants the annual savings figure checked against the current list price."),
        note("05:00", "action", "Confirm the $96 annual savings figure with Finance"),
        note("09:30", "decision", "Launch the new pricing page on the 1st, with or without test results."),
      ] }),
      record({ id: "sample-standup", title: "Design systems standup", series: "standup@sample", start: onDay(standupDay, 9, 30), minutes: 14,
        attendees: [people.maya, people.jonah, people.priya, people.sam], done: [0], notes: [
          note("01:00", "note", "Jonah: icon set PR is up for review."),
          note("04:30", "note", "Sam is blocked on Figma library permissions."),
          note("05:10", "action", "Ask IT to fix Sam's Figma library access"),
          note("09:00", "decision", "Freeze component changes on Thursday for the release."),
        ] }),
      record({ id: "sample-one-on-one", title: "1:1 with Priya", series: "one-on-one@sample", start: lastWednesday, minutes: 30, attendees: [people.priya], done: [1], notes: [
        note("03:00", "note", "Token audit is about 60% done. Spacing tokens are the messiest part."),
        note("08:30", "decision", "Priya owns the token audit through the end of the quarter."),
        note("12:00", "action", "Priya to share the audit doc with the wider team"),
        note("19:00", "question", "Deprecate the legacy grey scale this quarter or next?"),
        note("24:00", "action", "Review Priya's promotion packet draft"),
      ] }),
      record({ id: "sample-pricing", title: "Pricing page review", series: "pricing@sample", start: lastTuesday, minutes: 26, recorded: true,
        attendees: [people.maya, people.daniel, people.elena], done: [0], notes: [
          note("02:10", "note", "Comparison table reads well on desktop; on mobile you lose track of which plan you're in.", true),
          note("06:45", "decision", "Show annual billing by default, with savings in dollars rather than percent.", true),
          note("09:30", "question", "Do enterprise buyers need a self-serve path, or is contact sales enough?", true),
          note("12:05", "action", "Daniel to draft the enterprise FAQ by Friday", true),
          note("15:40", "decision", "Drop the \"Most popular\" badge until we have data to back it.", true),
          note("18:20", "action", "Elena to set up the A/B test for billing toggle placement", true),
          note("22:50", "action", "Maya to share mobile comparison table options in Figma", true),
          note("24:30", "note", "Revisit with two weeks of test data.", true),
        ], transcript: [
          ["00:05", people.maya, "Okay, let's start with the comparison table, since that's the biggest change."],
          ["01:20", people.maya, "On desktop it reads well. On mobile the columns stack and you lose which plan you're looking at."],
          ["02:40", people.daniel, "Could we pin the plan names as a sticky header while you scroll?"],
          ["04:10", people.elena, "That works if we keep it to three plans. Four gets cramped fast."],
          ["06:20", people.maya, "So, annual by default? I'm in favour if we show the savings in dollars."],
          ["06:50", people.daniel, "Agreed. \"Save $96 a year\" is clearer than \"save 20 percent\"."],
          ["09:15", people.elena, "Open question on enterprise. Do buyers want a self-serve path, or is contact sales fine?"],
          ["10:40", people.daniel, "Sales says half of inbound asks for a quote anyway. I can write an FAQ that covers the common questions."],
          ["12:00", people.maya, "Can you have a draft by Friday?"],
          ["12:10", people.daniel, "Yes, Friday works."],
          ["15:20", people.elena, "About the \"Most popular\" badge: we don't actually have data on that."],
          ["15:45", people.maya, "Then let's drop it until we do."],
          ["18:05", people.elena, "I'll set up an A/B test on the toggle placement. Above the table versus inside it."],
          ["20:30", people.daniel, "How long do we need to run it?"],
          ["20:50", people.elena, "Two weeks gets us to significance at current traffic."],
          ["22:40", people.maya, "I'll put the mobile table options in Figma and share them in the channel."],
          ["24:20", people.maya, "Let's revisit with test data in two weeks. Thanks, everyone."],
        ] }),
      record({ id: "sample-interview", title: "Customer interview: Acme Logistics", start: onDay(daysAgo(9), 14), minutes: 18, recorded: true,
        attendees: [people.elena, "Rosa Delgado"], notes: [
          note("02:35", "note", "The same twenty or so replies get reused constantly: delays, gate codes, paperwork.", true),
          note("04:25", "question", "Who owns the canonical version of a shared reply?", true),
          note("07:10", "note", "Their ops lead, Marcus, would want to approve changes.", true),
          note("09:35", "decision", "Placeholder fields like {load} and {eta} lead the logistics pitch.", true),
          note("14:25", "note", "Hard limits: two clicks at most, and it has to work on the yard tablets.", true),
          note("16:40", "action", "Elena to send Rosa a prototype in two weeks", true),
        ], transcript: [
          ["00:10", people.elena, "Thanks for making time, Rosa. Could you walk me through how your team handles dispatch notes today?"],
          ["00:45", "Rosa Delgado", "Sure. Most of it lives in a shared doc, and honestly half of it is copy-pasted replies to drivers."],
          ["02:30", "Rosa Delgado", "It's the same twenty answers, over and over. Delays, gate codes, paperwork."],
          ["04:05", people.elena, "When you copy one of those answers, where does it come from?"],
          ["04:20", "Rosa Delgado", "Whoever wrote it last. There's no single version, so people edit them and they drift."],
          ["06:40", people.elena, "If everyone shared one set of replies, who would keep them current?"],
          ["07:05", "Rosa Delgado", "Probably our ops lead, Marcus. He'd want to approve changes."],
          ["09:30", "Rosa Delgado", "What would really help is filling in the load number and the ETA automatically."],
          ["11:15", people.elena, "Would placeholders work, where you type the load number once and it drops into the reply?"],
          ["11:40", "Rosa Delgado", "Yes, exactly that. As long as it's fast. They're usually on the phone with a driver."],
          ["14:00", people.elena, "What would make you stop using a tool like this?"],
          ["14:20", "Rosa Delgado", "If it takes more than two clicks. Or if it doesn't work on the tablets out in the yard."],
          ["16:30", people.elena, "That's really helpful. Can I follow up with a prototype in a couple of weeks?"],
          ["16:50", "Rosa Delgado", "Please do."],
        ] }),
      record({ id: "sample-retro", title: "Q2 design systems retro", start: onDay(daysAgo(24), 16), minutes: 55,
        attendees: [people.maya, people.jonah, people.priya, people.sam], done: [0], notes: [
          note("05:00", "note", "Shipped 4 of 6 planned components. Date picker and data table slipped."),
          note("14:00", "decision", "Every new component gets an accessibility review before merge."),
          note("22:00", "question", "Is a two-week design freeze before release too long?"),
          note("31:00", "action", "Jonah to write the accessibility review checklist"),
          note("40:00", "decision", "Retros move to every three weeks."),
          note("47:00", "note", "Release crunch felt lighter than Q1."),
        ] }),
    ].filter(item => item.start < now).sort((a, b) => b.start - a.start);

    return {
      "sv-calendar": { source: { type: "file", label: "Sample calendar" }, name: parsed.name || "Sample team calendar", fetchedAt: now, events: parsed.events },
      "sv-meetings": meetings,
      "sv-meeting-prefs": { [`interview@sample|${interviewStart}`]: { record: true }, [`pricing@sample|${at(1, 11)}`]: { record: true } },
      pastMeetings: [],
    };
  }

  // Synthesised "conversation" audio: soft filtered noise shaped into phrases and
  // speaker turns, so the player, waveform, and markers have something real to show.
  function audio(id, durationMs) {
    let seed = [...id].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7);
    const random = () => { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const rate = 3000;
    const length = Math.round((durationMs / 1000) * rate);
    const bytes = new Uint8Array(44 + length);
    const view = new DataView(bytes.buffer);
    const text = (offset, value) => [...value].forEach((char, i) => view.setUint8(offset + i, char.charCodeAt(0)));
    text(0, "RIFF"); view.setUint32(4, 36 + length, true); text(8, "WAVE"); text(12, "fmt ");
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, rate, true); view.setUint32(28, rate, true); view.setUint16(32, 1, true); view.setUint16(34, 8, true);
    text(36, "data"); view.setUint32(40, length, true);
    let i = 0;
    let low = 0;
    while (i < length) {
      const loudness = 0.12 + Math.pow(random(), 1.4) * 0.8;
      const turnEnd = Math.min(length, i + Math.round((3 + random() * 12) * rate));
      while (i < turnEnd) {
        const phraseEnd = Math.min(turnEnd, i + Math.round((1.2 + random() * 3.5) * rate));
        const syllable = 3 + random() * 2.5;
        const phase = random() * Math.PI;
        for (let start = i; i < phraseEnd; i++) {
          const t = (i - start) / rate;
          const envelope = Math.pow(Math.abs(Math.sin(Math.PI * syllable * t + phase)), 1.6) * (0.6 + 0.4 * Math.sin(t * 1.7));
          low += 0.18 * ((random() * 2 - 1) - low);
          bytes[44 + i] = 128 + Math.round(Math.max(-1, Math.min(1, low * 3.2 * envelope * loudness)) * 100);
        }
        const gapEnd = Math.min(turnEnd, i + Math.round((0.15 + random() * 0.7) * rate));
        for (; i < gapEnd; i++) bytes[44 + i] = 128 + Math.round((random() * 2 - 1) * 1.5);
      }
      const pauseEnd = Math.min(length, i + Math.round((0.4 + random() * (random() < 0.15 ? 9 : 1.5)) * rate));
      for (; i < pauseEnd; i++) bytes[44 + i] = 128 + Math.round((random() * 2 - 1) * 1.5);
    }
    return new Blob([bytes], { type: "audio/wav" });
  }

  window.vaultMeetingsSample = { build, audio };
})();
