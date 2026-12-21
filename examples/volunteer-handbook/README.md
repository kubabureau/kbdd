---
type: index
updated: 2026-11-30
---

# Volunteer handbook

This handbook is for the volunteers of Quillfield Tool Library. It tells you what to do on a shift, step by step. Read your role first, then the procedures that your role runs.

Quillfield is not a real place, and this library does not exist. This base is a demo of kbdd: everything in it is invented.

## Roles

- [Shift lead](roles/shift-lead.md): opens the shed, gives safety briefings, closes the shed.
- [Front desk](roles/front-desk.md): lends tools and checks them when they come back.
- [Repair bench](roles/repair-bench.md): repairs damaged tools.

## Procedures

- [Opening and closing](procedures/opening-and-closing.md)
- [Lending a tool](procedures/lending-a-tool.md)
- [Checking a returned tool](procedures/checking-a-returned-tool.md)
- [Safety briefing](procedures/safety-briefing.md)

## Why the rules are what they are

The handbook says how. The library's own base says why: its [decisions](library:decisions/decisions.md) and its [borrowing rules](library:policies/borrowing.md). If a procedure here seems strange, the reason is there.

## Who does what

The diagram comes from `.kbdd/data/graphs/shift.yaml`.

<!-- kbdd:begin id=shift -->
<!-- generated from .kbdd/data/graphs/shift.yaml by kbdd — edits inside this block are overwritten -->

```mermaid
flowchart LR
    subgraph roles["Roles"]
        direction LR
        lead["Shift lead"]
        desk["Front desk"]
        bench["Repair bench"]
    end
    subgraph procedures["Procedures"]
        direction LR
        open_close["Opening and closing"]
        lend["Lending a tool"]
        check["Checking a returned tool"]
        briefing["Safety briefing"]
    end
    lead -- "runs" --> open_close
    lead -- "gives" --> briefing
    desk -- "runs" --> lend
    desk -- "runs" --> check
    bench -- "takes damaged tools from" --> check
```

- [Shift lead](roles/shift-lead.md)
- [Front desk](roles/front-desk.md)
- [Repair bench](roles/repair-bench.md)
- [Opening and closing](procedures/opening-and-closing.md)
- [Lending a tool](procedures/lending-a-tool.md)
- [Checking a returned tool](procedures/checking-a-returned-tool.md)
- [Safety briefing](procedures/safety-briefing.md)

<!-- kbdd:end id=shift -->
