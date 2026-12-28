"""lib_rfe_share: which cases count, what counts as a request, and a margin that knows neighbours were filed together."""
import json

from lib_rfe_share import RfeShares, ratio_margin

fails = 0


def check(ok: bool, what: str) -> None:
    global fails
    print(("ok   " if ok else "FAIL ") + what)
    fails += 0 if ok else 1


RFE, GOT, APPROVED, RECEIVED = (("Request for Additional Evidence Was Sent", "rfe"),
                                ("Response To USCIS' Request For Evidence Was Received", "waiting"),
                                ("Case Was Approved", "approved"), ("Case Was Received", "waiting"))



def shares(*groups):
    s = RfeShares()
    seen = sum(1 for _ in s.watch(r for g in groups for r in g))
    return s, seen


# Blocks are the first eight characters, so give each its own: IOE00001, IOE00002, ...
def block_rows(b: int, n: int, *steps, form="I-140"):
    for i in range(n):
        for d, (status, grp) in enumerate(steps):
            yield (f"IOE{b:05d}{i:05d}", form, status, grp, None, f"2026-12-0{d + 1}", f"2026-12-0{d + 1}", None)


s, seen = shares(*[g for b in range(12) for g in (block_rows(b, 9, RECEIVED), block_rows(100 + b, 1, RECEIVED, RFE, GOT, APPROVED))])
f = s.figures("2026-12-21")["forms"][0]
check(seen == 12 * 9 + 12 * 4, "every row passes through")
check((f["cases"], f["asked"], f["share"]) == (120, 12, 10.0), f"a case with a request and its answer counts once ({f})")

s, _ = shares(*[block_rows(b, 5, APPROVED) for b in range(12)], *[block_rows(200 + b, 5, RFE) for b in range(12)])
f = s.figures("d")["forms"][0]
check((f["cases"], f["asked"]) == (60, 60), "a case first read after its decision is left out")

s, _ = shares(*[block_rows(b, 2, GOT) for b in range(20)])
check(s.figures("d")["forms"][0]["asked"] == 40, "an answer received means a request was sent")
s, _ = shares(block_rows(1, 29, RECEIVED))
check(s.figures("d")["forms"] == [], "no share under 30 cases")
s, _ = shares(block_rows(1, 300, RECEIVED))
check(s.figures("d")["forms"] == [], "no share from one block, whose margin nobody could state")

even, lumpy = ratio_margin([(10, 1)] * 20), ratio_margin([(10, 10)] * 2 + [(10, 0)] * 18)
check(even is not None and lumpy is not None and even[0] == lumpy[0] and even[1] < 0.001 < 0.1 < lumpy[1],
      f"requests bunched in a few blocks widen the margin ({even}, {lumpy})")
check("IOE" not in json.dumps(s.figures("d")), "no receipt number in the doc")

s, _ = shares(*[g for b in range(12) for g in (block_rows(b, 9, RECEIVED), block_rows(100 + b, 1, RECEIVED, RFE))],
              *[[(f"LIN3500{b}{i:05d}", *r[1:]) for i, r in enumerate(block_rows(300 + b, 5, RFE))] for b in range(3)])
got = s.figures("d")["letters"]
check(got["I-140"].keys() == {"IOE"} and (got["I-140"]["IOE"]["cases"], got["I-140"]["IOE"]["asked"]) == (120, 12) and got["I-485"] == {},
      f"each set of letters its own share, and none from three blocks ({got['I-140']})")

DENIED = ("Case Was Denied", "denied")


def months(*groups):
    s, _ = shares(*groups)
    return s.figures("2026-12-21")["months"]


def asked_on(b: int, n: int, day: str, seen: str, *after, form="I-140"):
    """n cases whose request USCIS dates `day` and we first saw on `seen`, then each step of `after` in January."""
    for i in range(n):
        yield (f"IOE{b:05d}{i:05d}", form, *RFE, day, seen, seen, None)
        for d, step in enumerate(after):
            yield (f"IOE{b:05d}{i:05d}", form, *step, None, f"2027-01-0{d + 1}", f"2027-01-0{d + 1}", None)


watched = [[*asked_on(1, 70, "2026-12-01", "2026-12-08")], [*asked_on(2, 30, "2026-12-02", "2026-12-03", GOT, APPROVED)], [*asked_on(3, 10, "2026-12-02", "2026-12-03", DENIED)]]
check(months(*watched) == [["2026-12", 110, 30, 10]], f"each request by its own month: approved, ended another way, the rest open ({months(*watched)})")
check(months(*watched, asked_on(4, 500, "2026-12-01", "2026-12-09", DENIED)) == [["2026-12", 110, 30, 10]], "a request we first saw 8 days on isn't counted: the quick ones beside it had gone")
check(months(asked_on(1, 4, "2026-12-01", "2026-12-02")) == [] and months(asked_on(1, 5, "2026-12-01", "2026-12-02")) == [["2026-12", 5, 0, 0]], "a month from five requests, never under")
check(months(asked_on(1, 200, "2026-12-01", "2026-12-02", form="I-485")) == [], "the I-140 alone")
raise SystemExit(1 if fails else 0)
