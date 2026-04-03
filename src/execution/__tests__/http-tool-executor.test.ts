import { describe, expect, it } from "bun:test";
import { isPrivateHostname } from "../http-tool-executor";

describe("isPrivateHostname (SSRF protection)", () => {
	describe("blocks private/internal addresses", () => {
		it("blocks localhost", () => {
			expect(isPrivateHostname("localhost")).toBe(true);
		});

		it("blocks 127.0.0.1 (loopback)", () => {
			expect(isPrivateHostname("127.0.0.1")).toBe(true);
		});

		it("blocks 127.x.x.x range", () => {
			expect(isPrivateHostname("127.0.0.2")).toBe(true);
			expect(isPrivateHostname("127.255.255.255")).toBe(true);
		});

		it("blocks 10.x.x.x (RFC 1918)", () => {
			expect(isPrivateHostname("10.0.0.1")).toBe(true);
			expect(isPrivateHostname("10.255.0.1")).toBe(true);
		});

		it("blocks 172.16-31.x.x (RFC 1918)", () => {
			expect(isPrivateHostname("172.16.0.1")).toBe(true);
			expect(isPrivateHostname("172.20.5.1")).toBe(true);
			expect(isPrivateHostname("172.31.255.255")).toBe(true);
		});

		it("blocks 192.168.x.x (RFC 1918)", () => {
			expect(isPrivateHostname("192.168.0.1")).toBe(true);
			expect(isPrivateHostname("192.168.1.100")).toBe(true);
		});

		it("blocks 0.x.x.x", () => {
			expect(isPrivateHostname("0.0.0.0")).toBe(true);
		});

		it("blocks 169.254.x.x (link-local)", () => {
			expect(isPrivateHostname("169.254.1.1")).toBe(true);
		});

		it("blocks IPv6 loopback", () => {
			expect(isPrivateHostname("::1")).toBe(true);
		});

		it("blocks IPv6 unique local (fc00:)", () => {
			expect(isPrivateHostname("fc00::1")).toBe(true);
		});

		it("blocks IPv6 link-local (fe80:)", () => {
			expect(isPrivateHostname("fe80::1")).toBe(true);
		});
	});

	describe("allows public addresses", () => {
		it("allows public IPs", () => {
			expect(isPrivateHostname("8.8.8.8")).toBe(false);
			expect(isPrivateHostname("1.1.1.1")).toBe(false);
		});

		it("allows public domains", () => {
			expect(isPrivateHostname("api.example.com")).toBe(false);
			expect(isPrivateHostname("google.com")).toBe(false);
		});

		it("allows 172.x outside 16-31 range", () => {
			expect(isPrivateHostname("172.15.0.1")).toBe(false);
			expect(isPrivateHostname("172.32.0.1")).toBe(false);
		});
	});
});
