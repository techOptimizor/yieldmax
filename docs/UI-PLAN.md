# YieldMax — UI redesign plan

Sources applied: Anthropic **frontend-design** skill (plan → review → build, one bold move), **Impeccable** (Operate-mode rules, refuse-list, critique/audit), **Magic UI** (used sparingly, only where motion explains something).

---

## 1. What's wrong today (critique of the current screen)

| Problem | Rule it breaks |
|---|---|
| Pick cards nested inside holding cards; every block is the same rounded card with the same border | Impeccable: nested cards are always wrong; frontend-design: avoid the SaaS card kit |
| "SAFER PICK", "HIGHER YIELD" all-caps labels; "Wallet value / $106.0k" big-number-small-label | Banned kicker labels and hero-metric template |
| Near-black `#0b0d12` + one periwinkle accent | Named "tell" in frontend-design |
| 205% shown in the same big green as 5.70% | Misleading: a headline LP APR is presented as if it were earned yield |
| Unicode `→` and `↗` as icons; mono font as decoration on the address | Glyphs as icons; monospace as costume |
| Long names wrap ("Meteora DLMM · SOL-USDC · 0.04% fee · bin 4") | Scanability: data is not in columns |
| Tokens with no yield (CAT: 0 options) get the same weight as SOL | Hierarchy: the eye goes to dead ends |
| On narrow screens the agent drops below the whole portfolio | The core feature (the agent) is hidden |
| Tool calls show raw JSON; no sense of the agent working step by step | Agent track: "acts on its own, grounded" isn't visible |
| No empty-state path for judges without a wallet | Empty states should invite action |

## 2. Subject and direction

**Product:** a yield desk for one Solana wallet. **User:** a DeFi holder with idle tokens who already uses Merkl on EVM. **Primary job:** "what should my idle tokens be doing, and is it safe?"

**Vernacular:** a private-bank statement crossed with a trading desk blotter: rows of positions, columns of numbers, a banker's note in the margin. Not a crypto casino (no neon, no glow, no gradient text).

**The one bold move:** the **idle-money sentence** at the top of the ledger, which states in plain words what this wallet could earn:

> Your **$106,040** is sitting idle. At low risk it could earn about **$6,040 a year**.

This is the product's unique insight (only YieldMax computes it), set as a sentence, not a stat tile. It counts up once when the scan finishes. That is the only non-user-triggered motion on the page.

Everything else stays quiet and tabular.

## 3. Palette (6 named colors)

| Name | Hex | Role |
|---|---|---|
| Abyss | `#0F1C2E` | page background (deep navy, deliberately not near-black) |
| Harbor | `#172A42` | raised surfaces: agent panel, expanded row, tx card |
| Tideline | `#2B4262` | borders and dividers (dividers separate rows, nothing decorative) |
| Foam | `#EAF0F7` | primary text |
| Kelp | `#5BD6A8` | earned/net yield, safe, success |
| Coral | `#FF8B6A` | risk, warnings, headline-only APRs |

Secondary text = Foam at 62% on Abyss (tinted from the surface, not gray). Risk scale uses Kelp → Coral, not a rainbow. Text selection, caret, focus ring and scrollbars are themed from this palette.

## 4. Type

- **IBM Plex Sans** for all UI. Weights 400/500/600. Tabular numerals everywhere numbers line up.
- **IBM Plex Mono** only for data that is literally code-like: wallet addresses, mint addresses, tool names in the agent timeline.
- Scale: 13 / 14 / 16 / 20 / 28 px. The idle-money sentence is the only 28px text. Sentence case everywhere, no all-caps.

## 5. Layout

### Desktop (≥ 1024px)

```
┌───────────────────────────────────────────────────────────────────────────────┐
│ YieldMax     [ Paste a Solana address…            ] [View]   [Connect wallet] │
├──────────────────────────────────────────────────────┬────────────────────────┤
│ 86xC…2MMY · view only · updated 12s ago   (refresh)  │  Agent                 │
│                                                      │                        │
│ Your $106,040 is sitting idle. At low risk it could  │  you: where can my     │
│ earn about $6,040 a year.                            │  tokens earn?          │
│                                                      │                        │
│ Token      Held          Safe yield       Higher yield│  ◦ Read holdings  ✓   │
│ ─────────────────────────────────────────────────────│  ◦ Scan 98 pools  ✓   │
│ SOL   1,716.11  $103.8k  INF staking 5.70%  Meteora   │  ◦ Check BONK risk ✓  │
│                          low risk · 1-click  SOL-USDC │                        │
│                                              205%*    │  YieldMax: Your SOL…  │
│ ▾ (expanded row)                                      │  (cited answer)       │
│   Options for SOL: 95                                 │                        │
│   ┌ option list: name · APY · net est. · TVL · risk ┐ │  ┌ Ready to sign ────┐ │
│   │ headline vs net bar for LPs                     │ │  │ 10 SOL → JupSOL   │ │
│   │ [Explain] [Deposit]                             │ │  │ [Simulate & sign] │ │
│   └─────────────────────────────────────────────────┘ │  └───────────────────┘ │
│ BONK  397.6M    $766     —                Meteora 146%*│                        │
│ ─────────────────────────────────────────────────────│  [ Ask YieldMax…   ] ⏎ │
│ Not earning anywhere yet (3): CAT, …  (collapsed)     │                        │
│ * headline fee APR before impermanent loss            │                        │
│ Data by CoinGecko API · DefiLlama · Meteora           │                        │
└──────────────────────────────────────────────────────┴────────────────────────┘
```

- The ledger is a **table**, not cards. A row expands in place (user-triggered motion shows what opened). No modals.
- Higher-yield LP APRs are shown in Coral with an asterisk and "net est." once the agent has analyzed them: headline vs net is the honest core of the product.
- Agent panel is a fixed column, always visible.

### Mobile (< 1024px)

Segmented control at the top: **Wallet | Agent**. Ledger rows become two-line rows (token + safe yield on line 1, held + higher yield on line 2). The sign card pins above the input.

### Empty state (no wallet)

One sentence of value, the address field, Connect, and **Try a sample wallet** (for judges). No feature grid.

## 6. Agent panel

- Each tool call is a **timeline step** in plain words ("Scanned 98 pools for SOL", "Checked BONK security on CoinGecko") with a status icon; raw JSON is behind a disclosure.
- Answers render markdown with tables; citations appear as small source chips under the answer.
- The **Ready to sign** card is the one place with extra emphasis: a Magic UI **border-beam** runs while it waits for a signature and stops when it's signed. It marks the only moment that needs the user.

## 7. Motion budget

| Moment | Effect | Trigger |
|---|---|---|
| Scan finishes | idle-money sentence counts up (Magic UI number-ticker) | once per scan |
| Row expand / collapse | height + opacity, 180ms ease-out | user |
| Agent steps | each step fades in as it starts | agent activity |
| Ready to sign | border-beam | waiting for signature |

Everything respects `prefers-reduced-motion`. No shimmer buttons, sparkles, marquees or animated gradients.

## 8. Components and libraries

- **shadcn/ui** init (Tailwind v4): base utilities, plus `button`, `tooltip`, `tabs`, `collapsible`.
- **Magic UI** via the shadcn registry: `@magicui/number-ticker`, `@magicui/border-beam`. Nothing else.
- **lucide-react** for icons (replaces unicode glyphs).
- **Impeccable**: run `critique` and `audit` (plus `npx impeccable detect http://localhost:3000`) after the build, then fix P0/P1 findings.

## 9. Build order

1. Foundations: palette tokens, Plex fonts, themed selection/scroll/focus, shadcn + lucide.
2. Shell: header, desktop split, mobile Wallet/Agent tabs.
3. Ledger: idle-money sentence, table rows, dead-end tokens collapsed, headline-APR asterisk.
4. Expanded row: full option list, headline vs net, risk factors, Explain / Deposit.
5. Agent panel: timeline steps, source chips, sign card with border-beam.
6. States: empty with sample wallet, loading skeleton rows, errors that say how to recover.
7. Critique and audit with Impeccable at 375px and 1440px, fix, then remove one element.

## 10. Review pass (frontend-design step 2)

Checked the plan against generic defaults and changed:
- Dropped a "total value" stat tile → replaced with the idle-money sentence (hero-metric template).
- Dropped a near-black + mint scheme → deep navy with Kelp/Coral, so risk vs reward reads at a glance.
- Dropped shimmer button and animated gradient text from Magic UI → one border-beam where it carries meaning.
- Dropped card grid for picks → table columns, because users compare numbers across tokens.
