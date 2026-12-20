# Changelog

All notable changes to this project are recorded here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this
project uses [Semantic Versioning](https://semver.org/):

- **MAJOR** (2.0.0): breaking changes.
- **MINOR** (1.1.0): new features that do not break existing behaviour.
- **PATCH** (1.0.1): bug fixes and security fixes only.

See `RELEASING.md` for how to cut a release.

## [Unreleased]

### Added
- Student term report redesign: one A4 portrait page, a six-column performance
  table (Subject, CA, Exam Score, Average, Grade, Position), a reserved passport
  photo slot, a performance summary, a compact grading key, and blank remark
  and signature areas.
- Mobile-first screen layout for the term report, with a separate print/PDF
  layout.
- Printed notes on the report for any saved component that cannot be safely
  placed in CA or Exam (custom components with no CA/Exam designation, or
  components edited or deleted after calculation). These are never silently
  dropped.
- School report accent colour: a setting in the school profile, with a database
  field and migration, applied to the term report.

### Changed
- Term report data is read from the saved result snapshots only. Nothing is
  recalculated for display.
- Replaced the old landscape, two-page report styles in `app/globals.css`.

### Planned (not yet started)
- Security hardening from the codebase evaluation (per-action authorization
  audit, login rate limiting). Ship these as patch releases.
- Installable PWA, offline-tolerant exams and offline score entry.

## [1.0.0] - 2026-12-19

### Added
- Baseline release of the existing application (commit `c9db2a6`, "v1 close"),
  versioned retroactively. It includes school, class, subject and student
  management, assessment components, CBT exams, manual score entry, term results
  compilation and finalization, and grading scales.

[Unreleased]: https://github.com/isBeo/cbt_schools/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/isBeo/cbt_schools/releases/tag/v1.0.0
