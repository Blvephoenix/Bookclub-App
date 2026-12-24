/**
 * Privacy policy and terms. DRAFT: the pages stay hidden (no routes, no links)
 * until `operator` and `contactEmail` are filled in, which should only happen
 * once the owner has read and approved the wording below.
 */
export const LEGAL = {
  /** Who runs LitSync: a person's or company's name. */
  operator: '',
  /** Public address for privacy questions. */
  contactEmail: '',
  /** US state whose law applies to the terms, e.g. "Texas". */
  state: '',
  /** Shown as "Last updated". */
  updated: '',
}

export const legalPagesReady = Boolean(LEGAL.operator && LEGAL.contactEmail && LEGAL.state && LEGAL.updated)

export type LegalSection = { heading: string; body: string[]; list?: string[] }
export type LegalDocument = { title: string; intro: string; sections: LegalSection[] }

const operator = LEGAL.operator || '[YOUR NAME OR COMPANY]'
const contact = LEGAL.contactEmail || '[CONTACT EMAIL]'
const state = LEGAL.state || '[YOUR STATE]'

export const privacyPolicy: LegalDocument = {
  title: 'Privacy policy',
  intro: `LitSync is run by ${operator}. This page explains, in plain words, what LitSync keeps about you, who can see it, and how to remove it.`,
  sections: [
    {
      heading: 'What we keep',
      body: ['We only keep what you or your club put in, plus what we need to sign you in:'],
      list: [
        'Your name and email address, and your profile picture if you sign in with Google.',
        'What you choose to add to your profile: a few words about you, your general area, birthday (month and day, never the year), favorite books, treats, drinks, shops, hobbies, wish list, and things to avoid.',
        'What you do in your club: gatherings, replies, books, ratings, comments, votes, suggestions, recaps, gift plans, and gift exchange hints.',
        'Details an organizer adds about someone who has no account, such as their name, birthday, and what they like, so the club can remember them.',
        'Basic technical records, such as error logs and how often the AI helper is used, to keep the service working and to prevent abuse.',
      ],
    },
    {
      heading: 'Who can see it',
      body: [
        'Your profile and activity in a club can be seen by the members of that club. Other clubs and the public can’t see them. Your email address is not shown to other members.',
        'In a gift exchange, only you can see who you are buying for in the app. Gift plans on your page can be seen by everyone in the club except you.',
        'We don’t sell your information, show ads, or use it for advertising.',
        `As the operator, ${operator} can access stored information when it’s needed to run, fix, or protect the service, or when the law requires it.`,
      ],
    },
    {
      heading: 'Services that help us run LitSync',
      body: ['LitSync relies on a few other companies, which handle information on our behalf or receive it when you use a feature:'],
      list: [
        'Google (Firebase and Google Cloud) stores the data, in the United States, and handles sign-in and sign-in emails.',
        'OpenRouter, and the AI company it passes requests to, receive information only when someone presses an AI button. Gift suggestions send the interests, favorites, wish list, “about” text, and things to avoid from that person’s page, plus gifts others are already planning, but not their name, email, or birthday. Other AI features send the club’s name and description along with what the feature needs: book details, the text or notes you typed, a gathering’s title, date, and place, or members’ favorite genres and authors combined without names.',
        'Resend delivers club emails, such as reminders and news about gatherings. It receives your email address and the message. You can stop these emails from any message or on your profile.',
        'Open Library, run by the Internet Archive, receives the words you type into a book or author search and provides cover pictures.',
      ],
    },
    {
      heading: 'Things to think about before sharing',
      body: [
        'Everything on your profile is optional. If you add an allergy or another personal detail under “please avoid,” everyone in your club can read it, and it may be used for AI gift suggestions, so share only what you’re comfortable with.',
        'Please don’t add private details about other people without asking them. If a club keeps a page about you and you would like it changed or removed, ask an organizer or write to us.',
      ],
    },
    {
      heading: 'Keeping and deleting your information',
      body: [
        'You can change or clear your profile at any time. When you leave a club, your profile, replies, ratings, comments, votes, and gift plans there are deleted. Books and ideas you added stay with the club, shown as from “a former member.”',
        'You can delete your account from the Account page. That removes your profile from every club, and erases any club where you were the only member.',
        'Backup copies are kept for up to 14 days, so deleted information can remain in them for that long.',
      ],
    },
    {
      heading: 'Cookies and storage on your device',
      body: ['LitSync stores a small amount of information in your browser to keep you signed in and remember which club you had open. It doesn’t use advertising or tracking cookies.'],
    },
    {
      heading: 'Children',
      body: ['LitSync isn’t meant for children under 13, and they may not create an account. If you believe a child has, contact us and we’ll remove it.'],
    },
    {
      heading: 'Changes and questions',
      body: [`If this policy changes in a way that matters, we’ll say so in the app before it takes effect. For questions, or to ask for a copy of your information or its removal, write to ${contact}.`],
    },
  ],
}

export const termsOfUse: LegalDocument = {
  title: 'Terms of use',
  intro: `These are the ground rules for using LitSync, which is run by ${operator}. By using LitSync you agree to them.`,
  sections: [
    { heading: 'Your account', body: ['You need to be at least 13 to use LitSync. Keep access to your email and Google account safe, since that’s how you sign in, and tell us if you think someone else has used your account.'] },
    { heading: 'Being a good member', body: ['Please don’t use LitSync to:'], list: ['harass, threaten, or deceive anyone, or post anything illegal;', 'share other people’s private information without their permission;', 'send spam, or try to break, overload, or copy the service;', 'upload material you don’t have the right to share.'] },
    { heading: 'What you add stays yours', body: ['You own what you write. You allow us to store it and show it to your club so that LitSync can work. Things you add to a shared club, such as books and ideas, stay with the club if you leave.'] },
    { heading: 'Clubs and organizers', body: ['Each club is run by its organizers, who decide who can join and may remove members or content. We may remove content, or suspend an account or club, that breaks these terms or puts others at risk.'] },
    { heading: 'AI suggestions', body: ['AI answers can be wrong. Check anything important yourself, especially allergies and anything else that could affect someone’s health.'] },
    { heading: 'Gift exchanges and links', body: ['Gifts are arranged between members; LitSync isn’t responsible for them. We may earn a commission from some bookshop links, at no extra cost to you. We don’t control other websites we link to.'] },
    { heading: 'Price', body: ['LitSync is free to use today. If paid plans open later, the price and terms will be shown before anyone pays, and nobody will be charged without agreeing to it.'] },
    { heading: 'No guarantees', body: ['LitSync is provided “as is.” We work to keep it running and your information safe, but we can’t promise that it will always be available or free of mistakes. As far as the law allows, we aren’t liable for indirect losses, or for more than you paid us in the past 12 months.'] },
    { heading: 'Ending', body: ['You can stop using LitSync and delete your account at any time. If we ever close the service, we’ll give notice in the app where we reasonably can.'] },
    { heading: 'The formal bits', body: [`The laws of ${state} apply to these terms. If we change them in a way that matters, we’ll say so in the app first. Questions? Write to ${contact}.`] },
  ],
}
