---
name: YieldMax
description: A yield agent for one Solana wallet, presented as a live race broadcast timing tower.
colors:
  ink: "#0e0e10"
  panel: "#161618"
  panel-alt: "#19191c"
  panel-2: "#202024"
  rule: "#2a2a2f"
  best: "#2b2b31"
  chalk: "#f5f5f6"
  chalk-2: "#a1a1a8"
  chalk-3: "#84848c"
  best-ink: "#f5f5f6"
  gain: "#2be37a"
  caution: "#ffd23f"
  danger: "#ff4d5e"
  gloss-top: "#1c1c20"
  gloss-mid: "#141416"
  gloss-floor: "#121214"
  lit-tip: "#c9ffe0"
typography:
  display-wide:
    fontFamily: "Archivo, ui-sans-serif, sans-serif"
    fontSize: "clamp(32px, 4.2vw, 56px)"
    fontWeight: 800
    lineHeight: 1.02
    letterSpacing: "-0.02em"
    fontVariation: "'wdth' 112"
  display:
    fontFamily: "Archivo, ui-sans-serif, sans-serif"
    fontSize: "26px"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.005em"
    fontVariation: "'wdth' 70"
    fontFeature: "'tnum' 1"
  headline:
    fontFamily: "Archivo, ui-sans-serif, sans-serif"
    fontSize: "clamp(28px, 3.4vw, 44px)"
    fontWeight: 600
    lineHeight: 1.08
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Archivo, ui-sans-serif, sans-serif"
    fontSize: "18px"
    fontWeight: 800
    lineHeight: 1.25
    letterSpacing: "-0.02em"
    fontVariation: "'wdth' 112"
  body:
    fontFamily: "Archivo, ui-sans-serif, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.43
    fontFeature: "'tnum' 1, 'cv01' 1"
  label:
    fontFamily: "Archivo, ui-sans-serif, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "0.04em"
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.43
rounded:
  sm: "4.8px"
  md: "6.4px"
  lg: "8px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  2xl: "24px"
  3xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.chalk}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "0 10px"
    height: "32px"
  button-raised:
    backgroundColor: "{colors.panel-2}"
    textColor: "{colors.chalk}"
    rounded: "{rounded.lg}"
    padding: "0 16px"
    height: "36px"
  button-raised-hover:
    backgroundColor: "{colors.best}"
  button-outline:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.chalk}"
    rounded: "{rounded.lg}"
    padding: "0 10px"
    height: "32px"
  button-ghost:
    textColor: "{colors.chalk}"
    rounded: "{rounded.md}"
    padding: "0 10px"
    height: "28px"
  input-address:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.chalk}"
    typography: "{typography.mono}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "36px"
  input-address-header:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.chalk}"
    typography: "{typography.mono}"
    rounded: "{rounded.full}"
    padding: "0 16px"
    height: "36px"
  header:
    textColor: "{colors.chalk}"
    padding: "12px 24px"
  live-strip:
    backgroundColor: "{colors.panel-2}"
    textColor: "{colors.chalk}"
    padding: "10px 20px"
  tower-panel:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.chalk}"
    rounded: "{rounded.lg}"
  tower-row:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.chalk}"
    padding: "16px 20px"
  tower-row-alt:
    backgroundColor: "{colors.panel-alt}"
  tower-row-open:
    backgroundColor: "{colors.panel-2}"
  chip-best-line:
    textColor: "{colors.gain}"
    typography: "{typography.label}"
    padding: "2px 8px"
  chip-position-leader:
    backgroundColor: "{colors.gain}"
    textColor: "{colors.ink}"
    size: "40px x 28px"
  chip-position:
    backgroundColor: "{colors.best}"
    textColor: "{colors.chalk}"
    size: "40px x 28px"
  chip-position-list:
    backgroundColor: "{colors.best}"
    textColor: "{colors.chalk}"
    size: "36px x 24px"
  chip-risk-low:
    textColor: "{colors.gain}"
    typography: "{typography.label}"
    padding: "2px 8px"
  chip-risk-medium:
    textColor: "{colors.caution}"
    typography: "{typography.label}"
    padding: "2px 8px"
  chip-risk-high:
    textColor: "{colors.danger}"
    typography: "{typography.label}"
    padding: "2px 8px"
  chip-sample:
    backgroundColor: "{colors.panel-2}"
    textColor: "{colors.chalk}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  sign-card:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.chalk}"
    rounded: "{rounded.lg}"
    padding: "16px"
---

# Design System: YieldMax

## Overview

**Creative North Star: "The Timing Tower"**

YieldMax reads a wallet the way a race broadcast reads a field. Each token is a car on the tower: ranked rows with angled position chips, condensed heavy numerals, a sector bar sweeping out each line's yield, and one green "best line", lit as a bar brightening toward a pale-mint tip, that the eye finds before anything else. Money that could be earning is shown as a live clock ticking up in green inside a raised grey timing strip across the top of the tower.

The world is one neutral near-black, with no brand hue. The ground is `ink`; every surface above it is a step or a gradient of that same grey, and cards are a vertical gradient of the background with a faint top highlight rather than a separate colour. Colour appears only where there is data to read: green for yield and the best line, yellow for caution, red for danger. Expression lives in the width axis of Archivo (wide for names and headlines, condensed for numerals), the angled cut of the race chips, and the colour of the data itself.

Density is that of an operating tool: rows at 14px body text, numbers set tabular everywhere, labels kept small and quiet so the figures carry the screen.

**Key Characteristics:**
- One neutral near-black world (`ink`, `panel`, `panel-alt`, `panel-2`, `rule`, `best`); no brand hue anywhere.
- Cards are a gradient of the background (`gloss-panel`), top-lit by a 6% white inset line; no coloured shadow.
- Colour only on data: green gain and the best line, yellow caution, red danger, always carried by a text label.
- Chalk white (`best-ink`) is the interaction colour: focus, caret, the active tab and selection.
- Archivo on the width axis: 112% wide for names and headlines, 70% condensed heavy for every rate and dollar figure.
- Angled-cut race chips (position, best line, risk); pills for the sample-wallet tag and header controls.
- Motion as broadcast graphics: rows slide into position in order, sector bars sweep once, the best chip glints once, the clock ticks.

## Colors

A single neutral near-black scale carrying three data colours, each with a narrow job.

### Primary
- **Pit-Lane Green** (`gain`, #2be37a): the one colour the world spends freely, and only on data: every yield rate, the best line's rate, its tinted "Best line" chip and its lit bar, the P1 position chip when that row holds the best line, P1 in opened-row lists, the ticking clock and the yearly figure, the live-strip dot, the brand dot (with a 3px `rgba(43,227,122,0.25)` halo), the busy agent dot, "Connected, can sign", confirmed transactions, Solscan links and links in agent replies, low-risk chips, and "earn" in the landing headline.

### Secondary
- **Caution Flag Yellow** (`caution`, #ffd23f): headline-only LP APRs (always with an asterisk and footnote), medium-risk chips, transaction warnings, and "risk" in the landing headline.
- **Danger Flag Red** (`danger`, #ff4d5e): high and very-high risk chips, invalid input borders, errors and failed steps.

### Neutral
- **Ground** (`ink`, #0e0e10): the page, the agent composer field, text on the green P1 chip, the recessed tower header strip (at 60%) and the sign card's detail block (at 50%).
- **Panel** (`panel`, #161618): the base fill of every card under its gradient, odd tower rows, chat bubbles, the sign card, the address field and header pills; the agent column sits on `panel` at 40%.
- **Panel Alt** (`panel-alt`, #19191c): even tower rows, a half step so rows read as timing-screen bands.
- **Panel Step** (`panel-2`, #202024): row hover and open rows, the expanded options list, the live strip, the sample-wallet pill, the "Try a sample wallet" button, skeleton blocks.
- **Raised Neutral** (`best`, #2b2b31): the raised grey of every position chip not holding the best line (tower and opened-row lists) and the hover of the "Try a sample wallet" button. The token keeps its historical name; it is grey, not an accent.
- **Rule** (`rule`, #2a2a2f): every border and divider, the empty sector-bar track, scrollbar thumbs.
- **Chalk** (`chalk`, #f5f5f6): primary text, the default and wallet button fills, the active mobile tab underline, text selection (at 22%).
- **Chalk as Interaction** (`best-ink`, #f5f5f6): the same white, named for its interaction job: focus outline and ring, the caret, input focus borders.
- **Chalk 2** (`chalk-2`, #a1a1a8): secondary text, metadata lines, column headers, the live-strip caption, inactive tabs, the "Open the full sample wallet" link.
- **Chalk 3** (`chalk-3`, #84848c): tertiary text: placeholders, fine print, traces, the idle agent dot, the header pill's focus border.

### Gradient Stops
- **Gloss Top / Mid / Floor** (`gloss-top` #1c1c20, `gloss-mid` #141416, `gloss-floor` #121214): the three stops of the card gradient, one step above and below `panel`.
- **Lit Tip** (`lit-tip`, #c9ffe0): the pale-mint leading tip of the best line's bar.

### Named Rules
**The Colour Is Data Rule.** There is no brand hue. Chrome (header, buttons, tabs, chips that are not data, strips, cards) is grey and white; green, yellow and red appear only on figures, flags and states the user reads.

**The One Leader Rule.** Of all the green, the best line is singled out once per view (the highest low-risk safer option across the wallet): its tinted chip, its lit bar, and a green P1 chip only when its row holds that line. Every other tower position chip is raised grey. In an opened row's ranked list, P1 is green and the rest raised grey.

**The Flag Needs Words Rule.** A risk colour never appears alone: every risk chip carries its text label inside it ("Low risk", "High risk"), and every caution-yellow APR carries an asterisk tied to a footnote.

## Typography

**Display Font:** Archivo (variable, with the `wdth` axis), falling back to ui-sans-serif
**Body Font:** Archivo at normal width
**Label/Mono Font:** JetBrains Mono, for wallet addresses and the agent's tool trace

**Character:** One family stretched two ways. Wide heavy Archivo speaks for names and the landing headline like broadcast lower-thirds; condensed heavy Archivo turns every number into a timing-screen figure. The body is set with tabular numerals globally so columns of figures align without per-element work.

### Hierarchy
- **Display Wide** (800, 112% width, clamp(32px, 4.2vw, 56px), 1.02): the landing headline only. Scaled down to 18px for token symbols in tower rows and the brand wordmark, and 16px for the agent panel title.
- **Display** (800, 70% width, tabular): every rate and dollar figure. 26px for tower rates, 20px for row balances, 24px for the live clock, 14px for position chips and the strip's day and month figures, 18px for rates inside an opened row, 1.25em inline for the yearly figure in the race sentence.
- **Headline** (600, clamp(28px, 3.4vw, 44px), 1.08, -0.02em): the idle-money sentence above the tower, max 24ch. The compact variant beside the landing hero runs clamp(22px, 2.4vw, 30px).
- **Body** (400, 14px): rows, panels, the agent conversation. Supporting paragraphs cap at 52ch to 68ch.
- **Label** (600, 11px): tower column headers (uppercase, 0.04em), and the text of best-line and risk chips (sentence case). The live strip's "Live" bug is 12px semibold uppercase at 0.06em. Elsewhere small text is 12px sentence case in `chalk-2`.
- **Mono** (JetBrains Mono, 14px; 12px in meta lines, 11px in traces): addresses typed or shown, endpoint traces.

### Named Rules
**The Numbers Run Condensed Rule.** Any figure the user compares (APY, USD value, the clock, positions) is set in the condensed display style. Prose never is.

**The Wide Means Name Rule.** The wide cut is reserved for identity: the brand, token symbols, the landing headline, panel titles.

## Layout

The app is a full-height shell: a transparent header on the `ink` ground (no band, no shadow), then a two-column grid on large screens (the tower in a flexible left column, the agent in a fixed 420px right column separated by a `rule` border). Below the `lg` breakpoint the columns collapse into Wallet and Agent tabs: a two-column tab strip, 44px tall, over a `rule` bottom border, with the active tab in chalk and marked by a 2px chalk inset underline. Each column scrolls independently.

The tower page pads 16px on mobile and 32px from `md`, with 32px between its blocks (meta line, race sentence, tower, footnotes). The tower is a five-column grid at `md` (token, balance, safer option, higher yield, chevron) with 24px column gaps and 16px/20px row padding; below `md` it reflows to name and balance on one line with each option cell spanning full width beneath.

The landing is a two-column grid inside a 1280px container from `lg` (hero at 0.9fr, live sample preview at 1.1fr, 56px gap, top-aligned), stacking to one column with a 48px gap below it; it pads 24px horizontally and 40px to 64px vertically. Below `lg` the sample chip and live strip sit directly under the headline (8px apart), and the tower preview drops its own strip so the clock appears once. The spacing rhythm runs on a 4px base: 4, 8, 12, 16, 20, 24, 32.

## Elevation & Depth

Depth is tonal and drawn from the background itself. `ink` is the ground; cards are a vertical gradient of that ground, a step lighter at the top and settling toward it at the bottom, lit by a single faint white line along their top edge. Inside cards, rows step `panel` / `panel-alt`, rising to `panel-2` on hover and when open; the tower's column header is recessed to `ink` at 60%. There are no coloured shadows and no outer drop shadows anywhere.

### Shadow Vocabulary
- **Panel Gradient** (`gloss-panel`: `background-color: var(--panel)`; `background-image: linear-gradient(180deg, #1c1c20 0%, #141416 55%, #121214 100%)`; `box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06)`): the tower container, in the app, the landing preview and the mobile landing strip.
- **Strip Gloss** (`gloss-band`: `background-image: linear-gradient(180deg, rgba(255, 255, 255, 0.06) 0%, rgba(255, 255, 255, 0) 100%)`; `box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08)`): the live strip, over `panel-2`.
- **Lit Bar** (`lit-bar`: `background-image: linear-gradient(90deg, color-mix(in oklab, var(--gain) 55%, var(--ink)) 0%, var(--gain) 85%, #c9ffe0 100%)`): the best line's sector bar only, green brightening to a pale-mint tip. Not a shadow; it lives here because it replaces a glow.
- **Best Sheen** (`best-chip`: a 100deg band of `color-mix(in oklab, white 35%, transparent)` swept once): the "Best line" chip only.
- **Signal Halo** (`box-shadow: 0 0 0 3px rgba(43,227,122,0.25)`): the green brand dot.
- **Tab Underline** (`box-shadow: inset 0 -2px 0 var(--color-chalk)`): the active mobile tab.
- **Focus** (`outline: 2px solid var(--best-ink); outline-offset: 2px`): every focusable element.

### Named Rules
**The Card Is The Ground Rule.** A card is a gradient of the background (#1c1c20 to #141416 to #121214 over `panel`) with a 6% white top line, never a new hue and never an outer shadow. Ordinary surfaces (chat bubbles, the sign card, the options list) rise by one tonal step instead.

**The Light Is White Rule.** Every highlight in the system is white at low alpha (6% and 8% inset lines, 35% sheen) or the data colour's own gradient. No coloured glows: the best line is lit by the Lit Bar alone.

**The Beam Waits For You Rule.** The animated green-to-chalk border beam appears only on the transaction card while it waits for a signature.

## Shapes

Containers are gently rounded; race chips are cut; header controls are pills. The base radius is 8px (`lg`) for containers and buttons, 6.4px (`md`) for inputs and small buttons. Position, best-line and risk chips are parallelograms cut by `clip-path: polygon(6px 0, 100% 0, calc(100% - 6px) 100%, 0 100%)`, with no radius. The sample-wallet tag and the header's address field and View button are fully rounded pills. Sector bars and their tracks are 4px tall fully rounded strips, scaled on a log axis so a 6% stake and a 200% pool both read on the same track. Status dots are 8px circles. The tower is one bordered, clipped container; rows inside it are divided by `rule` lines and alternate tone, not separated into cards.

### Named Rules
**The Angled Cut Rule.** Chips that rank or flag the race (position, best line, risk) use the 6px parallelogram cut. Tags and header controls are pills; containers, buttons and inputs keep their radius.

## Components

### Buttons
Compact and quiet; colour is spent on data, not on controls.
- **Shape:** gently rounded (8px), 32px tall by default, 36px large, 28px small.
- **Primary:** chalk fill with ink text, 14px medium; hovers to 80% opacity. Used for Deposit and Sign.
- **Raised:** `panel-2` fill with chalk text, 36px tall, 16px padding, hovering to `best`; the "Try a sample wallet" action on the landing.
- **Outline:** ink fill, `rule` border; hovers to `panel`. Used for View and Retry. In the header it becomes a `panel` pill with a `rule` border, hovering to `panel-2`.
- **Ghost:** no fill; hovers to `panel-2`. Used for Explain.
- **Focus:** a 2px chalk (`best-ink`) outline at 2px offset, plus a 3px ring at 50%. Pressed buttons nudge down 1px.
- **Wallet button:** the Solana adapter button restyled to match the primary: chalk fill, ink text, 36px tall, 6.4px radius, hovering to chalk mixed 12% toward green.

### Chips
- **Position (tower rows):** 40px by 28px cut chips with 14px condensed numerals; P1 is solid green with ink text only when its row holds the best line, otherwise every chip is raised grey (`best`) with chalk text.
- **Position (opened-row list):** 36px by 24px cut chips with 12px condensed numerals; P1 green with ink text, the rest raised grey with chalk text.
- **Best Line:** green at 15% with green 11px semibold text, 2px by 8px padding, cut; beside the best rate. Glints once on load.
- **Risk:** a filled cut chip tinted in its flag colour (`gain` at 15%, `caution` at 15%, `danger` at 10%) with the flag colour as text, holding a filled 12px flag icon and the label ("Low risk") in 11px semibold.
- **Sample wallet:** a `panel-2` pill with a 1px `rule` border, chalk 12px medium text, 2px by 10px padding; leads the meta line wherever the sample wallet is shown.

### Cards / Containers
- **Corner Style:** 8px.
- **Background:** the Panel Gradient for the tower; flat `panel` for the sign card and bubbles.
- **Shadow Strategy:** inset top highlight only; see the Card Is The Ground Rule.
- **Border:** 1px `rule`.
- **Internal Padding:** 16px for cards, 12px for recessed blocks.

### Inputs / Fields
- **Style:** `panel` fill (or `ink` in the agent composer, 40px tall), 1px `rule` border, 6.4px radius, 36px tall (44px on the landing), mono text with a sans placeholder in `chalk-3`. In the header the field is a `panel` pill padded 16px.
- **Focus:** border shifts to chalk (`best-ink`), or to `chalk-3` on the header pill; the caret is chalk.
- **Error:** border turns `danger` with a 12px danger message beneath, written as a plain fix.

### Navigation
A transparent header on the ground, 12px by 24px: the brand (8px green dot with its halo plus wide wordmark at 18px), the address pill, and the wallet button. No band, no fill, no shadow. On mobile the address field wraps to its own full-width line and the Wallet / Agent tab strip sits below the header.

### Agent Panel
A `panel` 40% column. Its header holds the wide 16px title with an 8px status dot (static `chalk-3` when idle, `gain` while working) and a 12px `chalk-2` status line. Suggested prompts are `rule`-bordered 6.4px boxes that hover to a `chalk-3` border on `panel`.

### Timing Tower (signature)
One bordered container with the Panel Gradient. At the top, the live strip (below); then a recessed header strip (`ink` at 60%) with uppercase column labels; then the rows, alternating `panel` and `panel-alt`. Each row: a cut position chip, token symbol in wide display with its name beneath, balance in condensed display, then two option cells. An option cell stacks the rate (condensed 26px; green, or yellow with an asterisk when headline-only), an optional "Best line" chip and a gap-to-leader figure ("+4.2 pts"), a 4px sector bar in the same colour (the Lit Bar for the best line), and a line with protocol name and risk chip. Rows hover and open to `panel-2`; the opened row reveals the full ranked options list. The landing shows a read-only three-row preview of the sample wallet's tower; while it loads, a `panel-2` skeleton holds its place.

### Live Strip (signature)
A raised grey timing strip (`panel-2` with Strip Gloss and a `rule` bottom border) across the top of the tower, 10px by 20px. Left to right: a "Live" bug (8px green dot, 12px semibold uppercase chalk), a 12px `chalk-2` caption ("Earned at that rate since you opened this page"), the accumulated earnings in 24px condensed green ticking at 10Hz (1Hz under reduced motion), and the day and month figures right-aligned in 14px condensed chalk. It is hidden when the low-risk yearly figure is under $1.

### Sign Card
A flat `panel` card, 8px radius, 16px padding, with an `ink` 50% detail block. While it waits for a signature, a 1.5px border beam runs from `gain` (#2be37a) to `chalk` (#f5f5f6) on a 7s loop.

### Motion
- **Tower in:** rows slide 10px from the left and fade from 35% over 420ms, `cubic-bezier(0.16, 1, 0.3, 1)`, staggered 70ms per row.
- **Sector sweep:** bars scale in from the left over 900ms on the same curve, 200ms after their row.
- **Best sheen:** a single white glint across the best chip, 1400ms, starting at 700ms.
- **Open and close:** rows and disclosures animate height over 200ms ease-out; chevrons rotate 180 degrees.
- **Status:** the agent dot is static; only the running-step spinner turns.
- **Reduced motion:** all animation and transition durations collapse to near zero and the clock ticks once per second.

## Do's and Don'ts

### Do:
- **Do** keep the world one neutral near-black: `ink` ground, cards as the #1c1c20 to #121214 gradient of it, rows stepping `panel` / `panel-alt` / `panel-2`.
- **Do** spend colour only on data: green for yield and the best line, yellow for caution, red for danger.
- **Do** single out one best line per view, and make P1 green only where its row holds that line; every other position chip is raised grey.
- **Do** set every compared figure (rate, balance, earnings, position) in the condensed heavy display style with tabular numerals.
- **Do** put every risk label inside its tinted flag chip, and give every headline-only APR an asterisk and footnote.
- **Do** use chalk white for focus, caret, selection and the active tab.
- **Do** keep source attribution visible wherever data is shown ("Data by CoinGecko API").
- **Do** honour reduced motion: rows, bars and sheen resolve instantly and the clock slows to 1Hz.

### Don't:
- **Don't** introduce a brand hue (violet, cobalt, magenta, cyan or any other) for chrome, bands, buttons or chips; the user rejected them all.
- **Don't** give the header a band, fill or shadow; it sits transparent on the ground.
- **Don't** put coloured shadows or glows on cards, strips or the best line; highlights are white at low alpha or the data colour's own gradient.
- **Don't** set rates or dollar values in the normal-width body style, or prose in the condensed cut.
- **Don't** put the border beam anywhere but the transaction card awaiting a signature.
- **Don't** let a flag colour stand alone without its label.
