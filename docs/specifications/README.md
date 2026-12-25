# Specifications

This folder contains detailed, task-specific descriptions. The AI should open only the specification relevant to the current task instead of loading every specification for every session.

## Status labels

- **Draft:** being prepared; not approved.
- **Under Review:** waiting for owner/stakeholder review.
- **Approved:** reviewed and approved; implementation may use it as the baseline.
- **Changed:** needs revision because a requirement or workflow changed.
- **Superseded:** replaced by a newer specification.

## How to create a module specification

1. Start with `requirements-register.md` and assign stable IDs to requirements.
2. Copy `module-spec-template.md` for a feature or module that is ready for detailed design.
3. Link each requirement to acceptance criteria and test cases.
4. Mark unknown behavior as an open question. Do not invent a business rule to fill a gap.
5. Ask the owner/stakeholder to review it before treating it as approved.
6. Update the requirements register and `docs/PLAN.md` when the approved scope changes.

Keep module specifications focused. Avoid creating large documents for features that are not yet in scope.
