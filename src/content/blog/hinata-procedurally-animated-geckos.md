---
author: Piyush Tiwari
pubDatetime: 2026-12-24T09:30:00Z
title: "hinata: Building Procedurally Animated Geckos with a Spine, Two-Bone IK and a Tiny State Machine"
slug: hinata-procedurally-animated-geckos
featured: false
draft: false
tags:
  - procedural-animation
  - creative-coding
  - typescript
  - canvas
  - inverse-kinematics
description: "How I built hinata, a patch of sunlit rock full of geckos that animate themselves: no sprites or keyframes, just a state machine, a constrained spine, planted feet and two-bone IK."
---

**Live:** [hinata.piyushtiwari.engineer](https://hinata.piyushtiwari.engineer) · **Code:** [github.com/webbedpiyush/hinata](https://github.com/webbedpiyush/hinata)

![hinata during the day: six geckos basking and hunting on a sunlit rock](/assets/hinata-day.jpg)

## TL;DR

I built **hinata** (陽向, "a sunny spot"), a little patch of sun-warmed sandstone full of geckos that animate themselves:

- There are **no sprites, keyframes or recorded clips**. Every pose is computed while the page runs.
- Each gecko is a **24-node spine** pulled along by its snout, with **four legs** whose feet stay planted until they have to step.
- A **small state machine** decides what each gecko wants: bask, look around, freeze, stroll, dart, flee, stalk or lunge.
- You can drop flies for them to hunt, spook them, add more, and switch to **night**, when their eyes glow and fireflies come out.
- It is plain **TypeScript and Canvas 2D** with no dependencies at runtime. It runs on phones, and it is deployed on **Cloudflare Workers**.

This write-up covers the architecture, how each layer works, the math behind the legs, the bugs that took the longest, and what I learned.

---

## Why I Built This

I saw a procedurally animated koi pond on r/SideProject ([nagomi](https://github.com/msk1039/nagomi), and its companion [oddly-alive](https://github.com/msk1039/oddly-alive), both by msk1039) and could not stop watching it. A fish is a lovely first subject because it is basically a spine: the head leads and the body follows.

I wanted to try the same idea on an animal that is harder to fake:

1. **Legs.** A fish never has to put a foot down. A lizard does, four times per stride, and sliding feet are the first thing your eye catches.
2. **Stillness.** Geckos spend most of their time doing nothing, then move all at once. That stop-start rhythm is hard to get right with smooth motion alone.
3. **A reason to move.** Geckos are cold-blooded, so sunlight is a natural motivation: they chase warm spots, and they hunt.

The goal was something you could leave open in a tab and keep noticing new things in:

- **Nothing loops.** The inputs never repeat exactly, so the motion never repeats either.
- **Everything is physical.** Feet do not slide and bodies do not pass through each other.
- **It works anywhere**, from a wide desktop to a phone held upright.

---

## Table of contents

## Product Overview

hinata has three things to do, and they all fit in one small panel.

### 1) Watch

Six geckos (more on a big screen) live on a rock lit through a canopy. Sun patches drift slowly across the stone. Geckos bask in the warm spots, wander off when the shade reaches them, turn their heads, freeze, and dash. There are five colour morphs: leopard, day gecko, tokay, crested and sand.

### 2) Interact

- **Tap the rock** to release a fly. Nearby geckos notice it, stalk it like cats, and lunge with a tongue flick.
- **Tap a gecko** to spook it, or press **startle** to scare them all.
- **− / +** changes how many there are, from 1 to 16.
- On a keyboard: `space` startle, `[` `]` count, `N` day/night, `D` skeleton view, `H` hide the panel, `R` reset.

### 3) Night

At night the rock turns moonlit blue, flies become pale moths, fireflies blink in uneven pulses, and the geckos' eyes catch the light. Most geckos are nocturnal, so they bask less and roam more.

![hinata at night: moonlit rock, glowing eyes and fireflies](/assets/hinata-night.jpg)

---

## System Architecture

![hinata architecture: behaviour, locomotion, body and drawing layers](/assets/hinata-overview.png)

Every frame runs four layers in order, and each one answers a single question:

| Layer | Question | Files |
| --- | --- | --- |
| Behaviour | What does the gecko want? | `behavior.ts`, `colony.ts` |
| Locomotion | Where does the snout go? | `colony.ts` |
| Body | Where is every part of the body? | `spine.ts`, `legs.ts`, `ik.ts`, `collision.ts` |
| Drawing | What pixels show that pose? | `gecko-renderer.ts`, `rock.ts`, `scene.ts`, `night.ts` |

Only the snout is steered. Everything else follows it.

### Stack

- **Language:** TypeScript, with no framework and no runtime dependencies
- **Rendering:** Canvas 2D, drawn into a buffer at twice the world size and scaled up with nearest-neighbour filtering for a crisp look
- **Build and tests:** Vite and Vitest (38 tests)
- **Hosting:** Cloudflare Workers static assets, on a custom domain

---

## What Makes It Feel "Alive"

Two small decisions underpin everything else.

### A fixed timestep

The simulation runs at exactly **120 updates per second**, whatever the display does. Each displayed frame runs as many fixed steps as the elapsed time needs:

```ts
accumulator += Math.min(frameTime, 0.1); // never try to catch up more than 100 ms
while (accumulator >= FIXED_DT) {
  colony.update(FIXED_DT); // FIXED_DT = 1 / 120
  accumulator -= FIXED_DT;
}
render();
```

A 60 Hz laptop and a 120 Hz phone produce the same motion, and a background tab does not wake up to a huge jump.

### Seeded randomness

Every gecko owns its own `xorshift32` random number generator, seeded from the world seed. A reset rebuilds exactly the same colony. That makes the tests reliable, and it means a bug I saw once can be replayed.

---

## Behaviour Engineering: Turning Random Into Lizard-Like

A gecko is always in one of eight states. When the state's timer runs out, it picks the next one with weighted odds:

| State | Moves? | Duration | What you see |
| --- | --- | --- | --- |
| `bask` | no | 3.5–10 s | Lies still in the sun, tail curled |
| `look` | no | 1–2.8 s | Snaps its head left and right |
| `freeze` | no | 0.35–1.6 s | Stops dead after a dash |
| `stroll` | yes | 1.6–4.5 s | Walks, wandering or heading for warmth |
| `dart` | yes | 0.22–0.55 s | A sudden dash |
| `flee` | yes | 0.45–0.9 s | Bolts away from a threat |
| `stalk` | yes | while hunting | Creeps toward a fly, head locked on |
| `lunge` | yes | 0.18–0.28 s | The strike |

The stop-start rhythm comes from the transitions: `dart`, `flee` and `lunge` always end in `freeze`.

### Why the odds move

Fixed odds looked random. What made it look like a lizard was tying the odds to **warmth** and **time of day**:

```text
warmth  = sunlight × (1 − night)
bask   odds × (0.3 + 2.4·warmth) × (1 − 0.6·night)
stroll odds × (1.6 − warmth)    × (1 + 0.8·night)
```

A gecko in the sun tends to stay, and a gecko in the shade tends to leave. When it strolls, it samples a dozen nearby points and walks to the best one. A spot's score is its **warmth minus how crowded it is**, so geckos spread over the sunny patches instead of piling into one.

The sunlight is eight soft patches, each drifting on two slow sine waves. The same field drives behaviour (`sunAt(point)`) and the dappled shade you see. When a gecko looks like it is chasing the sun, it is.

---

## Locomotion: Steering the Snout

Moving states add up several intentions and normalise the sum:

```text
s = 1.0·forward
  + 0.7·wander            (heading + two slow, unrelated sines)
  + 3.6·personalSpace     (snout, shoulders, hips and a look-ahead point)
  + 4.5·edgeAvoidance     (30-unit margin of the visible rock)
  + 1.8·goal              (the sunny spot)
  + 3 or 8·prey           (stalk or lunge)
  + 3.0·awayFromThreat    (flee)
```

The gecko does not snap to that heading. A **damped spring** turns it, with stiffness and damping set per state, so a lunge whips around while a stalk turns gently. Speed eases toward each state's target with a frame-rate independent exponential:

```text
v ← v + (target − v) · (1 − e^(−rate·dt))
```

A freeze uses a high rate (22/s) for the abrupt lizard stop. A stroll uses a low one (3.2/s) for a lazy start.

Lizards also walk with a side-to-side S-curve. hinata keeps a **gait phase** that advances with distance travelled. The snout follows `heading + 0.24·sin(gaitPhase)`, and the spine turns that wobble into a wave that runs down to the tail.

---

## The Body: a Spine That Follows, Feet That Stay Put

![The body: a follow-the-leader spine, diagonal trot and two-bone IK](/assets/hinata-body.png)

### Spine

24 points run from snout (0) to tail tip (23). Node 4 is the shoulders and node 10 is the hips. After the snout moves, each node is placed behind the one in front of it, in three steps:

1. **Distance.** Keep exactly `length / 23` from the previous node.
2. **Bend limit.** Never bend more than a per-joint limit: 0.22 rad in the neck, 0.15 in the torso, 0.24 in the tail.
3. **Stiffness.** Head and torso nodes snap into place. Tail nodes only move part of the way, down to 45 % at the tip, so the tail lags and swings through turns.

### Legs and the gait nobody wrote

Each leg has a root on the body, a **rest position** sprawled out to the side, and a foot in the world. The core rule is simple: **a planted foot does not move.** That one rule removes all foot sliding.

When a foot drifts too far from its rest position, the leg wants to step. It may only lift if **the other leg on the same girdle and the other leg on the same side are both planted.** With four legs, that forces diagonal pairs to alternate: a **trot**, the gait lizards actually use. Nothing in the code names the gait. It emerges from the rule.

A stepping foot lands where the body is going (`rest + velocity × 0.6 × stepDuration`), and steps get faster with speed: slow and deliberate when strolling, a blur of feet in a dash.

### Solid bodies

Steering alone cannot stop a walker from bumping into a gecko that is basking and not steering at all. So after every step, each body becomes a row of circles along its spine, and overlapping pairs are pushed apart. The push is shared by mass: a resting gecko counts as **2.5× heavier**, so walkers slide around sleepers instead of shoving them across the rock.

---

## Two-Bone IK, Deterministically

Given a leg's root, its foot and two bone lengths, the knee falls out of the law of cosines:

```text
d     = |foot − root|                         (clamped to what the bones can reach)
cos A = (upper² + d² − lower²) / (2 · upper · d)
knee  = root + rotate(unit(foot − root), ±A) · upper
```

Where:

- `upper` and `lower` are the two bone lengths
- `A` is the angle at the root between the reach line and the upper bone
- `±` picks one of the two mirror-image solutions

Lizard limbs fold a particular way: front elbows point backward, hind knees point forward, and both splay outward. The solver always picks the solution on that side, so a leg never flips inside out. No search and no iteration are involved: one closed-form answer per leg per frame.

---

## Hunting

When you drop a fly, it buzzes in loops around a home point, lands now and then, and leaves after about 20 seconds.

1. **Notice.** A gecko that is not full and sees a fly within 120 units waits a short reaction delay (twitchy geckos react faster), then locks on.
2. **Stalk.** It alternates creeping and freezing. Its head tracks the fly, and its tail tip twitches.
3. **Lunge.** Within striking range, facing the fly, it lunges and flicks its tongue.
4. **Catch or miss.** It catches a landed fly 90 % of the time and a flying one 55 %. A catch leaves the gecko full for 6–12 s. A miss scares the fly a short hop away.

Several geckos can chase the same fly. The quickest one wins.

---

## Drawing: Skin on a Skeleton

The renderer rebuilds each gecko from its skeleton every frame:

1. **Outline.** Each spine node gets a half-width from a profile curve: broad head, narrow neck, plump torso, tapering tail. Offsetting both sides along the body normal and joining them with quadratic curves gives one smooth silhouette.
2. **Legs and toes.** Round-capped strokes from root to knee to foot, with five toes fanned out, each with a round pad. The toes curl while the foot is lifted.
3. **Markings** live in body space, as positions along and across the body, so spots and bands bend with the gecko.
4. **Eyes** have a vertical slit pupil and blink by squashing. At night the same spots glow.
5. **Shadows** are the silhouette offset down and to the right. A lifted foot casts its shadow farther away, which sells the step.

### The rock

The sandstone is baked **once** into an offscreen canvas in about 130 ms:

- **Relief:** a height map from three bands of fractal noise, lit from the top-left with Lambert shading, kept deliberately low-contrast so the geckos stay the subject.
- **Material:** sand settles in the hollows, iron streaks the stone red, and weathering darkens exposed ground.
- **Detail:** cracks drawn as grooves with a lit lip, moss and grass growing from them, lichen rosettes, shaded stones, fallen leaves and twigs, and a soft vignette.

Every frame, a shade layer fills the rock and the sun patches are cut out of it as clusters of shimmering flecks. The shade falls over the geckos too, so they darken as they walk into shadow.

---

## Shipping It: Phones and Cloudflare

### A world shaped like the screen

The first version had a fixed 16:9 world, which on a phone held upright showed a cropped strip of rock. Now the world takes the shape of the screen:

- On a 16:9 desktop it is `480 × 270` units.
- On a phone held upright it is about `242 × 523`, so the whole rock is visible.
- Rotating or resizing re-bakes the rock, re-spreads the sunlight, and moves every gecko and fly to the same relative place with its body intact.

![hinata on a phone, held upright](/assets/hinata-phone.jpg)

### Cloudflare Workers

hinata is a static site, so it is served as **Workers static assets** with a custom domain attached in `cloudflare.config.ts`. Cloudflare creates the DNS record and certificate. A deploy is one command and takes about ten seconds.

---

## Implementation Notes That Helped Stability

A few practical details made a big difference:

1. **Pivot about the torso when turning slowly.**
   A follow-the-leader body folds up if the snout turns on the spot. At low speed, each heading change also rotates the snout around spine node 7, the way a lizard shuffles its feet and turns about its middle.

2. **A rescue step.**
   If a foot ever falls more than 1.1 × reach behind, it steps regardless of the gait rule. That keeps a gecko intact through a sudden flee.

3. **Mass-weighted collisions, three passes.**
   One pass leaves crowded clusters overlapping. Three passes settle them, and a cheap bounding check skips pairs that are far apart.

4. **Detail that scales with area.**
   The rock's crack, lichen and stone counts scale with the world's area, so a phone's rock is as rich as a desktop's, not a sparse copy.

---

## Challenges I Faced

### 1) Geckos curling into knots

Early on, a gecko that turned while standing still swung its whole body around its snout and folded into a curl. The fix was two-part: pivot about the torso at low speed, and tighten the per-joint bend limits so the body cannot fold back on itself.

### 2) Geckos lying on top of each other

Personal-space steering made geckos avoid each other while walking, but it did nothing for a gecko basking in the sun while another walked over it. I measured it: with 16 geckos crowding a fly for a minute, bodies overlapped in **525 of 707 samples**, up to 9 units deep. After adding the solid-body pass, a look-ahead point in the avoidance, and crowd-aware sun seeking, the count is **zero**, at about 1.5 s of CPU per simulated minute.

### 3) The phone crop

A fixed world either letterboxes or crops on a tall screen. Making the world itself take the screen's shape (and re-laying out everything on rotate) fixed it properly.

### 4) A rock that stole the show

My first detailed rock had strong relief and contour-like ledges. It looked great on its own and terrible behind geckos. Lowering the contrast and removing the ledges made the animals readable again.

### 5) Testing animation headlessly

Headless Chrome's virtual time does not advance `requestAnimationFrame` the way a real display does, so my first screenshot checks showed frozen scenes. I switched to driving a real Chrome with Playwright. For the portfolio video, I took over the page's clock and stepped it one frame at a time, which gives a perfectly smooth 60 fps capture.

---

## What I Learned

- **Constraints beat animation.** A distance rule, a bend limit and "planted feet don't move" produce more convincing motion than any hand-tuned curve would.
- **Emergence is real.** I never wrote a trot. One rule about which legs may lift produces it.
- **Behaviour needs a reason.** Random states look random. States weighted by warmth look like a lizard.
- **Measure the bug.** "Geckos overlap sometimes" became "525 of 707 samples", which made the fix verifiable and turned it into a test.
- **Determinism pays for itself.** Seeded randomness made every bug replayable and every test stable.

---

## Impact Potential

The techniques here are small and transferable:

- **Games:** creatures that react to the world instead of playing canned clips, at almost no asset cost.
- **Ambient interfaces:** a living background for a landing page or a focus app that never loops.
- **Teaching:** each layer is a self-contained lesson in steering, constraints, inverse kinematics or procedural texture.
- **Prototyping creatures:** changing a gecko into a newt or a salamander is mostly a matter of profile curves and constants.

---

## What's Next

1. **More species.**
   Salamanders, skinks and a snake (a spine with no legs at all) would reuse almost everything.

2. **Climbing.**
   Geckos are famous for walking up walls. A vertical rock face with gravity-aware gait would be a fun step up.

3. **Spatial grid for big colonies.**
   Personal space and collisions are `O(n²)`. A spatial grid would let hundreds of geckos share a rock.

4. **Sound.**
   Soft footfalls, a tongue flick and the night's insects, all generated rather than recorded.

---

## Reproducibility Snapshot

Anyone can run it locally:

1. `git clone https://github.com/webbedpiyush/hinata`
2. `npm install`
3. `npm run dev`, then open the printed URL.
4. `npm test` runs the 38 tests: math, the fixed-timestep loop, spine, IK, legs, noise, world layout, collisions, hunting and night.
5. `npm run build` type-checks and builds the static site.

The repository's `docs/how-it-works.md` walks through every layer in more detail and ends with a table of what to change for bigger, lazier or bendier geckos.
