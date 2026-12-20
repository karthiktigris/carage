import { describe, expect, it } from "vitest";
import {
  attentionFor,
  describeAttention,
  formatSpan,
  inView,
  isDueToday,
  isLate,
  needsAttention,
  summarize,
  type OpenJob,
} from "./board";

// 20 Dec 2026, 3:00 pm IST
const now = new Date("2026-12-20T09:30:00Z");
const h = (n: number) => new Date(now.getTime() + n * 3_600_000).toISOString();

let seq = 0;
function job(over: Partial<OpenJob> = {}): OpenJob {
  seq += 1;
  return {
    id: `j${seq}`,
    jobNo: `RO${3900 + seq}`,
    status: "in_progress",
    openedAt: h(-5),
    promisedAt: h(3),
    statusSince: h(-2),
    registrationNo: "TN38AX0174",
    vehicleName: "Maruti Swift",
    customerName: "Ravi",
    ...over,
  };
}

describe("late and due today", () => {
  it("is late once the promised time passes and the car isn't ready", () => {
    expect(isLate(job({ promisedAt: h(-1) }), now)).toBe(true);
    expect(isLate(job({ promisedAt: h(-1), status: "ready" }), now)).toBe(false);
    expect(isLate(job({ promisedAt: null }), now)).toBe(false);
  });

  it("counts a car as due today only until midnight India time, and not once late", () => {
    expect(isDueToday(job({ promisedAt: h(3) }), now)).toBe(true);
    // 11:59 pm IST is 18:29 UTC
    expect(isDueToday(job({ promisedAt: "2026-12-20T18:29:00Z" }), now)).toBe(true);
    expect(isDueToday(job({ promisedAt: "2026-12-20T18:31:00Z" }), now)).toBe(false);
    expect(isDueToday(job({ promisedAt: h(-1) }), now)).toBe(false);
    expect(isDueToday(job({ promisedAt: h(3), status: "ready" }), now)).toBe(false);
  });
});

describe("summarize", () => {
  it("counts tiles and stages over open jobs only", () => {
    const jobs = [
      job({ status: "draft" }),
      job({ status: "estimate_sent" }),
      job({ status: "on_hold", promisedAt: h(-2) }),
      job({ status: "awaiting_parts", promisedAt: h(30) }),
      job({ status: "ready" }),
      job({ status: "delivered" }),
      job({ status: "cancelled" }),
    ];
    const s = summarize(jobs, now);
    expect(s.open).toBe(5);
    expect(s.late).toBe(1);
    expect(s.due_today).toBe(2); // draft and estimate_sent, promised in 3 h
    expect(s.waiting_customer).toBe(1);
    expect(s.ready).toBe(1);
    expect(s.stages).toMatchObject({ checked_in: 1, awaiting_approval: 1, in_progress: 1, waiting_parts: 1, ready: 1, delivered: 0 });
  });

  it("filters the same way the tiles count", () => {
    const j = job({ status: "estimate_sent" });
    expect(inView(j, "waiting_customer", now)).toBe(true);
    expect(inView(j, "ready", now)).toBe(false);
  });
});

describe("needs attention", () => {
  it("gives one reason per job, late first", () => {
    const late = job({ status: "estimate_sent", promisedAt: h(-3), statusSince: h(-10) });
    expect(attentionFor(late, now)?.reason).toBe("late");
  });

  it("flags slow replies, uncollected cars, stuck jobs and missing promised times", () => {
    expect(attentionFor(job({ status: "estimate_sent", statusSince: h(-5) }), now)?.reason).toBe("awaiting_reply");
    expect(attentionFor(job({ status: "estimate_sent", statusSince: h(-1) }), now)).toBeNull();
    expect(attentionFor(job({ status: "ready", statusSince: h(-25) }), now)?.reason).toBe("ready_uncollected");
    expect(attentionFor(job({ status: "ready", statusSince: h(-2) }), now)).toBeNull();
    expect(attentionFor(job({ status: "awaiting_parts", statusSince: h(-49) }), now)?.reason).toBe("stuck");
    expect(attentionFor(job({ promisedAt: null }), now)?.reason).toBe("no_promise");
    expect(attentionFor(job(), now)).toBeNull();
    expect(attentionFor(job({ status: "delivered", promisedAt: h(-5) }), now)).toBeNull();
  });

  it("sorts by reason, then longest waiting", () => {
    const items = needsAttention(
      [
        job({ id: "np", promisedAt: null }),
        job({ id: "late1", promisedAt: h(-1) }),
        job({ id: "late5", promisedAt: h(-5) }),
        job({ id: "ready", status: "ready", statusSince: h(-30) }),
      ],
      now,
    );
    expect(items.map((i) => i.job.id)).toEqual(["late5", "late1", "ready", "np"]);
  });

  it("describes each reason in words", () => {
    expect(describeAttention(attentionFor(job({ promisedAt: h(-2) }), now)!)).toBe("2 h past promised time");
    expect(describeAttention(attentionFor(job({ status: "awaiting_parts", statusSince: h(-72) }), now)!)).toBe("Waiting for parts for 3 days");
  });
});

describe("formatSpan", () => {
  it("rounds down to minutes, hours or days", () => {
    expect(formatSpan(25 * 60_000)).toBe("25 min");
    expect(formatSpan(3.5 * 3_600_000)).toBe("3 h");
    expect(formatSpan(30 * 3_600_000)).toBe("1 day");
    expect(formatSpan(-5)).toBe("0 min");
  });
});
