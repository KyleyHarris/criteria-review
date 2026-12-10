/**
 * The checks, in the order they are reported.
 *
 * `kind` is the whole severity model. A `rule` is something the standard already bans in
 * its own words; an added instance with no stated reason fails `--strict`. A `question` is
 * a place where the pattern is often harmless and sometimes the whole problem, so it is put
 * to the reviewer and never fails anything.
 */
export const CHECKS = [
  {
    id: 'clause-without-assertion',
    kind: 'rule',
    title: 'An outcome clause whose body asserts nothing',
    question:
      'This Then (or the And after it) has no assertion in its body, so the journey passes whatever the software did. ' +
      'Assert the outcome the clause names. If a helper asserts it, name the helper in the reason.',
  },
  {
    id: 'conditional-assertion',
    kind: 'rule',
    title: 'An assertion that only runs when the software is in one state',
    question:
      'The condition reads the running software, and the assertion inside the branch does not run when it is false, so the test passes when the thing it checks is absent. ' +
      'Assert the one outcome expected. If the state is genuinely optional, that is two scenarios.',
  },
  {
    id: 'fixed-sleep',
    kind: 'rule',
    title: 'A fixed pause',
    question:
      'What is this waiting for? Wait on that condition. ' +
      'If the pause leaves room for something that must NOT happen, the reason says what.',
  },
  {
    id: 'tautology',
    kind: 'rule',
    title: 'An assertion on a constant',
    question: 'This cannot fail. Assert something the software produced.',
  },
  {
    id: 'no-failure-record',
    kind: 'rule',
    title: 'A journey with no record of having been seen to fail',
    question:
      'No "Proved red by <what was broken>" comment directly above this journey. Break the behaviour it guards, watch it fail on its own assertion, restore, and record the mutation above the journey. ' +
      'A record that does not say what was broken cannot be replayed, and does not count.',
  },
  {
    id: 'cast-past-type',
    kind: 'question',
    title: 'A cast that switches the type system off',
    question:
      'What does this cast reach? If it calls or reads something a person could not press or see, drive the control instead: ' +
      'a test that calls the handler passes when the control is no longer wired to it. If it only shapes a fixture, say so.',
  },
  {
    id: 'call-past-interface',
    kind: 'question',
    title: 'Code run inside the page in place of using it',
    question:
      'What does this run inside the page? If it calls a handler, sets state or reads something a person could not press or see, drive the control instead. ' +
      'If it only reads what is drawn, or prepares something the scenario is not about, say so.',
  },
  {
    id: 'dispatched-event',
    kind: 'question',
    title: 'An event sent straight to an element',
    question:
      'Could a person cause this event with the control in the state it is in? An event sent directly skips the disabled and busy checks the control makes before it sends one itself. ' +
      'Press or type instead. If this is how the test environment types into a field, say so.',
  },
  {
    id: 'assertion-in-branch',
    kind: 'question',
    title: 'An assertion inside a branch on a value the test holds',
    question:
      'Which cases reach this assertion, and does every case assert something? ' +
      'A case that takes the other branch and asserts nothing is a test that cannot fail for that case.',
  },
  {
    id: 'mock-in-test',
    kind: 'question',
    title: 'A module replaced with a mock',
    question:
      'Is the mocked module in the path this test is meant to prove? A test that mocks what it is testing proves the mock. ' +
      'Mock only what cannot run locally, and say why.',
  },
  {
    id: 'failure-record-unchanged',
    kind: 'question',
    // Exists only against a base: it is a property of a change, never of a tree.
    ofChange: true,
    title: 'A journey that changed under a failure record that did not',
    question:
      'Does the recorded mutation still turn this journey red after the change? Break it again and update the record, or say why the old proof still covers what changed.',
  },
  {
    id: 'large-file-growth',
    kind: 'question',
    ofChange: true,
    title: 'A large file that this change made larger',
    question:
      'Name what in this file could move out with this change, or say why it belongs together.',
  },
];

const BY_ID = new Map(CHECKS.map((c) => [c.id, c]));

export function checkById(id) {
  return BY_ID.get(id);
}
