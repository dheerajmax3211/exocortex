# How the brain works

The notes a person writes are the truth and are never changed or deleted. Everything
below is worked out from them and can be rebuilt. It all runs on the person's device.

| In people | In Exocortex | File |
|---|---|---|
| A surprising or emotional day is stored more strongly | Each memory gets a strength from its feeling and from how unlike earlier memories it is | `recall.ts` |
| Memories fade by a power law and each recall slows it (ACT-R base-level learning) | `ln(sum of age^-d)` over the day itself and each time it came back | `recall.ts` |
| One memory brings up another (spreading activation) | Meaning, people, neighbouring days and past recalls pass activation along | `recall.ts` |
| Sleep turns repeated days into general knowledge (complementary learning systems) | Routines, chapters of life and far-apart links are found when You is opened, at most once a day | `sleep.ts` |
| What we know of ourselves changes as we do (self-memory system) | Likes, values and reasons are held with their evidence, and older ones stay as "you used to" | `beliefs.ts` |
| The brain learns from guessing wrong (prediction error) | It seals a guess of the person's choice before they answer, then learns | `guess.ts` |

Unlike people, nothing is lost: a faded memory still answers when it is asked for.

## What it does not claim
It is not conscious and not a second person. "How well it knows you" is only ever the
measured share of sealed guesses that were right, shown beside blind chance and beside
how often the person repeats their own answer.

## Other ways that were considered
- Training a model on the notes every night: needs a strong Mac, forgets facts, cannot show why.
- Sending the notes to a large model each time: no strength, no sleep, no self, and private notes leave the device.

## What was measured (26 December 2026)
All of the lives and people below are invented. Run the scripts in `scripts/brain/` to repeat this.

| Finding the right memory, 46 questions | First | In the first five |
|---|---|---|
| The app before | 3 | 7 |
| Search by meaning alone | 19 | 27 |
| The brain | 24 | 37 |

This is a life that was not used for tuning. On the tuning life the brain gets 25 and 35.

| Guessing a choice, last 45 of 60 | Right | They agree with themselves |
|---|---|---|
| Clear characters | 73% | 81% |
| Ordinary people | 62% | 75% |
| Hard to read | 52% | 78% |
| No character at all | 52% | 75% |

Luck gives 50%. So it learns people who are consistent and does not pretend to know the rest.

One question over 30 years of memories (12,890) takes about 0.14 seconds on a Mac. It has not been timed on a phone.
