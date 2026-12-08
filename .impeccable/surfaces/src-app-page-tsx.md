---
version: 1
slug: "src-app-page-tsx"
primary_target: "src/app/page.tsx"
related_targets: ["src/components/Ledger.tsx","src/components/AgentPanel.tsx"]
---

Scope: the whole YieldMax web app (landing, wallet ledger, agent panel, sign card). Mode: Operate.
Audience: Solana DeFi holders with idle tokens; hackathon judges in a 3-minute demo. Task: see what each token could earn, at what risk, and act.
User steer: nothing from the old navy world is kept; the first feeling must be "money coming alive". Later steer (user, with a Uniswap screenshot as reference): no brand hue at all; one neutral dark background, cards as a gradient of that background, colour only on data, animation mainly on the landing page. Purple and five replacement hues (cobalt, magenta, cyan, black-and-white band) were rejected as too bright and flat.

## Direction contract

THESIS: Your wallet is a live race. Each token's yield options are ranked like a broadcast timing tower, the best line lights up green, and earnings tick like a race clock. Refuses the category default: flat grey cards with one blue accent; here the grey is the whole world and only data carries colour.

OWN-WORLD: Neutral near-black ground (#0E0E10); panels are a vertical gradient of that ground (#1C1C20 to #121214, base #161618) with a faint top highlight; rows step #161618 / #19191C, #202024 on hover and open; rules #2A2A2F; raised neutral #2B2B31 for chips, tabs and the live strip; white (#F5F5F6) for focus, caret and selection. No brand hue: the only colour is data. Mint-green (#2BE37A) for gains, earnings and the best line; yellow (#FFD23F) caution; red (#FF4D5E) danger. Archivo with the width axis: condensed heavy numerals for rates and money, wide for display and names, normal width for prose. Angled-cut position chips (P1 green when it holds the best line, the rest raised grey), gap-to-leader in APY, filled flag-colour risk chips with labels, sector-colour bars, gradient panels, the best line lit as a green bar brightening toward its tip (no coloured shadow glow).

STORY: The visitor sees idle money ticking into yield, scans which token has the fastest line, opens a row to see every option ranked with risk flags, asks the agent, and signs.

FIRST VIEWPORT: Transparent header with the wordmark and its green dot, a pill address field, and Connect. Below, the idle-money sentence with the yearly figure; the live earnings clock is a raised grey timing strip across the top of the tower. The landing shows the sample wallet's live tower and clock beside the headline. Then the timing tower: one row per token, best option in green and gap to the higher-yield line, risk flag chips. Agent panel in a right column on desktop; Wallet and Agent tabs on mobile. Primary action: open a row or ask the agent.

FORM: Live race broadcast timing graphics; candidate 7 of 7; seed:bb380fe1000b05c7. Signature move: the timing tower with green best-line sector colouring and a live earnings clock. Motion grammar: the yearly figure rolls in once, rows slide into position in order, sector bars sweep once, the Best-line chip sheens once, the clock ticks every 100ms (1s under reduced motion).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
