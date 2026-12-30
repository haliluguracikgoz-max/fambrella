/** Sends requests exactly as written: `fetch` would tidy up the path and ask for gzip by itself. */
import { once } from "node:events";
import { type IncomingHttpHeaders, type IncomingMessage, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { TestContext } from "node:test";

export interface Answer {
  status: number;
  headers: IncomingHttpHeaders;
  body: Buffer;
}

export type Ask = (path: string, headers?: Record<string, string>, method?: string) => Promise<Answer>;

/** Starts the server for the length of this test. */
export async function listen(t: TestContext, server: Server): Promise<Ask> {
  await once(server.listen(0, "127.0.0.1"), "listening");
  t.after(() => server.close());
  const { port } = server.address() as AddressInfo;
  return async (path, headers = {}, method = "GET") => {
    const [response] = (await once(
      request({ host: "127.0.0.1", port, path, method, headers, agent: false }).end(),
      "response",
    )) as [IncomingMessage];
    return { status: response.statusCode!, headers: response.headers, body: Buffer.concat(await response.toArray()) };
  };
}
