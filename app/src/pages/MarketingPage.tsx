import { Link } from 'react-router-dom'
import { Icon, type IconName } from '../ui/Icon'
import { LegalLinks } from './LegalPages'
import '../marketing.css'

const APP_PATH = '/sign-in'

const features: { icon: IconName; title: string; text: string; soon?: boolean }[] = [
  { icon: 'gift', title: 'Never guess at a gift again', text: 'Everyone shares their birthday, favorite treats, shops, and a wish list. It’s all there when you need a present.' },
  { icon: 'calendar', title: 'Know who’s coming', text: 'Plan a gathering, see who’s in, who’s bringing what, and add it to your calendar with one tap.' },
  { icon: 'bookOpen', title: 'Pick the next book together', text: 'Suggest books, vote on what’s next, and keep a shelf of everything you’ve read with ratings from the group.' },
  { icon: 'cake', title: 'Birthdays don’t sneak up', text: 'Upcoming birthdays show on the home page, with that person’s gift ideas one tap away.' },
  { icon: 'heart', title: 'Secret Santa, sorted', text: 'People join, names are drawn, and each person sees only who they’re buying for.', soon: true },
  { icon: 'sparkles', title: 'A helping hand when you want it', text: 'Ask for gift ideas, discussion questions, or what to read next. Always optional.' },
]

const steps = [
  { title: 'Start your club', text: 'Sign in with Google or your email and give your club a name. It takes a minute.' },
  { title: 'Share one link', text: 'Text or email the invitation link. Friends tap it, sign in, and they’re in.' },
  { title: 'Fill in your favorites', text: 'Each person adds what they love. The next birthday just got easier.' },
]

export function MarketingPage() {
  return (
    <div className="mk">
      <header className="mk-header">
        <Link className="mk-brand" to="/" aria-label="LitSync home">
          <span className="brand-mark" aria-hidden="true">L</span>
          <span className="mk-brand-name">LitSync</span>
        </Link>
        <nav className="mk-nav" aria-label="Page sections">
          <a href="#features">What it does</a>
          <a href="#how">How it works</a>
          <a href="#pricing">Pricing</a>
        </nav>
        <Link className="mk-button mk-button-small" to={APP_PATH}>Sign in</Link>
      </header>

      <main>
        <section className="mk-hero">
          <div className="mk-hero-text">
            <p className="mk-eyebrow">A private home for your book club</p>
            <h1>Know your book club friends as well as you know the books.</h1>
            <p className="mk-lead">LitSync keeps your club’s gatherings, reading list, and each member’s favorite things in one private place — so nobody forgets a birthday or wonders what to bring.</p>
            <div className="mk-actions">
              <Link className="mk-button" to={APP_PATH}>Open LitSync <Icon name="arrowRight" size={18} /></Link>
              <a className="mk-button mk-button-quiet" href="#features">See what it does</a>
            </div>
            <p className="mk-note"><Icon name="lock" size={14} /> Free to start. Private to your club. Nothing to install.</p>
          </div>
          <div className="mk-hero-art">
            <img className="mk-shot mk-shot-wide" src="/marketing/home.webp" alt="The LitSync home page showing the current book, the next gathering with reply buttons, and upcoming birthdays." width="1280" height="1160" />
            <img className="mk-shot mk-shot-phone" src="/marketing/phone.webp" alt="LitSync on a phone." width="520" height="1079" />
          </div>
        </section>

        <section className="mk-section" id="features">
          <p className="mk-eyebrow">What it does</p>
          <h2>Everything your club keeps in six different places</h2>
          <ul className="mk-features">
            {features.map((feature) => (
              <li key={feature.title}>
                <span className="mk-feature-icon"><Icon name={feature.icon} size={22} /></span>
                <h3>{feature.title}{feature.soon && <span className="mk-soon">Coming soon</span>}</h3>
                <p>{feature.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="mk-section mk-split">
          <div>
            <p className="mk-eyebrow">Gift ideas</p>
            <h2>“What on earth do I get Linda?”</h2>
            <p className="mk-lead">Open her page. Favorite candy bar, the shops she loves, what’s on her wish list, and what to skip. Each member fills in their own, and only your club can see it.</p>
            <ul className="mk-checks">
              <li><Icon name="check" size={18} /> Birthday, with no year</li>
              <li><Icon name="check" size={18} /> Favorite treats, drinks, and shops</li>
              <li><Icon name="check" size={18} /> Wish list and “please avoid”</li>
              <li><Icon name="check" size={18} /> Gift suggestions on request</li>
            </ul>
          </div>
          <img className="mk-shot" src="/marketing/gift-profile.webp" alt="A member’s page listing her birthday, favorite treats, shops, wish list, and suggested gifts." width="800" height="1150" loading="lazy" />
        </section>

        <section className="mk-section mk-split mk-split-reverse">
          <div>
            <p className="mk-eyebrow">Gift exchange <span className="mk-soon">Coming soon</span></p>
            <h2>Draw names without the hat</h2>
            <p className="mk-lead">Start a Secret Santa, set a spending limit, and let people join. When names are drawn, each person sees their match and that person’s gift ideas. Nobody else can peek — not even the organizer.</p>
          </div>
          <img className="mk-shot" src="/marketing/exchange.webp" alt="A gift exchange showing who you are buying for and a link to their gift ideas." width="800" height="670" loading="lazy" />
        </section>

        <section className="mk-section" id="how">
          <p className="mk-eyebrow">How it works</p>
          <h2>Up and running before the coffee’s ready</h2>
          <ol className="mk-steps">
            {steps.map((step, index) => (
              <li key={step.title}>
                <span className="mk-step-number" aria-hidden="true">{index + 1}</span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="mk-section" id="pricing">
          <p className="mk-eyebrow">Pricing</p>
          <h2>Free for your whole club</h2>
          <div className="mk-plans">
            <article className="mk-plan">
              <h3>Free</h3>
              <p className="mk-price">$0</p>
              <ul className="mk-checks">
                <li><Icon name="check" size={18} /> Member pages and gift ideas</li>
                <li><Icon name="check" size={18} /> Gatherings and replies</li>
                <li><Icon name="check" size={18} /> Books, ratings, and voting</li>
                <li><Icon name="check" size={18} /> Birthday reminders on the home page</li>
                <li><Icon name="check" size={18} /> 10 AI helper requests a month</li>
              </ul>
              <Link className="mk-button" to={APP_PATH}>Start free</Link>
            </article>
            <article className="mk-plan mk-plan-pro">
              <h3>LitSync Pro <span className="mk-soon">Coming soon</span></h3>
              <p className="mk-price-note">One subscription covers the whole club. Members never pay.</p>
              <ul className="mk-checks">
                <li><Icon name="lock" size={18} /> Secret Santa name drawing</li>
                <li><Icon name="lock" size={18} /> Email reminders before each gathering</li>
                <li><Icon name="lock" size={18} /> 300 AI helper requests a month</li>
              </ul>
            </article>
          </div>
        </section>

        <section className="mk-closing">
          <h2>Your club already has the friendships. Give them a home.</h2>
          <Link className="mk-button mk-button-light" to={APP_PATH}>Open LitSync <Icon name="arrowRight" size={18} /></Link>
        </section>
      </main>

      <footer className="mk-footer">
        <span><Icon name="lock" size={14} /> Each club is private. Only its members can see what’s inside.</span>
        <LegalLinks />
        <Link to={APP_PATH}>Sign in</Link>
      </footer>
    </div>
  )
}
