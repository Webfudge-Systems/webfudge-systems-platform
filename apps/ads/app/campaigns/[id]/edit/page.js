'use client'

import CampaignBuilder from '../../../../components/CampaignBuilder'

export default function EditCampaignPage({ params }) {
  return <CampaignBuilder id={params.id} />
}
