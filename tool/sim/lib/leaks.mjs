// Looks through everything a person ever received for something that person must not know.

/** Answers, configurations, envelopes and live messages of all phones of a person, and the mail. */
export async function received(person) {
  const all = [];
  for (const { app, phone, screen } of person.handsets) {
    for (const { what, body } of app.seen) all.push({ via: what, body });
    for (const { method, path, answer } of phone.calls) all.push({ via: `${method} ${path}`, body: answer });
    for (const envelope of phone.envelopes.all()) all.push({ via: `envelope ${envelope.type}`, body: envelope });
    for (const event of screen.events.all()) all.push({ via: `live ${event.type}`, body: event });
  }
  for (const mail of await person.run.dev.mail(person.email)) all.push({ via: `mail ${mail.kind}`, body: mail });
  return all;
}

/** All numbers that stand together, in one object, one list or one text. */
function* groups(value) {
  if (typeof value === 'string') {
    const numbers = value.match(/-?\d+\.\d{3,}/g)?.map(Number);
    if (numbers) yield numbers;
  } else if (value && typeof value === 'object') {
    const inside = Object.values(value);
    yield inside.map((one) => (typeof one === 'string' && /^-?\d+\.\d+$/.test(one) ? Number(one) : one)).filter((one) => typeof one === 'number');
    for (const one of inside) yield* groups(one);
  }
}

const near = (metres) => metres / 111_000; // degrees of latitude; for longitude this is a little generous

/** Where a position close to the secret one turned up. */
export async function spotted(person, { lat, lng }, { within = 400 } = {}) {
  const reach = near(within);
  return (await received(person))
    .filter(({ body }) => {
      for (const numbers of groups(body)) {
        if (numbers.some((n) => Math.abs(n - lat) < reach) && numbers.some((n) => Math.abs(n - lng) < reach * 1.4)) return true;
      }
      return false;
    })
    .map(({ via }) => via);
}

/** Where one of these words turned up: an id, the name of a place, a note. */
export async function mentioned(person, ...words) {
  return (await received(person))
    .filter(({ body }) => {
      const text = JSON.stringify(body) ?? '';
      return words.some((word) => text.includes(word));
    })
    .map(({ via }) => via);
}
