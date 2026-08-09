import { test } from "node:test";
import assert from "node:assert/strict";
import { isUrlSafeToFetch } from "./tools";

test("isUrlSafeToFetch: rejects non-http(s) schemes", async () => {
  const result = await isUrlSafeToFetch("ftp://example.com/file");
  assert.equal(result.safe, false);
});

test("isUrlSafeToFetch: rejects invalid URLs", async () => {
  const result = await isUrlSafeToFetch("not a url");
  assert.equal(result.safe, false);
});

test("isUrlSafeToFetch: rejects loopback IP literal", async () => {
  const result = await isUrlSafeToFetch("http://127.0.0.1/admin");
  assert.equal(result.safe, false);
});

test("isUrlSafeToFetch: rejects localhost hostname", async () => {
  const result = await isUrlSafeToFetch("http://localhost:8080/");
  assert.equal(result.safe, false);
});

test("isUrlSafeToFetch: rejects private IPv4 ranges", async () => {
  for (const ip of ["10.0.0.5", "172.16.0.1", "192.168.1.1", "169.254.169.254"]) {
    const result = await isUrlSafeToFetch(`http://${ip}/`);
    assert.equal(result.safe, false, `expected ${ip} to be blocked`);
  }
});

test("isUrlSafeToFetch: rejects IPv6 loopback and link-local literals", async () => {
  assert.equal((await isUrlSafeToFetch("http://[::1]/")).safe, false);
  assert.equal((await isUrlSafeToFetch("http://[fe80::1]/")).safe, false);
});

test("isUrlSafeToFetch: allows a public IP literal", async () => {
  const result = await isUrlSafeToFetch("http://8.8.8.8/");
  assert.equal(result.safe, true);
});

test("isUrlSafeToFetch: allows a public IPv6 literal", async () => {
  const result = await isUrlSafeToFetch("http://[2606:4700:4700::1111]/");
  assert.equal(result.safe, true);
});

test("isUrlSafeToFetch: pins the resolved address for IP-literal targets so a redirect can't ride the connection unchecked", async () => {
  const v4 = await isUrlSafeToFetch("http://8.8.8.8/");
  assert.equal(v4.safe, true);
  assert.equal((v4 as { pinnedAddress?: string }).pinnedAddress, "8.8.8.8");

  const v6 = await isUrlSafeToFetch("http://[2606:4700:4700::1111]/");
  assert.equal(v6.safe, true);
  assert.equal((v6 as { pinnedAddress?: string }).pinnedAddress, "2606:4700:4700::1111");
});

test("isUrlSafeToFetch: rejects IPv4-mapped IPv6 loopback and link-local literals", async () => {
  assert.equal((await isUrlSafeToFetch("http://[::ffff:127.0.0.1]/")).safe, false);
  assert.equal((await isUrlSafeToFetch("http://[::ffff:169.254.169.254]/")).safe, false);
});
