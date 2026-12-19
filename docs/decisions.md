# Decisions

Append-only, id-ordered. Each entry records what was decided, what was weighed against it, and
why the alternatives lost. This is the surface to check before asking "was this already
decided?", and the surface to check drift against.

---

## D-001. This tool owns the acceptance-criteria standard

**Date:** 2026-08-11
**Status:** decided

The standard needs one owner. A project that keeps a local mirror of the format documentation
cannot know when its original changed, so the mirror rots into a contradiction, and whoever owns
the original has no way to tell that it has.

The standard now lives here, in `docs/standard/`. Consumer projects hold pointers and their own
instance data, never a restatement.

**What decides where a sentence lives.** Does it stay true if the product is swapped for a
different one? If yes it belongs to the standard; if no it stays in the project. By that test
the tier model, scenario ids, the status ladder, evidence rules, intent sourcing, the
verification-cost rule, the journey binding and the lifecycle gates are all the standard's. A
project's own catalogue of engineering obligations instantiated for its domain, its module
coverage map, and whatever sign-off arrangement it has with a customer stay with the project.

**Alternatives weighed.**

- *Leave ownership with a consuming project.* Rejected: every other consumer then writes a
  mirror, which is the failure this exists to remove. It also makes that project's internal
  reorganisation a breaking change for everyone else.
- *A separate standards repository, with the tool as one consumer.* Rejected for now: the
  parser, the review queue and the enforcement all live here, and a standard whose enforcement
  lives somewhere else is a document rather than a standard. Revisit if a second tool ever
  implements it.
- *Duplicate the standard into each project and check the copies match.* Rejected: that is a
  drift detector for a problem that does not need to exist. Generate what can be generated,
  point at the rest.

**Consequences.**

- The tool's own text does not disclaim authority, and consumer projects point here rather than
  at each other.
- The standard needs a version, because a change to the tag vocabulary is now a breaking change
  for every consumer. See D-002.
- Enforcement has to land with the ownership move rather than after it. Authority without
  enforcement is a source of truth nothing validates against, which is worse than the previous
  state where at least the owning project's document was the one people read.

---

## D-002. The standard is versioned, and the version is stamped into what it emits

**Date:** 2026-08-11
**Status:** decided

Once two repositories read from one source, a change to the vocabulary breaks builds the author
of the change cannot see. Consumers need to be able to say which version they last conformed
to, without inspecting the tool.

`STANDARD_VERSION` lives in one place in this repository and is stamped into every generated
artefact. Semantic: a change to the tag vocabulary, the status set, or the emitted shape is a
major bump; adding an optional field is a minor one; wording and documentation are a patch.

**Consequence.** A consumer that regenerates and sees the major digit move knows to read the
changelog before assuming the build failure is theirs.

---

## D-003. Scenario clauses reach the tests by generation, never by retyping

**Date:** 2026-08-11
**Status:** decided

The standard requires that a journey's step names be the scenario's own Given/When/Then
wording, so that what a reviewer reads and what the test proves are the same sentence. The
obvious implementation is to type those clauses into the test as step names, and it is wrong:
it makes two copies of every clause with nothing detecting an edit to either. Even a suite whose
every step is in exact sync with its documents holds that sync by care alone, on the one artefact
where care is what fails. A journey that dropped one of a scenario's five clauses would report
green.

Instead the clauses are parsed out of the acceptance documents and emitted as a typed module
that the journeys reference by key. The consumer supplies a body per clause; the type system
requires exactly the document's clauses, in the document's order.

**What that makes structural rather than conventional:** a reworded clause, a skipped clause, a
step the document does not contain, and a renamed or deleted scenario id all become compile
errors. The coverage map becomes the set of referenced keys. The video index stops being
retyped.

**Alternatives weighed.**

- *A text checker comparing the document to the spec source.* Rejected: it has to understand
  the consumer's language and formatting, and reports a false divergence as soon as one call is
  formatted on one line rather than three. A checker that is wrong about formatting is worse
  than no checker.
- *Adopt a behaviour-driven runner with step definitions bound by expression matching.*
  Rejected: shared reusable steps get written vaguely, and vague steps destroy the near 1:1
  clause-to-assertion mapping that makes review affordable. This design keeps steps specific to
  one scenario and cannot reach that failure mode.
- *Generate the whole test file.* Rejected: the bodies are the engineering, and generating them
  would mean either a template language or a stub nobody fills in.

**Known limit, stated rather than glossed.** A required clause can still be satisfied by a body
that asserts nothing. That is a separate and cheaper check: a finding on a `Then` or trailing
`And` body containing no assertion.

**Cost accepted.** Editing an acceptance document now breaks the build of any journey citing it.
That is the feature - the alternative is an amended requirement and a test still proving the old
one, with nothing on screen to say so - but it does mean a reviewer's wording change is no
longer free.

---

## D-004. The emitted artefact is language-neutral, with renderers over it

**Date:** 2026-08-11
**Status:** decided

The obvious move is to emit a TypeScript module, since the first renderer is TypeScript. A
standard whose only output binds to one language is not a standard.

The core emit is JSON: the parsed model, filtered and ordered. A typed TypeScript module is one
renderer over that JSON. Other renderers can follow without touching the core.

**Consequence.** Adding the JSON layer now costs almost nothing. Retrofitting it later would
mean changing every consumer, which is the situation this whole entry exists to avoid.

---

## D-005. Generation is strict where the viewer is tolerant

**Date:** 2026-08-11
**Status:** decided

The parser is deliberately permissive: it accepts unfamiliar statuses, and it reports scenarios
with no id and no status as `untracked` rather than rejecting them. That is correct for a review
queue, because those scenarios are exactly the backlog worth surfacing.

It is wrong for generation. A consumer's build depends on the emitted artefact, so an unknown
status or a duplicate id is a defect in the consumer's documents, not a curiosity to render.

`generate` therefore refuses to emit on: an unrecognised status value, a duplicate scenario id
across the documents it was given, or a scenario carrying `@status:verified` without both
`@verified:` and `@commit:`. Untracked scenarios are excluded from the emitted set, because they
have no id to key on, but their count is reported so the exclusion is never silent.

**Alternative weighed.** *Emit what parses and warn about the rest.* Rejected: a warning in a
build log is not read. The failure this standard exists to prevent is silence, and a tool that
degrades quietly reintroduces it at the one point where a machine could have been definite.

---

## D-006. `proposed` joins the status ladder, and versioning splits additive from breaking

**Date:** 2026-08-11
**Status:** decided
**Standard version:** 1.1.0

Strict generation refused every scenario carrying `@status:proposed`, a status this tool's own
review UI already ranks, between untracked and `derived`.

It is adopted, for a reason stronger than "it is already in use": the standard's own lifecycle says tier 1 scenarios are authored at planning, before implementation,
**as proposals**. Without a status for that state the ladder cannot express its own stage 1, and
a scenario written before any code exists has to masquerade as `derived`, which claims it
describes delivered software.

| Status | Meaning |
|---|---|
| `proposed` | Written at planning, before the software exists. A proposal, not a description. |
| `derived` | Written up from the delivered software. Describes what it appears to do. |
| `verified` | A human watched the software do it, with date and commit. |
| `accepted` | Confirmed as what the software should do. |

`proposed` ranks below `derived` because a description of delivered software at least matches
something, while a proposal has not met reality yet.

**The versioning rule is refined at the same time**, because D-002 as written made this a major
bump. That was wrong, and worth fixing rather than working around: what breaks a consumer is
something being **removed, renamed or narrowed**, not something being added. A status nobody
uses cannot break them. So major covers removal, rename and narrowing; minor covers additions.
This change is 1.1.0.

**Not weakened to avoid a bump.** The distinction is what semantic versioning actually means,
and the previous wording conflated "the vocabulary changed" with "consumers must act".

---

## D-007. Paths in the emitted artefact are POSIX, whatever platform produced them

**Date:** 2026-08-11
**Status:** decided
**Standard version:** 1.1.2

`scanProject` recorded each scenario's `source` as `relative(root, file)`, which returns the
host's own separator. That string does not stay inside the process: it is written into the
generated artefact that consumers commit, and `generate --check` compares that artefact byte for
byte.

Left native, the same repository with the same documents emits `docs\acceptance\x.md` on
Windows and `docs/acceptance/x.md` on macOS. Each platform then fails the other's gate, and
the failure reports drift that does not exist. That is worse than a missed defect: a gate which
cries wolf is a gate people learn to skip, and this one is the mechanism holding the criteria and
the tests together.

Normalised at the single point where a path stops being a filesystem handle and becomes recorded
data. `isCriteriaPath` uses the same splitter, so a mixed-separator path cannot match in one
place and fail in the other. The video path shown in the review page is normalised too, for
consistency rather than correctness - it is display only.

**Splits on both separators rather than on the platform's `sep`.** Windows accepts forward
slashes as well, so a mixed path is reachable there, and a `sep`-only fix would also be untestable
on a POSIX machine: the test would pass whether or not the normalisation existed. The three tests
guarding this assert against a literal backslash and were proved red by making `toPosixPath` the
identity function.

**Versioning.** The rule had no category for a defect fix that changes emitted content without
changing its shape, so patch now says so explicitly rather than leaving it to be inferred.
Consumers regenerate and commit; nothing else changes. On a POSIX machine the emitted bytes are
identical.

---

## D-008. Releases are tagged, so a consumer can pin one

**Date:** 2026-08-11
**Status:** decided

A consumer may wire this tool into a verification gate. A consumer that tracks whatever is on the default branch inherits every change the moment it lands,
including a change to the emitted shape, and discovers it as a broken build with no version to name
in the report.

Every release is therefore an annotated tag, `v<package version>`, pushed with the commit. The tag
message records the **standard version** that release ships, because those are two different numbers
answering two different questions: the package version is what you pin and download, and the
standard version is what your criteria conform to.

```
git tag -a v0.2.0 -m "criteria-review 0.2.0 - standard 1.1.2 ..."
git push origin main --tags
```

**Alternative weighed.** *Tag only the standard version.* Rejected: a consumer pins an artefact, not
a specification, and two releases can ship the same standard. The tag has to name the thing being
downloaded.

**Consequence.** Bumping the package version is part of cutting a release rather than an
afterthought, and a release note that does not name its standard version is incomplete.

---

## D-009. Project settings and developer settings are different files

**Date:** 2026-08-12
**Status:** decided

`criteria.json` is committed and describes the project. `criteria.local.json` is gitignored and
describes one machine. Precedence is flags, local, project.

The property that matters: **a pipeline sets nothing**, so its behaviour is whatever is committed
and is therefore reviewable in a pull request rather than configured somewhere nobody reads.

**A local file may not weaken a gate.** It may change where a developer's own output lands
(`videoDir`, `publish.target`) and what subset they walk (`since`, `limit`). It may not redirect
`emit.out`, because the artefact is committed and `--check` compares that exact path, so an
override would have one machine checking a file nobody else has - passing locally while the build
fails. It may not set `standard`, because two people on one project reading different rules is a
fork rather than a preference.

Keys outside the allowlist are **refused by name**, not ignored. A setting that silently does
nothing leaves its author believing it took effect, which is the worse of the two failures.

**Discovery stays out of configuration.** Criteria are still found by convention, because a
missing config file would mean silent zero coverage. Everything settable here fails loudly at the
moment it is asked for, which is what makes it safe to declare.

---

## D-010. A team can own the standard; they cannot own the contract

**Date:** 2026-08-12
**Status:** decided

The shipped standard is one opinion, and this tool is now public. A team adopting it must be able
to make the rules theirs: `criteria-review standard eject <dir>` copies the documents into the
project, and `criteria.json` points at them. Their copy is what the reading tab shows.

The shipped standard stays visible beside it as a labelled reference unless they turn it off.
That is the answer to the mirror problem D-001 exists to prevent: a fork that hides its original
cannot tell when the original moved, and keeping it on screen makes divergence an observation
rather than a discovery on some later upgrade.

**What cannot be forked by editing prose:** the status vocabulary, the tag grammar, and the
emitted shape. Those are enforced in code and versioned. A copy that disagrees with them is wrong
rather than authoritative, and the eject says so, because otherwise the first thing a new adopter
does is edit the status list and then file a bug when nothing changes.

A team that genuinely needs different statuses needs a change to the tool, which should come back
as a pull request rather than diverge silently in a copy.

---

## D-011. Video asset promotion through the pipeline: deferred, with the shape recorded

**Date:** 2026-08-13
**Status:** deferred, not built

Raised and explicitly not taken today. Recorded so it is not re-derived from scratch, and so
nothing is built that would make it harder later.

The shape as discussed: a build gateway identifies which scenarios are **new in this build and
have no recording**, so video production becomes a piece of visible work rather than something
noticed at delivery. Development builds would write to a development asset folder, releases to a
release folder, and each release would publish its new videos to a central location - so the
master library grows by promotion rather than by someone remembering to copy files.

**Why it is not a skill.** It is pipeline plumbing, not a judgement an agent makes. The judgement
it would depend on already exists: a scenario with no journey is a coverage gap, and a scenario
with a journey and no recording is unproduced evidence. Both are computable.

**What already exists that it would build on**, none of which was designed for it and all of which
happens to fit: `--since <ref>` names what a branch or release added; `manifest` already reports
every scenario in scope with its clip or the absence of one; and the video convention is one file
per scenario in a fixed directory, which is what makes promotion between folders a copy rather
than a rename.

**What would need deciding when it is built:** whether the central library is addressed by release
or stays flat with one file per scenario - the current convention says one file per scenario and a
new run replaces the old, which is deliberately incompatible with keeping a clip per release.
That is the real design question, and it is not urgent while there is one library.

---

## D-012. The glossary, and why the binding key keeps the marker

**Date:** 2026-08-13
**Status:** decided
**Standard version:** 1.2.0

A criterion that says "Clerk" after the product renamed that role "Cashier" is describing
something that no longer exists. Nothing catches it, because the words are prose and prose always
parses.

The rule already existed one layer down: a string containing a domain noun is a finding, and
carries a term resolved at render time. Criteria are exactly that class of text and are the
surface it is least often applied to. So criteria name concepts - `{operator}` - and the words
resolve when the criterion is read.

The manifest's fields are the ones an application-side term registry would carry, so a project
can emit it from its own registry: two dialects of "term" inside one organisation would be drift
on a new axis rather than a fix for it.

**The decision the feature turns on: the emitted artefact carries the RAW clause as the binding
key and a rendered string beside it.** A journey supplies one body per clause keyed on the raw
text, so renaming a term changes only the display fields - no clause key moves and no journey
breaks. Emitting the rendered words as the key would make every rename a mechanical edit across
every citing journey, which is the exact cost a glossary exists to remove. Verified by renaming a
term and diffing the regenerated artefact: `titleDisplay` and `stepsDisplay` only.

**The tool owns the format, never the content.** A project's vocabulary already lives in a typed
registry, a database or a specification; a hand-kept copy here would reintroduce the drift one
layer over. The project writes a generator, the tool validates and refuses.

**Alternative weighed.** *Render at parse time and store only the resolved text.* Rejected: it
loses the key, so the next rename is a document sweep - the thing being fixed.

**Note on this entry's own release.** `v0.7.0` shipped the feature but its tag message claimed
standard 1.2.0 while `STANDARD_VERSION` still read 1.1.2. Corrected in `v0.7.1` rather than by
moving a published tag.

---

## D-013. A plan resolves any id the documents hold; the id shape is an authoring rule

**Date:** 2026-09-26
**Status:** decided

The standard names an id `<AREA>-<THING>-<NNN>` (`docs/standard/02-writing-acceptance-criteria.md`),
and `plan add` enforced that shape when it picked ids out of the text it was given. The document
parser does not: it takes any bare tag as the id. A project with committed ids of the form
`AREA-021` could see them in every report and could not plan a single one, because the plan
reported each as "no scenario id found". Those ids cannot be renamed to fit, since the same section
of the standard makes an id stable forever.

**Decided:** resolving an id is a lookup, not authoring. `plan add` and `plan set` accept a family of
one word or several before the number, and an id is admitted only when a document holds it, so a
well-formed typo is still refused. The shape rule belongs where an id is first written, and ids that
predate it stay valid.

**Alternative weighed.** *Keep the strict pattern and fix only the message.* Rejected: it leaves
committed, stable ids permanently unplannable, and the plan's whole purpose is that nothing a task
covers leaves it silently.

**Released with it:** `plan clear` ignored a positional name and cleared the whole plan. A bare name
is now refused, and `plan clear --task <name>` removes that task only.

---

## D-014. The product owner is a role, and describes the need before the architect designs

**Date:** 2026-10-05
**Status:** decided

The standard named two roles, the architect and the implementers. The person who wanted the
software appeared only as "whoever owns the intent", and turning their want into intent was the
architect's first job, done from conversation. Where the customer is a specialist and the
developers know nothing of the field, that leaves two gaps: the
architect cannot design without knowing how the business runs today, and the developer cannot
build a value described by name only, because the domain detail is never written down by the one
person who has it.

**Decided:** a third role, the product owner, ahead of the architect
(`docs/standard/12-product-owner.md`). They describe the business and the need, never the solution,
in three document shapes: the business and its needs (what you do and why, how today, what is hard,
what software should solve, the needs as user stories), the values to work out, and the checks to
apply, each value and check carrying its terms, starting facts, steps, reason, assumptions and a
worked example with real numbers. A portable prompt (`docs/standard/12-product-owner-prompt.txt`)
runs the interview in any assistant, and the `criteria-product-owner` skill runs it in Claude Code.
The architect's intake starts from these documents, and does not edit them into a design.

**Alternative weighed.** *Leave the customer's side to the architect's intake.* Rejected: intake can
only judge what it is given, and the architect's own reading of a customer is not the customer's
statement. *Have the product owner write Gherkin scenarios.* Rejected as the primary shape: tier 1
wording is the architect's (section 2 of the roles), and a customer writing to a format they do not
own produces scenarios shaped like the software they imagine. Plain Given/When/Then cases are
allowed under a user story, as examples of the need.

**Versioning.** Standard 1.4.0, a minor change: a role and document shapes are added, and nothing a
conforming consumer relies on changes. The emitted shape is untouched.

---

## D-015. Recommendations are not the contract, and do not move the standard version

**Date:** 2026-11-04
**Status:** decided

The recording guidance gains rules for clips that explain themselves: a caption on every page a
journey films, kept across navigation; a label on every page other than the main one; a check of
each clip for a missing caption or a long blank stretch before it ships; only journeys that prove a
named scenario in a customer package; and the main page's clip first. They are written as strong
recommendations, and the sample plumbing that meets them is a sample.

**Decided:** guidance the tool does not enforce is a recommendation, and changing it does not move
`STANDARD_VERSION`. The version names what a consumer conforms to: the tag vocabulary, the status
set and the emitted shape. A recommendation asks nothing of an existing consumer, so nothing anyone
has built can be broken by one.

**Alternative weighed.** *A patch bump, as D-002 reads for documentation.* Rejected: the version is
stamped into every consumer's generated module, so a bump fails each consumer's `generate --check`
on its next upgrade, for a change that requires nothing of them. A gate that goes red for nothing is
a gate people learn to skip.

---

## D-016. A clause may wrap onto an indented line below it

**Date:** 2026-11-28
**Status:** decided

A clause too long for one line was wrapped by its author onto the next line, indented deeper. The
parser read that line as the end of the scenario: the clause was cut at the wrap and every clause
after it was dropped. Nothing reported it. The review queue showed a shorter scenario, and a
journey bound to the generated module was told it had proved the scenario when it had proved only
the clauses before the wrap.

**Decided:** the line directly below a clause, not blank, indented deeper than the clause, and not
a line with a meaning of its own (a step, a scenario, a tag line, a heading, a comment, a fence, a
table row or a doc string), continues the clause. The generated clause joins the two with one
space. A blank line or a line at the clause's own indent still ends it.

**Alternatives weighed.**

- *Refuse a wrapped clause, so the author joins it.* Rejected: wrapping a long sentence is what a
  writer does at a fixed line width, and the documents are read by people first. A refusal would
  push every long clause into one line no reviewer can read without scrolling.
- *Treat any following non-blank line as a continuation.* Rejected: a paragraph of prose directly
  under a scenario with no fence would be read into its last clause.

**Versioning.** Standard 1.4.1, a patch: a defect fix that changes emitted content (the full
clause, and the clauses the wrap used to drop) without changing its shape. A consumer whose
documents held a wrapped clause regenerates, and a journey bound to the old, cut clause stops
compiling, which is the point: it was citing a clause the document did not say.

---

## D-017. The audit reads test code, reports what a change added, and fails nothing unless asked

**Date:** 2026-12-09
**Status:** decided

The generated clauses make a skipped, reworded or invented clause a compile error. They say
nothing about a clause's body. A body can hold no assertion, assert only when a condition
holds, pause where it should wait, or cast past the type system to call a handler in place of
pressing the control wired to it. Each leaves a green test that proves less than its clause
says. The standard already banned most of these in prose, and listed "no clause body is empty
of assertions" as mechanically decidable, with nothing deciding it.

The same gap existed for structure. The definition of done asked ten questions of a change and
none of them was whether a file that was already large had just been made larger.

**Decided:** one command, `criteria-review audit`, reads a project's test code and reports
named checks.

- **It reports what a change added and counts the rest.** With `--since <base>` it lists the
  findings on lines the working tree added since the merge base, uncommitted work included,
  each check stated once as a question with its lines beneath. The whole tree is counted every
  run and is never a failure.
- **Two kinds of check.** What the standard bans in its own words (a clause without an
  assertion, an assertion behind a condition that reads the running software, a timed pause,
  an assertion on a constant, a journey file with no failure record) is a *rule*. What is
  usually harmless and sometimes the whole problem (a cast through `unknown` or to `any`, an
  assertion inside a branch on a held value, a mock, a large file made larger) is a *question*.
- **Nothing fails by default.** `--strict` fails only on an added rule finding with no stated
  reason, and refuses to run without a base. A question never fails.
- **A stated reason is a comment beside the line**, `// audit: <check> - <why>`. There is no
  setting that turns a check off. The only setting is the size threshold, and it is
  project-only.
- **It reads text, not types.** No parser is added; the source is masked so patterns do not
  match inside strings and comments. A finding is a candidate and a question, and the report
  says so every time it prints.

**Alternatives weighed.**

- *Fail on every instance in the tree.* Rejected: an existing suite holds hundreds, most of
  them harmless, and a gate that is red on the day it is adopted is removed on the day after.
  Counting only what a change adds lets the same command run on a suite in any condition.
- *A baseline file listing accepted instances.* Rejected: it is a second copy of the tree's
  state that goes stale with every edit, and accepting a finding becomes a line in a file
  nobody reads. The diff already says what is new, and a reason beside the line is read by
  whoever reads the line.
- *Make every cast a failure.* Rejected: most casts in test code shape a partial fixture and
  change nothing a test proves. Removing them all buys readability and little else. The
  defect worth finding is the test that calls a handler no person could reach, and telling
  that apart from a fixture needs a reader. So the cast is a question, and the standard gains
  the rule a reader applies: press the control.
- *Decide private reach with the consumer's own type checker.* Rejected for this tool: it
  would add a dependency on one language's compiler to a package that has none, and the
  check is defeated by a local type alias, where privateness is no longer visible to it.
- *A per-project list of disabled checks.* Rejected: two projects on one standard reading
  different rules is the fork the settings design already refuses, and a check disabled in a
  file is disabled silently for every later change.
- *Make file size a rule with a threshold.* Rejected: a threshold that fails turns into files
  split at an arbitrary line to pass it. Growth of a large file is a moment to ask what could
  move out, and only the author can answer.

**Versioning.** The standard version does not move. The tag vocabulary, the status set and
the emitted shape are unchanged, nothing a conforming consumer relies on is narrowed, and the
audit fails nothing unless a consumer opts in with `--strict`. Moving the version would fail
every consumer's `generate --check` for a change that asks nothing of them (D-015). The
package gains a command, which is a minor version of the package.

---

## D-018. The lifecycle page is generated from the standard, and the gate fails when it is stale

**Decision.** `docs/index.html` is a visual model of the standard: the stages, the roles, the
two directions, the status ladder and what each check catches. It is built by
`scripts/build-lifecycle-page.js` and never edited by hand. Tables are read out of the
documents, the skill list out of the skills folder, the checks out of the audit's own
definitions, and every sentence the page shows is a quotation that must be found, word for
word, in the file it names. The build throws when a table has gone, a sentence was reworded,
a stage has no place on the page, or the page names a skill or a command that no longer
exists. A test compares the committed page with a fresh build, and a workflow runs the suite
on every pull request and on `main`, so a change that moves the standard cannot merge with
the page left behind.

**Why.** A picture of a process is read by more people than the process documents are, which
makes a wrong picture worse than none. D-001 keeps the standard as the one source, and a page
written by hand is a second copy that nothing ties to the first.

**Alternatives weighed.**

- *Write the page by hand and review it when the standard changes.* Rejected: it relies on
  whoever edits a document remembering that a page elsewhere repeats it, and the drift is
  silent in the ordinary direction, since every test still passes.
- *Hand-written page, with a test that looks for known names on it.* Rejected: such a test
  catches a removed stage and misses a reworded gate, and the page's sentences would still
  be paraphrase, which is a restatement.
- *Render the markdown documents themselves as a site.* Rejected as a replacement: that is a
  reading surface, already served by the review tool, and it does not show the lifecycle as
  one picture. It remains possible beside this page.
- *A view inside the review tool only.* Rejected as the only home: a reader deciding whether
  to adopt the standard has not installed anything yet. One static file opens from a clone
  and can be served as a site from the `docs/` folder with no build on the host.
- *Generate at publish time and keep the page out of the repository.* Rejected: the page
  could then not be opened from a clone or served from the folder, and a stale page would be
  found at release instead of in the change that caused it.

**What the page owns.** One mapping is stated in the generator and nowhere else: which skill
and which command serve each stage. Its names are checked against the skills folder and the
CLI usage, and a stage the standard adds fails the build until it is placed.

**The workflow also runs the audit.** On a pull request the workflow runs
`audit . --since <base> --strict` over this repository, so the tool is held to the check it
asks consumers to run (D-017).

**Versioning.** Nothing a consumer relies on changes. The standard version does not move.

---

## D-019. The failure record is one for each journey, above it, and names the mutation

**Decision.** A journey is recorded as seen to fail by a comment directly above its call that
says what was broken: `// Proved red by <mutation>`. The audit's `no-failure-record` rule is
asked of each journey, where D-017 asked it once of a file. A record with nothing after it,
or with a placeholder, is not a record. A journey the change edited while the record above it
stayed the same raises a question, `failure-record-unchanged`, and fails nothing. The
standard asks a reviewer to replay at least one record for each change.

**Why.** One record in a file admitted every journey later added to that file. The record is
a written claim that nothing reruns, so its worth is in being specific enough to replay: a
named mutation can be broken again by someone else, and a bare claim cannot be checked by
anyone.

**Alternatives weighed.**

- *Keep one record for a file.* Rejected: the journeys most likely to be unproven are the
  ones added to an existing file, and those are exactly the ones it lets through.
- *A list in the file header naming each journey id and its mutation.* Rejected: it is the
  same information further from the code it describes, it must be kept in step with the
  journeys by hand, and a reader of one journey has to look elsewhere for its proof.
- *Accept a record anywhere inside the journey.* Rejected: one place means the tool ties a
  record to its journey by position with no matching to get wrong, and a reader always
  knows where to look.
- *Fail a changed journey whose record did not change.* Rejected: a change to a selector or
  to seeding leaves the proof intact, and only a reader can tell that from a changed
  assertion. A rule here would be answered by touching the comment.
- *Rerun the mutation mechanically.* Rejected for this tool: it would have to edit and run a
  consumer's product code in whatever language it is written in. The named mutation is what
  a reviewer, or a later mutation tool, needs in order to do it.

**What it does to an existing suite.** Nothing fails. Only a journey a change added can fail
under `--strict` (D-017), so a file with one record at the top keeps passing until someone
adds a journey to it, and that journey needs its own record. The count for the whole tree
rises on the day of the upgrade, because every journey without its own record is now
counted where files were counted before.

**Versioning.** The standard version does not move (D-015): the emitted shape, the tags and
the statuses are unchanged, and nothing fails without `--strict`.

---

## D-020. Two more questions for reaching past the interface, and one form for every reason

**Decision.** The audit gains two questions that never fail anything: `call-past-interface`,
for code run inside the page (`evaluate` and its relatives), and `dispatched-event`, for an
event sent straight to an element. The three rules about using the interface as a person
does state their reasons in the audit's own comment form, naming the check that found the
line, or the rule where no check did: `call-past-interface`, `press-not-possible`,
`absence-unproven`. The rule about asserting an absence now also covers an absence asserted
before the answer could have arrived.

**Why.** A test can reach what no person can without a cast and without a click: by running
code in the page, or by sending a control's own event by hand, which skips the disabled and
busy checks the control makes first. Neither was visible to the audit, and both let a test
pass against a control that would refuse a person. The reason form had no name to give for
rules with no check, so reasons were written in whatever shape came to hand and no reader
or tool could tell a decision from an oversight.

**Alternatives weighed.**

- *Make either one a rule.* Rejected: reading a drawn value through the page is ordinary,
  and in a test environment with no keyboard a hand-sent input event is how a field is
  typed into. A rule would be answered by a reason on most lines, which trains people to
  write reasons without reading them.
- *Ask only inside a journey clause.* Rejected: the helper a clause calls is where these
  usually sit, and text cannot follow the call.
- *Accept any comment as a reason for the rules with no check.* Rejected: one form is what
  lets a reviewer search for every stated exception, and lets a later check pick the
  reasons up without rewriting them.
- *A check for a press on a disabled control.* Not possible from text: whether a control is
  enabled is a fact about the running page.

**Versioning.** The standard version does not move (D-015): two questions that fail nothing
and a clarified rule ask nothing new of a conforming consumer. The package is 0.16.0.

---

## D-021. The site has a front page whose explanation is written, and whose facts are still drawn

**Decision.** The site in `docs/` is two pages. `docs/index.html` is a front page that makes the
case for the standard: the problem, how the binding works, the lifecycle, the roles, the two
directions, the status ladder, the audit and how to start. The lifecycle reference D-018
describes moves to `docs/lifecycle.html` and keeps its rule unchanged: it says only what the
standard says, in the standard's words. The front page's explanation is written by hand in
`scripts/lifecycle-page/landing.html`. Everything on it that a reader could act on is drawn
from the model when the page is built: every stage, role, status, check, skill, version
number and quotation, and the worked scenario beside the worked journey. A command or a
skill the written copy names must exist, a picture drawn from a sentence must still be what
the sentence says, and the two example files must still agree clause for clause, or the build
throws. Both pages share one set of colours, and the same test and workflow hold both.

**Why.** A reader deciding whether to adopt the standard needs to be told what it is for
before being shown how it works, and the standard has no sentences for that: it states rules,
and a page limited to quoting it can only state rules. Holding the explanation to quotation
would leave the site with no front door. Letting the whole page be written by hand would give
up what D-018 bought. The line is drawn where a mistake would cost a reader something: a
wrong argument is a weak page, and a wrong command, stage or status is a reader doing the
wrong thing.

**Alternatives weighed.**

- *Keep one page and add an overview tab to it.* Rejected: the reference would then carry
  sentences that are not the standard's under a footer that says every sentence is, and the
  first thing a newcomer met would still be a stage table.
- *Write the front page entirely by hand.* Rejected: version numbers, stage names and
  commands are the parts most likely to go stale and the parts a reader copies.
- *Hold the front page to quotation as well.* Rejected: see Why. The standard would have to
  grow persuasive passages in order to be quoted, which puts marketing in the document that
  is meant to be the rules.
- *Draw the pictures by hand as images.* Rejected: a picture of the stages is the standard
  restated, and an image cannot fail a build when a stage is renamed.
- *Render the pictures in the browser from embedded data, as the reference does.* Rejected
  for this page: a front page should read with scripts off and show its content to anything
  that fetches it, and nothing on it is interactive.

**What the front page owns.** Four things are stated in its generator and nowhere else, each
checked against the model: which stage's sweep feeds back into which stage, the order of
things in each direction, which command moves a scenario to which status, and the two
statuses the gap lies between.

**What it costs.** The package version is on the front page, so a release that changes the
version must rebuild the pages, and the test says so when it has not. The reference's address
changes from the site's root to `lifecycle.html`.

**Versioning.** Nothing a consumer relies on changes. The standard version does not move.

---

## D-022. The poster shows the whole standard on one sheet, and writes none of it

**Decision.** `docs/poster.html` is the standard on one sheet, in three columns: the
lifecycle and its gates, what one piece of work leaves behind at each stage with the skill
and command that run it, and the rules that matter most. It prints on one landscape sheet.
Every line on it is read from the standard when it is built: rows of the standard's tables,
its numbered obligations, sentences quoted word for word, and the rules the documents
already write as a bold lead followed by its reasoning, taken as that lead and the first
sentence after it. Only the headings that say what a panel holds are written for the poster.
A rule list that has moved, a rule that has lost its lead, or a stage with no drawing fails
the build. It is the third page of the site and is held by the same test and workflow
(D-018, D-021).

**Why.** The standard is fifteen documents, and nobody reads fifteen documents to find out
whether to read them. The front page argues for the standard and the reference lets a reader
explore one part at a time. Neither shows all of it at once, which is what a person joining
a team that uses it needs on their first day, and what a team puts on a wall. A summary is
also the most dangerous kind of copy: it is the version people remember, so it is the one
that most needs to be unable to drift.

**Alternatives weighed.**

- *Write the summary by hand, as a poster usually is.* Rejected: a summary is a restatement
  of every rule on it, and it would be wrong the first time a rule was reworded, with every
  test passing.
- *Put the summary on the front page.* Rejected: the front page makes an argument in order,
  and a dense sheet in the middle of it serves neither reader. The sheet is linked from it.
- *Take each rule's whole paragraph.* Rejected: the sheet would stop fitting on a sheet. The
  lead and its first sentence is what the documents themselves put first.
- *Have the documents mark which sentences the poster takes.* Rejected: it puts markup for
  one page into the standard, and the bold lead already marks them.
- *A downloadable image or PDF kept in the repository.* Rejected: a binary cannot be
  compared with a fresh build line by line, and the page prints to one sheet from any
  browser.

**What the poster owns.** The panel headings, a small drawing for each stage, which
quotations are set as takeaways, and the order of things in each direction, which it shares
with the front page. A stage the standard adds fails the build until it has a drawing.

**What it asks of the standard.** A rule meant to appear on the sheet is written as a bold
lead. The lists it reads are the clause-writing rules, the guarantees of generated clauses,
the catalogue of obligations, what done is not, and the numbered rules for an assistant.
Adding a rule to one of those lists adds it to the sheet with no other change.

**Versioning.** Nothing a consumer relies on changes. The standard version does not move.

---

## D-023. A linter that reads types is the guard for casts, and the audit's question is the fallback

**Decision.** Section 11 of `docs/standard/04-playwright-journeys.md` says that where a project
runs a linter that resolves types over its test folders, with its rules against unsafe
assertions and against `any` set to fail, that linter is the guard for casts and the audit's
`cast-past-type` question is the fallback: for folders the linter does not cover, and for a
cast the linter was told to allow. Where a project runs no such linter, the question stands
as it did. It is written as a recommendation. The audit is unchanged and does not look at
which linter a project runs.

**Why.** The audit reads text, so it can only ask about a cast, and it asks after the line is
written (D-017). A linter that resolves types knows what a cast starts from and what it
claims, and it follows a local type alias, which is where D-017 found a type checker alone
loses sight of a private member. Run over five casts, such a linter failed a cast through
`unknown` to an inline shape, the same cast through a local alias, a cast to `any`, and a
partial fixture cast to its full type, and passed the line with no cast. So it is a stronger
guard than a question, and it is also a blunter one: it does not tell a fixture from a call
to a private handler. A project that turns it on has chosen to write fixtures without casts.
The standard says both halves, so the choice is made knowing its cost.

**Alternatives weighed.**

- *Say nothing.* Rejected: a project with such a linter answers the audit's question about
  lines its build would already refuse, and a project without one is never told a guard
  exists that fails where the audit only asks.
- *Have the audit read the linter's settings and drop the question where the linter covers
  it.* Rejected: it ties a tool with no dependencies to one linter's settings format, and a
  question that goes silent because of a file elsewhere reads as a clean result. The question
  costs little where the linter already holds the line, because nothing new is added to ask
  about.
- *Require a linter that reads types.* Rejected: the standard does not name a language, and a
  rule the tool cannot check is a recommendation (D-015). It also reverses D-017 for every
  consumer, which weighed failing every cast and refused it for the audit.
- *Make `cast-past-type` a banned pattern under `--strict`.* Rejected in D-017 and not
  reopened: most casts in test code shape a fixture. A project that wants them all refused
  has a linter for that, which is what this entry says.

**Versioning.** A recommendation. The standard version does not move (D-015).
