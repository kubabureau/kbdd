---
type: policy
updated: 2025-10-12
---

# Borrowing

These are the rules a member follows to borrow a tool. Each rule comes from a decision, and the decision says why.

## The rules

- Only members borrow tools ([D-001](../decisions/D-001-lend-only-to-members.md)).
- A member books a tool online, or by phone, before the pick-up ([D-005](../decisions/D-005-online-booking.md)).
- A loan lasts seven days, with one renewal if nobody waits for the tool ([D-003](../decisions/D-003-a-loan-lasts-seven-days.md)).
- A member has at most three tools at one time.
- A member borrows a power tool only after a safety briefing ([D-006](../decisions/D-006-power-tools-need-a-safety-briefing.md)).

The front desk applies these rules as described in [lending a tool](handbook:procedures/lending-a-tool.md).

## The life of a loan

The diagram comes from `.kbdd/data/graphs/loan.yaml`. Edit the YAML, not the block: `kbdd build` writes the block again.

<!-- kbdd:begin id=loan -->
<!-- generated from .kbdd/data/graphs/loan.yaml by kbdd — edits inside this block are overwritten -->

```mermaid
flowchart TD
    subgraph member["The member"]
        direction LR
        book["Book online"]
        use["Use for seven days"]
    end
    subgraph desk["The front desk"]
        direction LR
        briefing["Safety briefing, first power tool only"]
        pickup["Pick up"]
        late["Reminder and phone call"]
        return["Return and check"]
        shelf["Back on the shelf"]
    end
    subgraph bench["The repair bench"]
        direction LR
        repair["Repair"]
    end
    book --> pickup
    book -- "power tool" --> briefing
    briefing --> pickup
    pickup --> use
    use --> return
    use -- "day 8" --> late
    late --> return
    return -- "no damage" --> shelf
    return -- "damaged" --> repair
    repair --> shelf
```

- [Book online](../decisions/D-005-online-booking.md)
- [Safety briefing, first power tool only](../decisions/D-006-power-tools-need-a-safety-briefing.md)
- [Pick up](borrowing.md)
- [Use for seven days](../decisions/D-003-a-loan-lasts-seven-days.md)
- [Reminder and phone call](late-returns.md)
- [Return and check](damage-and-repair.md)

<!-- kbdd:end id=loan -->
