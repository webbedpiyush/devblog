---
author: Piyush Tiwari
pubDatetime: 2026-12-22T20:00:00Z
title: Full Attention vs. Linear Attention (Mistral 5 Edition) for Dummies Who Vibecode
slug: full-attention-vs-linear-attention
featured: true
draft: false
tags:
  - llm
  - ai
  - architecture
  - attention
  - mistral
description: "Mistral 5 just shipped a model where most layers don't use classic attention at all. Here's the difference between full attention and linear attention, and why the new models mix both."
---

Every LLM has to answer one question for every single word it writes: "what did we say earlier that matters right now?" There are two radically different ways to answer it. One re-reads everything, every time. The other keeps a fixed-size notebook and updates it as it goes. (Hold your horses, let me explain.)

This is suddenly a hot topic because Mistral 5 (Nano and Flash, out on December 17, trained together with NVIDIA) is built **mostly out of the notebook kind**, with only a few layers of the classic kind sprinkled in.

![Full Attention vs Linear Attention Overview](/assets/full-vs-linear-attention-overview.png)

## Table of contents

## 1. Full Attention (Re-read Everything)

This is the classic Transformer attention from "Attention Is All You Need", the thing every model you've used is built on.

**How it works:** Every word (token) leaves behind a **key** (what it's about) and a **value** (what it says). When a new token arrives, it turns into a **query** and compares itself with the key of _every_ earlier token. Softmax turns those scores into "who matters": for "it" in "the cat sat on the mat because it...", most of the attention goes to "cat".

**The catch:** all those keys and values have to be kept around, in every attention layer, so the next token can look at them again. That pile is the **KV cache**, and it grows with every token. Double the context, double the memory, and every new token has more to read through.

### Let me explain with an analogy using Harry Potter (yes, again)

Full attention is **Hermione**. Ask her anything and she doesn't answer from vibes: she goes back through every book she has ever read, checks which ones are relevant, and quotes the right page.

Where does she keep all those books? In her **beaded bag** with the Undetectable Extension Charm. It holds everything... but every token you add is another book in the bag. At a million tokens, that's one very heavy bag (and a very big GPU bill).

![Full Attention Architecture](/assets/full-attention-architecture.png)

## 2. Linear Attention (Keep a Notebook)

Linear attention throws away the growing pile. Instead, each layer keeps one **fixed-size state** (a matrix) and updates it as tokens stream through. Reading from it costs the same at token 10 and at token 1,000,000.

**How it works (the Gated DeltaProduct version Mistral uses):**

1. **Read:** ask the state "what do you currently remember for this key?"
2. **Fix:** compare that with what the new token says, and write only the **difference** (that's the _delta rule_: correct the note instead of stacking a new one on top).
3. **Gate:** let old memories fade a little, so stale stuff makes room for new stuff.

**DeltaProduct** is the newer twist: instead of doing that read-and-fix once per token (like Gated DeltaNet, the one Qwen3-Next made famous), it does it **three times per token**, with three different keys and values. More edits per token = a smarter notebook, same fixed size.

**The catch:** a fixed notebook can't hold every exact detail forever. Ask it to quote token #12,345 word for word and it may only have a blurry note.

### Let me explain with an analogy using one of my fav movies (Memento :: spoilers ahead)

Linear attention is **Leonard** from Memento. He can't form new long-term memories, so he keeps a wall of **polaroids** with notes scribbled on them.

His wall never gets bigger. When he learns something new about someone, he doesn't start a new wall: he updates the caption on their photo ("Teddy: don't believe his lies").

It works shockingly well for a guy with no memory... until he needs a detail he never wrote down.

![Linear Attention Architecture](/assets/linear-attention-architecture.png)

## 3. So What Did Mistral 5 Actually Do? (Both)

Mistral 5 is a **hybrid**: most layers are Leonards, a few are Hermiones.

- **Nano** (95B parameters, about 6.7B active per token): 32 Gated DeltaProduct layers + 8 full-attention layers.
- **Flash** (422B parameters, about 24B active per token): 40 Gated DeltaProduct layers + 12 full-attention layers.
- Both take up to **1,048,576 tokens** of context.

And the few Hermiones are on a diet too. Their attention is **sparse**: an indexer picks up to **2,048** earlier tokens for each new token to look at, instead of all of them. Plus they share a single key/value head (multi-query attention), so each token leaves a much smaller footprint in the bag.

**Why bother?** Because only those few full-attention layers keep a KV cache. The notebook layers carry a fixed-size state no matter how long the conversation gets. So you get Hermione's exact recall where it matters, and Leonard's constant memory everywhere else.

![Mistral 5 Hybrid Attention](/assets/mistral-5-hybrid-attention.png)

---

> **TL;DR:** Full attention re-reads every earlier token for every new one (perfect recall, memory grows forever). Linear attention keeps a fixed-size notebook it keeps correcting (constant memory, fuzzier recall). Mistral 5 stacks mostly notebooks with a few sparse full-attention layers on top, which is how you get a 1M-token context without a 1M-token-sized bag.

_Layer counts and sizes are from Sebastian Raschka's [Mistral 5 Flash](https://sebastianraschka.com/llm-architecture-gallery/models/mistral-5-flash-preview-422b-a24b/) and [Mistral 5 Nano](https://sebastianraschka.com/llm-architecture-gallery/models/mistral-5-nano-preview-95b-a7b/) architecture notes and the [SGLang Mistral 5 cookbook](https://lmsysorg.mintlify.app/cookbook/autoregressive/Mistral/Mistral-5). The preview releases are fresh, so exact counts may shift._
