import test from "node:test";
import assert from "node:assert/strict";
import tls from "node:tls";
import { createServer } from "node:net";
import type { AddressInfo } from "node:net";
import { X509Certificate } from "node:crypto";

import { PORTAL_INTERMEDIATE_CA, portalFetch } from "../src/lib/portalFetch";

test("the portal's intermediate certificate is signed by a root Node trusts", () => {
  const ca = new X509Certificate(PORTAL_INTERMEDIATE_CA);
  const root = tls.rootCertificates.map((p) => new X509Certificate(p)).find((r) => r.subject === ca.issuer);
  assert.ok(root, "issuer is in Node's root store");
  assert.ok(ca.verify(root.publicKey));
});

test("a failed connection names its reason and still reads as 'fetch failed'", async () => {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  await assert.rejects(portalFetch(`http://127.0.0.1:${port}/`, {}), /fetch failed \(ECONNREFUSED\)/);
});
