/**
 * THE content file. Everything DAD reads or hears is set here, word for word from the
 * committee's brief (HOF Lekki, "For DAD / Birthday website").
 *
 * Copy guardrail (npm run check:content enforces it): no years (but the brief's one service date), no founding dates,
 * no former church names, nothing from before Heritage of Faith. No age. No emoji.
 */
import type { Story } from './types';

export const story: Story = {
  thisway: {
    title: 'This Way, DAD',
    lines: [
      'DAD,',
      'You’ve walked through these doors more times than we can count.',
      'And every time, we’ve been eager to hear what you have to say.',
      'Today, we’d love for you to hear from us.',
      'This way, Sir.',
    ],
    sky: 'thisway.sky',
  },

  walkway: {
    title: 'The Walkway',
    intro: [
      'Before we go any further, DAD, there’s something we’d love you to see.',
      'A little of what we’ve seen, loved and come to know about you over the years.',
    ],
    stations: [
      { slot: 'lekki.ministering', label: 'Ministering', alt: 'DAD ministering in Lekki, standing among the congregation.', caption: 'You’ve taught us to know God for ourselves. What a priceless gift that has been.' },
      { slot: 'walkway.station-2', label: 'Denim jacket', alt: 'A portrait of DAD in a denim jacket.', caption: 'And then there’s this side of you. The laughter, the humour, the warmth. We love this DAD too.' },
      { slot: 'walkway.station-3', label: 'Grey suit', alt: 'A portrait of DAD in a grey suit.', caption: 'There are prayers you’ve prayed for us that we may never know about. Thank you for every single one.' },
      { slot: 'walkway.station-4', label: 'Hands raised', alt: 'DAD smiling, hands raised.', caption: 'There’s something about seeing you smile, DAD. We hope we’ve given you many reasons to.', focal: [0.5, 0.3] },
      { slot: 'lekki.congregation', label: 'Congregation', alt: 'The congregation in Lekki, DAD ministering at the front.', caption: 'Somewhere along the way, people who were once strangers became family. And now, we get to say it too. This is home.' },
      { slot: 'lekki.close', label: 'Preaching', alt: 'DAD preaching in Lekki in a blue suit.', caption: 'Stronger believers. Stronger families. Stronger local churches. A vision you’ve given your life to, and one we’re privileged to be part of.' },
      { slot: 'lekki.teaching', label: 'Teaching', alt: 'DAD teaching in Lekki beside the scripture on the screen.', caption: 'Wisdom. Power. Utterance. Some things we can already hear in your voice before you even say them.' },
      { slot: 'lekki.preaching', label: 'One more', alt: 'The congregation in Lekki listening as DAD preaches.', caption: 'We could fill these walls many times over and still have so much to say about you.' },
    ],
    outro: ['But perhaps it’s time we showed you a little more.', 'Come along, DAD.'],
    flowers: ['walkway.flowers-1', 'walkway.flowers-2'],
  },

  film: {
    title: 'The Man We Call DAD',
    eyebrow: 'A film by your children in Lekki',
    intro: [
      { text: 'Many know you as a preacher, a teacher of God’s Word, a pastor and a leader.' },
      { text: 'We have the extraordinary privilege of knowing you as all of these and something even more personal.' },
      { text: 'We get to call you DAD.', strong: true },
      { text: 'And for your birthday, we wanted to tell a little of your story through our eyes.' },
    ],
    video: 'final.film',
    play: 'Watch the Film',
    after: ['And somewhere along the way, your story became part of ours.'],
    poster: 'film.poster',
  },

  amen: {
    title: 'After the Amen',
    intro: [{ text: 'Different lives. Different stories.' }, { text: 'And in each one, a little of what God has done through you.' }],
    video: 'final.testimonials',
    play: 'Hear from Us',
    after: ['Now, DAD, we were almost ready to move on.', 'But apparently, some very important people haven’t had their turn yet…'],
  },

  kids: {
    title: 'DAD, It’s Our Turn!',
    eyebrow: 'With love from Heritage Kids',
    intro: [
      { text: 'The grown-ups have done quite a bit of talking.' },
      { text: 'And we have a few things to say too!' },
      { text: 'So, DAD, this one’s from us.', strong: true },
    ],
    video: 'final.kids',
    play: 'Press Play, DAD!',
    after: ['From the youngest of us to the oldest, what a privilege it is to call you our father.'],
  },

  sunday: {
    title: 'On Sunday, We Celebrated You',
    eyebrow: 'Heritage of Faith, Lekki • 20 December 2026',
    opening: ['DAD, we couldn’t wait until today. So on Sunday, we had cake in church and took a few pictures.', 'Well… more than a few.'],
  },

  turn: {
    title: 'Look Behind You',
    before: ['DAD, before you go any further…', 'There’s something we’d like you to see.', 'Look behind you.'],
    after: ['You have spent so much of your life showing us how to walk with God.', 'And look, DAD.', 'We’re walking.'],
    verse: { text: 'I have no greater joy than to hear that my children walk in truth.', ref: '3 John 1:4' },
    front: 'turn.front',
    wall: [
      { slot: 'members.1', alt: 'Two members studying together at a laptop.' },
      { slot: 'members.2', alt: 'A member in a striped shirt, praying.' },
      { slot: 'members.3', alt: 'A member in pink, hand raised, a notebook on her lap.' },
      { slot: 'members.4', alt: 'A member with both arms lifted in worship, the church behind him.', big: true },
      { slot: 'members.5', alt: 'Four members smiling together outside.' },
      { slot: 'members.6', alt: 'A member leading worship, hand raised.' },
      { slot: 'members.7', alt: 'A little girl with her chin on her hands.' },
      { slot: 'members.8', alt: 'A minister laughing behind the pulpit.' },
      { slot: 'members.9', alt: 'A member smiling with two peace signs.' },
      { slot: 'members.10', alt: 'A member worshipping with one arm raised.' },
      { slot: 'members.11', alt: 'A man and two little girls praying together.', big: true },
      { slot: 'members.12', alt: 'A children’s teacher helping a child.' },
      { slot: 'members.13', alt: 'A couple standing together outside.' },
      { slot: 'members.14', alt: 'A member playing the drums.' },
      { slot: 'members.15', alt: 'A minister teaching, the scripture on the screen behind him.' },
      { slot: 'members.16', alt: 'Three members singing in worship.', big: true },
      { slot: 'members.17', alt: 'A member smiling, arms folded.' },
      { slot: 'members.18', alt: 'A minister preaching, arm stretched out.' },
      { slot: 'members.19', alt: 'A little girl in purple at the children’s table.' },
      { slot: 'members.20', alt: 'Three members in matching blue suits.' },
      { slot: 'members.21', alt: 'A member seated with his hand raised.' },
      { slot: 'members.22', alt: 'A member in pink waving, with a sign that says we prayed for you to come.' },
      { slot: 'members.23', alt: 'A member singing, hand on her heart.' },
      { slot: 'members.24', alt: 'The congregation in Lekki, listening.', big: true },
      { slot: 'members.25', alt: 'A minister preaching with his arm raised.' },
      { slot: 'members.26', alt: 'A member in a pink jacket, pointing and smiling.' },
      { slot: 'members.27', alt: 'A member praying with both hands raised.' },
      { slot: 'members.28', alt: 'A teacher putting a name tag on a child’s wrist.' },
      { slot: 'members.29', alt: 'A member praying with open hands.' },
      { slot: 'members.30', alt: 'A member in a dark suit, smiling outside.' },
      { slot: 'members.31', alt: 'A member taking notes.' },
      { slot: 'members.32', alt: 'A couple smiling.' },
      { slot: 'members.33', alt: 'A children’s teacher leaning in to help a child.', big: true },
      { slot: 'members.34', alt: 'Five members standing together outside.' },
      { slot: 'members.35', alt: 'A minister seated, listening.' },
      { slot: 'members.36', alt: 'A member in a blue jacket, smiling.' },
      { slot: 'members.37', alt: 'A minister smiling and pointing from the pulpit.' },
      { slot: 'members.38', alt: 'A member in a striped shirt, smiling outside.' },
      { slot: 'members.39', alt: 'A member in a pink jacket, writing notes.' },
    ],
    back: { slot: 'members.congregation', alt: 'Behind you: your children in Lekki, worshipping.', focal: [0.6, 0.6] },
  },

  prayer: {
    title: 'Our Prayer for You',
    intro: ['DAD, you’ve prayed for us more times than we could ever count.', 'Today, please allow us the honour of praying for you.'],
    lines: [
      'May the Lord preserve you and satisfy you with long life.',
      'May your strength be continually renewed, and may your days be filled with peace, laughter and exceeding joy.',
      'May you live to see generations of men and women walking in the truths you have so faithfully taught.',
      'May the labour of your love continually bear fruit, even in places you may never have imagined.',
      'May God grant you the desires of your heart and the joy of seeing His purposes fulfilled through you.',
      'And may you always have countless reasons to look at your children and rejoice.',
    ],
    amen: 'In Jesus’ name, Amen.',
    still: 'lekki.worship',
  },

  heritage: {
    title: 'Happy Birthday, DAD',
    line: 'Happy Birthday, DAD.',
    message: [
      'Thank you for teaching us.',
      'Thank you for believing in us.',
      'Thank you for correcting us, praying for us, loving us and raising us.',
      'Above all, thank you for the privilege of calling you our father.',
      'We love you, Sir.',
    ],
    signoff: ['With all our love,', 'Your children at Heritage of Faith, Lekki.'],
    mum: {
      lead: 'And to you, MUM…',
      lines: [
        'Thank you for loving us, for standing alongside DAD, and for the countless sacrifices that have made so much of what we celebrate today possible.',
        'We love and honour you, Ma.',
      ],
      slot: 'heritage.mum',
      alt: 'DAD and MUM.',
    },
    sunrise: 'heritage.sunrise',
    creditsTitle: 'With Love, From All of Us',
    credits: ['Every member of Heritage of Faith, Lekki', 'Heritage Kids'],
  },

  soundtrack: 'final.soundtrack',
};
