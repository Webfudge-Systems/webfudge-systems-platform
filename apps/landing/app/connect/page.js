import Link from 'next/link'
import SimplePage from '../../components/site/SimplePage'

const title = 'Fudge Connect: WhatsApp shared inbox for your team'
const description = 'One WhatsApp number, your whole team. Shared inbox, campaigns and chatbot. Pro ₹1,999 per month for 3 agents, Business ₹4,999 per month for 10 agents with AI.'

export const metadata = { title, description, alternates: { canonical: '/connect' }, openGraph: { title, description, url: '/connect' } }

const PLANS = [
  ['Pro', '₹1,999', '3 agents', ['Shared WhatsApp inbox', 'Contacts and templates', 'Campaigns']],
  ['Business', '₹4,999', '10 agents', ['Everything in Pro', 'AI replies and chatbot']],
]

export default function ConnectPage() {
  return (
    <SimplePage eyebrow="Fudge Connect" title="Answer every customer on WhatsApp," accent="as one team." intro="A shared inbox, campaigns and a chatbot on your WhatsApp Business number. Start a free trial with your organization and open it from Webfudge Accounts.">
      <section className="px-5 pb-20 sm:px-6">
        <div className="mx-auto grid max-w-3xl gap-4 sm:grid-cols-2">
          {PLANS.map(([name, price, agents, points]) => (
            <div key={name} className="rounded-3xl border border-[#EDEDEA] bg-white p-6">
              <h2 className="text-lg font-semibold">{name}</h2>
              <p className="mt-2 text-3xl font-semibold">{price}<span className="text-base font-normal text-[#5C5C5C]"> / month</span></p>
              <p className="text-sm text-[#5C5C5C]">{agents} included</p>
              <ul className="mt-4 space-y-1 text-sm">{points.map((p) => <li key={p}>✓ {p}</li>)}</ul>
            </div>
          ))}
        </div>
        <p className="mt-8 text-center"><Link href="/pricing" className="font-semibold underline">See all pricing</Link></p>
      </section>
    </SimplePage>
  )
}
