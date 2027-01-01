/** What a person's own words decide before a change's card: a day nobody gave, a saved approval, a second spouse's case. */
import { describe, expect, it } from 'vitest';

import { asksAsIfNone, givesADay, holdsToday, meansToReplace } from '../theirWords';

describe('whether a day was given', () => {
  it.each([
    'The PWD came back yesterday', 'approved today', 'My interview is on February 10', 'it was the 30th', 'approved 12/20',
    'set it to 2026-12-20', 'two days ago', 'it came on Friday', 'approved just now', 'the 3rd of March',
  ])('"%s" gives one', (words) => expect(givesADay(words, words)).toBe(true));

  it.each(['My Northwind case was approved', 'The I-140 got approved', 'My H-1B was just approved', 'mark my I-485 approved'])(
    '"%s" gives none', (words) => expect(givesADay(words, words)).toBe(false),
  );

  it('a yes answers the day the question named', () => {
    expect(givesADay('My case was approved\nyes', 'yes')).toBe(true);
  });
});

describe("today's date inside a change", () => {
  const noon = Date.parse('2026-12-31T17:00:00Z');
  it('is found in a field and in a list', () => {
    expect(holdsToday({ i485ApprovalDate: '2026-12-31' }, noon)).toBe(true);
    expect(holdsToday({ addRecruitmentMethods: [{ method: 'radio_ad', date: '2026-12-31' }] }, noon)).toBe(true);
  });
  it('is never read from another day or from words', () => {
    expect(holdsToday({ i485ApprovalDate: '2026-12-20', addNote: { content: 'Call 2026-12-31 about it' } }, noon)).toBe(false);
  });
});

describe('putting a day in place of a saved one', () => {
  it.each(['it was a renewal', 'the 20th is right, that one was a mistake', 'Change my approval to December 30', 'yes'])(
    '"%s" means to', (words) => expect(meansToReplace(words)).toBe(true),
  );
  it('only telling of an approval does not', () => expect(meansToReplace('My work permit was approved yesterday')).toBe(false));
});

describe("a spouse's case asked for when one is here", () => {
  it('asks once, and takes an answer', () => {
    expect(asksAsIfNone("Add my spouse's case, I want them on my petition")).toBe(true);
    expect(asksAsIfNone('Add a second case for my wife')).toBe(false);
    expect(asksAsIfNone("no, that one's the H-4, I want the green card")).toBe(false);
  });
});
