import { describe, expect, it } from "vitest";
import { signWebhook, verifyWebhook, whatsappOtpMessage } from "./webhook";

const secret = `v1,whsec_${Buffer.from("a-test-secret-key").toString("base64")}`;
const now = 1_800_000_000_000;
const ts = String(now / 1000);

describe("verifyWebhook", () => {
  const body = JSON.stringify({ user: { phone: "919876522222" }, sms: { otp: "123456" } });
  const signature = signWebhook(secret, "msg_1", ts, body);

  it("accepts a correct signature", () => {
    expect(verifyWebhook(secret, { id: "msg_1", timestamp: ts, signature }, body, now)).toBe(true);
    expect(verifyWebhook(secret, { id: "msg_1", timestamp: ts, signature: `v1,bogus ${signature}` }, body, now)).toBe(true);
  });
  it("rejects a changed body, a wrong secret or an old timestamp", () => {
    expect(verifyWebhook(secret, { id: "msg_1", timestamp: ts, signature }, body.replace("123456", "000000"), now)).toBe(false);
    expect(verifyWebhook(`v1,whsec_${Buffer.from("other").toString("base64")}`, { id: "msg_1", timestamp: ts, signature }, body, now)).toBe(false);
    expect(verifyWebhook(secret, { id: "msg_1", timestamp: ts, signature }, body, now + 10 * 60_000)).toBe(false);
    expect(verifyWebhook(secret, { id: null, timestamp: ts, signature }, body, now)).toBe(false);
  });
});

describe("whatsappOtpMessage", () => {
  it("fills the code into the body and the copy-code button", () => {
    const m = whatsappOtpMessage("+919876522222", "123456", "drvyn_login");
    expect(m.to).toBe("919876522222");
    expect(m.template.components[0].parameters[0].text).toBe("123456");
    expect(m.template.components[1]).toMatchObject({ sub_type: "url", parameters: [{ text: "123456" }] });
  });
});
