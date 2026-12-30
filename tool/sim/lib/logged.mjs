/** What a server says in its log when something went wrong inside it, the reason first. */

const isError = (line) => line.includes('"level":"error"');
const shortened = (text, length) => (text.length > length ? `${text.slice(0, length)}…` : text);

function saying(error, length) {
  const code = error.code ? ` (${error.code})` : '';
  return `${shortened(error.message ?? error.type ?? 'without a message', length)}${code}`;
}

/** One line of the log. The database gives its reason in the innermost cause, behind a statement that can be long. */
export function reasonIn(line) {
  let entry;
  try {
    entry = JSON.parse(line);
  } catch {
    return shortened(line, 600);
  }
  const { err, message, route } = entry;
  if (!err) return shortened(line, 600);
  const chain = [];
  for (let error = err; error; error = error.cause) chain.unshift(error);
  const [first, ...around] = chain;
  // Where it happened is told by whichever of them passed through our own code.
  const place = chain.flatMap(({ stack }) => stack?.split('\n') ?? []).find((step) => /[\\/]src[\\/]/.test(step) && !step.includes('node_modules'));
  const where = place?.match(/src[\\/](.+?:\d+)/)?.[1].replaceAll('\\', '/');
  return [
    saying(first, 300), ...around.map((error) => saying(error, 160)),
    [message, route, where && `at ${where}`].filter(Boolean).join(' '),
  ].filter(Boolean).join('\n  ');
}

export const errorsIn = (log) => log.filter(isError).map(reasonIn);
