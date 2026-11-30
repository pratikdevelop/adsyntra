import assert from "node:assert/strict";
import test from "node:test";
import { isPublicRoutableIpv4, normalizeResearchUrl } from "./safe-url.js";

test("normalizes valid public-domain HTTP(S) URLs and removes fragments", () => {
  const normalized = normalizeResearchUrl("https://www.example.com/products#details");
  assert.equal(normalized.toString(), "https://www.example.com/products");
});

test("rejects private, local, IP-literal and unsupported website URLs", () => {
  for (const value of [
    "http://localhost",
    "http://printer.local",
    "http://127.0.0.1",
    "http://10.1.2.3",
    "http://169.254.169.254/latest/meta-data",
    "http://192.168.1.2",
    "http://[::1]/",
    "file:///etc/passwd",
    "https://example.com:8443/",
    "https://user:pass@example.com/",
  ]) {
    assert.throws(() => normalizeResearchUrl(value), value);
  }
});

test("classifies non-public IPv4 ranges conservatively", () => {
  for (const value of ["0.1.2.3", "10.0.0.1", "100.64.0.1", "127.0.0.1", "169.254.1.1", "172.16.0.1", "192.168.0.1", "198.18.0.1", "224.0.0.1", "240.0.0.1"]) {
    assert.equal(isPublicRoutableIpv4(value), false, value);
  }
  for (const value of ["1.1.1.1", "8.8.8.8", "93.184.216.34"]) {
    assert.equal(isPublicRoutableIpv4(value), true, value);
  }
});
