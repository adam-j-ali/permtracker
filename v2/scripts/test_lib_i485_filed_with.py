"""lib_i485_filed_with: which petition an I-485 was filed with, read off the numbers around it."""
import lib_i485_filed_with as m

fails = 0


def check(ok: bool, what: str) -> None:
    global fails
    print(("ok   " if ok else "FAIL ") + what)
    fails += 0 if ok else 1


def kinds(*forms: str, start: int = 9_300_000_000) -> list[str]:
    """The kinds told for a run of numbers ("" for a number with no case), in order of the I-485s."""
    got: list[str] = []
    packages = m.Packages(lambda _item, kind: got.append(kind))
    for i, form in enumerate(forms):
        if form:
            packages.add(f"IOE{start + i:010d}", form)
    packages.close()
    return got


E, J, A = "I-130", "I-140", "I-485"
T, W = "I-131", "I-765"
check(kinds(A, E) == ["i130"], "a petition right after it")
check(kinds(A, W, E) == ["i130"], "a petition two after it, a work permit between")
check(kinds(A, "", E) == ["i130"], "two after it, the number between holding no case")
check(kinds(A, A, E) == ["alone", "i130"], "the next number's I-485 keeps its own petition")
check(kinds(A, W, T, E) == ["alone"], "three after is another package")
check(kinds(E, A) == ["alone"], "a petition before it is the package before")
check(kinds(A, E, W, A, E, T, A, E) == ["i130", "i130", "i130"], "a family's packages one after another")
check(kinds(J, A, T, W) == ["i140"], "an employer's petition one before, then the travel document and work permit")
check(kinds(T, J, A, W, T) == ["i140"], "the two swapped, behind an earlier person's travel document")
check(kinds(J, A, W, T) == ["alone"], "swapped with nothing to hold it: not told")
check(kinds(J, J, J, A, W) == ["alone"], "an employer's run of petitions beside a stranger")
check(kinds(J, A, T, W, A, T, W) == ["i140", "alone"], "a dependant behind a job filer isn't guessed")
check(kinds(A, T, W) == ["alone"], "no petition beside it")

told: list[tuple] = []
paper = m.Packages(lambda item, kind: told.append((item, kind)))
paper.add("MSC3500000001", A, "p")
paper.add("MSC3500000002", E, "q")
paper.close()
check(told == [("p", "alone")], "a paper receipt's package isn't read")

wide = m.Packages(lambda item, kind: told.append((item, kind)))
for i in range(0, 4000, 2):
    wide.add(f"IOE{9_400_000_000 + i:010d}", A, i)
    wide.add(f"IOE{9_400_000_000 + i + 1:010d}", E, i + 1)
    check(len(wide._forms) <= 8 and len(wide._waiting) <= 3, "held numbers stay few") if i % 1000 == 0 else None
wide.close()
check(len(told) == 2001 and all(k == "i130" for _, k in told[1:]), "every I-485 is told once")

months = m.MonthsByKind(("waiting", "rfe"))
for n, form, month, grp in ((1, A, "2026-01", "approved"), (2, E, "2026-01", "approved"), (10, A, "2026-01", "waiting"),
                            (20, A, "2026-01", "rfe"), (30, A, "", "waiting")):
    months.add(f"IOE{n:010d}", {"form": form, "month": month, "grp": grp})
check(months.out() == {"i130": {"2026-01": [1, 0, 1]}, "i140": {}, "alone": {"2026-01": [2, 2, 0]}},
      "each kind's cases, open and approved cases by month; an undated one left out")
print(f"{fails} failed")
raise SystemExit(1 if fails else 0)
