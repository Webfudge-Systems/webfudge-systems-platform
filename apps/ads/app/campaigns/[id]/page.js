'use client'

import CampaignDetail from '../../../components/CampaignDetail'

export default function CampaignPage({ params }) {
  return <CampaignDetail id={params.id} />
}
