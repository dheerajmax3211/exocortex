/** An invented person's three years, for testing. Nobody real is in it. */
import type { Memory } from '../../src/lib/brain/recall';

export const START = '2024-01-01';
export const DAYS = 1095;
export const NOW = new Date('2026-12-31T12:00:00Z');
const day = (n: number) => new Date(Date.parse(`${START}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** A small repeatable dice. */
export function dice(seed: number) {
  let s = seed >>> 0;
  const next = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, pick: <T,>(l: T[]) => l[Math.floor(next() * l.length)], normal: () => Math.sqrt(-2 * Math.log(next() || 1e-9)) * Math.cos(2 * Math.PI * next()) };
}

/** Things that happened once: the day, what was written, and a question that avoids its words. */
const ONCE: Array<[number, string, string]> = [
  [12, 'The boiler died overnight and we could see our breath in the kitchen.', 'When did the heating break?'],
  [25, 'Owen dropped the cake on the stairs carrying it up. We ate it off the carpet anyway.', 'What happened to the dessert that fell?'],
  [38, 'Grandma gave me her thimble and said it had been through the war with her.', 'What small thing did my grandmother hand down to me?'],
  [51, 'I failed the driving test again. Stalled on the roundabout and cried in the car park.', 'How did my attempt at getting a licence go?'],
  [64, 'Found a wallet by the canal and took it to the police station. The man rang to thank me, he sounded about ninety.', 'What did I do with something a stranger had lost?'],
  [79, 'Dad admitted he has been going to the hospital for his heart and never told us.', 'When did my father own up to being ill?'],
  [92, 'Priya asked me to be her bridesmaid in a voice note, laughing so much I could hardly follow it.', 'Who wanted me in their wedding party?'],
  [107, 'Got stung by a wasp inside my glove. My hand went up like a balloon.', 'Which insect hurt me?'],
  [121, 'The landlord is putting the rent up by two hundred from June.', 'What bad news came about the cost of the flat?'],
  [136, 'Saw a kingfisher from the towpath, a blue streak, gone before I could point.', 'What rare bird have I spotted?'],
  [150, 'I told Marcus I would not work weekends any more. My voice shook but I said it.', 'When did I stand up to my boss?'],
  [166, 'Lost my grandmother’s ring somewhere between the pool and home. I feel sick about it.', 'Which piece of jewellery went missing?'],
  [181, 'Owen and I slept on the beach and woke up covered in sand flies, very happy.', 'When did we spend the night outdoors by the sea?'],
  [196, 'The neighbour’s boy, Theo, taught me three chords on the ukulele.', 'Who showed me how to play an instrument?'],
  [210, 'My article was printed. Seeing my name on paper made me go quiet.', 'When was something I wrote published?'],
  [226, 'Ate an oyster for the first time and never again.', 'What seafood did I try and regret?'],
  [241, 'Mum and I painted her hall yellow and got more on the dog than on the walls.', 'What decorating did I do with my mother?'],
  [257, 'Had to have the old cat put to sleep. He purred until the end.', 'How did we say goodbye to our pet?'],
  [270, 'Three hours stuck in a lift with a man who sells hearing aids. Learned a lot about hearing aids.', 'When was I trapped with a stranger?'],
  [286, 'Bought a fiddle leaf fig that everyone says I will kill.', 'Which house plant did I get?'],
  [301, 'Owen asked if I would move to Lisbon with him. I said yes before he finished.', 'How did leaving the country first come up?'],
  [316, 'Gave my notice in today. Marcus shook my hand for slightly too long.', 'When did I quit?'],
  [330, 'Sold the car to a student for less than I should have.', 'Who has my old vehicle now?'],
  [342, 'We carried nine boxes up four floors in the heat and there is no lift.', 'What was moving in like?'],
  [357, 'First Christmas away from home. We had sardines and called everyone twice.', 'How did we spend our first festive season abroad?'],
  [372, 'I cried at the immigration office because the form was the wrong colour.', 'When did paperwork make me break down?'],
  [388, 'A tram ran over my foot, nearly. It took the toe off my shoe.', 'What close call did I have in traffic?'],
  [402, 'Beatriz downstairs brought soup when I had the fever. She will not take the pot back.', 'Who looked after me when I was sick?'],
  [417, 'Had my first dream in Portuguese. I was arguing about fish.', 'When did the new language get into my sleep?'],
  [431, 'My sister had the baby. A girl, Iris, four kilos, furious.', 'When did I become an aunt?'],
  [446, 'Someone stole my bag from the back of the chair at the café. Passport gone.', 'When was I robbed?'],
  [461, 'Swam in the ocean at night and the water lit up green round our arms.', 'When did I see glowing water?'],
  [475, 'Owen forgot our anniversary and bought me petrol station flowers at eleven at night.', 'What important date did my partner not remember?'],
  [490, 'Got the contract with the museum. Eighteen months of steady work, at last.', 'When did I land a long job?'],
  [505, 'I burnt the sauce, set off the alarm, and the whole building stood in the street in slippers.', 'What cooking disaster woke the neighbours?'],
  [519, 'Dad flew out to see us and wore his good suit on the plane.', 'How was my father dressed when he visited?'],
  [533, 'Tore a ligament in my ankle on the cobbles. Six weeks in a boot.', 'What injury did I have?'],
  [548, 'Beatriz taught me to gut a fish without looking away.', 'What kitchen skill did the woman downstairs show me?'],
  [562, 'Read my grandfather’s letters from the ship. He was so funny. Nobody ever told me he was funny.', 'What did I learn about my grandad from old post?'],
  [577, 'Owen has been offered a post in Oslo and has not decided. He told me while drying a plate.', 'What possible change of country did my partner mention?'],
  [591, 'We said it out loud tonight. It is over, and we were very kind about it.', 'When did the relationship end?'],
  [604, 'Slept in the middle of the bed for the first time.', 'When did I start enjoying having the mattress to myself?'],
  [619, 'Adopted a one-eyed dog called Biscuit from the shelter by the river.', 'How did I get my pet?'],
  [634, 'Jumped off the high rock at the cove. I counted to three about eleven times.', 'What brave leap did I take?'],
  [648, 'The museum show opened. A child licked the glass on my display case.', 'What funny thing happened at the exhibition?'],
  [663, 'My tooth cracked on an olive stone. Two hundred euros.', 'What dental trouble cost me money?'],
  [677, 'Heard Dad’s voice on an old answerphone tape and had to sit on the floor.', 'What recording overwhelmed me?'],
  [692, 'Dad died this morning. Mum rang at six. I put the kettle on and then could not think what it was for.', 'When did I lose my father?'],
  [701, 'I read the poem at the funeral and did not cry until the last line.', 'What did I do at the service for him?'],
  [716, 'Wore Dad’s jumper all day. It still smells of sawdust.', 'What item of clothing keeps him close?'],
  [731, 'Beatriz and I let off one small firework from the roof for the new year.', 'How did I see in the year with my neighbour?'],
  [745, 'I said sorry to my sister for the thing at the wedding. Four years late.', 'Who did I finally apologise to?'],
  [760, 'Biscuit ate a whole chorizo and looked at me with his one eye, no regrets.', 'What did the dog steal?'],
  [774, 'Won forty euros on a scratch card and spent it on cheese.', 'What did I do with a small win?'],
  [789, 'Met Hanne at the ferry queue. We missed the ferry because we were talking.', 'How did I first get to know the woman I am seeing?'],
  [803, 'Hail the size of walnuts. It cracked the skylight.', 'What weather damaged the roof?'],
  [817, 'Gave a talk to two hundred people and my notes were upside down.', 'How did speaking in front of a crowd go?'],
  [832, 'Hanne cooked reindeer stew and waited for my face.', 'What unusual meat was I served?'],
  [846, 'Found out I am allergic to penicillin, the hard way.', 'Which medicine must I avoid?'],
  [861, 'Took the thimble to be mounted in a little frame.', 'What did I do to preserve a keepsake?'],
  [875, 'Iris said my name today. It sounded like a sneeze.', 'What was my niece’s first go at saying who I am?'],
  [890, 'Signed for the studio. It has a leaking tap and north light and it is mine.', 'When did I get my own place to work?'],
  [904, 'I passed the driving test. Fourth time. Told the lady at the bakery.', 'When did I finally get my licence?'],
  [919, 'Hanne’s mother gave me a pair of mittens and that, apparently, is that.', 'What sign of being accepted did I get from the in-laws?'],
  [933, 'A whale. An actual whale, breathing, twenty metres from the boat.', 'What huge animal did I come close to?'],
  [948, 'Backed the van into a statue of a poet. The poet is fine.', 'What did I hit when reversing?'],
  [962, 'Mum sold the house. I took a doorknob.', 'What did I keep from my childhood home?'],
  [977, 'Taught a pottery class for the first time and nobody’s bowl survived.', 'How was my first go at teaching?'],
  [991, 'Hanne asked me to marry her on the bus, of all places. I said yes before the next stop.', 'Where did I get engaged?'],
  [1006, 'The big kiln arrived and it does not fit through the door.', 'What delivery was too large?'],
  [1020, 'Had a scare about a lump. It is nothing. I walked home the long way.', 'What health worry turned out fine?'],
  [1035, 'Biscuit got into the sea after a gull and I went in after him in my coat.', 'When did I get soaked rescuing the dog?'],
];

/** Something else that happened on the day of one of the above, and a question that only the day itself can link. */
const SAME_DAY: Array<[number, string, string]> = [
  [79, 'Bought a green umbrella I did not need.', 'What did I buy on the day Dad admitted he was going to the hospital?'],
  [210, 'The bakery was out of rye so I came home with a seeded loaf.', 'What bread did I bring home the day my article was printed?'],
  [316, 'Walked home past the reservoir and counted six herons.', 'What birds did I count on the day I gave my notice in?'],
  [431, 'Repotted the basil on the balcony.', 'What was I repotting on the day my sister had the baby?'],
  [591, 'The radio played that awful saxophone song.', 'What was on the radio the night we said it was over?'],
  [692, 'There was frost on the inside of the window.', 'What was on the window the morning Dad died?'],
  [890, 'Bought a tin of blue paint on the way back.', 'What did I buy the day I signed for the studio?'],
  [991, 'A man in the seat behind was eating a mango with a penknife.', 'What was the man eating on the bus when Hanne asked me to marry her?'],
];

/** Things that changed. The question must find the newest of them, or the old one when it asks about then. */
const CHANGED: Array<[number, string, number, string, string, string]> = [
  [5, 'My desk is by the window at Halden and Pike now, third floor, above the printers.', 495, 'My desk at the museum is in the basement, next to the crated birds.', 'Where is my desk now?', 'Where was my desk when I was at the old firm, before the museum?'],
  [30, 'I drink my coffee with two sugars, no apologies.', 640, 'I take my coffee black these days. Beatriz won.', 'How do I take my coffee now?', 'How did I use to take my coffee, with sugar?'],
  [44, 'My dentist is Dr Farrow on Mill Street.', 668, 'My new dentist is Dr Teles, by the fountain.', 'Who is my dentist now?', 'Who was my first dentist, on Mill Street?'],
  [58, 'I get the 42 bus to work.', 497, 'I go to work on the yellow tram, standing by the door.', 'How do I get to work these days?', 'Which bus did I use to take to work?'],
  [70, 'My best friend is Priya and has been since school.', 850, 'I think Beatriz is my best friend now. We never decided it.', 'Who is my best friend now?', 'Who was my best friend back then, from school?'],
  [98, 'My bedtime is about one in the morning, always has been.', 780, 'I am in bed by ten now. Biscuit insists.', 'What time do I go to bed now?', 'When did I use to go to bed, before the dog?'],
];

const EVERYDAY = {
  leeds: ['Grey all day. {P} and I walked by the canal and said very little, nicely.', 'Long meeting at Halden and Pike about {w}. Marcus did most of the talking.', 'Pasta again. {P} did the washing up.', 'Rain on the skylight all evening. Finished the {b} book.', 'Lunch with Priya. She talked about {w} and stole my chips.', 'Too tired to think. Early night.', 'Marcus moved the deadline for {w} again.', 'Called Mum. The dog has eaten another slipper.', 'Bought {f} at the market and forgot them on the bus.', 'Priya came over and we watched something terrible about {w}.', 'Owen was late home and made it up with {f} and toast.', 'Spent the whole day on the {w} drawings at Halden and Pike.'],
  lisbon: ['Hot. Worked with the shutters closed on {w}.', 'Coffee on the steps with Beatriz. Her knee is bad again.', 'Got lost in Alfama on purpose.', 'Portuguese homework. {w} is a hard word to say.', 'Grilled {f} on the roof with {P}.', 'The museum wants the {w} labels by Friday.', 'Laundry on the line, dry in an hour. Small miracles.', 'Owen worked late. I read on the balcony.', 'Beatriz shouted the news up the stairwell as usual.', 'A tourist asked me the way in Alfama and I knew it.', 'Bought {f} from the woman at the corner in Alfama, who corrected my grammar.', 'Quiet day in the basement at the museum with the {w}.'],
  after: ['Biscuit and I did the long loop by the river.', 'Hanne burned the {f} and blamed the pan.', 'Studio all day. Mixed a blue I have been after for months.', 'Hanne is reading me the {b} book aloud, badly.', 'Rain, and Biscuit refuses to go out in it.', 'Tried a new glaze at the studio. It came out like {w}.', 'Called Mum. We talk more now.', 'Hanne and I argued about {w} and then about whether we were arguing.', 'Beatriz came to the studio and sat on the only chair.', 'Sold two bowls. One to a man who wanted it for {f}.', 'Swept the studio. Found {w} behind the wheel.', 'Hanne sang in the kitchen. The {f} were good.'],
};
const W = ['the harbour', 'the parish map', 'the glass cases', 'the bird cabinet', 'the lighting', 'the old theatre', 'the garden wall', 'the budget', 'the river project', 'moss', 'the shipping forecast', 'the signage'];
const B = ['spider', 'whaling', 'Icelandic', 'second', 'long', 'French', 'detective', 'mushroom'];
const F = ['peaches', 'sardines', 'leeks', 'plums', 'mushrooms', 'tomatoes', 'figs', 'beans'];

const POTTERY = ['Pottery tonight. My {x} leaned over and gave up.', 'Pottery class. Made another {x}, slightly less ugly.', 'Clay under my nails again, pottery went late.', 'Thursday pottery. The teacher liked the handle on my {x}.', 'Pottery class, centred the clay first go, threw a {x}.'];
const RUN = ['Ran along the canal, slow and wet.', 'Sunday run, five kilometres before breakfast.', 'Out for a run early. Legs like wood.', 'Morning run, saw nobody, felt good after.'];
/** What was said about running, first one way and then the other. */
const FEELING: Array<[number, string]> = [[20, 'I love running. It is the only hour nobody needs me.'], [110, 'I really enjoy running in the cold.'], [233, 'I love running before the town wakes up.'], [560, 'I hate running now, my ankle never forgave me.'], [700, 'I can’t stand running any more. I walk with the dog instead.'], [900, 'I don’t like running and I have stopped pretending.'],
  [140, 'I never lend books, because they do not come home.'], [480, 'I never lend books. Owen lent one and it is gone.'], [815, 'Being on time matters to me more than it should.'], [300, 'I decided to move because I would rather regret going than staying.'], [470, 'I love the sea at night.'], [910, 'I love the sea in winter most of all.']];

export interface Asked { ask: string; answer: string; kind: 'once' | 'same day' | 'now' | 'then' }

export function makeLife(seed = 1): { memories: Memory[]; questions: Asked[] } {
  const d = dice(seed);
  const memories: Memory[] = [];
  const keep = (n: number, text: string) => { const id = `m${memories.length}`; memories.push({ id, text, date: day(n), keptAt: `${day(n)}T21:00:00Z` }); return id; };
  const questions: Asked[] = [];
  for (const [n, text, ask] of ONCE) questions.push({ ask, answer: keep(n, text), kind: 'once' });
  for (const [n, text, ask] of SAME_DAY) questions.push({ ask, answer: keep(n, text), kind: 'same day' });
  for (const [n, before, m, after, now, then] of CHANGED) {
    questions.push({ ask: then, answer: keep(n, before), kind: 'then' }, { ask: now, answer: keep(m, after), kind: 'now' });
  }
  for (const [n, text] of FEELING) keep(n, text);
  for (let n = 0; n < DAYS; n++) {
    const place = n < 340 ? 'leeds' : n < 600 ? 'lisbon' : n < 780 ? 'lisbon' : 'after';
    const partner = n < 591 ? 'Owen' : n < 789 ? 'Beatriz' : 'Hanne';
    const times = d.next() < 0.75 ? (d.next() < 0.35 ? 2 : 1) : 0;
    for (let i = 0; i < times; i++) {
      const pool = EVERYDAY[place].filter((t) => n < 591 || !t.includes('Owen'));
      keep(n, d.pick(pool).replace('{P}', partner).replace('{w}', d.pick(W)).replace('{b}', d.pick(B)).replace('{f}', d.pick(F)));
    }
    const week = new Date(`${day(n)}T12:00:00Z`).getUTCDay();
    if (week === 4 && n < 330 && d.next() < 0.85) keep(n, d.pick(POTTERY).replace('{x}', d.pick(['bowl', 'mug', 'jug', 'vase'])));
    if (week === 0 && n < 530 && d.next() < 0.7) keep(n, d.pick(RUN));
  }
  memories.sort((a, b) => a.date.localeCompare(b.date));
  return { memories, questions };
}
