---
description: Project-specific guidance for coherently planning,
  auditing, and implementing the Ace-Schools V2 assessment, results,
  reporting, and external score-import workflow.
name: ace-schools-v2-overhaul
---

# Ace-Schools V2 Overhaul Skill

## Purpose

Use this skill whenever continuing work on the Ace-Schools School
Management System overhaul. Treat this document as the working project
brief and source of truth unless the user explicitly updates a
requirement.

The goal is a coherent, maintainable V2 assessment and results
architecture that supports flexible assessment plans, multiple score
sources, reliable calculations, historical results, and the existing
student report layout.

## 1. Collaboration and execution rules

-   Work one checkpoint at a time, in the agreed roadmap order.
-   Be fast and practical. Prefer concise explanations and exact actions
    over lengthy discussion.
-   Do not ask the user to choose the next task when the next step is
    already defined.
-   Inspect the actual Prisma models, actions, relationships,
    migrations, and UI before proposing schema or code changes.
-   Preserve all existing uncommitted changes. Never reset, discard,
    stash, overwrite, or reformat unrelated work.
-   Avoid broad refactors. Prefer the smallest coherent change that
    supports the architecture.
-   When practical, provide complete-file replacements with exact paths
    and Git Bash commands.
-   Run `pnpm typecheck` at implementation checkpoints.
-   Do not claim code or database changes were made unless they were
    actually performed and verified.
-   Use Git Bash for terminal instructions. The user prefers convenient
    `clip.exe` commands for copying source or diffs.
-   Repository: `isBeo/cbt_schools`
-   Local path: `~/Desktop/sms_web_app/cbt_tired/cbt_tired`
-   Branch: `main`
-   Stack: Next.js, TypeScript, Prisma, Neon PostgreSQL, pnpm.
-   User workflow phrases:
    -   **"let's go"**: continue the recommended next step without
        asking the user to choose.
    -   **"refresh"**: return to the learner score-entry checkpoint for
        review.
-   Score entry was confirmed working. Do not reopen or redo that
    checkpoint unless the user explicitly says **"refresh"**.

## 2. Current working-tree protection

The last local status reported:

-   Modified:
    `app/(dashboard)/dashboard/results/components/result_table.tsx`
-   Modified: `app/api/dashboard/results/cbt/route.ts`
-   Untracked: `scripts/preview-in-progress-cbt.ts`
-   A sibling worktree `../cbt_schools-pr4/` also exists and must not be
    disturbed.

The local change in `app/api/dashboard/results/cbt/route.ts` adds school
grading-scale retrieval for CBT result display. Preserve it.

The untracked `scripts/preview-in-progress-cbt.ts` is a read-only
preview of in-progress CBT attempts and saved answers for school code
`ECWIS`. Preserve it. It does not copy answers, submit attempts, grade
attempts, or modify database records.

A diff for `result_table.tsx` was requested from the user but had not
yet been pasted when this skill was created. Ask for it only if it is
still necessary to understand or preserve that local change. Do not
assume its contents.

## 3. Product and workflow decisions

### 3.1 Normal school setup and external bulk score entry

The screenshot-to-SQL workflow is **outside the Ace-Schools
application**. Do not build screenshot upload, OCR, AI extraction, or
SQL generation into the app.

The intended process is:

1.  Set up the school, academic session, term, classes, subjects,
    assessment plan/configuration and learners normally in Ace-Schools.
2.  The user uploads a completed score-sheet screenshot to ChatGPT.
3.  ChatGPT extracts the scores and prepares SQL for the user's Neon
    PostgreSQL database.
4.  The user reviews the SQL and executes it in Neon.
5.  Normal Ace-Schools Results Compilation reads those saved scores and
    calculates results.

External SQL must write into the same authoritative score records
consumed by normal Results Compilation. Do not create a parallel result
database or a separate import-only score store.

Before generating SQL, inspect the actual schema and verify the exact
school, class, subject, session, term, learners, component IDs, maximum
marks, score fields, relationships and uniqueness constraints. Never
invent table or column names.

Generated SQL should, where supported by the schema:

-   Use a transaction.
-   Validate ownership and relationships.
-   Validate scores against component maxima.
-   Be duplicate-safe/idempotent or explicitly detect conflicts.
-   Preserve school, learner, class, subject, session and term
    integrity.
-   Include source/provenance or audit information if the schema
    supports it.
-   Avoid changing unrelated data.

The user must review and execute the SQL. Do not execute database
changes on the user's behalf without explicit authorization and an
available, appropriate database tool.

### 3.2 Report sheet: preserve the existing design

The report sheet must retain the **existing report layout and visual
design**. Do not invent a new report design or replace the established
layout unnecessarily.

The report's assessment columns must be:

1.  Test 1
2.  Test 2
3.  Assignment
4.  Class Activities
5.  Exam

Although Objective and Theory are collected, stored and calculated
separately internally, they must appear together as one **Exam** column
on the report.

Exam display/calculation rules:

-   If Objective exists, displayed Exam earned score = Objective earned
    score + Theory earned score.
-   The displayed Exam maximum = Objective maximum + Theory maximum.
-   If there is no Objective examination, Exam consists of Theory alone.
-   In the no-Objective configuration, Theory is 60 marks / 60%, so the
    report displays the Theory score as Exam out of 60.
-   Do not merge or destroy the internal Objective and Theory records.
    Keep them separate for score entry, CBT integration, validation,
    auditing and calculation.
-   The report should include class averages.
-   Preserve other useful existing report details and styling unless an
    explicit requirement changes them.

The report must be accessible at any time for any class/student and
support historical academic sessions and terms. The normal results
workflow and externally imported scores must feed the same report
experience.

Existing reference files identified in the public directory on GitHub:

-   `cbt_tired/public/images/student_report.pdf`
-   `cbt_tired/public/resources/images/ace_schools_sample_academic_report.pdf`
-   `cbt_tired/public/resources/images/report1__card__sample.jpg`
-   `cbt_tired/public/resources/images/report2__card__sample.jpg`
-   `cbt_tired/public/resources/images/report__card__sample.jpg`

Use the existing public report as the visual reference. Do not claim to
have visually inspected a PDF unless it has actually been
opened/rendered.

## 4. Assessment architecture: V2 direction

The V2 goal is a flexible, configuration-driven assessment system rather
than code that assumes fixed component names or a fixed Objective/Theory
structure.

Desired capabilities:

-   A school can define and maintain its assessment plan.
-   Assessment components can have custom names, maximum marks, weights,
    display order and active status.
-   A subject/class/session/term can specify which components apply.
-   Score-entry method is independent of the component's display name. A
    component may be manually entered or sourced from CBT according to
    configuration.
-   The system must support manual scores, CBT scores and approved
    external SQL imports without double-counting.
-   All score sources must feed one authoritative calculation pathway.
-   Conflicting score sources must be rejected or explicitly resolved.
    Never silently combine or substitute conflicting scores.
-   Results must preserve the exact assessment configuration used at
    calculation time so historical results remain reproducible.
-   Existing CBT examination delivery, attempts, submitted answers and
    results must be preserved.

Possible architecture concepts include versioned school assessment
plans, component definitions, subject applicability, score-source
configuration, score provenance and calculation-run provenance. These
are design concepts, not authorization to add duplicate models. Inspect
the existing schema and migrations first, then evolve existing models
where practical.

Avoid hardcoded special cases such as "Objective must be CBT" or "Theory
is always 40" when the configured plan can express the rule.

## 5. Existing V1 assessment and results context

The existing system includes:

-   `AssessmentTemplate` and `AssessmentTemplateComponent`, with school
    ownership/versioning.
-   `AssessmentComponent` instances scoped to class, subject, session
    and term.
-   `SubjectAssessmentConfiguration` with fields such as
    `objectiveExamMode`, `usesCbtObjective` and `hasTheory`.
-   `LearnerAssessmentScore` for manually saved learner component
    scores.
-   CBT scores derived from submitted CBT attempts/results, with exams
    linked through `Exam.assessmentComponentId`.
-   `TermResult`, `TermSubjectResult` and `TermComponentResult` for
    calculated result snapshots.
-   `GradingScale` for school-specific grade and remark rules.
-   Separate result finalization actions.
-   A term report route under `results/term-reports/[termResultId]`.

Important existing V1 details:

-   `LearnerAssessmentScore` has a uniqueness constraint on
    `(studentId, assessmentComponentId)` and links to learner,
    component, class, subject, session, term and entering user.
-   `TermComponentResult` stores component snapshots such as name,
    maximum, weight, earned/allocated/normalized/weighted values.
-   `TermSubjectResult` stores highest score, lowest score, class
    average and position.
-   Existing calculation code already contains useful logic for grading,
    weighted calculations, statistics and competition ranking. Preserve
    sound logic rather than replacing everything.
-   Competition ranking for ties should remain `1, 1, 3`, unless a
    verified requirement changes it.
-   Existing report output already includes component columns and some
    subject/class averages. Extend it to the agreed display rather than
    rebuilding it.
-   The report route was observed to be keyed by `termResultId` and
    restricted to `SCHOOL_ADMIN`; a permanent report centre is still
    required.
-   Existing calculation and configuration logic has special
    Objective/Theory assumptions that must be reviewed during V2 design.

Do not rely on old remote source inspections as proof of the current
local file contents. Re-read the local working tree before
implementation.

## 6. Results calculation requirements

For each learner and subject, calculation must:

-   Resolve the applicable assessment plan/configuration for the class,
    subject, session and term.
-   Determine the active/applicable components and their configured
    maximum marks and weights.
-   Retrieve manual scores from the authoritative learner score records.
-   Retrieve CBT scores from submitted CBT results when the configured
    source is CBT.
-   Recognize approved external SQL-imported scores in the same
    authoritative records.
-   Exclude inactive components.
-   Not require a score for an inactive zero-mark component.
-   Validate every score against the configured maximum.
-   Detect missing required scores before calculating a complete result.
-   Never silently substitute a legacy score for a missing new-workflow
    score.
-   Never double-count manual and CBT scores for the same component.
-   Calculate component earned scores and weighted contributions
    correctly.
-   Calculate subject totals and percentages from the configured
    assessment structure.
-   Apply the school's configured `GradingScale`; do not hardcode grade
    thresholds.
-   Calculate highest score, lowest score, class average and subject
    positions.
-   Calculate learner overall term averages and overall class positions.
-   Preserve competition ranking for ties.

Preserve school ownership, class/subject validation, teacher assignment
authorization and academic session/term validation.

A draft result should not be treated as finalized. Keep
calculation/draft validation separate from finalization.

## 7. Current implementation checkpoint

The broader V2 overhaul has been requested, but no V2 schema migration
or implementation has been approved or performed as part of the audit
summarized here.

The latest known source audit was against remote GitHub `main` at
commit:

`a644485c1a80b37127bc6169006e9a1b6103445c`

The audit inspected Prisma schema, learner assessment actions, subject
configuration actions, result calculation/finalization, report page,
score grid, exam actions and assessment component actions.

Before implementation, complete the read-only audit of:

1.  The outstanding local diff for `result_table.tsx`, if still needed.
2.  Current local working-tree status and diffs (without modifying
    them).
3.  Migration history and relevant migration SQL.
4.  Assessment component/template management workflow.
5.  Full result calculation and score-source relationships.
6.  Report access/navigation and existing report layout.
7.  Any dependencies or constraints that affect a coherent V2 data
    model.

Then present a concise architecture and implementation sequence. Do not
start destructive database work.

## 8. Database safety and cleanup

Database cleanup is a separate later task, never an incidental part of
the overhaul.

Before any deletion:

-   Inspect all relevant Prisma relations, foreign keys and affected
    tables.
-   Identify only the specifically approved obsolete Results Compilation
    test records.
-   Preserve CBT examinations, attempts, submitted answers and results.
-   Preserve students, classes, subjects, schools, teachers and academic
    sessions.
-   Preserve grading scales, assessment templates/plans and required
    configuration.
-   Produce a read-only deletion preview with record counts and
    ownership details.
-   Obtain explicit user approval after showing the preview.
-   Execute only the approved scope in a transaction.
-   Verify the preserved CBT data afterward.

Never run `prisma migrate reset`, truncate tables indiscriminately, or
delete broad categories of records.

## 9. Recommended roadmap

Proceed in this order, adjusting only when the audit proves a dependency
requires it:

1.  Complete read-only inspection of current local changes and protect
    them.
2.  Inspect all relevant Prisma models, constraints, indexes and
    migrations.
3.  Map current assessment template/component/configuration workflows.
4.  Map manual score, CBT score and external-import data paths.
5.  Map current result calculation, grading, statistics, ranking and
    finalization.
6.  Map report layout, report access and historical retrieval.
7.  Propose the coherent V2 schema and migration strategy.
8.  Obtain user agreement on the architecture before risky schema
    changes.
9.  Implement flexible assessment-plan/configuration support.
10. Integrate one authoritative score-source pathway with conflict
    detection and provenance.
11. Update calculation to be configuration-driven and historically
    reproducible.
12. Verify totals, weights, percentages, grading, averages and
    competition rankings.
13. Implement/verify draft validation and result finalization.
14. Update the existing report layout to show Test 1, Test 2,
    Assignment, Class Activities and Exam.
15. Verify Exam combines Objective + Theory, or Theory alone when
    Objective is absent.
16. Add/verify class averages and historical report-centre access for
    any class/student.
17. Verify external SQL-imported scores appear through the normal
    workflow.
18. Verify generated report against the existing public PDF reference.
19. Prepare a controlled cleanup preview only when
    requested/appropriate.
20. Obtain explicit approval before any cleanup.

## 10. Communication and verification

At each checkpoint, report:

-   What was inspected or changed.
-   Exact files/models/actions involved.
-   What was verified and how.
-   Any unresolved assumptions or blockers.
-   The single next action.

Do not overstate test coverage. Distinguish clearly between:

-   Read-only inspection
-   Proposed design
-   Code changed
-   Typecheck/build/test result
-   Database change
-   User-approved destructive action

The guiding principle is: **one coherent V2 system, one authoritative
assessment configuration, one authoritative score pathway, reproducible
results, and the existing report design preserved.**
