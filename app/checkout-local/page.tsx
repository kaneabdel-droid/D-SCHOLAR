import LocalCheckoutClient from './LocalCheckoutClient'

export const metadata = { title: 'Commander D-SCHOLAR Local' }

export default async function CheckoutLocalPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const { plan } = await searchParams
  return <LocalCheckoutClient initialPlan={plan || 'complet'} hasMaketou={Boolean(process.env.MAKETOU_API_KEY)} />
}

