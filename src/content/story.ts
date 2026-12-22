/**
 * THE content file. Everything DAD reads or hears is set here, word for word from the
 * committee's brief (HOF Lekki, "For DAD / Birthday website").
 *
 * Copy guardrail (npm run check:content enforces it): no years, no founding dates,
 * no former church names, nothing from before Heritage of Faith. No age. No emoji.
 */
import type { Story } from './types';

export const story: Story = {
  gate: {
    title: 'For DAD',
    subtitle: 'A birthday gift from your children at Heritage of Faith, Lekki.',
    walk: 'Walk In',
    sound: 'For the best experience, keep your sound on.',
  },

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
      { slot: 'walkway.station-1', label: 'Ministering', alt: 'DAD ministering on stage, facing the congregation.', caption: 'You’ve taught us to know God for ourselves. What a priceless gift that has been.', focal: [0.9, 0.42] },
      { slot: 'walkway.station-2', label: 'Denim jacket', alt: 'A portrait of DAD in a denim jacket.', caption: 'And then there’s this side of you. The laughter, the humour, the warmth. We love this DAD too.' },
      { slot: 'walkway.station-3', label: 'Grey suit', alt: 'A portrait of DAD in a grey suit.', caption: 'There are prayers you’ve prayed for us that we may never know about. Thank you for every single one.' },
      { slot: 'walkway.station-4', label: 'Hands raised', alt: 'DAD smiling, hands raised.', caption: 'There’s something about seeing you smile, DAD. We hope we’ve given you many reasons to.', focal: [0.5, 0.3] },
      { slot: 'walkway.station-5', label: 'Congregation', alt: 'The congregation worshipping, DAD on the screen.', caption: 'Somewhere along the way, people who were once strangers became family. And now, we get to say it too. This is home.', focal: [0.6, 0.35] },
      { slot: 'walkway.station-6', label: 'Preaching', alt: 'DAD preaching in a white auditorium.', caption: 'Stronger believers. Stronger families. Stronger local churches. A vision you’ve given your life to, and one we’re privileged to be part of.', focal: [0.48, 0.42] },
      { slot: 'walkway.station-7', label: 'Teaching', alt: 'DAD teaching on stage in a blue suit.', caption: 'Wisdom. Power. Utterance. Some things we can already hear in your voice before you even say them.', focal: [0.55, 0.3] },
      { slot: 'walkway.station-8', label: 'One more', alt: 'DAD preaching on the Heritage of Faith stage.', caption: 'We could fill these walls many times over and still have so much to say about you.', focal: [0.67, 0.45] },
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

  turn: {
    title: 'Look Behind You',
    before: ['DAD, before you go any further…', 'There’s something we’d like you to see.', 'Look behind you.'],
    after: ['You have spent so much of your life showing us how to walk with God.', 'And look, DAD.', 'We’re walking.'],
    verse: { text: 'I have no greater joy than to hear that my children walk in truth.', ref: '3 John 1:4' },
    front: 'turn.front',
    back: 'turn.back',
    walls: 'turn.walls',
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
    still: 'prayer.still',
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
